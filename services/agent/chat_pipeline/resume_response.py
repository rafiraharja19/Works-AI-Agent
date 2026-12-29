"""Lanjutan turn yang dijeda tool ask_user_question: klaim/validasi state dan generator SSE resume (Phase 266)."""

import asyncio
import json
import logging
from contextlib import aclosing
from typing import Any, Optional

import goal as goals
import learning_turn
import run_context
import side_chat
import tools_local
from app_logging import _log_exception_frames
from chat_pipeline.helpers import _make_agentic_dispatcher
from chat_pipeline.finalize import ResponseFinalizer, terminal_frame  # noqa: F401 - ResponseFinalizer ditambal tes lewat modul ini
from chat_pipeline.sse import _sse
from chat_pipeline.turn import resume_card, resume_loop
from chat_pipeline.turn.resume_common import _grounding_texts  # noqa: F401 - dipakai tes lewat modul ini
from chat_pipeline.turn.state import ResumeDeps, ResumeState
from providers.errors import error_frame_code, upstream_diagnostic, with_reason
from chat_pipeline.stream_response import _maybe_schedule_auto_continue, _schedule_stream_idle
from conversation_status import set_ai_status
from store import db
from conversations import advance_active_leaf, get_active_path, get_or_create_conversation, insert_message, touch_conversation
from fastapi import HTTPException
from gemini_client import PATIENT_RETRY_WINDOW_SECONDS, continue_agentic_loop, resume_agentic_stream
from stream_runtime import run_in_executor_with_context
from pending_tool_calls import (
    ResumeInProgress,
    PendingBranchChanged,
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
from quality_gate import gated_agentic_stream
from response_telemetry import MAX_MODEL_SWITCHES, ResponseTelemetry, sanitize_model_switch
from resume_guard import validate_auto_continue_state, validate_resumable_state
from rollout import begin_request as begin_rollout_request
from schemas import AskUserQuestionResponseRequest

logger = logging.getLogger(__name__)


def _turn_duration_ms(telemetry: object) -> Optional[int]:
    """R4a: durasi giliran dari backend (jumlah durasi percobaan provider); tidak pernah melempar."""
    try:
        value = telemetry.message_usage().get("duration_ms")  # type: ignore[attr-defined]
        return int(value) if value is not None else None
    except Exception:  # noqa: BLE001
        return None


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

    deps = _resume_deps()
    conversation_id = pending["conversation_id"]
    side_chat_id = pending.get("side_chat_id")
    # Phase 284 M1: checkpoint (baris jeda yang diklaim) dihapus hanya setelah jawaban tersimpan atau digantikan jeda baru;
    # selain itu dikembalikan ke `pending` di `finally` agar pengguna bisa mengirim ulang jawabannya.
    pending_id = pending.get("id")
    attempt_id = pending.get("attempt_id")
    st = ResumeState(
        pending=pending,
        answers=answers,
        conversation_id=conversation_id,
        side_chat_id=side_chat_id,
        side_chat_mode=bool(side_chat_id),
        status_conversation_id=None if side_chat_id else conversation_id,
        pending_id=pending_id,
        attempt_id=attempt_id,
        protocol_version=protocol_version,
        telemetry=ResponseTelemetry(),  # dibuat sebelum try: finally selalu memancarkannya
        error_type="response_error" if protocol_version >= 2 else "error",  # 14b.B4e: v2 memakai response_error seperti stream utama
        checkpoint_sink={},
    )
    heartbeat = asyncio.create_task(lease_heartbeat(conversation_id, pending_id, attempt_id)) if attempt_id and pending_id else None

    try:  # blok persiapan ikut di dalam try: galat di sini tetap melepas checkpoint yang diklaim (21.7-10, AB-02-04)
        async with aclosing(resume_card.context(st, deps)) as frames:
            async for frame in frames:
                yield frame
        if st.stopped:
            return
        async with aclosing(resume_card.run(st, deps)) as frames:
            async for frame in frames:
                yield frame
        if st.stopped:
            return
        async with aclosing(resume_card.save(st, deps, _turn_duration_ms)) as frames:
            async for frame in frames:
                yield frame

    except asyncio.CancelledError:
        st.telemetry.mark_cancelled()
        if st.finalizer is not None and pending_id and attempt_id and not st.checkpoint_resolved:
            # 14c-6: Stop pada giliran yang dilanjutkan = giliran selesai (dihentikan), bukan izin yang kembali menunggu: perintah sudah sempat
            # berjalan, jadi kartu yang muncul lagi akan menjalankannya dua kali. Aktivitas dan teks parsial disimpan, status kembali idle.
            _schedule_stopped_finalize(conversation_id, pending_id, attempt_id, st.resumable_state, st.finalizer, st.stages, st.v2, side_chat_id=side_chat_id, telemetry=st.telemetry)
            st.checkpoint_resolved = True
            st.status_settled = True
        raise

    except GeneratorExit:
        st.telemetry.mark_disconnected()
        raise

    except (ConnectionError, BrokenPipeError):
        st.telemetry.mark_disconnected()
        raise

    except Exception as exc:
        st.telemetry.mark_error(exc)
        diag = upstream_diagnostic(exc)
        logger.error("ASK-USER-RESPONSE ERROR: %s%s", type(exc).__name__, f" ({diag})" if diag else "")
        _log_exception_frames()
        async with aclosing(_ask_user_failure_frames(st, exc)) as frames:
            async for frame in frames:
                yield frame

    finally:
        if st.policy_ctx_token is not None:
            run_context._current.reset(st.policy_ctx_token)
        if heartbeat is not None:
            heartbeat.cancel()
        if st.finalizer is not None:
            st.finalizer.close_diagram()
        if not st.status_settled and st.status_conversation_id:
            _schedule_stream_idle(st.status_conversation_id)
        if not st.checkpoint_resolved and attempt_id:
            _schedule_checkpoint_release(conversation_id, pending_id, attempt_id)
        st.telemetry.emit()


async def _ask_user_failure_frames(st: ResumeState, exc: Exception):
    """Coba jadwalkan lanjut otomatis dari checkpoint terakhir, lalu kirim bingkai galat."""
    resumable_state = st.resumable_state
    conversation_id = st.conversation_id
    ac_frame = None
    if not st.side_chat_mode and resumable_state is not None and st.checkpoint_sink.get("resume_state"):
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
            checkpoint_sink=st.checkpoint_sink,
            user_message_id=str(ac_user_msg_id) if ac_user_msg_id else None,
            expected_leaf_id=resumable_state.get("tree_expected_leaf_id"),
            attempt=0,
            finalizer=st.finalizer,
            response_outline=st.response_outline,
            calc_tool_mode=bool(resumable_state.get("calc_tool_mode")),
            tree_parent_id=resumable_state.get("tree_parent_id"),
            tree_expected_leaf_id=resumable_state.get("tree_expected_leaf_id"),
            earlier_partial=resumable_state.get("partial_text"),
            earlier_activity=resumable_state.get("tool_activity"),
            earlier_artifacts=resumable_state.get("earlier_artifacts"),
            earlier_switches=st.earlier_switches,
        )
    if st.finalizer is not None:
        for event in st.finalizer.close_diagram():
            yield _sse(event)
    if ac_frame is not None:
        if st.pending_id and st.attempt_id and not st.checkpoint_resolved:
            try:
                await asyncio.to_thread(
                    db.execute,
                    "DELETE FROM pending_tool_calls WHERE id = ? AND conversation_id = ? AND attempt_id = ?",
                    (st.pending_id, conversation_id, st.attempt_id),
                )
                st.checkpoint_resolved = True
            except Exception as del_exc:  # noqa: BLE001
                logger.warning("hapus checkpoint ask_user setelah auto-continue gagal (%s)", type(del_exc).__name__)
        yield _sse(ac_frame)
    yield _sse({
        "type": st.error_type,
        "message": with_reason("Sorry, something went wrong while processing your answer.", exc),
        "code": await asyncio.to_thread(_answer_error_code, exc),
    })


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
        "fallback_from": fallback_from, "model_switches": switches, "context_log": usage_summary.get("context_log"),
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


