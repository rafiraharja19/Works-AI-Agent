"""Lanjut otomatis dari checkpoint ``resume_loop``: konteks, loop model, simpan (31e.5)."""

import asyncio
import dataclasses
from contextlib import aclosing

import bot_policy as bot_policy_mod
from agent_context import assembler
import run_context
import work_mode as work_mode_mod
from chat_pipeline.finalize import persist_response, terminal_frame
from chat_pipeline.sse import _sse
from chat_pipeline.turn import resume_common as common
from chat_pipeline.turn.state import ResumeDeps, ResumeState
from chat_pipeline.turn.stream_items import accept_item, close_segments
from conversation_status import STATUS_AWAITING_INPUT, STATUS_GENERATING, STATUS_IDLE
from request_context import begin_provider_call_count, begin_usage_context
from response_outline import enabled as outline_enabled, validate_outline
from rollout import COHORT_LEGACY
from store import db
from stream_runtime import aiter_in_thread


async def context(st: ResumeState, deps: ResumeDeps):
    """Kebijakan Bot, mode kerja sekarang, telemetry, dan status generating."""
    resumable_state = st.resumable_state
    conversation_id = st.conversation_id
    telemetry = st.telemetry
    st.rollout_cohort = deps.begin_rollout_request()
    if st.rollout_cohort == COHORT_LEGACY:
        st.protocol_version = 1
        st.error_type = "error"
    common.carry_switches_in(st)

    conv_row = await asyncio.to_thread(db.row, "SELECT team_id, bot_id, work_mode FROM conversations WHERE id = ?", (conversation_id,))
    if conv_row and conv_row.get("bot_id") is not None:
        st.policy = await asyncio.to_thread(bot_policy_mod.resolve_for_conversation, conv_row, run_context.current().channel)
        st.policy_ctx_token = run_context.set_current(dataclasses.replace(
            run_context.current(),
            conversation_id=conversation_id,
            team_id=st.policy.team_id,
            bot_id=st.policy.bot_id,
            bot_policy=st.policy,
        ))

    # Selalu ikuti work_mode aktual percakapan (tidak pernah menaikkan hak izin).
    raw_tainted = resumable_state.get("tainted_by")
    tainted_by = raw_tainted.strip()[:80] if isinstance(raw_tainted, str) and raw_tainted.strip() else None
    st.actual_mode = await asyncio.to_thread(work_mode_mod.get, conversation_id)
    if not work_mode_mod.allowed_for_channel(st.actual_mode, run_context.current().channel):
        st.actual_mode = work_mode_mod.DEFAULT_MODE
    ctx_now = run_context.current()
    if tainted_by and ctx_now.task_id:
        run_context.mark_tainted(tainted_by)
    merged_outcome = ctx_now.outcome if ctx_now.task_id else (
        {**ctx_now.outcome, run_context.TAINT_KEY: tainted_by}
        if tainted_by and not ctx_now.outcome.get(run_context.TAINT_KEY)
        else ctx_now.outcome
    )
    st.run_ctx_token = run_context.set_current(dataclasses.replace(
        ctx_now,
        conversation_id=conversation_id,
        work_mode=st.actual_mode,
        outcome=merged_outcome,
    ))

    begin_provider_call_count()
    begin_usage_context("chat", conversation_id)
    telemetry.record_route_values(
        route="auto_continue_resume",
        model=resumable_state.get("model"),
        task_kind="TEXT",
    )
    telemetry.record_rollout(st.rollout_cohort, st.protocol_version)
    assembler.pin_profile(resumable_state.get(assembler.PROFILE_KEY))
    telemetry.record_prompt(
        resumable_state.get("system_instruction"),
        resumable_state.get("contents", []),
    )

    await asyncio.to_thread(deps.set_ai_status, conversation_id, STATUS_GENERATING, unread=False)
    yield _sse({"type": "status", "stage": "generating", "conversation_id": conversation_id})


