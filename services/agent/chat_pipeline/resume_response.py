"""Lanjutan turn yang dijeda tool ask_user_question: klaim/validasi state dan generator SSE resume (Phase 266)."""

import asyncio
import dataclasses
import logging
from types import SimpleNamespace
from typing import Any, Optional

import calc_tool
import capabilities
import goal as goals
import learning_turn
import plan_mode
import run_context
import side_chat
import steer_inbox
import time
import tools_connect
import tools_local
import tools_plan
import tools_secret
from app_logging import _log_exception_frames
from artifact_tools import build_tool_artifacts, enabled as artifact_tools_enabled, tool_for as render_tool_for
from capability_repair import report as capability_repair_report
from chat_file_memory import OPEN_FILE_TOOL, list_conversation_files
from chat_pipeline.helpers import WEB_SEARCH_TOOL_NAMES, _dedupe_by_key, _make_agentic_dispatcher
from chat_pipeline.finalize import ResponseFinalizer, deserialize_earlier_artifacts, merge_earlier_segments, persist_response, terminal_frame
from response_segments import validate_persistable
from chat_pipeline.sse import _sse
from providers.errors import error_frame_code, upstream_diagnostic, with_reason
from chat_pipeline.stream_response import _maybe_schedule_auto_continue, _schedule_stream_idle
from conversation_status import STATUS_AWAITING_INPUT, STATUS_GENERATING, STATUS_IDLE, set_ai_status
from store import db
from conversations import advance_active_leaf, get_active_path, get_or_create_conversation, insert_message, touch_conversation
from fastapi import HTTPException
from gemini_client import PATIENT_RETRY_WINDOW_SECONDS, continue_agentic_loop, resume_agentic_stream
from stream_runtime import run_in_executor_with_context
from pending_tool_calls import (
    ResumeInProgress,
    PendingBranchChanged,
    PendingGenerationChanged,
    PendingResumeCapabilityUnavailable,
    claim_pending_tool_call,
    finalize_pending_tool_call,
    load_pending_tool_call,
    action_started,
    load_action_result,
    load_pending_receipt,
    validate_answers,
    pending_question_matches_path,
    lease_heartbeat,
    release_pending_tool_call,
    save_pending_tool_call,
)
from quality_gate import GateDecision, gated_agentic_stream
from request_context import begin_provider_call_count, begin_usage_context
from response_telemetry import MAX_MODEL_SWITCHES, ResponseTelemetry, sanitize_model_switch
from response_outline import enabled as outline_enabled, validate_outline
from resume_guard import validate_auto_continue_state, validate_resumable_state
from rollout import COHORT_LEGACY, begin_request as begin_rollout_request
from schemas import AskUserQuestionResponseRequest
from tools_ask_user_question import ASK_USER_QUESTION_TOOL
from tools_side_chat import SEND_TO_MAIN_TOOL
from tools_calculator import CALCULATOR_TOOL
from tools_reminders import PERSONAL_REMINDERS_TOOL
from tools_web_search import WEB_SEARCH_TOOL

logger = logging.getLogger(__name__)


def _turn_duration_ms(telemetry: object) -> Optional[int]:
    """R4a: durasi giliran dari backend (jumlah durasi percobaan provider); tidak pernah melempar."""
    try:
        value = telemetry.message_usage().get("duration_ms")  # type: ignore[attr-defined]
        return int(value) if value is not None else None
    except Exception:  # noqa: BLE001
        return None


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


def _local_approval_result(approval: dict, answers: list, pending_id: Optional[str]) -> Optional[dict]:
    """11.2zb: hasil Deny atau kartu kedaluwarsa tanpa memanggil model (penyedia AI boleh mati), atau None bila harus lewat jalur model.

    Penjaga: bila tool SUDAH jalan (hasil tersimpan, mis. Allow lalu model gagal lalu Deny), jangan diselesaikan sebagai ditolak.
    ``run_approval`` tidak menjalankan tool pada penolakan maupun kedaluwarsa."""
    if not isinstance(approval, dict) or not approval.get("tool") or approval.get("tool") in ("propose_plan", "request_secret", "request_connection"):  # bukan jeda izin: jalur model biasa
        return None
    stored = load_action_result(pending_id)
    if stored is not None and stored.get("error") != "approval_expired":
        return None
    if stored is None and action_started(pending_id):  # 11.2zc: tool mungkin sudah jalan tanpa hasil tersimpan; jangan jalankan ulang
        return {"error": "execution_uncertain", "message": "This action may already have run before the app could save its result. Check before trying again."}
    choice = tools_local.approval_choice(answers)
    if choice != "deny" and not tools_local._approval_expired(approval):
        return None
    first = answers[0] if isinstance(answers, list) and answers and isinstance(answers[0], dict) else {}
    note = str(first.get("other_text") or "") if choice == "deny" else ""
    return tools_local.run_approval(approval, choice != "deny", note=note)


def _approved_plan_target(approval: Any, answers: Any) -> Optional[str]:
    """Kembalikan ``manual`` atau ``auto`` bila pengguna menyetujui kartu ``propose_plan``."""
    if not isinstance(approval, dict) or approval.get("tool") != "propose_plan":
        return None
    if not isinstance(answers, list) or len(answers) != 1 or not isinstance(answers[0], dict):
        return None
    chosen = answers[0].get("selected")
    if not (isinstance(chosen, list) and len(chosen) == 1 and isinstance(chosen[0], str)):
        return None
    selected = tools_plan._ID_TO_LABEL.get(chosen[0], chosen[0])
    if selected == tools_plan.MANUAL_LABEL:
        return "manual"
    if selected == tools_plan.AUTO_LABEL:
        return "auto"
    return None