def _resume_deps() -> ResumeDeps:
    """Nama dibaca dari modul ini saat giliran dimulai, jadi tambalan test di sini tetap berlaku."""
    return ResumeDeps(
        PATIENT_RETRY_WINDOW_SECONDS=PATIENT_RETRY_WINDOW_SECONDS,
        _make_agentic_dispatcher=_make_agentic_dispatcher,
        _local_approval_result=_local_approval_result,
        advance_active_leaf=advance_active_leaf,
        begin_rollout_request=begin_rollout_request,
        continue_agentic_loop=continue_agentic_loop,
        finalize_pending_tool_call=finalize_pending_tool_call,
        gated_agentic_stream=gated_agentic_stream,
        goals=goals,
        insert_message=insert_message,
        learning_turn=learning_turn,
        release_pending_tool_call=release_pending_tool_call,
        resume_agentic_stream=resume_agentic_stream,
        save_pending_tool_call=save_pending_tool_call,
        set_ai_status=set_ai_status,
        touch_conversation=touch_conversation,
    )


async def _auto_continue_failure_frames(st: ResumeState, exc: Exception):
    """Jadwalkan percobaan berikutnya bila bisa, lalu kirim bingkai galat."""
    resumable_state = st.resumable_state
    task = st.task
    ac_frame = None
    if resumable_state is not None:
        ac_frame = await asyncio.to_thread(
            _maybe_schedule_auto_continue,
            conversation={"id": st.conversation_id},
            incognito=False,
            side_chat_mode=False,
            checkpoint_sink=st.checkpoint_sink,
            user_message_id=task.get("user_message_id"),
            expected_leaf_id=task.get("expected_leaf_id"),
            attempt=int(task.get("attempt") or 1),
            finalizer=st.finalizer,
            response_outline=st.response_outline,
            calc_tool_mode=bool(resumable_state.get("calc_tool_mode")),
            tree_parent_id=resumable_state.get("tree_parent_id"),
            tree_expected_leaf_id=task.get("expected_leaf_id") or resumable_state.get("tree_expected_leaf_id"),
            earlier_partial=resumable_state.get("partial_text"),
            earlier_activity=resumable_state.get("tool_activity"),
            earlier_artifacts=resumable_state.get("earlier_artifacts"),
            earlier_switches=st.earlier_switches,
            current_task_id=task.get("id"),
        )
    if st.finalizer is not None:
        for event in st.finalizer.close_diagram():
            yield _sse(event)
    if ac_frame is not None:
        yield _sse(ac_frame)
    yield _sse({
        "type": st.error_type,
        "message": with_reason("Sorry, auto-continue failed while resuming your message.", exc),
        "code": await asyncio.to_thread(error_frame_code, exc),
    })


