"""Alur chat SSE (kontrak FE-2): persiapan request, generator `_stream_chat_response`, dan penutup status (Phase 266)."""

import asyncio
import bot_kickoff
import steer_inbox
from stream_runtime import run_in_executor_with_context
import calc_model
import coding_rules
import response_profile
import terse_style
import style_stats
import calc_tool
import dataclasses
import explain_notes
import functools
import file_uri_tokens
import compaction
import goal as goals
import learning
import image_edit
import memory_extract as _memory_extract
import side_chat
import side_proposals
import work_mode
import json
import logging
from account_memory import AccountMemory, drop_answer_length, enabled as account_memory_enabled, preferences_block_for
from app_logging import _log_exception_frames
import provider_router
from store import audit, auto_continue as auto_continue_store, db
from gemini_client import client
from chat_file_memory import (
    OPEN_FILE_TOOL,
    format_stored_files_block,
    list_conversation_files,
    schedule_digest,
)
from chat_files import link_files_to_message, store_chat_files
from chat_pipeline.files import (
    cleanup_temp_file,
    parse_history,
    prepare_file_contexts,
    resolve_file_reference,
)
from chat_pipeline.helpers import (
    WEB_SEARCH_TOOL_NAMES,
    _dedupe_by_key,
    _make_agentic_dispatcher,
    _maybe_generate_title,
    wait_briefly,
)
from chat_pipeline.finalize import ResponseFinalizer, persist_response, terminal_frame
from chat_pipeline.sse import _sse
from chat_pipeline.turn.state import TurnDeps, TurnState
from web_search import web_search_configured
from context_manager import FETCH_TURNS, build_context
from conversation_status import STATUS_AWAITING_INPUT, STATUS_GENERATING, STATUS_IDLE, set_ai_status
from conversation_summary import generate_summary_text, schedule_summary_refresh
from conversations import (
    advance_active_leaf,
    get_active_path,
    get_owned_message,
    get_or_create_conversation,
    get_path_to_message,
    get_recent_messages,
    insert_message,
    save_conversation_summary,
    set_model_override,
    touch_conversation,
    unarchive_conversation,
)
from api_errors import detail_message
from providers.errors import error_frame_code, upstream_diagnostic, with_reason
from tree_mode import enabled as tree_mode_enabled
from fastapi import HTTPException, UploadFile
from file_extraction import build_roster, prepare_file_turn, ready_attempts, wait_until_readable
from gemini_client import (
    PATIENT_RETRY_WINDOW_SECONDS,
    ImageGenerationError,
    generate_agentic_stream,
    generate_image,
)
from resume_guard import validate_auto_continue_state
from pending_tool_calls import save_pending_tool_call
from prompt_builder import build_prompt, build_repair_block, parse_repair_hint
from response_outline import enabled as outline_enabled, validate_outline
from quality_gate import GateDecision, gated_agentic_stream
from response_habit import prefers_brief_for_user
from response_segments import negotiate_protocol
from request_context import begin_provider_call_count, begin_usage_context
from artifact_tools import enabled as artifact_tools_enabled, tool_for as render_tool_for
from prompt_modules import render_tool_kinds
from capability_repair import (
    enabled as capability_repair_enabled,
    repair as run_capability_repair,
    report as capability_repair_report,
    timeout_seconds as capability_repair_timeout,
)
from response_telemetry import MAX_MODEL_SWITCHES, ResponseTelemetry
from rollout import COHORT_LEGACY, begin_request as begin_rollout_request
from router import classify_message
from chat_pipeline import auto_compact, engine_turn
from store import engine_sessions
from schemas import FileContext, ImageArtifact
from secret_redaction import redact_secrets
from storage_utils import upload_ai_generated_image
from tools_ask_user_question import ASK_USER_QUESTION_TOOL
from tools_side_chat import SEND_TO_MAIN_TOOL
import capabilities
import execution_discipline
import plan_mode
import run_context
import tools_plan
import learning_turn
import memory_extract
from tools_calculator import CALCULATOR_TOOL
from tools_reminders import PERSONAL_REMINDERS_TOOL
from tools_web_search import WEB_SEARCH_TOOL
from typing import Any, Optional
from upload_limits import MAX_FILES_PER_MESSAGE, validate_uploads
from web_search import trim_sources_for_ui

logger = logging.getLogger(__name__)
TITLE_WAIT_SECONDS = 6.0  # batas tunggu judul otomatis setelah jawaban selesai (D12)


def _message_usage(telemetry: ResponseTelemetry, requested_model: Optional[str]) -> dict:
    """Pemakaian giliran yang disimpan bersama pesan asisten (14b.B3g). Tidak pernah melempar: gagal = tanpa pemakaian."""
    try:
        usage = telemetry.message_usage()
        actual = usage.get("actual_model") or requested_model
        usage["actual_model"] = actual
        usage["cost_usd"] = provider_router.cost_usd(actual, usage.get("input_tokens"), usage.get("output_tokens"))
        usage["final_status"] = "done"
        return usage
    except Exception:  # noqa: BLE001 - pemakaian hanya tambahan; jawaban tetap disimpan
        return {"final_status": "done", "actual_model": requested_model}


def _save_partial(conversation: dict, finalizer: Any, route: Any, telemetry: ResponseTelemetry, *, status: str, error_code: Optional[str],
                  parent_id: Optional[str], expected_leaf: Optional[str]) -> Optional[dict]:
    """Simpan teks parsial dan aktivitas tool saat giliran berhenti di tengah (Stop, timeout, galat; 14b.B4e). Tidak pernah melempar."""
    try:
        text = finalizer.accumulated.strip()
        finalizer.activity.finish_open("error" if status == "failed" else "cancelled")
        finalizer.close_reasoning()
        finalizer.activity.clamp_offsets(finalizer.text_base + len(text))
        if not text and not finalizer.activity.items:
            return None
        usage = {**_message_usage(telemetry, getattr(route, "model", None)), "final_status": status}
        actual_model = usage.pop("actual_model", None) or getattr(route, "model", None)
        if error_code:
            usage["error_code"] = error_code[:60]
        tree = tree_mode_enabled()
        message = insert_message(
            conversation_id=conversation["id"], role="assistant", content=text, model=actual_model, route=getattr(route, "intent", None),
            parent_id=parent_id if tree else None, usage=usage, tool_activity=finalizer.activity.items or None,
            reasoning=finalizer.reasoning or None, reasoning_duration_ms=finalizer.reasoning_duration_ms, reasoning_text_offset=finalizer.reasoning_offset,
        )
        if tree:
            advance_active_leaf(conversation["id"], expected_leaf, message["id"])
        touch_conversation(conversation["id"])
        current = run_context.current()
        if current.cancel_event is not None:
            current.outcome["partial_message_id"] = message["id"]
        return message
    except Exception as exc:  # noqa: BLE001 - jawaban parsial hanya tambahan
        logger.warning("jawaban parsial tidak tersimpan: %s", type(exc).__name__)
        return None


def _current_leaf_id(conversation_id: str) -> Optional[str]:
    """Leaf aktif percakapan (``active_leaf_id`` bila tree_mode aktif, selain itu id pesan terakhir)."""
    row = db.row("SELECT active_leaf_id FROM conversations WHERE id = ?", (conversation_id,))
    if row is None:
        return None
    if tree_mode_enabled() and row.get("active_leaf_id"):
        return str(row["active_leaf_id"])
    last = db.row(
        "SELECT id FROM messages WHERE conversation_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1",
        (conversation_id,),
    )
    return str(last["id"]) if last and last.get("id") else None


