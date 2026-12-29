"""Lanjutan sesudah kartu dijawab: konteks, loop model, simpan (31e.5)."""

import asyncio
import dataclasses
import logging
import time
from contextlib import aclosing
from types import SimpleNamespace
from typing import Any, Optional

import bot_policy as bot_policy_mod
from agent_context import assembler
import run_context
import steer_inbox
import tools_connect
import tools_local
import tools_plan
import tools_secret
from app_logging import _log_exception_frames
from artifact_tools import build_tool_artifacts
from capability_repair import report as capability_repair_report
from chat_pipeline.finalize import terminal_frame
from chat_pipeline.sse import _sse
from chat_pipeline.turn import resume_common as common
from chat_pipeline.turn.state import ResumeDeps, ResumeState
from chat_pipeline.turn.stream_items import accept_item, close_segments
from conversation_status import STATUS_GENERATING
from pending_tool_calls import PendingGenerationChanged
from request_context import begin_provider_call_count, begin_usage_context
from response_outline import enabled as outline_enabled, validate_outline
from rollout import COHORT_LEGACY
from store import db
from stream_runtime import aiter_in_thread, run_in_executor_with_context

logger = logging.getLogger("chat_pipeline.resume_response")  # nama logger lama dipertahankan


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


async def context(st: ResumeState, deps: ResumeDeps):
    """Kebijakan Bot, telemetry, jawaban pengguna, finalizer, dan status izin; ``st.stopped`` bila kebijakan menolak."""
    conversation_id = st.conversation_id
    telemetry = st.telemetry
    st.rollout_cohort = deps.begin_rollout_request()
    if st.rollout_cohort == COHORT_LEGACY:
        st.protocol_version = 1
        st.error_type = "error"

    resumable_state = st.resumable_state = st.pending["state"]
    common.carry_switches_in(st)
    st.side_chat_mode = bool(st.side_chat_id or resumable_state.get("side_chat_mode"))
    st.status_conversation_id = None if st.side_chat_mode else conversation_id
    st.effective_work_mode = resumable_state.get("work_mode") if isinstance(resumable_state.get("work_mode"), str) else None

    conv_row = await asyncio.to_thread(db.row, "SELECT team_id, bot_id, origin_channel, work_mode FROM conversations WHERE id = ?", (conversation_id,))
    if conv_row and conv_row.get("bot_id") is not None:
        try:
            st.policy = await asyncio.to_thread(bot_policy_mod.resolve_for_conversation, conv_row, run_context.current().channel)
        except bot_policy_mod.BotPolicyError as exc:
            yield _sse({"type": st.error_type, "message": exc.message, "code": exc.code})
            st.stopped = True
            return
        st.policy_ctx_token = run_context.set_current(dataclasses.replace(
            run_context.current(),
            conversation_id=conversation_id,
            team_id=st.policy.team_id,
            bot_id=st.policy.bot_id,
            bot_policy=st.policy,
            # kartu dari run jadwal dijawab di kanal lain: mode jadwal (tersimpan di percakapan) tetap membatasi giliran ini
            work_mode=conv_row["work_mode"] if conv_row["origin_channel"] == "scheduler" else run_context.current().work_mode,
        ))
    if st.status_conversation_id:
        await asyncio.to_thread(deps.goals.turn_started, st.status_conversation_id)  # 15.5-b: jawaban pengguna melanjutkan tujuan yang menunggu
    begin_provider_call_count()  # Phase 284 M2
    resume_ctx = run_context.current()
    begin_usage_context("chat", conversation_id, team_id=resume_ctx.team_id, bot_id=resume_ctx.bot_id)  # 14c-3, 35.4
    telemetry.record_route_values(
        route="ask_user_question_resume",
        model=resumable_state.get("model"),
        task_kind="TEXT",
    )
    telemetry.record_rollout(st.rollout_cohort, st.protocol_version)
    assembler.pin_profile(resumable_state.get(assembler.PROFILE_KEY))
    telemetry.record_prompt(
        resumable_state.get("system_instruction"),
        resumable_state.get("contents", []),
    )

    st.function_response = {
        "answers": [
            {
                "question": answer["question"],
                "selected": answer["selected"],
                **({"other_text": answer["other_text"]} if answer.get("other_text") else {}),
            }
            for answer in st.answers
        ]
    }

    await asyncio.to_thread(deps.set_ai_status, st.status_conversation_id, STATUS_GENERATING, unread=False)
    st.response_outline = (
        validate_outline(resumable_state.get("response_outline"))
        if outline_enabled() and st.rollout_cohort != COHORT_LEGACY else None
    )
    if st.response_outline is not None:
        yield _sse({"type": "status", "stage": "outlining"})
        yield _sse(st.response_outline)
    yield _sse({"type": "status", "stage": "generating"})

    common.start_finalizer(st, (["outlining"] if st.response_outline is not None else []) + ["generating"])
    async with aclosing(_apply_answer(st)) as frames:
        async for frame in frames:
            yield frame


