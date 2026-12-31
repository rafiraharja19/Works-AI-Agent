"""Bagian bersama kedua jalur lanjutan: finalizer, daftar tool, gerbang, dan bawaan dari giliran sebelum jeda (31e.5)."""

import asyncio
from types import SimpleNamespace

import bot_policy as bot_policy_mod
import calc_tool
import capabilities
import plan_mode
import run_context
import tools_open
import tool_registry
import tools_plan
import tools_skills
from agent_context import assembler
from artifact_tools import enabled as artifact_tools_enabled, tool_for as render_tool_for
from chat_file_memory import OPEN_FILE_TOOL, list_conversation_files
from chat_pipeline.finalize import ResponseFinalizer, deserialize_earlier_artifacts, merge_earlier_segments
from chat_pipeline.helpers import WEB_SEARCH_TOOL_NAMES, _dedupe_by_key
from chat_pipeline.turn.state import ResumeState
from quality_gate import GateDecision
from response_segments import validate_persistable
from response_telemetry import MAX_MODEL_SWITCHES, sanitize_model_switch
from tools_ask_user_question import ASK_USER_QUESTION_TOOL
from tools_calculator import CALCULATOR_TOOL
from tools_open import OPEN_TOOL
from agent_context.lookup import FIND_TOOL, USE_TOOL
from tools_reminders import PERSONAL_REMINDERS_TOOL
from tools_side_chat import SEND_TO_MAIN_TOOL
from tools_web_search import WEB_SEARCH_TOOL


def _grounding_texts(contents: object) -> list[str]:
    """Teks pesan pengguna dari konteks tersimpan (bentuk ``text`` polos atau ``parts``), untuk grounding gerbang di jalur resume."""
    texts: list[str] = []
    for item in contents if isinstance(contents, list) else []:
        if not isinstance(item, dict) or str(item.get("role", "user")).lower() != "user":
            continue
        if isinstance(item.get("text"), str):
            texts.append(item["text"])
        for part in item.get("parts") or []:
            if isinstance(part, dict) and isinstance(part.get("text"), str):
                texts.append(part["text"])
    return texts


def carry_switches_in(st: ResumeState) -> None:
    """Pergantian model sebelum jeda ikut ke telemetry giliran lanjutan."""
    st.earlier_switches = [
        clean for entry in (st.resumable_state.get("model_switches") or [])
        if (clean := sanitize_model_switch(entry)) is not None
    ][:MAX_MODEL_SWITCHES]
    if st.earlier_switches:
        st.telemetry.model_switches = list(st.earlier_switches)


def start_finalizer(st: ResumeState, stages: list) -> None:
    resumable_state = st.resumable_state
    st.v2 = st.protocol_version >= 2
    st.stages = stages
    st.finalizer = ResponseFinalizer(
        stage_log=stages,
        protocol_version=st.protocol_version,
        telemetry=st.telemetry,
        grounding_prefix=_grounding_texts(resumable_state.get("contents")),  # sitasi/angka di jawaban lanjutan dicek terhadap konteks giliran asal
        web_search_tool_names=WEB_SEARCH_TOOL_NAMES,
        dedupe=_dedupe_by_key,
    )
    earlier_partial = resumable_state.get("partial_text")
    if isinstance(earlier_partial, str) and earlier_partial.strip():
        st.finalizer.text_base = len(earlier_partial.strip()) + 2  # R4a: posisi sisip memperhitungkan teks sebelum jeda (penggabung dua baris baru)


async def resume_tools(st: ResumeState) -> list:
    """Tool yang ditawarkan ulang, paritas dengan giliran asal (21.7-10, AB-02-02)."""
    conversation_id, resumable_state, policy = st.conversation_id, st.resumable_state, st.policy
    agentic_tools = [
        PERSONAL_REMINDERS_TOOL,
        WEB_SEARCH_TOOL,
        CALCULATOR_TOOL,
        ASK_USER_QUESTION_TOOL,
    ]
    agentic_tools.extend((await asyncio.to_thread(capabilities.gather, "", True, bot_policy=policy)).tools())
    if await asyncio.to_thread(list_conversation_files, conversation_id):
        agentic_tools.append(OPEN_FILE_TOOL)
    if resumable_state.get("calc_tool_mode") is True:
        agentic_tools.append(calc_tool.CALC_TOOL)
    if st.side_chat_mode and st.side_chat_id:
        agentic_tools.append(SEND_TO_MAIN_TOOL)
    lean = assembler.context_profile() == "lean"
    if lean:
        agentic_tools += [OPEN_TOOL, FIND_TOOL, USE_TOOL]
    plugin_tools = resumable_state.get(tool_registry.PLUGIN_TOOLS_KEY)
    if isinstance(plugin_tools, list):  # 38.2o: lanjutan giliran yang sama tetap membawa connector plugin pilihan
        agentic_tools += tools_skills.plugin_declarations({n for n in plugin_tools if isinstance(n, str)}, agentic_tools)
        run_context.current().outcome[tool_registry.PLUGIN_TOOLS_KEY] = plugin_tools
    agentic_tools = plan_mode.filter_tools(agentic_tools, conversation_id)  # Plan: lanjutan giliran juga tanpa tool berefek samping (Fase 18.2)
    if plan_mode.is_active(conversation_id):
        agentic_tools.append(tools_plan.PLAN_TOOL)  # Revise: agent boleh mengajukan rencana lagi (18.3)
    if policy is not None:
        agentic_tools = bot_policy_mod.filter_tool_objects(agentic_tools, policy)
    if lean:
        tools_open.bind(agentic_tools)
    plan_summary = resumable_state.get("plan_summary")
    if artifact_tools_enabled() and isinstance(plan_summary, dict):
        render_tool = render_tool_for(plan_summary.get("artifact_hint") or ())
        if render_tool is not None:
            agentic_tools.append(render_tool)
    if lean:  # daftar yang sama dengan saat dijeda (31e.8c2); yang izinnya sudah dicabut tetap tidak ikut
        saved = resumable_state.get(tool_registry.SHOWN_KEY)
        agentic_tools = tools_open.narrow(agentic_tools, {n for n in saved if isinstance(n, str)} if isinstance(saved, list) else None)
    if getattr(st, "telemetry", None) is not None:
        st.telemetry.record_tools(d.name for tool in agentic_tools for d in tool.function_declarations or [])
    return agentic_tools