async def _stream_ask_user_response(
    pending: dict,
    answers: list,
    protocol_version: int = 1,
):
    """Lanjutkan turn yang dijeda tool ask_user_question (lihat
    _stream_chat_response, penanda __paused__ dari phase-33).

    TIDAK memanggil classify_message/build_context/RAG lagi -- murni
    melanjutkan dari resumable_state yang tersimpan di pending_tool_calls
    (phase-32). Finalisasi (segmen/artifact/persistensi terminal) dibagi
    dengan jalur utama melalui ``chat_pipeline.finalize``.
    """

    if isinstance(pending.get("receipt"), dict):
        # Retry setelah finalisasi commit tetapi respons HTTP putus: kirim hasil
        # kanonik tanpa memanggil provider atau menyentuh status/checkpoint lagi.
        yield _sse(terminal_frame(protocol_version, pending["receipt"], include_v1_protocol_fields=False))
        return

    conversation_id = pending["conversation_id"]
    side_chat_id = pending.get("side_chat_id")
    telemetry = ResponseTelemetry()  # dibuat sebelum try: finally selalu memancarkannya
    status_settled = False
    # Phase 284 M1: checkpoint (baris jeda yang diklaim) dihapus hanya setelah jawaban tersimpan atau digantikan jeda baru;
    # selain itu dikembalikan ke `pending` di `finally` agar pengguna bisa mengirim ulang jawabannya.
    pending_id = pending.get("id")
    attempt_id = pending.get("attempt_id")
    checkpoint_resolved = False
    heartbeat = asyncio.create_task(lease_heartbeat(conversation_id, pending_id, attempt_id)) if attempt_id and pending_id else None

    error_type = "response_error" if protocol_version >= 2 else "error"  # 14b.B4e: v2 memakai response_error seperti stream utama
    side_chat_mode = bool(side_chat_id)
    status_conversation_id = None if side_chat_mode else conversation_id
    checkpoint_sink: dict[str, Any] = {}

    try:  # blok persiapan ikut di dalam try: galat di sini tetap melepas checkpoint yang diklaim (21.7-10, AB-02-04)
        rollout_cohort = begin_rollout_request()
        if rollout_cohort == COHORT_LEGACY:
            protocol_version = 1
            error_type = "error"
        from contextlib import aclosing
        from stream_runtime import aiter_in_thread

        resumable_state = pending["state"]
        earlier_switches = [
            clean for entry in (resumable_state.get("model_switches") or [])
            if (clean := sanitize_model_switch(entry)) is not None
        ][:MAX_MODEL_SWITCHES]
        if earlier_switches:
            telemetry.model_switches = list(earlier_switches)
        side_chat_mode = bool(side_chat_id or resumable_state.get("side_chat_mode"))
        status_conversation_id = None if side_chat_mode else conversation_id
        effective_work_mode = resumable_state.get("work_mode") if isinstance(resumable_state.get("work_mode"), str) else None
        import bot_policy as bot_policy_mod

        conv_row = await asyncio.to_thread(db.row, "SELECT team_id, bot_id, origin_channel, work_mode FROM conversations WHERE id = ?", (conversation_id,))
        policy = None
        policy_ctx_token = None
        if conv_row and conv_row.get("bot_id") is not None:
            try:
                policy = await asyncio.to_thread(bot_policy_mod.resolve_for_conversation, conv_row, run_context.current().channel)
            except bot_policy_mod.BotPolicyError as exc:
                yield _sse({"type": error_type, "message": exc.message, "code": exc.code})
                return
            policy_ctx_token = run_context.set_current(dataclasses.replace(
                run_context.current(),
                conversation_id=conversation_id,
                team_id=policy.team_id,
                bot_id=policy.bot_id,
                bot_policy=policy,
                # kartu dari run jadwal dijawab di kanal lain: mode jadwal (tersimpan di percakapan) tetap membatasi giliran ini
                work_mode=conv_row["work_mode"] if conv_row["origin_channel"] == "scheduler" else run_context.current().work_mode,
            ))
        if status_conversation_id:
            await asyncio.to_thread(goals.turn_started, status_conversation_id)  # 15.5-b: jawaban pengguna melanjutkan tujuan yang menunggu
        begin_provider_call_count()  # Phase 284 M2
        resume_ctx = run_context.current()
        begin_usage_context("chat", conversation_id, team_id=resume_ctx.team_id, bot_id=resume_ctx.bot_id)  # 14c-3, 35.4
        telemetry.record_route_values(
            route="ask_user_question_resume",
            model=resumable_state.get("model"),
            task_kind="TEXT",
        )
        telemetry.record_rollout(rollout_cohort, protocol_version)
        telemetry.record_prompt(
            resumable_state.get("system_instruction"),
            resumable_state.get("contents", []),
        )

        function_response = {
            "answers": [
                {
                    "question": answer["question"],
                    "selected": answer["selected"],
                    **({"other_text": answer["other_text"]} if answer.get("other_text") else {}),
                }
                for answer in answers
            ]
        }

        await asyncio.to_thread(set_ai_status, status_conversation_id, STATUS_GENERATING, unread=False)
        response_outline = (
            validate_outline(resumable_state.get("response_outline"))
            if outline_enabled() and rollout_cohort != COHORT_LEGACY else None
        )
        if response_outline is not None:
            yield _sse({"type": "status", "stage": "outlining"})
            yield _sse(response_outline)
        yield _sse({"type": "status", "stage": "generating"})

        v2 = protocol_version >= 2
        stages = (["outlining"] if response_outline is not None else []) + ["generating"]
        finalizer = ResponseFinalizer(
            stage_log=stages,
            protocol_version=protocol_version,
            telemetry=telemetry,
            grounding_prefix=_grounding_texts(resumable_state.get("contents")),  # sitasi/angka di jawaban lanjutan dicek terhadap konteks giliran asal
            web_search_tool_names=WEB_SEARCH_TOOL_NAMES,
            dedupe=_dedupe_by_key,
        )
        earlier_partial = resumable_state.get("partial_text")
        if isinstance(earlier_partial, str) and earlier_partial.strip():
            finalizer.text_base = len(earlier_partial.strip()) + 2  # R4a: posisi sisip memperhitungkan teks sebelum jeda (penggabung dua baris baru)

        saved_approval = resumable_state.get("approval") or {}
        if side_chat_mode:
            approved_target = _approved_plan_target(saved_approval, answers)
            if approved_target is not None:
                effective_work_mode = approved_target
                run_context.set_current(dataclasses.replace(run_context.current(), work_mode=effective_work_mode))
            elif effective_work_mode:
                run_context.set_current(dataclasses.replace(run_context.current(), work_mode=effective_work_mode))
        waiting_item = next((it for it in (resumable_state.get("tool_activity") or []) if isinstance(it, dict) and saved_approval.get("call_id") and saved_approval.get("tool") != "propose_plan" and it.get("id") == saved_approval["call_id"] and it.get("status") == "waiting_approval"), None)
        if waiting_item is not None:  # G4c: jawaban izin tersimpan pada tool call yang memintanya (bukan di memori UI)
            if saved_approval.get("tool") == "request_secret":  # 26.3: terisi atau batal ditentukan penanda server
                decision = "allow_once" if await asyncio.to_thread(tools_secret.saved_name, saved_approval, pending_id) else "deny"
            elif saved_approval.get("tool") == "request_connection":  # 26c.1: tersambung atau tidak ditentukan status server
                decision = "allow_once" if await asyncio.to_thread(tools_connect.is_connected, saved_approval) else "deny"
            else:
                decision = {"approve": "allow_once", "session": "allow_chat"}.get(tools_local.approval_choice(answers), "deny")
            finalizer.remember_call(saved_approval.get("call_id"), saved_approval.get("tool"), saved_approval.get("args"))  # 14c-5: argumen penuh untuk checkpoint Retry
            yield _sse(finalizer.activity.adopt_answered(waiting_item, decision, int(time.time() * 1000)))

        agentic_tools = [
            PERSONAL_REMINDERS_TOOL,
            WEB_SEARCH_TOOL,
            CALCULATOR_TOOL,
            ASK_USER_QUESTION_TOOL,
        ]
        agentic_tools.extend((await asyncio.to_thread(capabilities.gather, "", True, bot_policy=policy)).tools())
        # Paritas dengan giliran asal (21.7-10, AB-02-02): berkas tersimpan tetap bisa dibuka dan rumus interaktif tetap ditawarkan.
        if await asyncio.to_thread(list_conversation_files, conversation_id):
            agentic_tools.append(OPEN_FILE_TOOL)
        if resumable_state.get("calc_tool_mode") is True:
            agentic_tools.append(calc_tool.CALC_TOOL)
        if side_chat_mode and side_chat_id:
            agentic_tools.append(SEND_TO_MAIN_TOOL)
        agentic_tools = plan_mode.filter_tools(agentic_tools, conversation_id)  # Plan: lanjutan giliran juga tanpa tool berefek samping (Fase 18.2)
        if plan_mode.is_active(conversation_id):
            agentic_tools.append(tools_plan.PLAN_TOOL)  # Revise: agent boleh mengajukan rencana lagi (18.3)
        if policy is not None:
            agentic_tools = bot_policy_mod.filter_tool_objects(agentic_tools, policy)
        plan_summary = resumable_state.get("plan_summary")
        if artifact_tools_enabled() and isinstance(plan_summary, dict):
            render_tool = render_tool_for(plan_summary.get("artifact_hint") or ())
            if render_tool is not None:
                agentic_tools.append(render_tool)
        # Gate kualitas dilanjutkan dari state yang disimpan saat jeda (routing tidak dihitung ulang).
        saved_gate = resumable_state.get("quality_gate") or {}
        resume_gate = GateDecision(
            str(saved_gate.get("level") or "direct"), tuple(saved_gate.get("reasons") or ())
        )

        retry_pending = False
        local_result = await asyncio.to_thread(_local_approval_result, saved_approval, answers, pending_id)
        local_artifacts = build_tool_artifacts(local_result.get("__artifact__")) if isinstance(local_result, dict) else []  # kartu berkas run_shell/write_file (25c.7)
        if isinstance(local_result, dict):
            local_result = {key: value for key, value in local_result.items() if key != "__artifact__"}  # bukan bagian hasil tool
        local_source = (lambda: iter([("__tool_result__", saved_approval.get("tool"), local_result, saved_approval.get("call_id"), None), *(("__artifact__", built) for built in local_artifacts)])) if local_result is not None else None
        async with aclosing(aiter_in_thread(local_source or (lambda: gated_agentic_stream(
            start=lambda: resume_agentic_stream(
                resumable_state=resumable_state,
                function_response=function_response,
                tool_dispatcher=_make_agentic_dispatcher(risk=str(saved_gate.get("risk") or "low")),
                tools=agentic_tools,
                telemetry=telemetry,
                transient_retries=1,
                patient_window_seconds=PATIENT_RETRY_WINDOW_SECONDS,
                pending_id=pending_id,
                checkpoint_sink=checkpoint_sink,
            ),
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
        )))) as agentic_items:
            async for item in agentic_items:
                if isinstance(item, tuple) and item[0] == "__action_done__":
                    continue  # penanda untuk gerbang kualitas, bukan untuk klien
                if isinstance(item, tuple) and item[0] == "__retry_wait__":
                    retry_pending = True
                    yield _sse({"type": "status", "stage": "retrying", "attempt": item[2]})
                    await asyncio.sleep(item[1])
                    continue

                if retry_pending:
                    retry_pending = False
                    yield _sse({"type": "status", "stage": "generating"})

                if isinstance(item, tuple) and item[0] == "__gate__":
                    telemetry.record_quality_gate(item[1])
                    continue

                if isinstance(item, tuple) and item[0] == "__paused__":
                    _, paused_tool_name, paused_args, new_resumable_state = item
                    # Ikatan pohon percakapan harus ikut ke kartu berikutnya: tanpa ini kartu kedua dalam satu tugas (mis. list_dir lalu move_files)
                    # tidak dikenali ``public_pending_question`` sehingga Telegram menjawab "no longer open" dan kartu tidak bisa dipulihkan (T16-21).
                    for tree_key in ("tree_parent_id", "tree_expected_leaf_id", "side_chat_mode", "side_chat_id", "side_user_message", "tainted_by"):
                        if resumable_state.get(tree_key) is not None and tree_key not in new_resumable_state:
                            new_resumable_state[tree_key] = resumable_state[tree_key]
                    if effective_work_mode is not None:
                        new_resumable_state["work_mode"] = effective_work_mode
                    if saved_gate:
                        new_resumable_state["quality_gate"] = saved_gate
                    if resumable_state.get("plan_summary"):
                        new_resumable_state["plan_summary"] = resumable_state["plan_summary"]
                    if response_outline is not None:
                        new_resumable_state["response_outline"] = response_outline
                    for segment_event in finalizer.iter_end_text():
                        yield _sse(segment_event)
                    if v2:
                        for segment_event in finalizer.streamer.finish():
                            yield _sse(segment_event)
                    for event in finalizer.close_diagram():
                        yield _sse(event)
                    carried_artifacts = [
                        entry for entry in (resumable_state.get("earlier_artifacts") or []) if isinstance(entry, dict)
                    ] + finalizer.serialized_artifacts()
                    if carried_artifacts:
                        new_resumable_state["earlier_artifacts"] = carried_artifacts[:50]
                    carried_switches = (earlier_switches + list(finalizer.model_switches))[:MAX_MODEL_SWITCHES]
                    if carried_switches:
                        new_resumable_state["model_switches"] = carried_switches
                    # RPC mengunci conversation→checkpoint, merotasi id, lalu
                    # menjadikan checkpoint baru pending dalam satu transaksi.
                    new_pending_id = await asyncio.to_thread(save_pending_tool_call,
                        conversation_id=conversation_id,
                        tool_name=paused_tool_name,
                        state=new_resumable_state,
                        expected_pending_id=pending_id,
                        attempt_id=attempt_id,
                        questions=paused_args.get("questions"),
                        **({"side_chat_id": side_chat_id} if side_chat_id is not None else {}),
                    )
                    checkpoint_resolved = True
                    telemetry.mark_paused()
                    status_settled = True
                    yield _sse({
                        "type": "ask_user_question",
                        "pending_id": new_pending_id,
                        "conversation_id": conversation_id,
                        **({"side_chat_id": side_chat_id} if side_chat_id else {}),
                        "questions": paused_args.get("questions", []),
                    })
                    # Jeda ulang membuat baris baru dengan id baru; id itu dikirim ke klien lewat event ask_user_question di atas.
                    return

                for event in finalizer.iter_accept_item(item):
                    yield _sse(event)
                if isinstance(item, tuple) and item[0] == "__tool_call__" and item[1] in WEB_SEARCH_TOOL_NAMES:
                    stages.append("tool_web_search")
                if isinstance(item, tuple) and item[0] == "__tool_result__" and isinstance(item[2], dict) and item[2].get("auto_source") and "auto_run" not in stages:
                    stages.append("auto_run")
                if finalizer.halted:
                    telemetry.mark_application_stop()
                    break

        if not side_chat_mode:
            leftover_steer = steer_inbox.clear(conversation_id)
            if leftover_steer:
                yield _sse({"type": "steer_unused", "items": leftover_steer})  # 14c-6
        for event in finalizer.iter_end_text():
            yield _sse(event)
        if isinstance(plan_summary, dict):
            # Resume tidak melakukan repair (konteks parsial), namun gap tetap diperiksa jika kontrak plan tersedia.
            gaps = finalizer.conformance_gaps(SimpleNamespace(**plan_summary))
            telemetry.record_capability_repair(capability_repair_report(gaps, None, enabled_flag=False))
        for event in finalizer.iter_empty_notice() if local_result is None else ():  # tolak lokal: tanpa teks model memang disengaja
            yield _sse(event)
        final_events, finalized = finalizer.finalize()
        earlier_models = deserialize_earlier_artifacts(resumable_state.get("earlier_artifacts"))
        clean_message = finalized.content
        artifacts_list = [*earlier_models, *list(finalized.artifacts or [])] if earlier_models else finalized.artifacts
        persist_segments = merge_earlier_segments(earlier_models, finalized.segments) if (v2 and earlier_models) else finalized.segments
        if not v2 and earlier_models:
            final_events = [event for event in final_events if event.get("type") != "artifacts"]
            final_events.append({"type": "artifacts", "artifacts": [item.model_dump() for item in artifacts_list]})
        for event in final_events:
            yield _sse(event)
        earlier_text = resumable_state.get("partial_text")
        if isinstance(earlier_text, str) and earlier_text.strip():  # 14b.B4e: teks sebelum jeda digabung ke pesan akhir
            clean_message = "\n\n".join(part for part in (earlier_text.strip(), clean_message) if part)
            if v2:
                persist_segments = validate_persistable([{"id": "s0", "type": "markdown", "status": "complete", "warnings": [], "text": earlier_text.strip()}]) + list(persist_segments or [])
        earlier_activity = [item for item in (resumable_state.get("tool_activity") or []) if isinstance(item, dict) and item.get("status") not in ("running", "waiting_approval")]
        finalizer.activity.items[:0] = earlier_activity  # aktivitas sebelum jeda mendahului yang sesudahnya
        web_sources = finalized.web_sources
        images = finalized.images
        turn_duration = _turn_duration_ms(telemetry)
        if artifacts_list:
            stages.append("artifact")
        yield _sse({"type": "status", "stage": "saving"})
        stages.append("saving")

        assistant_message_id = None
        save_failed = False
        canonical_receipt = None

        try:
            usage_summary = telemetry.message_usage()
            actual_model = usage_summary.get("actual_model") or resumable_state.get("model")
            combined_switches = usage_summary.get("model_switches") or None
            fallback_from = usage_summary.get("fallback_from")
            receipt = {
                **({"segments": persist_segments,
                    "artifacts": [item.model_dump(mode="json") for item in artifacts_list] if artifacts_list else None} if v2 else {}),
                "conversation_id": conversation_id,
                **({"side_chat_id": side_chat_id} if side_chat_id else {}),
                "model": actual_model,
                "route": "ask_user_question_resume",
                "sources": None,
                "web_sources": web_sources,
                "images": images,
                "message": clean_message,
                "file_uris": [],
                "save_failed": False,
                **({"duration_ms": turn_duration} if turn_duration is not None else {}),
            }
            finalized_row = await asyncio.to_thread(
                finalize_pending_tool_call,
                conversation_id, pending_id, attempt_id,
                resumable_state.get("tree_expected_leaf_id"),
                {
                    "content": clean_message,
                    "model": actual_model,
                    "route": "ask_user_question_resume",
                    "stages": stages,
                    "artifacts": [item.model_dump() for item in artifacts_list] if artifacts_list else None,
                    "web_sources": web_sources,
                    "images": images,
                    "segments": persist_segments,
                    "tool_activity": finalizer.activity.items or None,
                    "reasoning": db.pack_reasoning(finalizer.reasoning, finalizer.reasoning_duration_ms, finalizer.reasoning_offset),
                    "duration_ms": turn_duration,
                    "fallback_from": fallback_from,
                    "model_switches": combined_switches,
                    "response_protocol_version": 2 if v2 else None,
                    "parent_id": resumable_state.get("tree_parent_id"),
                },
                receipt,
                unread=not side_chat_mode,
                **({"side_chat_id": side_chat_id} if side_chat_id is not None else {}),
            )
            if finalized_row.get("outcome") != "finalized" or not isinstance(finalized_row.get("receipt"), dict):
                raise PendingGenerationChanged(str(finalized_row.get("outcome")))
            canonical_receipt = finalized_row["receipt"]
            assistant_message_id = canonical_receipt.get("message_id")
            checkpoint_resolved = True
        except Exception:
            save_failed = True
            logger.error(f"ASK-USER-RESPONSE SAVE ERROR (conversation_id={conversation_id}):")
            _log_exception_frames()

        # Finalisasi sukses telah mengubah status dalam transaksi. Bila gagal,
        # hanya attempt yang masih menjadi pemilik boleh melepas checkpoint.
        if save_failed:
            try:
                await asyncio.to_thread(release_pending_tool_call, conversation_id, pending_id, attempt_id)
                checkpoint_resolved = True
            except Exception as exc:
                logger.warning("checkpoint ask_user gagal dilepas (%s)", type(exc).__name__)
        status_settled = checkpoint_resolved

        if not save_failed and canonical_receipt is not None:
            created_at = await asyncio.to_thread(db.scalar, "SELECT created_at FROM messages WHERE id = ?", (assistant_message_id,)) if assistant_message_id else None
            yield _sse(terminal_frame(protocol_version, {**canonical_receipt, "created_at": created_at, "memory_used": canonical_receipt.get("memory_used") or []}, include_v1_protocol_fields=False))  # 14b.B4e: sama dengan frame akhir stream utama
        else:
            yield _sse({"type": error_type, "message": "Sorry, your answer could not be saved. Please send it again."})
        telemetry.mark_final(clean_message)

        if not save_failed and status_conversation_id and await asyncio.to_thread(goals.begin_judging, status_conversation_id):
            run_in_executor_with_context(asyncio.get_running_loop(), goals.judge_after_turn, status_conversation_id, "", clean_message, [], telemetry.turn_tokens())

        # 21.5 (A2/AB-07-03): giliran yang diselesaikan lewat kartu/ask_user juga dipelajari, lewat pintu yang sama dengan stream utama.
        if side_chat_mode:
            resume_message = str(resumable_state.get("side_user_message") or "") or await asyncio.to_thread(
                learning_turn.last_owner_message, conversation_id, side_chat_id=side_chat_id
            )
            combined_trace = [
                (str(item.get("name") or item.get("tool")), item.get("status") != "error")
                for item in earlier_activity
                if isinstance(item, dict) and (item.get("name") or item.get("tool"))
            ] + list(getattr(finalizer, "tool_trace", []) or [])
            learning_thread = learning_turn.schedule(
                resume_message,
                clean_message,
                combined_trace,
                [],
                conversation_id,
                owner_turn=bool(resume_message),
                incognito=False,
                save_failed=save_failed,
                side_chat=True,
                message_id=None,
                tainted_by=run_context.strong_taint(resumable_state.get("tainted_by")) or run_context.tainted_by(),
            )
        else:
            resume_message = await asyncio.to_thread(learning_turn.last_owner_message, conversation_id)
            learning_thread = learning_turn.schedule(
                resume_message, clean_message, list(getattr(finalizer, "tool_trace", []) or []), [], conversation_id,
                owner_turn=bool(resume_message), incognito=False, save_failed=save_failed, side_chat=False, message_id=assistant_message_id,
            )

        learning_frame = await learning_turn.update_frame(learning_thread, assistant_message_id)
        if learning_frame:
            yield _sse(learning_frame)

    except asyncio.CancelledError:
        telemetry.mark_cancelled()
        if "finalizer" in locals() and pending_id and attempt_id and not checkpoint_resolved:
            # 14c-6: Stop pada giliran yang dilanjutkan = giliran selesai (dihentikan), bukan izin yang kembali menunggu: perintah sudah sempat
            # berjalan, jadi kartu yang muncul lagi akan menjalankannya dua kali. Aktivitas dan teks parsial disimpan, status kembali idle.
            _schedule_stopped_finalize(conversation_id, pending_id, attempt_id, resumable_state, finalizer, stages, v2, side_chat_id=side_chat_id, telemetry=telemetry)
            checkpoint_resolved = True
            status_settled = True
        raise

    except GeneratorExit:
        telemetry.mark_disconnected()
        raise

    except (ConnectionError, BrokenPipeError):
        telemetry.mark_disconnected()
        raise

    except Exception as exc:
        telemetry.mark_error(exc)
        diag = upstream_diagnostic(exc)
        logger.error("ASK-USER-RESPONSE ERROR: %s%s", type(exc).__name__, f" ({diag})" if diag else "")
        _log_exception_frames()
        ac_frame = None
        if not side_chat_mode and "resumable_state" in locals() and checkpoint_sink.get("resume_state"):
            ac_user_msg_id = resumable_state.get("tree_parent_id") or await asyncio.to_thread(
                db.scalar,
                "SELECT id FROM messages WHERE conversation_id = ? AND role = 'user' ORDER BY created_at DESC, rowid DESC LIMIT 1",
                (conversation_id,),
            )
            ac_frame = await asyncio.to_thread(
                _maybe_schedule_auto_continue,
                conversation={"id": conversation_id},
                incognito=False,
                side_chat_mode=False,
                checkpoint_sink=checkpoint_sink,
                user_message_id=str(ac_user_msg_id) if ac_user_msg_id else None,
                expected_leaf_id=resumable_state.get("tree_expected_leaf_id"),
                attempt=0,
                finalizer=locals().get("finalizer"),
                response_outline=locals().get("response_outline"),
                calc_tool_mode=bool(resumable_state.get("calc_tool_mode")),
                tree_parent_id=resumable_state.get("tree_parent_id"),
                tree_expected_leaf_id=resumable_state.get("tree_expected_leaf_id"),
                earlier_partial=resumable_state.get("partial_text"),
                earlier_activity=resumable_state.get("tool_activity"),
                earlier_artifacts=resumable_state.get("earlier_artifacts"),
                earlier_switches=locals().get("earlier_switches"),
            )
        if "finalizer" in locals():
            for event in finalizer.close_diagram():
                yield _sse(event)
        if ac_frame is not None:
            if pending_id and attempt_id and not checkpoint_resolved:
                try:
                    await asyncio.to_thread(
                        db.execute,
                        "DELETE FROM pending_tool_calls WHERE id = ? AND conversation_id = ? AND attempt_id = ?",
                        (pending_id, conversation_id, attempt_id),
                    )
                    checkpoint_resolved = True
                except Exception as del_exc:  # noqa: BLE001
                    logger.warning("hapus checkpoint ask_user setelah auto-continue gagal (%s)", type(del_exc).__name__)
            yield _sse(ac_frame)
        yield _sse({
            "type": error_type,
            "message": with_reason("Sorry, something went wrong while processing your answer.", exc),
            "code": await asyncio.to_thread(_answer_error_code, exc),
        })

    finally:
        if locals().get("policy_ctx_token") is not None:
            run_context._current.reset(locals()["policy_ctx_token"])
        if heartbeat is not None:
            heartbeat.cancel()
        if "finalizer" in locals():
            finalizer.close_diagram()
        if not status_settled and status_conversation_id:
            _schedule_stream_idle(status_conversation_id)
        if not checkpoint_resolved and attempt_id:
            _schedule_checkpoint_release(conversation_id, pending_id, attempt_id)
        telemetry.emit()