async def _apply_answer(st: ResumeState):
    """Mode kerja dari rencana yang disetujui (side chat) dan keputusan izin pada tool call yang menunggu."""
    resumable_state = st.resumable_state
    saved_approval = st.saved_approval = resumable_state.get("approval") or {}
    if st.side_chat_mode:
        approved_target = _approved_plan_target(saved_approval, st.answers)
        if approved_target is not None:
            st.effective_work_mode = approved_target
            run_context.set_current(dataclasses.replace(run_context.current(), work_mode=st.effective_work_mode))
        elif st.effective_work_mode:
            run_context.set_current(dataclasses.replace(run_context.current(), work_mode=st.effective_work_mode))
    waiting_item = next((it for it in (resumable_state.get("tool_activity") or []) if isinstance(it, dict) and saved_approval.get("call_id") and saved_approval.get("tool") != "propose_plan" and it.get("id") == saved_approval["call_id"] and it.get("status") == "waiting_approval"), None)
    if waiting_item is not None:  # G4c: jawaban izin tersimpan pada tool call yang memintanya (bukan di memori UI)
        if saved_approval.get("tool") == "request_secret":  # 26.3: terisi atau batal ditentukan penanda server
            decision = "allow_once" if await asyncio.to_thread(tools_secret.saved_name, saved_approval, st.pending_id) else "deny"
        elif saved_approval.get("tool") == "request_connection":  # 26c.1: tersambung atau tidak ditentukan status server
            decision = "allow_once" if await asyncio.to_thread(tools_connect.is_connected, saved_approval) else "deny"
        else:
            decision = {"approve": "allow_once", "session": "allow_chat"}.get(tools_local.approval_choice(st.answers), "deny")
        st.finalizer.remember_call(saved_approval.get("call_id"), saved_approval.get("tool"), saved_approval.get("args"))  # 14c-5: argumen penuh untuk checkpoint Retry
        yield _sse(st.finalizer.activity.adopt_answered(waiting_item, decision, int(time.time() * 1000)))


async def run(st: ResumeState, deps: ResumeDeps):
    """Loop model sesudah jawaban; ``st.stopped`` berarti giliran berhenti di kartu berikutnya."""
    resumable_state = st.resumable_state
    telemetry = st.telemetry
    saved_approval = st.saved_approval
    agentic_tools = await common.resume_tools(st)

    retry_pending = False
    local_result = await asyncio.to_thread(deps._local_approval_result, saved_approval, st.answers, st.pending_id)
    local_artifacts = build_tool_artifacts(local_result.get("__artifact__")) if isinstance(local_result, dict) else []  # kartu berkas run_shell/write_file (25c.7)
    if isinstance(local_result, dict):
        local_result = {key: value for key, value in local_result.items() if key != "__artifact__"}  # bukan bagian hasil tool
    st.local_result = local_result
    local_source = (lambda: iter([("__tool_result__", saved_approval.get("tool"), local_result, saved_approval.get("call_id"), None), *(("__artifact__", built) for built in local_artifacts)])) if local_result is not None else None
    start = lambda: deps.resume_agentic_stream(  # noqa: E731
        resumable_state=resumable_state,
        function_response=st.function_response,
        tool_dispatcher=deps._make_agentic_dispatcher(risk=common.dispatcher_risk(st)),
        tools=agentic_tools,
        telemetry=telemetry,
        transient_retries=1,
        patient_window_seconds=deps.PATIENT_RETRY_WINDOW_SECONDS,
        pending_id=st.pending_id,
        checkpoint_sink=st.checkpoint_sink,
    )
    async with aclosing(aiter_in_thread(local_source or common.gated(st, deps.gated_agentic_stream, start))) as agentic_items:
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
                async with aclosing(_pause(st, deps, item)) as frames:
                    async for frame in frames:
                        yield frame
                st.stopped = True
                return

            for frame in accept_item(st.finalizer, st.stages, telemetry, item):
                yield frame
            if st.finalizer.halted:
                break