def _maybe_schedule_auto_continue(
    *,
    conversation: dict,
    incognito: bool,
    side_chat_mode: bool,
    checkpoint_sink: dict[str, Any],
    user_message_id: Optional[str],
    expected_leaf_id: Optional[str],
    attempt: int,
    finalizer: Any = None,
    route: Any = None,
    response_outline: Any = None,
    calc_tool_mode: bool = False,
    file_info: Any = None,
    tree_parent_id: Optional[str] = None,
    tree_expected_leaf_id: Optional[str] = None,
    prompt: Any = None,
    earlier_partial: Optional[str] = None,
    earlier_activity: Optional[list] = None,
    earlier_artifacts: Optional[list] = None,
    earlier_switches: Optional[list] = None,
    current_task_id: Optional[str] = None,
) -> Optional[dict[str, Any]]:
    """Jadwalkan auto-continue bila seluruh syarat ADR §31b.6 terpenuhi. Mengembalikan frame SSE atau ``None``."""
    from datetime import datetime, timedelta, timezone
    from store import app_settings

    try:
        conversation_id = conversation.get("id") if isinstance(conversation, dict) else None
        if incognito or side_chat_mode or not conversation_id:
            return None
        if not app_settings.auto_continue_on_quota_enabled():
            return None
        if attempt >= auto_continue_store.MAX_AUTO_CONTINUE_ATTEMPTS:
            return None
        if not checkpoint_sink.get("all_quota") or checkpoint_sink.get("delivered"):
            return None
        raw_wait = checkpoint_sink.get("raw_wait_seconds")
        if (
            raw_wait is None
            or isinstance(raw_wait, bool)
            or not isinstance(raw_wait, (int, float))
            or raw_wait <= 0
            or raw_wait > auto_continue_store.MAX_WAIT_SECONDS
        ):
            return None
        eff_user_msg_id = user_message_id
        eff_expected_leaf = expected_leaf_id or _current_leaf_id(conversation_id) or eff_user_msg_id
        if not eff_user_msg_id or not eff_expected_leaf:
            return None

        raw_resume_state = checkpoint_sink.get("resume_state")
        raw_tainted = run_context.turn_taint()
        if not raw_tainted and isinstance(raw_resume_state, dict):
            raw_tainted = raw_resume_state.get("tainted_by")
        tainted_by = raw_tainted.strip()[:80] if isinstance(raw_tainted, str) and raw_tainted.strip() else None
        if isinstance(raw_resume_state, dict):
            mode = "resume_loop"
            state = dict(raw_resume_state)
            state["tool_name"] = "auto_continue"
            state["work_mode"] = run_context.current().work_mode or work_mode.get(conversation_id)
            if tainted_by:
                state["tainted_by"] = tainted_by
            combined_partial = ""
            if isinstance(earlier_partial, str) and earlier_partial.strip():
                combined_partial = earlier_partial.strip()
            if finalizer is not None and finalizer.accumulated.strip():
                combined_partial = "\n\n".join(p for p in (combined_partial, finalizer.accumulated.strip()) if p)
            if combined_partial:
                state["partial_text"] = combined_partial[:20000]
            activity_items: list[dict[str, Any]] = []
            if earlier_activity:
                activity_items.extend(it for it in earlier_activity if isinstance(it, dict))
            if finalizer is not None:
                activity_items.extend(it for it in finalizer.activity.items if isinstance(it, dict))
            if activity_items:
                state["tool_activity"] = activity_items[:100]
            if route is not None:
                state["quality_gate"] = {
                    "level": route.gate_level,
                    "reasons": list(route.gate_reasons),
                    "task_class": route.task_class,
                    "risk": route.task_risk,
                    "calculation": route.needs_calculation,
                    "currentness": route.currentness,
                    "web_expected": web_search_configured(),
                    "file_info": file_info,
                }
            state["calc_tool_mode"] = bool(calc_tool_mode)
            if response_outline is not None:
                state["response_outline"] = response_outline
            response_plan = getattr(prompt, "response_plan", None) if prompt is not None else None
            if response_plan is not None:
                state["plan_summary"] = {
                    "response_intent": response_plan.response_intent,
                    "visual_aid": response_plan.visual_aid,
                    "code_example": response_plan.code_example,
                    "artifact_hint": tuple(response_plan.artifact_hint),
                    "length_profile": response_plan.length_profile,
                    "clarify_policy": "never",
                    "explicit_limits": dict(response_plan.explicit_limits) if isinstance(getattr(response_plan, "explicit_limits", None), dict) else None,
                    "completion_checks": list(getattr(response_plan, "completion_checks", ()) or ()),
                }
            if tree_parent_id:
                state["tree_parent_id"] = tree_parent_id
            if tree_expected_leaf_id:
                state["tree_expected_leaf_id"] = tree_expected_leaf_id
            artifacts = list(earlier_artifacts or [])
            if finalizer is not None:
                artifacts.extend(finalizer.serialized_artifacts())
            if artifacts:
                state["earlier_artifacts"] = artifacts[:50]
            switches = list(earlier_switches or [])
            if finalizer is not None and finalizer.model_switches:
                switches.extend(finalizer.model_switches)
            if switches:
                state["model_switches"] = switches[:MAX_MODEL_SWITCHES]
            state.pop("approval", None)
            resume_state = validate_auto_continue_state(state)
        else:
            mode = "retry_turn"
            resume_state = {"tainted_by": tainted_by} if tainted_by else None

        now_utc = datetime.now(timezone.utc)
        resume_at = now_utc + timedelta(seconds=float(raw_wait))
        if current_task_id:
            auto_continue_store.mark_failed(current_task_id, error_code="quota_retry", now=now_utc)
        scheduled = auto_continue_store.schedule_task(
            conversation_id=conversation_id,
            user_message_id=eff_user_msg_id,
            expected_leaf_id=eff_expected_leaf,
            mode=mode,
            provider_id=str(checkpoint_sink.get("provider_id") or "unknown"),
            model_id=str(checkpoint_sink.get("model_id") or getattr(route, "model", None) or "unknown"),
            resume_at=resume_at,
            attempt=attempt + 1,
            resume_state=resume_state,
            now=now_utc,
        )
        if scheduled is None:
            return None
        return {
            "type": "auto_continue_scheduled",
            "task_id": scheduled["id"],
            "conversation_id": conversation_id,
            "resume_at": auto_continue_store.sse_iso(scheduled["resume_at"]),
            "wait_seconds": int(max(1, round(float(raw_wait)))),
            "provider_id": scheduled["provider_id"],
            "model_id": scheduled["model_id"],
            "reason": "quota",
        }
    except Exception as exc:  # noqa: BLE001 - gagal menjadwalkan tidak boleh menyembunyikan galat utama
        logger.warning("penjadwalan auto-continue dilewati: %s", type(exc).__name__)
        return None


def _partial_ready(scope: dict, incognito: bool) -> bool:
    """True bila giliran berhenti sebelum jawaban disimpan dan ada yang layak disimpan (teks atau aktivitas tool)."""
    return (
        not incognito
        and scope.get("finalizer") is not None
        and scope.get("route") is not None
        and scope.get("assistant_message_id") is None
        and not scope.get("side_chat_mode")
    )


def _schedule_stream_idle(conversation_id: Optional[str]) -> None:
    """Jadwalkan status akhir tanpa menunggu I/O ketika generator sedang ditutup."""
    from functools import partial

    try:
        loop = asyncio.get_running_loop()
    except RuntimeError:
        set_ai_status(conversation_id, STATUS_IDLE)
    else:
        run_in_executor_with_context(loop, set_ai_status, conversation_id, STATUS_IDLE)



def _git_context_line(conversation_id: str) -> str:
    """Baris ``Git: owner/repo @ cabang`` dari folder kerja percakapan (3.5); '' bila tidak ada. Tidak pernah menggagalkan chat."""
    try:
        import worktrees
        from store import chat_data

        folder = chat_data.get_work_folder(conversation_id)
        return worktrees.info_line(worktrees.git_info(folder)) if folder else ""
    except Exception:  # noqa: BLE001 - info git hanya membantu
        return ""

def _work_folder_line(conversation_id: str) -> str:
    """Folder kerja percakapan untuk model agar jalur relatif ("a.txt") tidak ditebak; '' bila tidak ada."""
    try:
        from store import chat_data

        folder = chat_data.get_work_folder(conversation_id)
        return f"Folder kerja percakapan ini: {folder}. Nama berkas tanpa jalur (mis. a.txt) dicari di folder ini, bukan di Downloads atau Home." if folder else ""
    except Exception:  # noqa: BLE001 - info ini hanya membantu
        return ""