def _schedule_stopped_finalize(conversation_id: str, pending_id: str, attempt_id: str, resumable_state: dict, finalizer: Any, stages: list, v2: bool, *, side_chat_id: Optional[str] = None, telemetry: Any = None) -> None:
    """Tutup checkpoint sebagai giliran yang dihentikan pengguna (Stop): simpan teks/aktivitas parsial, hapus checkpoint, status idle tanpa unread."""
    text = finalizer.accumulated.strip()
    earlier_text = resumable_state.get("partial_text")
    if isinstance(earlier_text, str) and earlier_text.strip():
        text = "\n\n".join(part for part in (earlier_text.strip(), text) if part)
    finalizer.activity.finish_open("cancelled")
    finalizer.activity.clamp_offsets(len(text))
    earlier_activity = [item for item in (resumable_state.get("tool_activity") or []) if isinstance(item, dict) and item.get("status") not in ("running", "waiting_approval")]
    activity = earlier_activity + list(finalizer.activity.items)
    usage_summary = telemetry.message_usage() if telemetry is not None else {}
    actual_model = usage_summary.get("actual_model") or resumable_state.get("model")
    switches = usage_summary.get("model_switches") or (
        [c for e in (resumable_state.get("model_switches") or []) if (c := sanitize_model_switch(e)) is not None][:MAX_MODEL_SWITCHES] or None
    )
    fallback_from = usage_summary.get("fallback_from") or (switches[0]["from_model"] if switches else None)
    message = {
        "content": text, "model": actual_model, "route": "ask_user_question_resume", "stages": list(stages),
        "tool_activity": activity or None, "final_status": "stopped", "response_protocol_version": 2 if v2 else None,
        "fallback_from": fallback_from, "model_switches": switches,
        "parent_id": resumable_state.get("tree_parent_id"),
    }
    receipt = {
        "conversation_id": conversation_id,
        **({"side_chat_id": side_chat_id} if side_chat_id else {}),
        "model": actual_model,
        "route": "ask_user_question_resume",
        "message": text,
        "save_failed": False,
        "stopped": True,
    }

    def _finalize() -> None:
        try:
            finalize_pending_tool_call(
                conversation_id, pending_id, attempt_id, resumable_state.get("tree_expected_leaf_id"),
                message, receipt, unread=False,
                **({"side_chat_id": side_chat_id} if side_chat_id is not None else {}),
            )
        except Exception as exc:  # noqa: BLE001 - gagal menutup: lease habis sendiri dan kartu kembali, seperti sebelumnya
            logger.warning("penutupan giliran yang dihentikan gagal (%s)", type(exc).__name__)

    try:
        loop = asyncio.get_running_loop()
    except RuntimeError:
        _finalize()
    else:
        run_in_executor_with_context(loop, _finalize)