async def run(st: ResumeState, deps: ResumeDeps):
    """Loop model dari checkpoint; ``st.stopped`` berarti giliran berhenti di kartu."""
    resumable_state = st.resumable_state
    telemetry = st.telemetry
    common.start_finalizer(st, ["generating"])
    agentic_tools = await common.resume_tools(st)
    st.response_outline = (
        validate_outline(resumable_state.get("response_outline"))
        if outline_enabled() and st.rollout_cohort != COHORT_LEGACY else None
    )

    start = lambda: deps.continue_agentic_loop(  # noqa: E731
        resumable_state=resumable_state,
        tool_dispatcher=deps._make_agentic_dispatcher(risk=common.dispatcher_risk(st)),
        tools=agentic_tools,
        telemetry=telemetry,
        transient_retries=1,
        patient_window_seconds=deps.PATIENT_RETRY_WINDOW_SECONDS,
        checkpoint_sink=st.checkpoint_sink,
    )
    retry_pending = False
    async with aclosing(aiter_in_thread(common.gated(st, deps.gated_agentic_stream, start))) as agentic_items:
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
    """Jeda lagi: simpan kartu baru beserta teks dan aktivitas sebelumnya."""
    _, paused_tool_name, paused_args, new_resumable_state = item
    resumable_state = st.resumable_state
    finalizer = st.finalizer
    for tree_key in ("tree_parent_id", "tree_expected_leaf_id", "tainted_by"):
        if resumable_state.get(tree_key) is not None and tree_key not in new_resumable_state:
            new_resumable_state[tree_key] = resumable_state[tree_key]
    new_resumable_state["work_mode"] = st.actual_mode
    common.carry_contract(st, new_resumable_state)
    earlier_activity = common.earlier_activity(st)
    if earlier_activity or finalizer.activity.items:
        new_resumable_state["tool_activity"] = (earlier_activity + list(finalizer.activity.items))[:100]
    combined_partial = "\n\n".join(
        p for p in ((resumable_state.get("partial_text") or "").strip(), finalizer.accumulated.strip()) if p
    )
    if combined_partial:
        new_resumable_state["partial_text"] = combined_partial[:20000]
    common.carry_outputs(st, new_resumable_state)
    for frame in close_segments(finalizer, st.v2):
        yield frame
    new_pending_id = await asyncio.to_thread(
        deps.save_pending_tool_call,
        conversation_id=st.conversation_id,
        tool_name=paused_tool_name,
        state=new_resumable_state,
        questions=paused_args.get("questions"),
    )
    st.telemetry.mark_paused()
    await asyncio.to_thread(deps.set_ai_status, st.conversation_id, STATUS_AWAITING_INPUT)
    await asyncio.to_thread(deps.goals.mark_waiting, st.conversation_id)
    st.status_settled = True
    yield _sse({
        "type": "ask_user_question",
        "pending_id": new_pending_id,
        "conversation_id": st.conversation_id,
        "questions": paused_args.get("questions", []),
    })


async def save(st: ResumeState, deps: ResumeDeps, turn_duration_ms):
    """Finalisasi, simpan jawaban, status idle, bingkai terminal."""
    from tree_mode import enabled as tree_mode_enabled

    resumable_state = st.resumable_state
    finalizer = st.finalizer
    telemetry = st.telemetry
    conversation_id = st.conversation_id
    task = st.task
    for event in finalizer.iter_end_text():
        yield _sse(event)
    for event in finalizer.iter_empty_notice():
        yield _sse(event)
    final_events, finalized = finalizer.finalize()
    _, artifacts_list, persist_segments = common.merge_artifacts(st, finalized)
    for event in final_events:
        yield _sse(event)
    clean_message, persist_segments = common.prepend_partial(st, finalized.content, persist_segments)
    finalizer.activity.items[:0] = common.earlier_activity(st)
    usage_summary = telemetry.message_usage()
    actual_model = usage_summary.get("actual_model") or resumable_state.get("model")
    turn_duration = turn_duration_ms(telemetry)
    assistant_message = await persist_response(
        deps.insert_message,
        conversation_id=conversation_id,
        role="assistant",
        content=clean_message,
        model=actual_model,
        route="auto_continue_resume",
        stages=st.stages + ["saving"],
        artifacts=[item.model_dump() for item in artifacts_list] if artifacts_list else None,
        web_sources=finalized.web_sources,
        images=finalized.images,
        segments=persist_segments,
        response_protocol_version=2 if st.v2 else None,
        parent_id=resumable_state.get("tree_parent_id") if tree_mode_enabled() else None,
        usage={**usage_summary, "final_status": "done"},
        tool_activity=finalizer.activity.items or None,
        reasoning=finalizer.reasoning or None,
        reasoning_duration_ms=finalizer.reasoning_duration_ms,
        reasoning_text_offset=finalizer.reasoning_offset,
    )
    if tree_mode_enabled():
        await asyncio.to_thread(
            deps.advance_active_leaf,
            conversation_id,
            task.get("expected_leaf_id") or resumable_state.get("tree_expected_leaf_id"),
            assistant_message["id"],
        )
    await asyncio.to_thread(deps.touch_conversation, conversation_id)
    await asyncio.to_thread(deps.set_ai_status, conversation_id, STATUS_IDLE, unread=True)
    st.status_settled = True
    yield _sse(terminal_frame(st.protocol_version, {
        "segments": persist_segments,
        "artifacts": [item.model_dump(mode="json") for item in artifacts_list] if st.v2 and artifacts_list else None,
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