async def _stream_chat_response(
    message: str,
    conversation: dict,
    user_name: Optional[str],
    file_refs: list,
    file_context,
    temporary_file_paths: list,
    incognito: bool = False,
    client_history: Optional[list] = None,
    upload_candidates: Optional[list] = None,
    protocol_version: int = 1,
    repair_block: Optional[str] = None,
    tree_parent_id: Optional[str] = None,
    tree_expected_leaf_id: Optional[str] = None,
    tree_context_leaf_id: Optional[str] = None,
    tree_context_explicit: bool = False,
    tree_operation: str = "none",
    skip_user_persist: bool = False,
    side_chat_mode: bool = False,
    side_chat_id: Optional[str] = None,
    active_bot_policy: Any = None,
    auto_continue_attempt: int = 0,
    auto_continue_user_message_id: Optional[str] = None,
    auto_continue_task_id: Optional[str] = None,
):
    """
    side_chat_mode=True (Fase 34.1 KS-1): memakai konteks induk sampai anchor + riwayat tab side chat, mewarisi mode & folder kerja
    induk, dengan tool penuh percakapan. Pesan side chat ditulis hanya oleh server ke ``side_chats.messages`` (0 baris baru di ``messages``),
    kecuali bila ``incognito=True`` diminta eksplisit.
    incognito=True: TIDAK ADA baca/tulis ke tabel conversations/messages/side_chats.
    """

    st = TurnState(
        message=message,
        conversation=conversation,
        user_name=user_name,
        file_refs=file_refs,
        file_context=file_context,
        temporary_file_paths=temporary_file_paths,
        incognito=incognito,
        client_history=client_history,
        upload_candidates=upload_candidates,
        protocol_version=protocol_version,
        repair_block=repair_block,
        tree_parent_id=tree_parent_id,
        tree_expected_leaf_id=tree_expected_leaf_id,
        tree_context_leaf_id=tree_context_leaf_id,
        tree_context_explicit=tree_context_explicit,
        tree_operation=tree_operation,
        skip_user_persist=skip_user_persist,
        side_chat_mode=side_chat_mode,
        side_chat_id=side_chat_id,
        active_bot_policy=active_bot_policy,
        auto_continue_attempt=auto_continue_attempt,
        auto_continue_user_message_id=auto_continue_user_message_id,
        auto_continue_task_id=auto_continue_task_id,
    )
    deps = TurnDeps(
        PATIENT_RETRY_WINDOW_SECONDS=PATIENT_RETRY_WINDOW_SECONDS,
        TITLE_WAIT_SECONDS=TITLE_WAIT_SECONDS,
        _maybe_generate_title=_maybe_generate_title,
        _message_usage=_message_usage,
        _make_agentic_dispatcher=_make_agentic_dispatcher,
        begin_rollout_request=begin_rollout_request,
        capabilities=capabilities,
        classify_message=classify_message,
        engine_turn=engine_turn,
        explain_notes=explain_notes,
        gated_agentic_stream=gated_agentic_stream,
        generate_agentic_stream=generate_agentic_stream,
        generate_summary_text=generate_summary_text,
        learning_turn=learning_turn,
        preferences_block_for=preferences_block_for,
        save_pending_tool_call=save_pending_tool_call,
        schedule_summary_refresh=schedule_summary_refresh,
        set_ai_status=set_ai_status,
        tree_mode_enabled=tree_mode_enabled,
        web_search_configured=web_search_configured,
        generate_image=generate_image,
        upload_ai_generated_image=upload_ai_generated_image,
        schedule_digest=schedule_digest,
        prepare_file_turn=prepare_file_turn,
    )

    st.rollout_cohort = deps.begin_rollout_request()
    from contextlib import aclosing
    from stream_runtime import aiter_in_thread

    # Phase 284 M2: hitung semua panggilan provider giliran ini (observasi; masuk telemetry `provider_calls`).
    begin_provider_call_count()
    st.effective_conv_id = None if st.incognito else st.conversation["id"]
    st.initial_team_id = (
        st.active_bot_policy.team_id if st.active_bot_policy is not None
        else (None if st.incognito else (st.conversation.get("team_id") or run_context.current().team_id))
    )
    initial_bot_id = (
        st.active_bot_policy.bot_id if st.active_bot_policy is not None
        else (None if st.incognito else (st.conversation.get("bot_id") or run_context.current().bot_id))
    )
    begin_usage_context("chat", st.effective_conv_id, team_id=st.initial_team_id, bot_id=initial_bot_id)  # 14c-3, 35.4
    st.telemetry = ResponseTelemetry()
    st.telemetry.record_tree(mode=deps.tree_mode_enabled(), operation=st.tree_operation, path_len=0)
    st.telemetry.record_files(len(st.file_refs))
    # Kohort rollout per permintaan (Phase 12): kohort legacy memakai perilaku lama dan protokol v1.
    if st.rollout_cohort == COHORT_LEGACY:
        st.protocol_version = 1
    st.telemetry.record_rollout(st.rollout_cohort, st.protocol_version)
    st.error_type = "response_error" if st.protocol_version >= 2 else "error"
    # Lampu status sidebar: side chat maupun incognito tidak menyentuh status percakapan induk.
    st.status_conversation_id = None if (st.incognito or st.side_chat_mode) else st.conversation["id"]
    st.status_settled = False
    st.checkpoint_sink: dict[str, Any] = {}
    st.user_message = None

    try:
        await asyncio.to_thread(deps.set_ai_status, st.status_conversation_id, STATUS_GENERATING, unread=False)
        import bot_memory
        import bot_policy as bot_policy_mod

        st.policy = st.active_bot_policy
        st.policy_ctx_token = None
        if st.policy is None and not st.incognito and st.conversation.get("bot_id") is not None:
            try:
                st.policy = await asyncio.to_thread(bot_policy_mod.resolve_for_conversation, st.conversation, run_context.current().channel)
            except bot_policy_mod.BotPolicyError as exc:
                raise HTTPException(status_code=exc.status_code, detail={"code": exc.code, "message": exc.message}) from None
        if st.policy is not None:
            from request_context import set_usage_scope

            set_usage_scope(st.policy.team_id, st.policy.bot_id)
            cur_ctx = run_context.current()
            st.policy_ctx_token = run_context.set_current(dataclasses.replace(
                cur_ctx,
                conversation_id=st.effective_conv_id or cur_ctx.conversation_id,
                side_chat_id=st.side_chat_id,
                is_side_chat=st.side_chat_mode,
                team_id=st.policy.team_id,
                bot_id=st.policy.bot_id,
                bot_policy=st.policy,
            ))
        elif st.initial_team_id is not None:
            cur_ctx = run_context.current()
            if cur_ctx.team_id != st.initial_team_id:
                st.policy_ctx_token = run_context.set_current(dataclasses.replace(
                    cur_ctx,
                    conversation_id=st.effective_conv_id or cur_ctx.conversation_id,
                    team_id=st.initial_team_id,
                ))
        # id percakapan sejak frame pertama: klien perlu tahu id percakapan BARU sebelum stream selesai
        # (stream yang ditinggalkan pengguna harus bisa dipasang kembali). Incognito tidak punya id.
        yield _sse(
            {
                "type": "status",
                "stage": "routing",
                **({"conversation_id": st.effective_conv_id} if st.effective_conv_id else {}),
                **({"side_chat_id": st.side_chat_id} if st.side_chat_id else {}),
            }
        )
        # Kebiasaan ringkas terpelajar (Phase 145); incognito tidak membaca riwayat apa pun.
        # 31c.4: ``policy.style`` sudah memuat Bot > Team > "Answer length"; permintaan di pesan ini menang.
        account_length = None if st.incognito else await asyncio.to_thread(response_profile.account_length)
        st.style_setting = st.policy.style if st.policy is not None else response_profile.resolve_answer_style(account_length=account_length)
        answer_style = response_profile.resolve_answer_style(st.message, bot_style=st.style_setting)
        if answer_style == "short":
            prefers_brief = True
        elif answer_style == "detailed" or account_length or st.incognito:
            prefers_brief = False
        else:
            prefers_brief = await asyncio.to_thread(prefers_brief_for_user)
        st.route = deps.classify_message(
            message=st.message,
            has_file=bool(st.file_refs),
            file_count=len(st.file_refs),
            prefers_brief=prefers_brief,
        )
        st.edit_sources: list = []
        # 37.2: percakapan bermesin tidak pernah jatuh ke loop Works; incognito dan side chat tetap loop Works.
        st.engine_id = None if (st.incognito or st.side_chat_mode) else st.conversation.get("engine_id")
        if st.engine_id:
            deps.engine_turn.check_turn(has_files=bool(st.file_refs or st.upload_candidates))
            st.route = deps.engine_turn.route_for(st.route, st.engine_id, st.conversation.get("engine_model"))
        if st.route.task_kind in ("TEXT", "IMAGE_GEN") and not st.side_chat_mode and not st.engine_id:
            # 15.2-f: permintaan mengubah gambar (lampiran atau gambar buatan sebelumnya) masuk jalur IMAGE_GEN sebagai edit.
            st.edit_sources = await asyncio.to_thread(image_edit.resolve_sources, st.message, st.upload_candidates, st.conversation["id"])
            if st.edit_sources and st.route.task_kind != "IMAGE_GEN":
                st.route = dataclasses.replace(st.route, task_kind="IMAGE_GEN")
        if st.route.task_kind == "TTS":  # kata kunci TTS ("bacakan") tidak punya jalur sendiri: giliran ini teks biasa, jadi /model dan peran tetap berlaku (21.7-8, AB-03-17)
            st.route = dataclasses.replace(st.route, task_kind="TEXT")
        st.primary_role_model = None
        if st.route.task_kind == "TEXT" and not st.engine_id:
            turn_has_image = provider_router.turn_has_image(st.file_refs)
            st.primary_role_model = await asyncio.to_thread(provider_router.primary_role_model, turn_has_image)
            # 15.3-d: model pilihan pengguna untuk percakapan ini (/model) menang atas rute dan peran.
            overridden = await asyncio.to_thread(provider_router.apply_conversation_model, st.route, st.conversation.get("model_override"), turn_has_image)
            if overridden is not st.route:
                st.route = overridden
            elif st.policy is not None and st.policy.model is not None:
                bot_overridden = await asyncio.to_thread(provider_router.apply_conversation_model, st.route, st.policy.model, turn_has_image)
                if bot_overridden is not st.route:
                    st.route = bot_overridden
                else:
                    st.route = await provider_router.apply_turn_role_async(st.route, turn_has_image)
            else:
                # opt-in: hanya bila `role_routes` berisi peran agent_step; giliran bergambar lebih dulu memakai peran vision bila ada
                st.route = await provider_router.apply_turn_role_async(st.route, turn_has_image)
        st.telemetry.record_route(st.route)

        yield _sse({"type": "status", "stage": "context"})
        full_path = None
        if st.incognito or st.side_chat_mode:
            st.history = st.client_history
        elif deps.tree_mode_enabled() and st.tree_context_explicit:
            # Nilai None pada operasi cabang berarti titik konteks adalah akar,
            # bukan instruksi untuk kembali ke jalur aktif yang mungkin lain.
            full_path = (
                await asyncio.to_thread(get_path_to_message, st.conversation["id"], st.tree_context_leaf_id)
                if st.tree_context_leaf_id else []
            )
            st.history = [side_proposals.history_turn(row) for row in full_path[-FETCH_TURNS:]]
        elif deps.tree_mode_enabled():
            full_path = await asyncio.to_thread(get_active_path, st.conversation["id"])
            st.history = [side_proposals.history_turn(row) for row in full_path[-FETCH_TURNS:]]
        else:
            st.history = await asyncio.to_thread(get_recent_messages, conversation_id=st.conversation["id"], limit=FETCH_TURNS)
        st.telemetry.record_tree(mode=deps.tree_mode_enabled(), operation=st.tree_operation, path_len=len(st.history or []))
        side_proposals.taint_from_history(st.history)  # D-12: kartu bersumber web -> giliran tercemar (gerbang learning.untrusted_source)
        def _turn_context() -> tuple:
            summary = None if st.side_chat_mode else st.conversation.get("running_summary")
            if summary and deps.tree_mode_enabled() and st.conversation.get("summary_leaf_id"):
                path_ids = {str(turn.get("id")) for turn in (full_path or st.history or []) if isinstance(turn, dict)}
                if str(st.conversation.get("summary_leaf_id")) not in path_ids:
                    summary = None
            turns = st.history
            if summary and st.conversation.get("compact_upto"):
                # 15.3-c: pesan yang sudah terangkum lewat /compact tidak dikirim lagi sebagai riwayat (hanya bila ringkasannya ikut dipakai).
                turns = compaction.visible_history(st.history, st.conversation["compact_upto"], st.conversation.get("summary_upto"))
            return turns, summary, build_context(
                current_message=st.message, history=turns, current_intent=st.route.intent, summary=summary, models=models,
            )

        models = [m for m in (st.route.model, *st.route.fallback_models, st.primary_role_model) if m]
        turns, summary, st.context = await asyncio.to_thread(_turn_context)
        # 31c.2: paling banyak sekali per giliran. Incognito/side chat tidak menulis; mesin CLI mengurus konteksnya sendiri.
        if not (st.incognito or st.side_chat_mode or st.engine_id) and st.context.history_budget is not None:
            compaction_frame = await auto_compact.run(
                st.conversation, turns, sent=len(st.context.recent_history), summary=summary, models=models,
                save_fn=save_conversation_summary, generate_fn=deps.generate_summary_text,
            )
            if compaction_frame:
                yield _sse(compaction_frame)
                turns, summary, st.context = await asyncio.to_thread(_turn_context)
        st.history = turns
        st.telemetry.record_context(st.context)

        st.stages = ["routing", "context"]
        st.calc_flow: dict = {}  # Calc v2: ringkasan tool/pemulihan untuk telemetri

        # Ingatan file: daftar file tersimpan percakapan ini (bukan incognito).
        st.stored_files = (
            await asyncio.to_thread(list_conversation_files, st.conversation["id"]) if not st.incognito else []
        )
        st.file_resolution = deps.prepare_file_turn(st.file_context, st.message)
        st.file_info = (
            {
                "count": len(st.file_refs),
                "resolution": st.file_resolution.status,
                "question": st.file_resolution.question,
            }
            if st.file_resolution is not None
            else None
        )
        # Memori akun: True hanya bila blok preferensi benar-benar disuntikkan ke prompt jawaban ini.
        st.account_preferences_text = "" if st.incognito else await asyncio.to_thread(deps.preferences_block_for)
        if account_length and response_profile.resolve_answer_style(account_length=account_length) != st.style_setting:
            st.account_preferences_text = drop_answer_length(st.account_preferences_text)  # ditimpa Bot/Team
        recent_text = " ".join(str((turn or {}).get("text") or (turn or {}).get("content") or "") for turn in list(st.history or [])[-2:])
        st.caps = await asyncio.to_thread(deps.capabilities.gather, st.message, not st.incognito, recent_text, bot_policy=st.policy, models=models)
        cur_ctx = run_context.current()
        if (st.effective_conv_id and cur_ctx.conversation_id != st.effective_conv_id) or cur_ctx.is_side_chat != st.side_chat_mode or cur_ctx.side_chat_id != st.side_chat_id:
            run_context.set_current(dataclasses.replace(cur_ctx, conversation_id=st.effective_conv_id or cur_ctx.conversation_id, side_chat_id=st.side_chat_id, is_side_chat=st.side_chat_mode))
        st.plan_active = bool(st.effective_conv_id) and plan_mode.is_active(st.effective_conv_id)
        st.memory_used = bool(st.account_preferences_text.strip())
        st.rules_applied = bool(st.caps.local_tools)
        st.terse_text = "" if st.incognito or answer_style != "short" else await asyncio.to_thread(terse_style.block_for_turn, st.message)
        await asyncio.to_thread(style_stats.note_turn, terse_text=st.terse_text, rules_applied=st.rules_applied)  # 25.7: level gaya untuk usage_call_style
        try:
            st.bot_prompt_ctx = await asyncio.to_thread(
                bot_memory.load_prompt_context,
                team_id=st.policy.team_id if st.policy is not None else None,
                bot_id=st.policy.bot_id if st.policy is not None else None,
                incognito=st.incognito,
            )
        except ValueError as exc:
            raise HTTPException(status_code=403, detail={"code": "bot_memory_forbidden", "message": str(exc)}) from None
        # 31c.3: daftar tool dasar disusun sebelum prompt supaya tabel "tool untuk tugas" hanya menyebut yang ditawarkan.
        st.base_tools = [
            PERSONAL_REMINDERS_TOOL,
            WEB_SEARCH_TOOL,
            CALCULATOR_TOOL,
        ]
        if not st.incognito:
            st.base_tools.append(ASK_USER_QUESTION_TOOL)
            st.base_tools.extend(st.caps.tools())  # memori, skill, file/shell lokal (persetujuan), server MCP
            if st.stored_files:
                st.base_tools.append(OPEN_FILE_TOOL)
        if st.side_chat_mode and st.side_chat_id and not st.incognito:
            st.base_tools.append(SEND_TO_MAIN_TOOL)  # 34.2 KS-3: hanya side chat bertab; agent hanya mengusulkan

        def _allowed_tools(tools):
            if st.plan_active:
                tools = plan_mode.filter_tools(tools, st.effective_conv_id) + [tools_plan.PLAN_TOOL]  # Plan: tool berefek samping tidak ditawarkan; kartu Rencana (18.3)
            return tools if st.policy is None else bot_policy_mod.filter_tool_objects(tools, st.policy)

        st.prompt = build_prompt(
            tool_names=[d.name for tool in _allowed_tools(st.base_tools) for d in tool.function_declarations or []],
            message=st.message,
            route=st.route,
            context=st.context,
            user_name=st.user_name,
            file_context=st.file_context,
            stored_files_text=format_stored_files_block(st.stored_files),
            account_preferences_text=st.account_preferences_text,
            web_search_available=deps.web_search_configured(),
            coding_rules_text=coding_rules.block() if st.rules_applied else "",
            terse_text=st.terse_text,
            answer_style=st.style_setting,
            bot_context=st.bot_prompt_ctx,
            global_memory_text=st.caps.memory_block,
            persona_text=st.caps.persona_block,
            about_text=st.caps.about_block,
            project_text=st.caps.project_block,
        )
        if st.policy is not None and st.policy.bot_id:
            interview = await asyncio.to_thread(bot_kickoff.prompt_block, st.policy.bot_id, run_context.current().conversation_id)
            if interview:
                st.prompt = dataclasses.replace(st.prompt, system_instruction=st.prompt.system_instruction + chr(10) * 2 + interview)
        if st.status_conversation_id:
            goal_block = await asyncio.to_thread(goals.begin_turn, st.status_conversation_id)
            goal_frame = await asyncio.to_thread(goals.frame, st.status_conversation_id) if goal_block else None
            if goal_frame:
                yield _sse(goal_frame)  # 14b.B4d: menggantikan polling goal selama giliran berjalan
            if goal_block:
                st.prompt = dataclasses.replace(st.prompt, system_instruction=st.prompt.system_instruction + chr(10) * 2 + goal_block)
        if st.plan_active:
            st.prompt = dataclasses.replace(st.prompt, system_instruction=st.prompt.system_instruction + chr(10) * 2 + plan_mode.SYSTEM_NOTE)
        if st.caps.environment_block:
            st.prompt = dataclasses.replace(st.prompt, system_instruction=st.prompt.system_instruction + chr(10) * 2 + st.caps.environment_block)
        if st.effective_conv_id and st.caps.local_tools:
            git_line = await asyncio.to_thread(_git_context_line, st.effective_conv_id)
            if git_line:
                st.prompt = dataclasses.replace(st.prompt, system_instruction=st.prompt.system_instruction + chr(10) * 2 + git_line)
            folder_line = await asyncio.to_thread(_work_folder_line, st.effective_conv_id)
            if folder_line:
                st.prompt = dataclasses.replace(st.prompt, system_instruction=st.prompt.system_instruction + chr(10) * 2 + folder_line)
        if st.caps.local_tools:
            # Fase 21 (kepatuhan): aturan eksekusi tetap + perintah per giliran saat pesan berupa konfirmasi/perintah pendek.
            st.prompt = dataclasses.replace(st.prompt, system_instruction=st.prompt.system_instruction + chr(10) * 2 + execution_discipline.instruction(st.message))
        if st.caps.memory_tools and run_context.current_origin() == run_context.ORIGIN_OWNER:
            guidance = await asyncio.to_thread(learning.prompt_guidance)  # 21.5 (A7): hanya mode agresif
            if guidance:
                st.prompt = dataclasses.replace(st.prompt, system_instruction=st.prompt.system_instruction + chr(10) * 2 + guidance)
        if st.caps.skills_block:
            st.prompt = dataclasses.replace(st.prompt, system_instruction=st.prompt.system_instruction + chr(10) * 2 + st.caps.skills_block)
        st.calc_tool_mode = (
            calc_model.tool_enabled() and "calc.interactive" in getattr(st.prompt, "prompt_modules", ())
        )
        st.calc_session = calc_tool.CalcSession(compare_hint=calc_tool.wants_comparison(st.message)) if st.calc_tool_mode else None
        if st.side_chat_mode:
            st.prompt = dataclasses.replace(st.prompt, system_instruction=st.prompt.system_instruction + chr(10) * 2 + side_chat.SIDE_CHAT_INSTRUCTION)
            if calc_model.tool_enabled() and "calc.interactive" in getattr(st.prompt, "prompt_modules", ()):
                # Side chat tidak menawarkan tool define_calculation: cegah function call hantu dan token yatim.
                st.prompt = dataclasses.replace(
                    st.prompt,
                    system_instruction=st.prompt.system_instruction + chr(10) * 2
                    + "Tool define_calculation TIDAK tersedia di Side Chat: abaikan bagian RUMUS INTERAKTIF, tulis rumus dengan "
                    "$$...$$ dan angka biasa, jangan memakai token [[calc:..]] atau [[val:..]].",
                )
        if st.repair_block:
            # Perbaikan diagram di tempat: instruksi hanya untuk giliran ini; pesan user yang disimpan tetap teks asli.
            st.prompt = dataclasses.replace(st.prompt, system_instruction=st.prompt.system_instruction + chr(10) * 2 + st.repair_block)
        st.telemetry.record_prompt(st.prompt.system_instruction, st.prompt.contents)
        st.telemetry.record_prompt_modules(getattr(st.prompt, "prompt_modules", ()))

        st.user_message = None
        st.turn_origin = run_context.current_origin()  # AB-07-01: isi webhook/email/jadwal tidak menjadi preferensi, memori, atau skill pemilik
        st.owner_turn = st.turn_origin == run_context.ORIGIN_OWNER
        tree_turn_is_active = True
        if not st.incognito and st.side_chat_mode and not st.skip_user_persist:
            # Side chat non-incognito (D-1/D-9): 0 baris ke tabel messages induk; pesan user masuk side_chats.messages (server penulis tunggal) + auto_save memori.
            if st.side_chat_id and st.message:
                await asyncio.to_thread(side_chat.append_message, st.conversation["id"], st.side_chat_id, {"role": "user", "content": st.message})
            if st.owner_turn and account_memory_enabled():
                try:
                    saved_preferences = await asyncio.to_thread(
                        lambda: AccountMemory().auto_save(st.message, st.conversation["id"], None)
                    )
                    for saved in saved_preferences:
                        yield _sse(saved.as_event())
                except Exception as exc:
                    logger.warning(f"simpan otomatis side chat dilewati: {type(exc).__name__}")
        elif not st.incognito and not st.skip_user_persist:
            # Simpan lampiran (<= batas simpan, dalam kuota) SEBELUM berkas sementara dibersihkan.
            # Kegagalan penyimpanan tidak pernah menggagalkan chat (lihat chat_files.py).
            stored_attachments = None
            if st.upload_candidates:
                try:
                    stored_attachments = await asyncio.to_thread(store_chat_files,
                        conversation_id=st.conversation["id"],
                        candidates=st.upload_candidates,
                        on_stored=lambda entry, data: deps.schedule_digest(
                            entry["file_id"], entry["name"], entry["mime_type"], data
                        ),
                    )
                except Exception as exc:
                    logger.warning(f"penyimpanan lampiran dilewati: {type(exc).__name__}")
            st.user_message = await asyncio.to_thread(insert_message,
                conversation_id=st.conversation["id"],
                role="user",
                content=st.message,
                attachments=stored_attachments,
                parent_id=st.tree_parent_id if deps.tree_mode_enabled() else None,
                origin=st.turn_origin,
            )
            if deps.tree_mode_enabled():
                tree_turn_is_active = await asyncio.to_thread(
                    advance_active_leaf, st.conversation["id"], st.tree_expected_leaf_id, st.user_message["id"]
                )
                st.tree_parent_id = st.user_message["id"]
                st.tree_expected_leaf_id = st.user_message["id"]
            if run_context.current().task_id:  # konteks bawaan bersama (tanpa task_id) tidak boleh dikotori
                run_context.current().outcome[run_context.TURN_MESSAGE_KEY] = st.user_message["id"]
            await asyncio.to_thread(goals.anchor_turn, st.conversation["id"], st.user_message["id"])
            if st.conversation.get("archived"):
                # Phase 284 M5: mengirim pesan memulihkan percakapan terarsip (best-effort, tidak menggagalkan chat).
                try:
                    await asyncio.to_thread(unarchive_conversation, st.conversation["id"])
                except Exception as exc:
                    logger.warning(f"pemulihan arsip dilewati: {type(exc).__name__}")
            if stored_attachments:
                await asyncio.to_thread(link_files_to_message, stored_attachments, st.user_message["id"])
                # Beri tahu klien id file tersimpan supaya tile di bubble langsung bisa dibuka.
                yield _sse({"type": "attachments", "items": stored_attachments})

            # Phase 9: simpan otomatis HANYA preferensi eksplisit-stabil; klien menampilkan notifikasi + Undo.
            if st.owner_turn and account_memory_enabled() and (not deps.tree_mode_enabled() or tree_turn_is_active):
                try:
                    saved_preferences = await asyncio.to_thread(
                        lambda: AccountMemory().auto_save(
                            st.message, st.conversation["id"], st.user_message["id"]
                        )
                    )
                    for saved in saved_preferences:
                        yield _sse(saved.as_event())
                except Exception as exc:
                    logger.warning(f"simpan otomatis dilewati: {type(exc).__name__}")

        st.response_outline = None
        if (outline_enabled() and st.rollout_cohort != COHORT_LEGACY and st.route.task_kind != "IMAGE_GEN" and not st.engine_id
                and not (st.file_resolution is not None and st.file_resolution.needs_clarification)):
            st.response_outline = validate_outline(getattr(st.prompt, "response_outline", None))
        if st.response_outline is not None:
            yield _sse({"type": "status", "stage": "outlining"})
            st.stages.append("outlining")
            yield _sse(st.response_outline)
        yield _sse({"type": "status", "stage": "generating"})
        st.stages.append("generating")

        st.v2 = st.protocol_version >= 2
        st.finalizer = ResponseFinalizer(
            stage_log=st.stages,
            protocol_version=st.protocol_version,
            telemetry=st.telemetry,
            grounding_prefix=[st.message, *[str(turn.get("text", "")) for turn in (st.history or []) if isinstance(turn, dict)]],
            web_search_tool_names=WEB_SEARCH_TOOL_NAMES,
            dedupe=_dedupe_by_key,
            images_private=st.incognito,
        )

        st.engine_usage: dict = {}
        if st.engine_id:
            async with aclosing(deps.engine_turn.stream(
                st.engine_id, st.conversation.get("engine_model"), st.conversation["id"], st.message, st.finalizer, st.engine_usage,
            )) as engine_frames:
                async for frame in engine_frames:
                    yield _sse(frame)
            leftover_steer = steer_inbox.clear(st.conversation["id"])
            if leftover_steer:
                yield _sse({"type": "steer_unused", "items": leftover_steer})
        elif st.route.task_kind == "IMAGE_GEN":
            try:
                image_bytes = await asyncio.to_thread(deps.generate_image, st.message, telemetry=st.telemetry, **({"source_images": st.edit_sources} if st.edit_sources else {}))
            except ImageGenerationError as exc:
                logger.error(f"IMAGE GENERATION ERROR: {exc}")
                raise HTTPException(
                    status_code=503,
                    detail={"code": "image_generation_unavailable", "message": "Image generation is unavailable right now. Please try again in a moment."},
                ) from None
            image_upload = await asyncio.to_thread(deps.upload_ai_generated_image,
                conversation_id=st.conversation["id"],
                data=image_bytes,
            )
            # Pemanggil pengganti lama masih boleh mengembalikan URL saja.
            if isinstance(image_upload, str):
                image_url, image_storage_path = image_upload, None
            else:
                image_url, image_storage_path = image_upload
            st.artifacts_list = [ImageArtifact(
                url=image_url,
                storage_path=image_storage_path if st.conversation["id"] is not None else None,
                alt=st.message,
            )]
            st.clean_message = "Berikut hasil editnya sesuai permintaanmu." if st.edit_sources else "Berikut gambar yang aku buat sesuai permintaanmu."
            for segment_event in st.finalizer.iter_accept_text(st.clean_message):
                yield _sse(segment_event)
            for segment_event in st.finalizer.iter_accept_artifact(st.artifacts_list[0]):
                yield _sse(segment_event)
            st.stages.append("image")
        elif st.file_resolution is not None and st.file_resolution.needs_clarification:
            # Beberapa versi dokumen yang sama tanpa referensi eksplisit: STOP pada SATU pertanyaan, tanpa analisis spekulatif.
            st.clean_message = st.file_resolution.question
            for segment_event in st.finalizer.iter_accept_text(st.clean_message):
                yield _sse(segment_event)
            st.stages.append("file_clarification")
            st.telemetry.record_quality_gate({
                "level": "file-clarification",
                "outcome": "clarified",
                "file": {"files": len(st.file_refs), "resolution": st.file_resolution.status},
            })
        else:
            agentic_tools = list(st.base_tools)
            if st.calc_tool_mode:
                agentic_tools.append(calc_tool.CALC_TOOL)  # Calc v2: rumus interaktif lewat function call
            if artifact_tools_enabled() and st.prompt.response_plan is not None:
                # 21.4 (AB-03-08): semua tipe ditawarkan; regex pesan hanya mengurutkan petunjuk, bukan menjadi gerbang.
                render_tool = render_tool_for(render_tool_kinds(st.prompt.response_plan, st.message))
                if render_tool is not None:
                    agentic_tools.append(render_tool)
            agentic_tools = _allowed_tools(agentic_tools)
            readonly_tools = [WEB_SEARCH_TOOL, CALCULATOR_TOOL] + ([calc_tool.CALC_TOOL] if st.calc_tool_mode else [])
            if st.policy is not None:
                readonly_tools = bot_policy_mod.filter_tool_objects(readonly_tools, st.policy)
            force_calc = st.calc_tool_mode and calc_tool.should_force(st.message, st.route)

            def _main_stream(extra_system: str = "", only_readonly_tools: bool = False):
                return deps.generate_agentic_stream(
                    contents=st.prompt.contents,
                    model=st.route.model,
                    system_instruction=(
                        f"{st.prompt.system_instruction}\n\n{extra_system}" if extra_system else st.prompt.system_instruction
                    ),
                    # Repair tidak pernah memakai tool berefek samping (pengingat/ruang/berkas/tanya user).
                    tools=readonly_tools if only_readonly_tools else agentic_tools,
                    tool_dispatcher=deps._make_agentic_dispatcher(st.message, st.route.task_risk, st.calc_session),
                    file_refs=st.file_refs,
                    telemetry=st.telemetry,
                    max_output_tokens=st.route.max_output_tokens,
                    fallback_model=st.route.fallback_model,
                    fallback_models=st.route.fallback_models,
                    primary_role_model=st.primary_role_model,
                    transient_retries=1 if st.route.routing_mode != "legacy" else 0,
                    patient_window_seconds=deps.PATIENT_RETRY_WINDOW_SECONDS,
                    # Calc v2: soal berangka wajib mendefinisikan rumus dulu (uji live: model kecil sering mengabaikan tool opsional).
                    force_first_tool=calc_tool.CALC_TOOL_NAME if (force_calc and not only_readonly_tools) else None,
                    checkpoint_sink=st.checkpoint_sink,
                )

            gate = GateDecision(st.route.gate_level, tuple(st.route.gate_reasons))
            retry_pending = False
            async with aclosing(aiter_in_thread(lambda: deps.gated_agentic_stream(
                start=_main_stream,
                repair=lambda extra: _main_stream(extra, True),
                gate=gate,
                task_class=st.route.task_class,
                risk=st.route.task_risk,
                calculation=st.route.needs_calculation,
                plan=getattr(st.prompt, "response_plan", None),
                currentness=st.route.currentness,
                web_expected=deps.web_search_configured(),
                file_info=st.file_info,
            ))) as agentic_items:
                async for item in agentic_items:
                    if isinstance(item, tuple) and item[0] == "__retry_wait__":
                        # Gemini sibuk (mis. 503): beri tahu klien lalu tunggu TANPA memblokir event loop; stream dilanjutkan
                        # dan generator mengulang panggilan model. Pengguna hanya melihat penghitung waktu berjalan.
                        retry_pending = True
                        yield _sse({"type": "status", "stage": "retrying", "attempt": item[2]})
                        await asyncio.sleep(item[1])
                        continue

                    if retry_pending:
                        retry_pending = False
                        yield _sse({"type": "status", "stage": "generating"})

                    if isinstance(item, tuple) and item[0] == "__gate__":
                        st.telemetry.record_quality_gate(item[1])
                        continue

                    if isinstance(item, tuple) and item[0] == "__repair_start__":
                        # Repair memakai sesi pencarian baru dengan penomoran [n] sendiri: buang sumber pass pertama
                        # agar nomor sitasi jawaban final cocok dengan panel sumber.
                        st.finalizer.collected_web_sources.clear()
                        st.finalizer.collected_images.clear()
                        continue

                    if isinstance(item, tuple) and item[0] == "__evidence_revert__":
                        # Pass aman-terbatas gagal dan gate kembali ke jawaban repair sebelumnya: panel sumber SSE
                        # (dibuang saat "__repair_start__" pass ketiga) harus disamakan lagi dengan bukti jawaban itu,
                        # jika tidak nomor sitasi [n] pada jawaban final tidak akan cocok dengan panel sumber yang tampil.
                        st.finalizer.collected_web_sources.clear()
                        st.finalizer.collected_web_sources.extend(trim_sources_for_ui(item[1]))
                        continue

                    if isinstance(item, tuple) and item[0] == "__paused__":
                        _, paused_tool_name, paused_args, resumable_state = item
                        resumable_state["partial_text"] = st.finalizer.accumulated[:20000]  # 14b.B4e: teks sebelum jeda hidup hanya di sini; resume menggabungkannya ke pesan akhir
                        resumable_state["tool_activity"] = st.finalizer.activity.items[:100]
                        resumable_state["quality_gate"] = {
                            "level": st.route.gate_level,
                            "reasons": list(st.route.gate_reasons),
                            "task_class": st.route.task_class,
                            "risk": st.route.task_risk,
                            "calculation": st.route.needs_calculation,
                            "currentness": st.route.currentness,
                            "web_expected": deps.web_search_configured(),
                            "file_info": st.file_info,
                        }
                        response_plan = getattr(st.prompt, "response_plan", None)
                        resumable_state["calc_tool_mode"] = bool(st.calc_tool_mode)  # resume menawarkan tool yang sama dengan giliran asal (21.7-10, AB-02-02)
                        if st.response_outline is not None:
                            resumable_state["response_outline"] = st.response_outline
                        if response_plan is not None:
                            # Resume tidak merekonstruksi planner; simpan hanya kontrak yang dipakai cek Phase 288.
                            resumable_state["plan_summary"] = {
                                "response_intent": response_plan.response_intent,
                                "visual_aid": response_plan.visual_aid,
                                "code_example": response_plan.code_example,
                                "artifact_hint": tuple(response_plan.artifact_hint),
                                "length_profile": response_plan.length_profile,
                                "clarify_policy": "never",
                                # AB-03-12: gerbang kualitas di resume butuh batas eksplisit dan cek penyelesaian (mis. dosis, kutipan harga).
                                "explicit_limits": dict(response_plan.explicit_limits) if isinstance(getattr(response_plan, "explicit_limits", None), dict) else None,
                                "completion_checks": list(getattr(response_plan, "completion_checks", ()) or ()),
                            }
                        if st.side_chat_mode:
                            resumable_state["side_chat_mode"] = True
                            if st.side_chat_id:
                                resumable_state["side_chat_id"] = st.side_chat_id
                            if st.message:
                                resumable_state["side_user_message"] = st.message[:side_chat.MAX_TURN_CHARS]
                            resumable_state["work_mode"] = run_context.current().work_mode or work_mode.get(st.effective_conv_id)
                        elif deps.tree_mode_enabled() and st.tree_parent_id:
                            resumable_state["tree_parent_id"] = st.tree_parent_id
                            resumable_state["tree_expected_leaf_id"] = st.tree_expected_leaf_id
                        for segment_event in st.finalizer.iter_end_text():
                            yield _sse(segment_event)
                        if st.v2:
                            # Tutup semua segmen sebelum jeda; resume nanti menegosiasikan versinya sendiri.
                            for segment_event in st.finalizer.streamer.finish():
                                yield _sse(segment_event)
                        for event in st.finalizer.close_diagram():
                            yield _sse(event)
                        earlier_artifacts = st.finalizer.serialized_artifacts()
                        if earlier_artifacts:
                            resumable_state["earlier_artifacts"] = earlier_artifacts
                        if st.finalizer.model_switches:
                            resumable_state["model_switches"] = list(st.finalizer.model_switches[:MAX_MODEL_SWITCHES])
                        pending_id = await asyncio.to_thread(deps.save_pending_tool_call,
                            # Stage diagram live is closed before the pause card is emitted.
                            conversation_id=st.conversation["id"],
                            tool_name=paused_tool_name,
                            state=resumable_state,
                            questions=paused_args.get("questions"),  # kartu persetujuan tool tidak ada di state; tanpa ini tak bisa dipulihkan (Telegram, muat ulang)
                            **({"side_chat_id": st.side_chat_id} if st.side_chat_id is not None else {}),
                        )
                        st.telemetry.mark_paused()
                        await asyncio.to_thread(deps.set_ai_status, st.status_conversation_id, STATUS_AWAITING_INPUT)
                        if st.status_conversation_id:
                            await asyncio.to_thread(goals.mark_waiting, st.status_conversation_id)  # 15.5-b: tujuan tidak dilanjutkan otomatis sebelum dijawab
                        st.status_settled = True
                        yield _sse({
                            "type": "ask_user_question",
                            "pending_id": pending_id,
                            "conversation_id": st.conversation["id"],
                            **({"side_chat_id": st.side_chat_id} if st.side_chat_id else {}),
                            "questions": paused_args.get("questions", []),
                        })
                        return

                    if isinstance(item, tuple) and item[0] == "__steer__":
                        # 14c-6: catatan sudah disisipkan ke model. Simpan sebagai pesan user bertanda steer (riwayat giliran berikut),
                        # tampilannya lewat item aktivitas di posisi ini. Incognito/side chat tidak menyentuh messages induk.
                        steer_message_id = None
                        if not st.incognito and not st.side_chat_mode:
                            try:
                                steer_row = await asyncio.to_thread(insert_message,
                                    conversation_id=st.conversation["id"], role="user", content=item[2], stages=["steer"],
                                    parent_id=st.tree_parent_id if deps.tree_mode_enabled() else None, origin=st.turn_origin,
                                )
                                steer_message_id = steer_row["id"]
                                if deps.tree_mode_enabled():
                                    await asyncio.to_thread(advance_active_leaf, st.conversation["id"], st.tree_expected_leaf_id, steer_message_id)
                                    st.tree_parent_id = steer_message_id
                                    st.tree_expected_leaf_id = steer_message_id
                            except Exception as exc:  # noqa: BLE001 - catatan sudah dipakai model; gagal simpan tidak menghentikan giliran
                                logger.warning("pesan steer tidak tersimpan: %s", type(exc).__name__)
                        item = (item[0], item[1], item[2], steer_message_id)

                    for event in st.finalizer.iter_accept_item(item):
                        yield _sse(event)
                    if isinstance(item, tuple) and item[0] == "__tool_call__" and item[1] in WEB_SEARCH_TOOL_NAMES:
                        st.stages.append("tool_web_search")
                    if isinstance(item, tuple) and item[0] == "__tool_result__" and isinstance(item[2], dict) and item[2].get("auto_source") and "auto_run" not in st.stages:
                        st.stages.append("auto_run")  # 18.8: tercatat di ringkasan tahap pesan
                    if st.finalizer.halted:
                        st.telemetry.mark_application_stop()
                        break

            if not st.side_chat_mode:
                leftover_steer = steer_inbox.clear(st.conversation["id"])
                if leftover_steer:
                    yield _sse({"type": "steer_unused", "items": leftover_steer})  # 14c-6: giliran selesai sebelum disisipkan; klien mengirimnya sebagai pesan biasa

            # Phase 290: sisa buffer diagram ASCII dikeluarkan sebelum cek kesesuaian dan finalisasi.
            for segment_event in st.finalizer.iter_end_text():
                yield _sse(segment_event)

            # Calc v2: tempelkan model rumus yang valid di akhir jawaban. Model tidak memanggil tool tetapi memakai token
            # -> satu pemulihan senyap (LLM kecil menyusun model dari jawaban); gagal = jawaban tetap terbaca tanpa interaktivitas.
            if st.calc_session is not None and not st.finalizer.halted:
                final_calc_model = st.calc_session.model
                if calc_tool.needs_repair(st.finalizer.accumulated, st.calc_session):
                    yield _sse({"type": "status", "stage": "expanding"})
                    try:
                        repaired_model = await asyncio.wait_for(
                            asyncio.to_thread(
                                functools.partial(
                                    calc_tool.repair_model, st.message, st.finalizer.accumulated, base_model=st.calc_session.model
                                )
                            ),
                            timeout=calc_tool.REPAIR_TIMEOUT_SECONDS,
                        )
                    except Exception as exc:
                        logger.warning(f"calc repair dilewati: {type(exc).__name__}")
                        repaired_model = None
                    # Model tool yang sudah valid tetap dipakai bila perbaikan gagal (token yang tak terjangkau memakai teks cadangan).
                    final_calc_model = repaired_model or final_calc_model
                    st.calc_flow["repaired"] = repaired_model is not None
                if final_calc_model is not None:
                    final_calc_model = calc_tool.with_aliases(final_calc_model, st.finalizer.accumulated)
                    st.calc_flow["aliases"] = len(final_calc_model.get("aliases", {}))
                closing = calc_tool.closing_text(final_calc_model, st.finalizer.accumulated) if final_calc_model is not None else ""
                if closing:
                    st.calc_flow["card_appended"] = not calc_tool.tokens_in(st.finalizer.accumulated)[0]
                    for segment_event in st.finalizer.iter_accept_text(closing):
                        yield _sse(segment_event)
                    for segment_event in st.finalizer.iter_end_text():
                        yield _sse(segment_event)
                st.calc_flow.update({"tool_calls": st.calc_session.calls, "tool_errors": st.calc_session.errors[:3]})

            # Phase 288: cek kesesuaian jawaban dengan rencana; tambal kapabilitas wajib yang hilang SEKALI, sebelum finalisasi.
            halted = st.finalizer.halted
            if st.prompt.response_plan is not None and getattr(st.prompt.response_plan, "depth_policy", "") == "rich" and not halted:
                gaps = st.finalizer.conformance_gaps(st.prompt.response_plan)
                repair_result = None
                repair_on = capability_repair_enabled()
                if gaps and repair_on:
                    yield _sse({"type": "status", "stage": "expanding"})
                    try:
                        repair_result = await asyncio.wait_for(
                            asyncio.to_thread(
                                run_capability_repair, st.message, st.finalizer.accumulated, gaps,
                                model=st.route.model, existing_artifacts=len(st.finalizer.repair_tool_types),
                            ),
                            timeout=capability_repair_timeout(),
                        )
                    except Exception as exc:
                        logger.warning(f"perbaikan kapabilitas dilewati: {type(exc).__name__}")
                    if repair_result is not None:
                        if repair_result.text:
                            addition = chr(10) * 2 + repair_result.text
                            for segment_event in st.finalizer.iter_accept_text(addition):
                                yield _sse(segment_event)
                        for payload in repair_result.artifacts:
                            for segment_event in st.finalizer.iter_accept_artifact(payload, tool_artifact=True):
                                yield _sse(segment_event)
                st.telemetry.record_capability_repair(capability_repair_report(gaps, repair_result, enabled_flag=repair_on))

        if st.route.task_kind != "IMAGE_GEN":
            for segment_event in st.finalizer.iter_empty_notice():
                yield _sse(segment_event)
        final_events, finalized = st.finalizer.finalize(allow_action_artifact=st.route.task_kind != "IMAGE_GEN" and not st.side_chat_mode and not st.engine_id)
        for segment_event in final_events:
            yield _sse(segment_event)
        st.clean_message = finalized.content
        st.telemetry.record_calc_model({**calc_model.analyze(st.clean_message), **st.calc_flow})
        st.artifacts_list = finalized.artifacts
        persist_segments = finalized.segments
        web_sources = finalized.web_sources
        images = finalized.images
        if st.artifacts_list:
            st.stages.append("artifact")

        sources = None  # Panel Sumber agenda kelas dihapus bersama rag.py; kunci SSE/DB dipertahankan
        yield _sse({"type": "status", "stage": "saving"})
        st.stages.append("saving")

        st.assistant_message_id = None
        assistant_created_at = None
        st.save_failed = False
        turn_usage = deps._message_usage(st.telemetry, st.route.model)  # R4a: angka yang sama dipersist dan dikirim di frame penutup
        actual_model = turn_usage.pop("actual_model", None) or st.route.model
        if st.engine_id:
            turn_usage.update(st.engine_usage, cost_usd=None)  # langganan CLI: biaya tidak diketahui Works

        # Konten (teks + artifact) sudah sukses dikirim ke klien di atas.
        # Kegagalan menyimpan ke database di titik ini TIDAK BOLEH ditampilkan
        # sebagai kegagalan generation -- klien sudah lanjut merender jawaban.
        # Kita tetap kirim frame "done" supaya UI tidak menampilkan error palsu,
        # tapi traceback lengkap dicatat supaya masalah penyimpanan tetap
        # kelihatan di log server untuk didiagnosis.
        if not st.incognito and st.side_chat_mode:
            try:
                if st.side_chat_id and (st.clean_message.strip() or st.finalizer.activity.items):
                    await asyncio.to_thread(
                        side_chat.append_message,
                        st.conversation["id"],
                        st.side_chat_id,
                        {
                            "role": "assistant",
                            "content": st.clean_message or "(done)",
                            "tool_activity": st.finalizer.activity.items or None,
                            "artifacts": [item.model_dump() for item in st.artifacts_list] if st.artifacts_list else None,
                            "web_sources": web_sources,
                            "model": actual_model,
                            "final_status": "completed",
                        },
                    )
                assistant_created_at = db.now_iso()
            except Exception:
                st.save_failed = True
                logger.error(f"SIDE-CHAT SAVE ERROR (conversation_id={st.conversation['id']}, side_chat_id={st.side_chat_id}):")
                _log_exception_frames()
        elif not st.incognito:
            try:
                assistant_message = await persist_response(insert_message,
                    conversation_id=st.conversation["id"],
                    role="assistant",
                    content=st.clean_message,
                    model=actual_model,
                    route=st.route.intent,
                    stages=st.stages,
                    artifacts=[item.model_dump() for item in st.artifacts_list] if st.artifacts_list else None,
                    sources=sources,
                    web_sources=web_sources,
                    images=images,
                    segments=persist_segments,
                    response_protocol_version=2 if st.v2 else None,
                    parent_id=st.tree_parent_id if deps.tree_mode_enabled() else None,
                    usage=turn_usage,
                    tool_activity=st.finalizer.activity.items or None,
                    reasoning=st.finalizer.reasoning or None,
                    reasoning_duration_ms=st.finalizer.reasoning_duration_ms,
                    reasoning_text_offset=st.finalizer.reasoning_offset,
                )
                if deps.tree_mode_enabled():
                    await asyncio.to_thread(advance_active_leaf, st.conversation["id"], st.tree_expected_leaf_id, assistant_message["id"])
                await asyncio.to_thread(touch_conversation, st.conversation["id"])
                st.assistant_message_id = assistant_message["id"]
                assistant_created_at = assistant_message.get("created_at")
                if st.engine_id:
                    await asyncio.to_thread(engine_sessions.mark_seen, st.conversation["id"], st.engine_id, st.assistant_message_id)
                deps.schedule_summary_refresh(
                    st.conversation,
                    fetch_fn=lambda cid, limit: get_recent_messages(conversation_id=cid, limit=limit),
                    save_fn=save_conversation_summary,
                    generate_fn=deps.generate_summary_text,
                    redact=redact_secrets,
                    history_budget=st.context.history_budget,  # jendela sama dengan yang dikirim: tidak ada pesan jatuh di celah
                    flush_fn=(lambda pending: len(_memory_extract.extract_from_turns(pending, conversation_id=st.conversation["id"]))) if _memory_extract.enabled() else None,
                )
            except Exception:
                st.save_failed = True
                logger.error(f"CHAT-STREAM SAVE ERROR (conversation_id={st.conversation['id']}):")
                _log_exception_frames()

        # Jawaban sudah final: idle + belum dibaca. Ditulis SEBELUM frame done (dan chip/judul yang bisa lambat).
        await asyncio.to_thread(deps.set_ai_status, st.status_conversation_id, STATUS_IDLE, unread=not st.save_failed)
        st.status_settled = True

        yield _sse(terminal_frame(st.protocol_version, {
            "segments": persist_segments,
            "artifacts": [item.model_dump(mode="json") for item in st.artifacts_list] if st.v2 and st.artifacts_list else None,
            "conversation_id": st.conversation["id"],
            **({"side_chat_id": st.side_chat_id} if st.side_chat_id else {}),
            "message_id": st.assistant_message_id,
            "created_at": assistant_created_at,
            "model": actual_model,
            "route": st.route.intent,
            "memory_used": st.memory_used,
            "sources": sources,
            "web_sources": web_sources,
            "images": images,
            "message": st.clean_message,
            "file_uris": [file_uri_tokens.sign(getattr(ref, "uri", None)) for ref in st.file_refs if not str(getattr(ref, "uri", "")).startswith("local://")] if st.file_refs else [],  # rujukan lokal (tanpa Gemini) tidak bisa dipakai ulang
            "save_failed": st.save_failed,
            **({"duration_ms": turn_usage["duration_ms"]} if turn_usage.get("duration_ms") is not None else {}),  # R4a: durasi giliran dari backend (jumlah durasi percobaan provider), sama dengan messages.duration_ms; tanpa kunci bila provider tidak melaporkan
            **{key: turn_usage[key] for key in ("input_tokens", "output_tokens", "cost_usd") if turn_usage.get(key) is not None},  # L5.1: token dan biaya giliran untuk tooltip usage; tanpa kunci bila tidak dilaporkan (cost_usd NULL = model belum diberi harga)
        }, include_v1_protocol_fields=True))
        st.telemetry.mark_final(st.clean_message)

        # Phase 302: catatan Explain (kartu samping) dihitung paralel dengan chip; gagal/timeout = tanpa frame.
        st.explain_task = None
        if (
            deps.explain_notes.enabled()
            and st.assistant_message_id
            and deps.explain_notes.eligible(
                incognito=st.incognito, answer=st.clean_message, route=st.route.intent, save_failed=st.save_failed
            )
        ):
            st.explain_task = asyncio.create_task(asyncio.wait_for(
                asyncio.to_thread(deps.explain_notes.generate_notes, st.message, st.clean_message),
                timeout=deps.explain_notes.TIMEOUT_SECONDS,
            ))

        if st.explain_task is not None:
            try:
                notes = await st.explain_task
            except Exception:
                notes = []
            if notes:
                await asyncio.to_thread(
                    deps.explain_notes.save_notes, st.assistant_message_id, notes
                )
                yield _sse({"type": "explain_notes", "message_id": st.assistant_message_id, "notes": notes})

        if st.status_conversation_id and not st.save_failed and not st.side_chat_mode and await asyncio.to_thread(goals.begin_judging, st.status_conversation_id):
            # 15.5-b: hakim menilai giliran ini terhadap tujuan aktif; UI memantau fasenya dan mengirim giliran lanjutan bila perlu.
            judging_frame = await asyncio.to_thread(goals.frame, st.status_conversation_id)
            if judging_frame:
                yield _sse(judging_frame)
            run_in_executor_with_context(
                asyncio.get_running_loop(), goals.judge_after_turn, st.status_conversation_id, st.message, st.clean_message, [name for name, _ in st.finalizer.tool_trace], st.telemetry.turn_tokens()
            )

        # 21.5 (A2/A3): satu pintu pembelajaran latar (tinjauan belajar + ekstraksi opt-in) di thread sendiri; jalur resume memakai pintu yang sama.
        learning_thread = deps.learning_turn.schedule(
            st.message, st.clean_message, list(st.finalizer.tool_trace), list(st.history or []), st.conversation["id"],
            owner_turn=st.owner_turn, incognito=st.incognito, save_failed=st.save_failed, side_chat=st.side_chat_mode, message_id=st.assistant_message_id,
        )

        if (
            not st.incognito
            and not st.side_chat_mode
            and not st.save_failed
            and len(st.history) == 0
            and not st.conversation.get("title")
        ):
            # Judul tidak boleh menahan penutupan stream (pemanggilan model bisa retry puluhan detik): tunggu sebentar,
            # sisanya selesai sendiri di thread dan menyimpan judul saat siap.
            title_job = asyncio.ensure_future(asyncio.to_thread(deps._maybe_generate_title,
                conversation_id=st.conversation["id"],
                user_message=st.message,
                assistant_message=st.clean_message,
            ))
            if not await wait_briefly(title_job, deps.TITLE_WAIT_SECONDS):
                logger.info("AUTO-TITLE: stream ditutup tanpa menunggu judul")

        learning_frame = await deps.learning_turn.update_frame(learning_thread, st.assistant_message_id)
        if learning_frame:
            yield _sse(learning_frame)  # 14b.B4f: hasil belajar giliran ini tampil di Agentic Activity tanpa menunggu polling klien

    except asyncio.CancelledError:
        st.telemetry.mark_cancelled()
        if _partial_ready(vars(st), st.incognito):
            _save_partial(st.conversation, st.finalizer, st.route, st.telemetry, status="stopped", error_code=None,
                          parent_id=st.tree_parent_id, expected_leaf=st.tree_expected_leaf_id)
        raise

    except GeneratorExit:
        st.telemetry.mark_disconnected()
        raise

    except (ConnectionError, BrokenPipeError):
        st.telemetry.mark_disconnected()
        raise

    except HTTPException as exc:
        st.telemetry.mark_error(exc)
        if _partial_ready(vars(st), st.incognito):
            _save_partial(st.conversation, st.finalizer, st.route, st.telemetry, status="failed", error_code="http_error",
                          parent_id=st.tree_parent_id, expected_leaf=st.tree_expected_leaf_id)
        if st.finalizer is not None:
            for event in st.finalizer.close_diagram():
                yield _sse(event)
        detail_code = exc.detail.get("code") if isinstance(exc.detail, dict) else None
        yield _sse({"type": st.error_type, "message": detail_message(exc.detail), "code": str(detail_code or f"http_{exc.status_code}")})

    except Exception as exc:
        st.telemetry.mark_error(exc)
        diag = upstream_diagnostic(exc)
        logger.error("CHAT-STREAM ERROR: %s%s", type(exc).__name__, f" ({diag})" if diag else "")
        _log_exception_frames()
        ac_user_msg_id = (st.user_message["id"] if isinstance(st.user_message, dict) else None) or st.auto_continue_user_message_id
        ac_frame = await asyncio.to_thread(
            _maybe_schedule_auto_continue,
            conversation=st.conversation,
            incognito=st.incognito,
            side_chat_mode=st.side_chat_mode,
            checkpoint_sink=st.checkpoint_sink,
            user_message_id=ac_user_msg_id,
            expected_leaf_id=st.tree_expected_leaf_id,
            attempt=st.auto_continue_attempt,
            finalizer=st.finalizer,
            route=st.route,
            response_outline=st.response_outline,
            calc_tool_mode=bool(st.calc_tool_mode),
            file_info=st.file_info,
            tree_parent_id=st.tree_parent_id,
            tree_expected_leaf_id=st.tree_expected_leaf_id,
            prompt=st.prompt,
            current_task_id=st.auto_continue_task_id,
        )
        if ac_frame is None and _partial_ready(vars(st), st.incognito):
            _save_partial(st.conversation, st.finalizer, st.route, st.telemetry, status="failed", error_code=type(exc).__name__,
                          parent_id=st.tree_parent_id, expected_leaf=st.tree_expected_leaf_id)
        if st.finalizer is not None:
            for event in st.finalizer.close_diagram():
                yield _sse(event)
        if ac_frame is not None:
            yield _sse(ac_frame)
        yield _sse({
            "type": st.error_type,
            "message": with_reason("Sorry, something went wrong while processing your message.", exc),
            "code": await asyncio.to_thread(error_frame_code, exc),
        })

    finally:
        if st.policy_ctx_token is not None:
            run_context._current.reset(st.policy_ctx_token)
        if st.finalizer is not None:
            st.finalizer.close_diagram()
        pending_explain = st.explain_task
        if pending_explain is not None and not pending_explain.done():
            pending_explain.cancel()
        if not st.status_settled:
            # Error / batal / koneksi putus: jadwalkan IDLE tanpa menunggu I/O saat penutupan.
            _schedule_stream_idle(st.status_conversation_id)
        st.telemetry.emit()
        for path in st.temporary_file_paths:
            cleanup_temp_file(path)