async def _stream_auto_continue_loop(task: dict, protocol_version: int = 2):
    """Lanjutkan checkpoint ``auto_continue`` (``mode == 'resume_loop'``, K31b-1 = Opsi A).

    Tidak pernah menjalankan ulang tool berefek samping yang sudah selesai karena seluruh ``tool_result`` telah tersimpan
    di ``resume_state['contents']``. Selalu tunduk pada ``work_mode`` dan ``approval_policy`` asli percakapan.
    """
    deps = _resume_deps()
    st = ResumeState(
        task=task,
        conversation_id=task["conversation_id"],
        protocol_version=protocol_version,
        telemetry=ResponseTelemetry(),
        error_type="response_error" if protocol_version >= 2 else "error",
        checkpoint_sink={},
    )

    try:
        st.resumable_state = validate_auto_continue_state(json.loads(task.get("resume_state_json") or "{}"))
        async with aclosing(resume_loop.context(st, deps)) as frames:
            async for frame in frames:
                yield frame
        async with aclosing(resume_loop.run(st, deps)) as frames:
            async for frame in frames:
                yield frame
        if st.stopped:
            return
        async with aclosing(resume_loop.save(st, deps, _turn_duration_ms)) as frames:
            async for frame in frames:
                yield frame

    except asyncio.CancelledError:
        st.telemetry.mark_cancelled()
        raise
    except Exception as exc:
        st.telemetry.mark_error(exc)
        diag = upstream_diagnostic(exc)
        logger.error("AUTO-CONTINUE RESUME ERROR: %s%s", type(exc).__name__, f" ({diag})" if diag else "")
        _log_exception_frames()
        async with aclosing(_auto_continue_failure_frames(st, exc)) as frames:
            async for frame in frames:
                yield frame
    finally:
        if st.run_ctx_token is not None:
            run_context._current.reset(st.run_ctx_token)
        if st.policy_ctx_token is not None:
            run_context._current.reset(st.policy_ctx_token)
        if st.finalizer is not None:
            st.finalizer.close_diagram()
        if not st.status_settled:
            _schedule_stream_idle(st.conversation_id)
        st.telemetry.emit()