def gated(st: ResumeState, gated_agentic_stream, start):
    """Gate kualitas dilanjutkan dari state yang disimpan saat jeda (routing tidak dihitung ulang)."""
    saved_gate = st.resumable_state.get("quality_gate") or {}
    plan_summary = st.resumable_state.get("plan_summary")
    resume_gate = GateDecision(str(saved_gate.get("level") or "direct"), tuple(saved_gate.get("reasons") or ()))
    return lambda: gated_agentic_stream(
        start=start,
        # Tanpa repair setelah resume (konteks parsial); gate tetap memblokir klaim pasti risiko tinggi.
        repair=None,
        gate=resume_gate,
        task_class=str(saved_gate.get("task_class") or ""),
        risk=str(saved_gate.get("risk") or "low"),
        calculation=bool(saved_gate.get("calculation")),
        plan=SimpleNamespace(**plan_summary) if isinstance(plan_summary, dict) else None,  # AB-03-12: gate di resume memakai kontrak yang sama
        currentness=str(saved_gate.get("currentness") or ""),
        web_expected=bool(saved_gate.get("web_expected")),
        file_info=saved_gate.get("file_info"),
    )


def dispatcher_risk(st: ResumeState) -> str:
    return str((st.resumable_state.get("quality_gate") or {}).get("risk") or "low")


def carry_contract(st: ResumeState, new_state: dict) -> None:
    """Gerbang, kontrak rencana, dan kerangka jawaban ikut ke kartu berikutnya."""
    saved_gate = st.resumable_state.get("quality_gate") or {}
    if saved_gate:
        new_state["quality_gate"] = saved_gate
    if st.resumable_state.get("plan_summary"):
        new_state["plan_summary"] = st.resumable_state["plan_summary"]
    if st.response_outline is not None:
        new_state["response_outline"] = st.response_outline


def carry_outputs(st: ResumeState, new_state: dict) -> None:
    """Artifact dan pergantian model sebelum jeda ikut ke kartu berikutnya."""
    carried_artifacts = [
        entry for entry in (st.resumable_state.get("earlier_artifacts") or []) if isinstance(entry, dict)
    ] + st.finalizer.serialized_artifacts()
    if carried_artifacts:
        new_state["earlier_artifacts"] = carried_artifacts[:50]
    carried_switches = (st.earlier_switches + list(st.finalizer.model_switches))[:MAX_MODEL_SWITCHES]
    if carried_switches:
        new_state["model_switches"] = carried_switches


def earlier_activity(st: ResumeState) -> list:
    """Aktivitas sebelum jeda yang sudah selesai."""
    return [
        item for item in (st.resumable_state.get("tool_activity") or [])
        if isinstance(item, dict) and item.get("status") not in ("running", "waiting_approval")
    ]


def merge_artifacts(st: ResumeState, finalized) -> tuple:
    """(artifact lama, semua artifact, segmen untuk disimpan)."""
    earlier_models = deserialize_earlier_artifacts(st.resumable_state.get("earlier_artifacts"))
    artifacts_list = [*earlier_models, *list(finalized.artifacts or [])] if earlier_models else finalized.artifacts
    persist_segments = merge_earlier_segments(earlier_models, finalized.segments) if (st.v2 and earlier_models) else finalized.segments
    return earlier_models, artifacts_list, persist_segments


def prepend_partial(st: ResumeState, clean_message: str, persist_segments) -> tuple:
    """14b.B4e: teks sebelum jeda digabung ke pesan akhir."""
    earlier_text = st.resumable_state.get("partial_text")
    if isinstance(earlier_text, str) and earlier_text.strip():
        clean_message = "\n\n".join(part for part in (earlier_text.strip(), clean_message) if part)
        if st.v2:
            persist_segments = validate_persistable([{"id": "s0", "type": "markdown", "status": "complete", "warnings": [], "text": earlier_text.strip()}]) + list(persist_segments or [])
    return clean_message, persist_segments