def _cleanup_chat_preparation(preparation: asyncio.Task[dict]) -> None:
    """Bersihkan hasil persiapan yang ditinggalkan request, setelah thread selesai."""
    try:
        prepared = preparation.result()
    except BaseException:
        # Fungsi persiapan membersihkan sendiri setiap jalur galat.
        return
    for path in prepared["temporary_file_paths"]:
        cleanup_temp_file(path)


def _prepare_chat_stream(
    message: str,
    conversation_id: Optional[str],
    incognito: str,
    history: str,
    files: list[UploadFile],
    file_url: Optional[str],
    file_references: Optional[str],
    user_name: str,
    repair_hint: Optional[str],
    x_response_protocol: Optional[str],
    regenerate_of: Optional[str] = None,
    edit_of: Optional[str] = None,
    side_chat_of: Optional[str] = None,
    side_anchor: Optional[str] = None,
    side_history: Optional[str] = None,
    model: Optional[str] = None,
    side_chat_id: Optional[str] = None,
    team_id: Optional[str] = None,
    bot_id: Optional[str] = None,
) -> dict:
    """Siapkan chat secara sinkron; galat sebelum SSE tetap membersihkan berkas."""

    message = (message or "").strip()
    if (side_chat_of or side_chat_id) and run_context.current().channel != "desktop":
        raise HTTPException(status_code=403, detail={"code": "not_available_remotely", "message": "Side chat is not available remotely."})
    if (side_chat_of or side_chat_id) and (regenerate_of or edit_of):
        raise HTTPException(status_code=400, detail={"code": "side_chat_unsupported", "message": "Side chat does not support conversation branches."})
    if regenerate_of and edit_of:
        raise HTTPException(status_code=400, detail={"code": "invalid_branch_target", "message": "regenerate_of and edit_of cannot be used together."})
    requested_incognito = incognito.strip().lower() in ("true", "1", "yes")
    if requested_incognito and (regenerate_of or edit_of):
        raise HTTPException(status_code=400, detail={"code": "tree_incognito_unsupported", "message": "Incognito mode does not support conversation branches."})
    if (regenerate_of or edit_of) and not tree_mode_enabled():
        raise HTTPException(status_code=409, detail={"code": "tree_disabled", "message": "Conversation branching is turned off or the database migration is not available."})
    if not message and not files and not regenerate_of:
        raise HTTPException(
            status_code=400,
            detail="A message or a file is required.",
        )

    # Sebelum kuota harian dikonsumsi dan sebelum file diunggah ke Gemini.
    validate_uploads(files)

    parsed_file_references: list[str] = []
    if file_references:
        try:
            parsed_file_references = json.loads(file_references)
        except (json.JSONDecodeError, TypeError):
            parsed_file_references = []
    if not isinstance(parsed_file_references, list) or any(
        not isinstance(reference, str) for reference in parsed_file_references
    ):
        raise HTTPException(
            status_code=400,
            detail="file_references must be a JSON list containing only strings.",
        )
    if len(parsed_file_references) > MAX_FILES_PER_MESSAGE:
        raise HTTPException(
            status_code=400,
            detail=f"At most {MAX_FILES_PER_MESSAGE} file references per message in file_references.",
        )

    try:
        parsed_file_references = [
            file_uri_tokens.verify(reference) for reference in parsed_file_references
        ]
    except file_uri_tokens.InvalidFileReference:
        raise HTTPException(status_code=400, detail="The file reference is not valid. Upload the file again.") from None

    side_chat_mode = bool(side_chat_of or side_chat_id)
    is_incognito = requested_incognito
    conversation: dict = {"id": None, "running_summary": None}
    if side_chat_mode:
        # Fase 34.1: verifikasi kepemilikan percakapan induk dan tab side_chats (anti-IDOR).
        tab = None
        if side_chat_id:
            tab = side_chat.get_tab_by_id(side_chat_id)
            if tab is None:
                raise HTTPException(status_code=404, detail={"code": "side_chat_not_found", "message": "Side chat not found."})
            if side_chat_of and tab["conversation_id"] != side_chat_of:
                raise HTTPException(status_code=404, detail={"code": "side_chat_not_found", "message": "Side chat not found."})
            if conversation_id and tab["conversation_id"] != conversation_id:
                raise HTTPException(status_code=404, detail={"code": "side_chat_not_found", "message": "Side chat not found."})
            parent_cid = tab["conversation_id"]
            effective_anchor = side_anchor or tab.get("anchor_message_id")
        else:
            parent_cid = side_chat_of
            effective_anchor = side_anchor
        conversation = get_or_create_conversation(conversation_id=parent_cid)
        if tree_mode_enabled() and effective_anchor:
            parent_rows = get_path_to_message(parent_cid, effective_anchor)
            parent_history = [
                {"id": row.get("id"), "role": row.get("role"), "text": row.get("content") or "", "created_at": row.get("created_at")}
                for row in parent_rows
            ]
        else:
            parent_history = side_chat.cut_at_anchor(
                get_recent_messages(conversation_id=parent_cid, limit=FETCH_TURNS), effective_anchor
            )
        side_turns = side_chat.parse_side_history(side_history) if (requested_incognito or tab is None) else side_chat.tab_history(tab)
        client_history = parent_history[-FETCH_TURNS:] + side_turns
        if requested_incognito:
            conversation = {"id": None, "running_summary": None}
            side_chat_id = None
    elif is_incognito:
        client_history = parse_history(history)
    else:
        client_history = None
        if conversation_id:
            # Cek kepemilikan sebelum berkas di-resolve atau diunggah.
            conversation = get_or_create_conversation(
                conversation_id=conversation_id,
            )

    active_bot_policy = None
    if not is_incognito and conversation.get("bot_id") is not None:
        import bot_policy as bot_policy_mod

        try:
            active_bot_policy = bot_policy_mod.resolve_for_conversation(conversation, run_context.current().channel)
        except bot_policy_mod.BotPolicyError as exc:
            raise HTTPException(status_code=exc.status_code, detail={"code": exc.code, "message": exc.message}) from None

    tree_requested = bool(regenerate_of or edit_of)
    if tree_requested and not conversation_id:
        raise HTTPException(status_code=400, detail={"code": "invalid_branch_target", "message": "conversation_id is required for branch operations."})

    tree_operation = "none"
    tree_parent_id = None
    tree_expected_leaf_id = None
    tree_context_leaf_id = None
    tree_context_explicit = False
    skip_user_persist = False
    if not is_incognito and not side_chat_mode and tree_mode_enabled():
        tree_parent_id = conversation.get("active_leaf_id")
        tree_expected_leaf_id = conversation.get("active_leaf_id")
        tree_context_leaf_id = tree_parent_id
        if regenerate_of:
            target = get_owned_message(conversation["id"], regenerate_of)
            if target.get("role") != "assistant" or not target.get("parent_id"):
                raise HTTPException(status_code=422, detail={"code": "invalid_branch_target", "message": "regenerate_of must point to a branched assistant answer."})
            parent = get_owned_message(conversation["id"], target["parent_id"])
            if parent.get("role") != "user":
                raise HTTPException(status_code=422, detail={"code": "invalid_branch_target", "message": "The target answer has no user message as its parent."})
            tree_operation = "regenerate"
            tree_parent_id = target["parent_id"]
            # Pipeline menambahkan pesan pengguna ini sebagai giliran saat ini,
            # maka riwayat harus berhenti pada induknya agar tidak terduplikasi.
            tree_context_leaf_id = parent.get("parent_id")
            tree_context_explicit = True
            # CAS mempertahankan leaf aktif saat request dimulai, bukan target
            # lama yang mungkin sudah bukan leaf aktif.
            message = str(parent.get("content") or "")
            skip_user_persist = True
        elif edit_of:
            target = get_owned_message(conversation["id"], edit_of)
            if target.get("role") != "user":
                raise HTTPException(status_code=422, detail={"code": "invalid_branch_target", "message": "edit_of must point to a user message."})
            tree_operation = "edit"
            tree_parent_id = target.get("parent_id")
            tree_context_leaf_id = target.get("parent_id")
            tree_context_explicit = True

    temporary_file_paths: list[str] = []
    uploaded_file_refs: list = []
    file_contexts: list[FileContext] = []

    try:
        if parsed_file_references:
            for reference in parsed_file_references:
                resolved = resolve_file_reference(reference)
                if resolved is None:
                    raise HTTPException(
                        status_code=400,
                        detail="The file reference could not be resolved by Gemini.",
                    )
                uploaded_file_refs.append(resolved)
                file_contexts.append(FileContext.from_gemini_file(resolved))
        else:
            (
                uploaded_file_refs,
                file_contexts,
                temporary_file_paths,
            ) = prepare_file_contexts(files=files, file_url=file_url)

        file_context = file_contexts[0] if file_contexts else None
        if file_context:
            file_context.instruction = message
            # Phase 8: SEMUA berkas terdaftar di prompt dan harus siap dibaca sebelum menjawab.
            file_context.files = build_roster(file_contexts)
            unreadable = wait_until_readable(uploaded_file_refs, lambda name: client.files.get(name=name), attempts=ready_attempts(uploaded_file_refs))
            if unreadable:
                raise HTTPException(
                    status_code=422,
                    detail="These files could not be read yet: " + ", ".join(unreadable) + ". Try uploading them again.",
                )

        # Berkas unggahan langsung (bukan file_url) berurutan sama dengan temporary_file_paths.
        upload_candidates = [
            {"name": upload.filename, "mime_type": upload.content_type, "path": path}
            for upload, path in zip(files or [], temporary_file_paths)
        ]

        if not is_incognito and not side_chat_mode and not conversation_id:
            # Percakapan baru hanya dibuat setelah seluruh berkas siap dibaca.
            conv_scope: dict[str, Any] = {}
            if team_id is not None:
                conv_scope["team_id"] = team_id
            if bot_id is not None:
                conv_scope["bot_id"] = bot_id
            conversation = get_or_create_conversation(
                conversation_id=None,
                **conv_scope,
            )
            if active_bot_policy is None and conversation.get("bot_id") is not None:
                import bot_policy as bot_policy_mod

                try:
                    active_bot_policy = bot_policy_mod.resolve_for_conversation(conversation, run_context.current().channel)
                except bot_policy_mod.BotPolicyError as exc:
                    raise HTTPException(status_code=exc.status_code, detail={"code": exc.code, "message": exc.message}) from None
            if model and provider_router.is_selectable(model):
                # Model pilihan di halaman awal (14b.10a-R): berlaku untuk percakapan baru ini saja, seperti `/model`.
                set_model_override(conversation["id"], model)
                conversation = {**conversation, "model_override": model}
                audit.record("conversation:model", "admin", "approved", summary="pilih model percakapan baru", detail={"conversation_id": conversation["id"], "from": None, "to": model}, actor="user")

        return dict(
            message=message,
            conversation=conversation,
            user_name=user_name,
            file_refs=uploaded_file_refs,
            file_context=file_context,
            temporary_file_paths=temporary_file_paths,
            incognito=is_incognito,
            client_history=client_history,
            upload_candidates=upload_candidates,
            protocol_version=negotiate_protocol(x_response_protocol),
            repair_block=(
                build_repair_block(parsed_repair) if (parsed_repair := parse_repair_hint(repair_hint)) else None
            ),
            tree_parent_id=tree_parent_id,
            tree_expected_leaf_id=tree_expected_leaf_id,
            tree_context_leaf_id=tree_context_leaf_id,
            tree_context_explicit=tree_context_explicit,
            tree_operation=tree_operation,
            skip_user_persist=skip_user_persist,
            side_chat_mode=side_chat_mode,
            side_chat_id=side_chat_id,
            active_bot_policy=active_bot_policy,
        )
    except BaseException:
        for path in temporary_file_paths:
            cleanup_temp_file(path)
        raise