def _answer_error_code(exc: BaseException) -> str:
    return error_frame_code(exc)


def _schedule_checkpoint_release(
    conversation_id: str, pending_id: Optional[str], attempt_id: str
) -> None:
    """Kembalikan checkpoint ke `pending` tanpa menunggu I/O ketika generator sedang ditutup (galat/putus/batal)."""
    from functools import partial

    def _release() -> None:
        if not pending_id:
            return
        try:
            release_pending_tool_call(conversation_id, pending_id, attempt_id)
        except Exception as exc:  # noqa: BLE001 - lease tetap kedaluwarsa sendiri bila pelepasan gagal
            logger.warning("pelepasan checkpoint ask_user gagal (%s)", type(exc).__name__)

    try:
        loop = asyncio.get_running_loop()
    except RuntimeError:
        _release()
    else:
        run_in_executor_with_context(loop, _release)


def _require_desktop_confirmation(body: AskUserQuestionResponseRequest, approval: object, conversation_id: str) -> None:
    """Menyetujui kartu akses luar folder butuh dialog di komputer. Menolak, kartu kedaluwarsa, dan kirim ulang sesudah tool jalan tidak."""
    import folder_gate

    if not isinstance(approval, dict) or tools_local.approval_choice([answer.model_dump() for answer in body.answers]) == "deny":
        return
    if tools_local._approval_expired(approval) or load_action_result(body.pending_id) is not None or action_started(body.pending_id):
        return
    if not folder_gate.card_confirmed(body.pending_id, approval, conversation_id):
        raise HTTPException(status_code=403, detail={"code": "desktop_confirmation_required", "message": "Approve this on your computer."})