async def _pause(st: ResumeState, deps: ResumeDeps, item: tuple):
    """Jeda lagi: kartu baru menggantikan checkpoint yang sedang diklaim."""
    _, paused_tool_name, paused_args, new_resumable_state = item
    resumable_state = st.resumable_state
    side_chat_id = st.side_chat_id
    # Ikatan pohon percakapan harus ikut ke kartu berikutnya: tanpa ini kartu kedua dalam satu tugas (mis. list_dir lalu move_files)
    # tidak dikenali ``public_pending_question`` sehingga Telegram menjawab "no longer open" dan kartu tidak bisa dipulihkan (T16-21).
    for tree_key in ("tree_parent_id", "tree_expected_leaf_id", "side_chat_mode", "side_chat_id", "side_user_message", "tainted_by"):
        if resumable_state.get(tree_key) is not None and tree_key not in new_resumable_state:
            new_resumable_state[tree_key] = resumable_state[tree_key]
    if st.effective_work_mode is not None:
        new_resumable_state["work_mode"] = st.effective_work_mode
    common.carry_contract(st, new_resumable_state)
    for frame in close_segments(st.finalizer, st.v2):
        yield frame
    common.carry_outputs(st, new_resumable_state)
    # RPC mengunci conversation→checkpoint, merotasi id, lalu
    # menjadikan checkpoint baru pending dalam satu transaksi.
    new_pending_id = await asyncio.to_thread(
        deps.save_pending_tool_call,
        conversation_id=st.conversation_id,
        tool_name=paused_tool_name,
        state=new_resumable_state,
        expected_pending_id=st.pending_id,
        attempt_id=st.attempt_id,
        questions=paused_args.get("questions"),
        **({"side_chat_id": side_chat_id} if side_chat_id is not None else {}),
    )
    st.checkpoint_resolved = True
    st.telemetry.mark_paused()
    st.status_settled = True
    yield _sse({
        "type": "ask_user_question",
        "pending_id": new_pending_id,
        "conversation_id": st.conversation_id,
        **({"side_chat_id": side_chat_id} if side_chat_id else {}),
        "questions": paused_args.get("questions", []),
    })
    # Jeda ulang membuat baris baru dengan id baru; id itu dikirim ke klien lewat event ask_user_question di atas.


