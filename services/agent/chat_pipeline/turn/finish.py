"""Selesaikan giliran: catatan Explain, penilaian goal, pembelajaran latar, judul otomatis (31e.5)."""

import logging
import asyncio
import goal as goals
from chat_pipeline.helpers import wait_briefly
from chat_pipeline.sse import _sse
from chat_pipeline.turn.state import TurnDeps, TurnState
from stream_runtime import run_in_executor_with_context

logger = logging.getLogger("chat_pipeline.stream_response")  # nama logger lama dipertahankan


async def run(st: TurnState, deps: TurnDeps):
    """Pekerjaan sesudah bingkai terminal terkirim."""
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