def _prepare_ask_user_response(
    body: AskUserQuestionResponseRequest,
) -> dict:
    """Muat, validasi state, cek kepemilikan, lalu klaim -- semua di thread yang sama.

    Phase 284 M1 (AUD-001): validasi terjadi SEBELUM klaim, dan klaim tidak lagi menghapus baris (lihat
    `pending_tool_calls.claim_pending_tool_call`), sehingga kegagalan di mana pun tidak menghilangkan kartu pertanyaan.
    """
    import bot_policy as bot_policy_mod

    try:
        bot_policy_mod.assert_can_decide_approval("user", approval_id=body.pending_id, channel=run_context.current().channel)
    except bot_policy_mod.BotPolicyError as exc:
        raise HTTPException(status_code=exc.status_code, detail={"code": exc.code, "message": exc.message}) from None

    pending = load_pending_tool_call(body.pending_id)

    if pending is None:
        try:
            receipt = load_pending_receipt(body.pending_id)
        except PendingResumeCapabilityUnavailable:
            raise HTTPException(
                status_code=503,
                detail={"code": "pending_resume_generation_unavailable", "message": "Resuming is not available yet. Reload and try again."},
            ) from None
        if receipt is not None:
            return {"receipt": receipt}
        raise HTTPException(
            status_code=404,
            detail="This question was not found or is no longer valid.",
        )

    if pending.get("tool_name") != "ask_user_question":
        raise HTTPException(
            status_code=400,
            detail="This pending tool call is not an ask_user_question.",
        )

    side_chat_id = pending.get("side_chat_id")
    if side_chat_id and run_context.current().channel != "desktop":
        raise HTTPException(status_code=403, detail={"code": "not_available_remotely", "message": "Side chat is not available remotely."})

    try:
        resumable_state = validate_resumable_state(pending["state"])
    except ValueError:
        raise HTTPException(
            status_code=400,
            detail="This question is no longer valid. Please send your question again.",
        ) from None

    invalid_answer = validate_answers(body.pending_id, [answer.model_dump() for answer in body.answers])  # 14b.B2g: sebelum klaim, kartu tetap utuh
    if invalid_answer is not None:
        raise HTTPException(status_code=422, detail={"code": "invalid_answer", "message": invalid_answer})

    conversation_id = pending.get("conversation_id")
    if not conversation_id:
        raise HTTPException(status_code=404, detail="Conversation not found.")
    is_side_chat = bool(side_chat_id or resumable_state.get("side_chat_mode"))
    if is_side_chat and run_context.current().channel != "desktop":
        raise HTTPException(status_code=403, detail={"code": "not_available_remotely", "message": "Side chat is not available remotely."})
    if side_chat_id and side_chat.get_tab(conversation_id, side_chat_id) is None:
        raise HTTPException(status_code=404, detail={"code": "side_chat_not_found", "message": "Side chat not found."})
    conversation = get_or_create_conversation(conversation_id=conversation_id)
    # Check tree checkpoints again before quota/claim. Legacy states without tree metadata keep their old path.
    expected_tree = None
    if not is_side_chat and (resumable_state.get("tree_parent_id") is not None or resumable_state.get("tree_expected_leaf_id") is not None):
        from tree_mode import enabled as tree_mode_enabled
        try:
            matches = tree_mode_enabled() and pending_question_matches_path(
                resumable_state, conversation, get_active_path(conversation_id)
            )
        except Exception:
            raise HTTPException(status_code=503, detail={"code": "pending_question_unavailable", "message": "The branch could not be verified yet. Reload the conversation."}) from None
        if not matches:
            raise HTTPException(status_code=409, detail={"code": "pending_branch_changed", "message": "The conversation branch changed. Reload before answering."})
        expected_tree = {"conversation_id": conversation_id,
                         "tree_parent_id": resumable_state["tree_parent_id"],
                         "tree_expected_leaf_id": resumable_state["tree_expected_leaf_id"]}

    _require_desktop_confirmation(body, resumable_state.get("approval"), conversation_id)  # paket B: sebelum klaim, kartu tetap menunggu

    try:
        claimed = claim_pending_tool_call(
            body.pending_id, conversation_id=conversation_id,
            **({"side_chat_id": side_chat_id} if side_chat_id is not None else {}),
            **({"expected_tree": expected_tree} if expected_tree else {}),
        )
    except PendingBranchChanged:
        raise HTTPException(status_code=409, detail={"code": "pending_branch_changed", "message": "The question on this branch changed. Reload before answering."}) from None
    except ResumeInProgress:
        raise HTTPException(
            status_code=409,
            detail={"code": "resume_in_progress", "message": "Your answer is being processed. Please wait a moment."},
        ) from None
    except PendingResumeCapabilityUnavailable:
        raise HTTPException(
            status_code=503,
            detail={"code": "pending_resume_generation_unavailable", "message": "Resuming is not available yet. Reload and try again."},
        ) from None
    if claimed is None:
        raise HTTPException(
            status_code=404,
            detail="This question was not found or is no longer valid.",
        )

    if isinstance(claimed.get("receipt"), dict):
        return {"receipt": claimed["receipt"]}
    try:
        claimed_state = validate_resumable_state(claimed.get("state"))
    except ValueError:
        raise HTTPException(status_code=400, detail="This question is no longer valid. Please send your question again.") from None
    return {**claimed, "state": claimed_state}