async def save(st: ResumeState, deps: ResumeDeps, turn_duration_ms):
    """Finalisasi, simpan jawaban bersama checkpoint, bingkai terminal, lalu belajar."""
    resumable_state = st.resumable_state
    finalizer = st.finalizer
    telemetry = st.telemetry
    conversation_id, pending_id, attempt_id, side_chat_id = st.conversation_id, st.pending_id, st.attempt_id, st.side_chat_id
    stages, v2 = st.stages, st.v2
    plan_summary = resumable_state.get("plan_summary")

    if not st.side_chat_mode:
        leftover_steer = steer_inbox.clear(conversation_id)
        if leftover_steer:
            yield _sse({"type": "steer_unused", "items": leftover_steer})  # 14c-6
    for event in finalizer.iter_end_text():
        yield _sse(event)
    if isinstance(plan_summary, dict):
        # Resume tidak melakukan repair (konteks parsial), namun gap tetap diperiksa jika kontrak plan tersedia.
        gaps = finalizer.conformance_gaps(SimpleNamespace(**plan_summary))
        telemetry.record_capability_repair(capability_repair_report(gaps, None, enabled_flag=False))
    for event in finalizer.iter_empty_notice() if st.local_result is None else ():  # tolak lokal: tanpa teks model memang disengaja
        yield _sse(event)
    final_events, finalized = finalizer.finalize()
    earlier_models, artifacts_list, persist_segments = common.merge_artifacts(st, finalized)
    if not v2 and earlier_models:
        final_events = [event for event in final_events if event.get("type") != "artifacts"]
        final_events.append({"type": "artifacts", "artifacts": [item.model_dump() for item in artifacts_list]})
    for event in final_events:
        yield _sse(event)
    clean_message, persist_segments = common.prepend_partial(st, finalized.content, persist_segments)
    earlier_activity = common.earlier_activity(st)
    finalizer.activity.items[:0] = earlier_activity  # aktivitas sebelum jeda mendahului yang sesudahnya
    web_sources = finalized.web_sources
    images = finalized.images
    turn_duration = turn_duration_ms(telemetry)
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
            deps.finalize_pending_tool_call,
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
                "context_log": usage_summary.get("context_log"),
                "response_protocol_version": 2 if v2 else None,
                "parent_id": resumable_state.get("tree_parent_id"),
            },
            receipt,
            unread=not st.side_chat_mode,
            **({"side_chat_id": side_chat_id} if side_chat_id is not None else {}),
        )
        if finalized_row.get("outcome") != "finalized" or not isinstance(finalized_row.get("receipt"), dict):
            raise PendingGenerationChanged(str(finalized_row.get("outcome")))
        canonical_receipt = finalized_row["receipt"]
        assistant_message_id = canonical_receipt.get("message_id")
        st.checkpoint_resolved = True
    except Exception:
        save_failed = True
        logger.error(f"ASK-USER-RESPONSE SAVE ERROR (conversation_id={conversation_id}):")
        _log_exception_frames()

    # Finalisasi sukses telah mengubah status dalam transaksi. Bila gagal,
    # hanya attempt yang masih menjadi pemilik boleh melepas checkpoint.
    if save_failed:
        try:
            await asyncio.to_thread(deps.release_pending_tool_call, conversation_id, pending_id, attempt_id)
            st.checkpoint_resolved = True
        except Exception as exc:
            logger.warning("checkpoint ask_user gagal dilepas (%s)", type(exc).__name__)
    st.status_settled = st.checkpoint_resolved

    if not save_failed and canonical_receipt is not None:
        created_at = await asyncio.to_thread(db.scalar, "SELECT created_at FROM messages WHERE id = ?", (assistant_message_id,)) if assistant_message_id else None
        yield _sse(terminal_frame(st.protocol_version, {**canonical_receipt, "created_at": created_at, "memory_used": canonical_receipt.get("memory_used") or []}, include_v1_protocol_fields=False))  # 14b.B4e: sama dengan frame akhir stream utama
    else:
        yield _sse({"type": st.error_type, "message": "Sorry, your answer could not be saved. Please send it again."})
    telemetry.mark_final(clean_message)

    if not save_failed and st.status_conversation_id and await asyncio.to_thread(deps.goals.begin_judging, st.status_conversation_id):
        run_in_executor_with_context(asyncio.get_running_loop(), deps.goals.judge_after_turn, st.status_conversation_id, "", clean_message, [], telemetry.turn_tokens())

    async with aclosing(_learn(st, deps, clean_message, earlier_activity, save_failed, assistant_message_id)) as frames:
        async for frame in frames:
            yield frame


async def _learn(st: ResumeState, deps: ResumeDeps, clean_message: str, earlier_activity: list, save_failed: bool, assistant_message_id: Any):
    """21.5 (A2/AB-07-03): giliran yang diselesaikan lewat kartu juga dipelajari, lewat pintu yang sama dengan stream utama."""
    resumable_state = st.resumable_state
    conversation_id, side_chat_id = st.conversation_id, st.side_chat_id
    learning_turn = deps.learning_turn
    if st.side_chat_mode:
        resume_message = str(resumable_state.get("side_user_message") or "") or await asyncio.to_thread(
            learning_turn.last_owner_message, conversation_id, side_chat_id=side_chat_id
        )
        combined_trace = [
            (str(item.get("name") or item.get("tool")), item.get("status") != "error")
            for item in earlier_activity
            if isinstance(item, dict) and (item.get("name") or item.get("tool"))
        ] + list(getattr(st.finalizer, "tool_trace", []) or [])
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
            resume_message, clean_message, list(getattr(st.finalizer, "tool_trace", []) or []), [], conversation_id,
            owner_turn=bool(resume_message), incognito=False, save_failed=save_failed, side_chat=False, message_id=assistant_message_id,
        )

    learning_frame = await learning_turn.update_frame(learning_thread, assistant_message_id)
    if learning_frame:
        yield _sse(learning_frame)