async def _stream_auto_continue_loop(task: dict, protocol_version: int = 2):
    """Lanjutkan checkpoint ``auto_continue`` (``mode == 'resume_loop'``, K31b-1 = Opsi A).

    Tidak pernah menjalankan ulang tool berefek samping yang sudah selesai karena seluruh ``tool_result`` telah tersimpan
    di ``resume_state['contents']``. Selalu tunduk pada ``work_mode`` dan ``approval_policy`` asli percakapan.
    """
    import json
    from contextlib import aclosing
    from stream_runtime import aiter_in_thread
    from tree_mode import enabled as tree_mode_enabled
    import bot_policy as bot_policy_mod
    import work_mode as work_mode_mod

    conversation_id = task["conversation_id"]
    telemetry = ResponseTelemetry()
    status_settled = False
    error_type = "response_error" if protocol_version >= 2 else "error"
    checkpoint_sink: dict[str, Any] = {}
    policy_ctx_token = None
    run_ctx_token = None

    try:
        raw_state = json.loads(task.get("resume_state_json") or "{}")
        resumable_state = validate_auto_continue_state(raw_state)
        rollout_cohort = begin_rollout_request()
        if rollout_cohort == COHORT_LEGACY:
            protocol_version = 1
            error_type = "error"
        earlier_switches = [
            clean for entry in (resumable_state.get("model_switches") or [])
            if (clean := sanitize_model_switch(entry)) is not None
        ][:MAX_MODEL_SWITCHES]
        if earlier_switches:
            telemetry.model_switches = list(earlier_switches)

        conv_row = await asyncio.to_thread(db.row, "SELECT team_id, bot_id, work_mode FROM conversations WHERE id = ?", (conversation_id,))
        policy = None
        if conv_row and conv_row.get("bot_id") is not None:
            policy = await asyncio.to_thread(bot_policy_mod.resolve_for_conversation, conv_row, run_context.current().channel)
            policy_ctx_token = run_context.set_current(dataclasses.replace(
                run_context.current(),
                conversation_id=conversation_id,
                team_id=policy.team_id,
                bot_id=policy.bot_id,
                bot_policy=policy,
            ))

        # Selalu ikuti work_mode aktual percakapan (tidak pernah menaikkan hak izin).
        raw_tainted = resumable_state.get("tainted_by")
        tainted_by = raw_tainted.strip()[:80] if isinstance(raw_tainted, str) and raw_tainted.strip() else None
        actual_mode = await asyncio.to_thread(work_mode_mod.get, conversation_id)
        if not work_mode_mod.allowed_for_channel(actual_mode, run_context.current().channel):
            actual_mode = work_mode_mod.DEFAULT_MODE
        ctx_now = run_context.current()
        if tainted_by and ctx_now.task_id:
            run_context.mark_tainted(tainted_by)
        merged_outcome = ctx_now.outcome if ctx_now.task_id else (
            {**ctx_now.outcome, run_context.TAINT_KEY: tainted_by}
            if tainted_by and not ctx_now.outcome.get(run_context.TAINT_KEY)
            else ctx_now.outcome
        )
        run_ctx_token = run_context.set_current(dataclasses.replace(
            ctx_now,
            conversation_id=conversation_id,
            work_mode=actual_mode,
            outcome=merged_outcome,
        ))

        begin_provider_call_count()
        begin_usage_context("chat", conversation_id)
        telemetry.record_route_values(
            route="auto_continue_resume",
            model=resumable_state.get("model"),
            task_kind="TEXT",
        )
        telemetry.record_rollout(rollout_cohort, protocol_version)
        telemetry.record_prompt(
            resumable_state.get("system_instruction"),
            resumable_state.get("contents", []),
        )

        await asyncio.to_thread(set_ai_status, conversation_id, STATUS_GENERATING, unread=False)
        yield _sse({"type": "status", "stage": "generating", "conversation_id": conversation_id})

        v2 = protocol_version >= 2
        stages = ["generating"]
        finalizer = ResponseFinalizer(
            stage_log=stages,
            protocol_version=protocol_version,
            telemetry=telemetry,
            grounding_prefix=_grounding_texts(resumable_state.get("contents")),
            web_search_tool_names=WEB_SEARCH_TOOL_NAMES,
            dedupe=_dedupe_by_key,
        )
        earlier_partial = resumable_state.get("partial_text")
        if isinstance(earlier_partial, str) and earlier_partial.strip():
            finalizer.text_base = len(earlier_partial.strip()) + 2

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
        agentic_tools = plan_mode.filter_tools(agentic_tools, conversation_id)
        if plan_mode.is_active(conversation_id):
            agentic_tools.append(tools_plan.PLAN_TOOL)
        if policy is not None:
            agentic_tools = bot_policy_mod.filter_tool_objects(agentic_tools, policy)
        plan_summary = resumable_state.get("plan_summary")
        if artifact_tools_enabled() and isinstance(plan_summary, dict):
            render_tool = render_tool_for(plan_summary.get("artifact_hint") or ())
            if render_tool is not None:
                agentic_tools.append(render_tool)

        saved_gate = resumable_state.get("quality_gate") or {}
        resume_gate = GateDecision(
            str(saved_gate.get("level") or "direct"), tuple(saved_gate.get("reasons") or ())
        )
        response_outline = (
            validate_outline(resumable_state.get("response_outline"))
            if outline_enabled() and rollout_cohort != COHORT_LEGACY else None
        )

        retry_pending = False
        async with aclosing(aiter_in_thread(lambda: gated_agentic_stream(
            start=lambda: continue_agentic_loop(
                resumable_state=resumable_state,
                tool_dispatcher=_make_agentic_dispatcher(risk=str(saved_gate.get("risk") or "low")),
                tools=agentic_tools,
                telemetry=telemetry,
                transient_retries=1,
                patient_window_seconds=PATIENT_RETRY_WINDOW_SECONDS,
                checkpoint_sink=checkpoint_sink,
            ),
            repair=None,
            gate=resume_gate,
            task_class=str(saved_gate.get("task_class") or ""),
            risk=str(saved_gate.get("risk") or "low"),
            calculation=bool(saved_gate.get("calculation")),
            plan=SimpleNamespace(**plan_summary) if isinstance(plan_summary, dict) else None,
            currentness=str(saved_gate.get("currentness") or ""),
            web_expected=bool(saved_gate.get("web_expected")),
            file_info=saved_gate.get("file_info"),
        ))) as agentic_items:
            async for item in agentic_items:
                if isinstance(item, tuple) and item[0] == "__retry_wait__":
                    retry_pending = True
                    yield _sse({"type": "status", "stage": "retrying", "attempt": item[2]})
                    await asyncio.sleep(item[1])
                    continue
                if retry_pending:
                    retry_pending = False
                    yield _sse({"type": "status", "stage": "generating"})
                if isinstance(item, tuple) and item[0] == "__gate__":
                    telemetry.record_quality_gate(item[1])
                    continue
                if isinstance(item, tuple) and item[0] == "__paused__":
                    _, paused_tool_name, paused_args, new_resumable_state = item
                    for tree_key in ("tree_parent_id", "tree_expected_leaf_id", "tainted_by"):
                        if resumable_state.get(tree_key) is not None and tree_key not in new_resumable_state:
                            new_resumable_state[tree_key] = resumable_state[tree_key]
                    new_resumable_state["work_mode"] = actual_mode
                    if saved_gate:
                        new_resumable_state["quality_gate"] = saved_gate
                    if resumable_state.get("plan_summary"):
                        new_resumable_state["plan_summary"] = resumable_state["plan_summary"]
                    if response_outline is not None:
                        new_resumable_state["response_outline"] = response_outline
                    earlier_activity = [
                        entry for entry in (resumable_state.get("tool_activity") or [])
                        if isinstance(entry, dict) and entry.get("status") not in ("running", "waiting_approval")
                    ]
                    if earlier_activity or finalizer.activity.items:
                        new_resumable_state["tool_activity"] = (earlier_activity + list(finalizer.activity.items))[:100]
                    combined_partial = "\n\n".join(
                        p for p in ((earlier_partial or "").strip(), finalizer.accumulated.strip()) if p
                    )
                    if combined_partial:
                        new_resumable_state["partial_text"] = combined_partial[:20000]
                    carried_artifacts = [
                        entry for entry in (resumable_state.get("earlier_artifacts") or []) if isinstance(entry, dict)
                    ] + finalizer.serialized_artifacts()
                    if carried_artifacts:
                        new_resumable_state["earlier_artifacts"] = carried_artifacts[:50]
                    carried_switches = (earlier_switches + list(finalizer.model_switches))[:MAX_MODEL_SWITCHES]
                    if carried_switches:
                        new_resumable_state["model_switches"] = carried_switches
                    for segment_event in finalizer.iter_end_text():
                        yield _sse(segment_event)
                    if v2:
                        for segment_event in finalizer.streamer.finish():
                            yield _sse(segment_event)
                    for event in finalizer.close_diagram():
                        yield _sse(event)
                    new_pending_id = await asyncio.to_thread(
                        save_pending_tool_call,
                        conversation_id=conversation_id,
                        tool_name=paused_tool_name,
                        state=new_resumable_state,
                        questions=paused_args.get("questions"),
                    )
                    telemetry.mark_paused()
                    await asyncio.to_thread(set_ai_status, conversation_id, STATUS_AWAITING_INPUT)
                    await asyncio.to_thread(goals.mark_waiting, conversation_id)
                    status_settled = True
                    yield _sse({
                        "type": "ask_user_question",
                        "pending_id": new_pending_id,
                        "conversation_id": conversation_id,
                        "questions": paused_args.get("questions", []),
                    })
                    return

                for event in finalizer.iter_accept_item(item):
                    yield _sse(event)
                if isinstance(item, tuple) and item[0] == "__tool_call__" and item[1] in WEB_SEARCH_TOOL_NAMES:
                    stages.append("tool_web_search")
                if isinstance(item, tuple) and item[0] == "__tool_result__" and isinstance(item[2], dict) and item[2].get("auto_source") and "auto_run" not in stages:
                    stages.append("auto_run")
                if finalizer.halted:
                    telemetry.mark_application_stop()
                    break

        for event in finalizer.iter_end_text():
            yield _sse(event)
        for event in finalizer.iter_empty_notice():
            yield _sse(event)
        final_events, finalized = finalizer.finalize()
        earlier_models = deserialize_earlier_artifacts(resumable_state.get("earlier_artifacts"))
        clean_message = finalized.content
        artifacts_list = [*earlier_models, *list(finalized.artifacts or [])] if earlier_models else finalized.artifacts
        persist_segments = merge_earlier_segments(earlier_models, finalized.segments) if (v2 and earlier_models) else finalized.segments
        for event in final_events:
            yield _sse(event)
        if isinstance(earlier_partial, str) and earlier_partial.strip():
            clean_message = "\n\n".join(part for part in (earlier_partial.strip(), clean_message) if part)
            if v2:
                persist_segments = validate_persistable([{"id": "s0", "type": "markdown", "status": "complete", "warnings": [], "text": earlier_partial.strip()}]) + list(persist_segments or [])
        earlier_activity = [item for item in (resumable_state.get("tool_activity") or []) if isinstance(item, dict) and item.get("status") not in ("running", "waiting_approval")]
        finalizer.activity.items[:0] = earlier_activity
        usage_summary = telemetry.message_usage()
        actual_model = usage_summary.get("actual_model") or resumable_state.get("model")
        turn_duration = _turn_duration_ms(telemetry)
        assistant_message = await persist_response(
            insert_message,
            conversation_id=conversation_id,
            role="assistant",
            content=clean_message,
            model=actual_model,
            route="auto_continue_resume",
            stages=stages + ["saving"],
            artifacts=[item.model_dump() for item in artifacts_list] if artifacts_list else None,
            web_sources=finalized.web_sources,
            images=finalized.images,
            segments=persist_segments,
            response_protocol_version=2 if v2 else None,
            parent_id=resumable_state.get("tree_parent_id") if tree_mode_enabled() else None,
            usage={**usage_summary, "final_status": "done"},
            tool_activity=finalizer.activity.items or None,
            reasoning=finalizer.reasoning or None,
            reasoning_duration_ms=finalizer.reasoning_duration_ms,
            reasoning_text_offset=finalizer.reasoning_offset,
        )
        if tree_mode_enabled():
            await asyncio.to_thread(
                advance_active_leaf,
                conversation_id,
                task.get("expected_leaf_id") or resumable_state.get("tree_expected_leaf_id"),
                assistant_message["id"],
            )
        await asyncio.to_thread(touch_conversation, conversation_id)
        await asyncio.to_thread(set_ai_status, conversation_id, STATUS_IDLE, unread=True)
        status_settled = True
        yield _sse(terminal_frame(protocol_version, {
            "segments": persist_segments,
            "artifacts": [item.model_dump(mode="json") for item in artifacts_list] if v2 and artifacts_list else None,
            "conversation_id": conversation_id,
            "message_id": assistant_message["id"],
            "created_at": assistant_message.get("created_at"),
            "model": actual_model,
            "route": "auto_continue_resume",
            "sources": None,
            "web_sources": finalized.web_sources,
            "images": finalized.images,
            "message": clean_message,
            "file_uris": [],
            "save_failed": False,
            **({"duration_ms": turn_duration} if turn_duration is not None else {}),
        }, include_v1_protocol_fields=True))
        telemetry.mark_final(clean_message)

    except asyncio.CancelledError:
        telemetry.mark_cancelled()
        raise
    except Exception as exc:
        telemetry.mark_error(exc)
        diag = upstream_diagnostic(exc)
        logger.error("AUTO-CONTINUE RESUME ERROR: %s%s", type(exc).__name__, f" ({diag})" if diag else "")
        _log_exception_frames()
        ac_frame = None
        if "resumable_state" in locals():
            ac_frame = await asyncio.to_thread(
                _maybe_schedule_auto_continue,
                conversation={"id": conversation_id},
                incognito=False,
                side_chat_mode=False,
                checkpoint_sink=checkpoint_sink,
                user_message_id=task.get("user_message_id"),
                expected_leaf_id=task.get("expected_leaf_id"),
                attempt=int(task.get("attempt") or 1),
                finalizer=locals().get("finalizer"),
                response_outline=locals().get("response_outline"),
                calc_tool_mode=bool(resumable_state.get("calc_tool_mode")),
                tree_parent_id=resumable_state.get("tree_parent_id"),
                tree_expected_leaf_id=task.get("expected_leaf_id") or resumable_state.get("tree_expected_leaf_id"),
                earlier_partial=resumable_state.get("partial_text"),
                earlier_activity=resumable_state.get("tool_activity"),
                earlier_artifacts=resumable_state.get("earlier_artifacts"),
                earlier_switches=locals().get("earlier_switches"),
                current_task_id=task.get("id"),
            )
        if "finalizer" in locals():
            for event in finalizer.close_diagram():
                yield _sse(event)
        if ac_frame is not None:
            yield _sse(ac_frame)
        yield _sse({
            "type": error_type,
            "message": with_reason("Sorry, auto-continue failed while resuming your message.", exc),
            "code": await asyncio.to_thread(error_frame_code, exc),
        })
    finally:
        if run_ctx_token is not None:
            run_context._current.reset(run_ctx_token)
        if policy_ctx_token is not None:
            run_context._current.reset(policy_ctx_token)
        if "finalizer" in locals():
            finalizer.close_diagram()
        if not status_settled:
            _schedule_stream_idle(conversation_id)
        telemetry.emit()
