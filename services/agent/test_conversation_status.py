"""Uji status AI per percakapan untuk lampu sidebar (Phase 175): helper `conversation_status` + penulisan di alur SSE.

Model/DB dipalsukan; tanpa jaringan. Jalankan dari Backend/ai: python -m unittest test_conversation_status
"""

import asyncio
import json
import os
import unittest
from test_support_patching import patch_main
from unittest import mock

import conversation_status as cs
import main
from chat_pipeline import resume_response
from chat_pipeline import stream_response
from test_response_protocol_stream import FakeMemory


class HelperTests(unittest.TestCase):
    """Penulisan status pada SQLite :memory: sungguhan."""

    def setUp(self):
        from store import db

        db.reset(":memory:")
        self.addCleanup(db.close)
        self.db = db
        self.cid = db.insert("conversations", {})["id"]

    def state(self):
        return self.db.row("SELECT ai_status, unread, updated_at FROM conversations WHERE id = ?", (self.cid,))

    def test_writes_status_and_unread(self):
        self.assertTrue(cs.set_ai_status(self.cid, "u1", cs.STATUS_GENERATING, unread=True))
        row = self.state()
        self.assertEqual((row["ai_status"], row["unread"]), ("generating", True))

    def test_unread_omitted_when_none(self):
        cs.set_ai_status(self.cid, "u1", cs.STATUS_GENERATING, unread=True)
        cs.set_ai_status(self.cid, "u1", cs.STATUS_IDLE)
        row = self.state()
        self.assertEqual((row["ai_status"], row["unread"]), ("idle", True))

    def test_status_change_does_not_move_conversation_in_the_sidebar(self):
        self.db.execute("UPDATE conversations SET title = 'judul' WHERE id = ?", (self.cid,))
        before = self.state()["updated_at"]
        cs.set_ai_status(self.cid, "u1", cs.STATUS_GENERATING, unread=False)
        cs.set_ai_status(self.cid, "u1", cs.STATUS_IDLE, unread=True)
        self.assertEqual(self.state()["updated_at"], before)

    def test_incognito_has_no_conversation_so_no_write(self):
        self.assertFalse(cs.set_ai_status(None, "u1", cs.STATUS_GENERATING))
        self.assertEqual(self.db.scalar("SELECT count(*) FROM conversations WHERE ai_status <> 'idle'"), 0)

    def test_unknown_conversation_reports_false(self):
        self.assertFalse(cs.set_ai_status("tidak-ada", "u1", cs.STATUS_IDLE))

    def test_invalid_status_fails_softly_and_never_raises(self):
        self.assertFalse(cs.set_ai_status(self.cid, "u1", "bukan-status"))
        self.assertEqual(self.state()["ai_status"], "idle")
        with mock.patch.object(cs.db, "execute", side_effect=RuntimeError("db mati")):
            self.assertFalse(cs.set_ai_status(self.cid, "u1", cs.STATUS_IDLE))

    def test_stale_reset_sweeps_old_generating_rows_and_returns_count(self):
        stale, fresh = self.cid, self.db.insert("conversations", {})["id"]
        for cid in (stale, fresh):
            self.db.execute("UPDATE conversations SET ai_status = 'generating' WHERE id = ?", (cid,))
        self.db.execute("UPDATE conversations SET ai_status_at = ? WHERE id = ?", (self.db.now_iso(-25 * 60), stale))
        with mock.patch.dict(os.environ, {"AI_STATUS_STALE_MINUTES": "20"}):
            self.assertEqual(cs.reset_stale_ai_status(), 1)
        self.assertEqual(self.db.row("SELECT ai_status FROM conversations WHERE id = ?", (stale,))["ai_status"], "idle")
        self.assertEqual(self.db.row("SELECT ai_status FROM conversations WHERE id = ?", (fresh,))["ai_status"], "generating")
        with mock.patch.dict(os.environ, {"AI_STATUS_STALE_MINUTES": "2"}):
            self.db.execute("UPDATE conversations SET ai_status_at = ? WHERE id = ?", (self.db.now_iso(-300), fresh))
            self.assertEqual(cs.reset_stale_ai_status(), 1)

    def test_stale_reset_failure_returns_zero(self):
        with mock.patch.object(cs.rpc, "reset_stale_ai_status", side_effect=RuntimeError("db mati")):
            self.assertEqual(cs.reset_stale_ai_status(), 0)

    def test_stale_sweeper_loop_runs_reset_and_waits(self):
        sweeps = []

        async def run():
            with mock.patch.object(cs, "reset_stale_ai_status", side_effect=lambda: sweeps.append(1) or 2), \
                    mock.patch.object(cs.asyncio, "sleep", side_effect=asyncio.CancelledError):
                with self.assertRaises(asyncio.CancelledError):
                    await cs.stale_sweeper_loop()

        asyncio.run(run())
        self.assertEqual(sweeps, [1])


def _frames(raw_frames):
    out = []
    for raw in raw_frames:
        line = raw.strip()
        if line.startswith("data:"):
            out.append(json.loads(line[5:]))
    return out


def _chat_patches(calls, stream, insert):
    return [
        patch_main("generate_agentic_stream", stream),
        patch_main("get_recent_messages", lambda **kw: []),
        patch_main("list_conversation_files", lambda *a, **k: []),
        patch_main("touch_conversation", lambda *a, **k: None),
        patch_main("schedule_summary_refresh", lambda *a, **k: None),
        patch_main("preferences_block_for", lambda *a, **k: ""),
        patch_main("AccountMemory", FakeMemory),
        patch_main("insert_message", insert),
        patch_main("_maybe_generate_title", lambda **k: None),
        patch_main("save_pending_tool_call", lambda **k: "pending-1"),
        patch_main("set_ai_status", lambda cid, uid, status, unread=None, client=None: calls.append((cid, status, unread))),
        mock.patch.dict(os.environ, {"AI_CANARY_MODE": "all"}),
    ]


def run_chat(stream, incognito=False, close_after=None, insert=None):
    calls = []
    patches = _chat_patches(calls, stream, insert or (lambda **kw: {"id": "m-1"}))

    async def collect():
        frames = []
        gen = stream_response._stream_chat_response(
            message="halo",
            conversation={"id": None if incognito else "c1", "running_summary": None},
            user_name="Uji",
            file_refs=[],
            file_context=None,
            current_user={"user_id": "u1"},
            temporary_file_paths=[],
            incognito=incognito,
            client_history=[] if incognito else None,
            protocol_version=1,
        )
        try:
            async for raw in gen:
                frames.extend(_frames([raw]))
                if close_after and len(frames) >= close_after:
                    await gen.aclose()
                    break
        finally:
            await gen.aclose()
        return frames

    for p in patches:
        p.start()
    try:
        return asyncio.run(collect()), calls
    finally:
        for p in reversed(patches):
            p.stop()


def _answer_stream(**kwargs):
    yield "Jawaban "
    yield "lengkap."


class ChatStreamStatusTests(unittest.TestCase):
    def test_completed_turn_goes_generating_then_idle_unread(self):
        frames, calls = run_chat(_answer_stream)
        self.assertEqual(frames[-1]["type"], "done")
        self.assertEqual(calls, [("c1", "generating", False), ("c1", "idle", True)])

    def test_first_status_frame_carries_conversation_id(self):
        frames, _ = run_chat(_answer_stream)
        self.assertEqual(frames[0]["type"], "status")
        self.assertEqual(frames[0]["conversation_id"], "c1")

    def test_incognito_first_frame_has_no_conversation_id(self):
        frames, _ = run_chat(_answer_stream, incognito=True)
        self.assertNotIn("conversation_id", frames[0])

    def test_status_is_settled_before_done_frame(self):
        order = []

        def insert(**kw):
            order.append("insert")
            return {"id": "m-1"}

        calls = []
        patches = _chat_patches(calls, _answer_stream, insert)
        patches[-2] = patch_main("set_ai_status", lambda cid, uid, status, unread=None, client=None: order.append(status)
        )

        async def collect():
            async for raw in stream_response._stream_chat_response(
                message="halo", conversation={"id": "c1", "running_summary": None}, user_name="Uji", file_refs=[],
                file_context=None, current_user={"user_id": "u1"}, temporary_file_paths=[], protocol_version=1,
            ):
                if '"type": "done"' in raw or '"type":"done"' in raw:
                    order.append("done-frame")

        for p in patches:
            p.start()
        try:
            asyncio.run(collect())
        finally:
            for p in reversed(patches):
                p.stop()
        self.assertLess(order.index("idle"), order.index("done-frame"))

    def test_save_failure_is_idle_but_not_unread(self):
        def boom(**kw):
            raise RuntimeError("db down")

        frames, calls = run_chat(_answer_stream, insert=lambda **kw: {"id": "m-user"} if kw.get("role") == "user" else boom())
        self.assertEqual(calls[-1], ("c1", "idle", False))
        self.assertTrue(frames[-1]["save_failed"])

    def test_model_error_resets_to_idle_without_unread(self):
        def broken(**kwargs):
            yield "sebagian"
            raise RuntimeError("model gagal")

        frames, calls = run_chat(broken)
        self.assertEqual(frames[-1]["type"], "error")
        self.assertEqual(calls, [("c1", "generating", False), ("c1", "idle", None)])

    def test_client_disconnect_resets_to_idle(self):
        frames, calls = run_chat(_answer_stream, close_after=2)
        self.assertEqual(calls[0], ("c1", "generating", False))
        self.assertEqual(calls[-1], ("c1", "idle", None))

    def test_paused_for_user_input_is_awaiting_and_not_overwritten_by_idle(self):
        def pausing(**kwargs):
            yield "Sebentar, "
            yield ("__paused__", "ask_user_question", {"questions": [{"question": "Pilih?"}]}, {"model": "m"})

        frames, calls = run_chat(pausing)
        self.assertEqual(frames[-1]["type"], "ask_user_question")
        self.assertEqual(calls, [("c1", "generating", False), ("c1", "awaiting_input", None)])

    def test_incognito_never_targets_a_conversation(self):
        frames, calls = run_chat(_answer_stream, incognito=True)
        self.assertEqual(frames[-1]["type"], "done")
        self.assertTrue(all(cid is None for cid, _, _ in calls))


def run_resume(resume, insert=None, close_after=None):
    calls = []

    def save_pending(**kwargs):
        calls.append((kwargs["conversation_id"], "awaiting_input", None))
        return "pending-2"

    def finalize_pending(
        _user_id, conversation_id, _pending_id, _attempt_id, _expected_leaf,
        message, receipt, unread=True,
    ):
        row = (insert or (lambda **kw: {"id": "m-2"}))(
            conversation_id=conversation_id,
            role="assistant",
            **message,
        )
        calls.append((conversation_id, "idle", unread))
        return {
            "outcome": "finalized",
            "receipt": {
                **receipt,
                "message_id": row["id"],
            },
        }

    patches = [
        patch_main("resume_agentic_stream", resume),
        patch_main("insert_message", insert or (lambda **kw: {"id": "m-2"})),
        patch_main("touch_conversation", lambda *a, **k: None),
        patch_main("save_pending_tool_call", save_pending),
        patch_main("finalize_pending_tool_call", finalize_pending),
        patch_main("set_ai_status", lambda cid, uid, status, unread=None, client=None: calls.append((cid, status, unread))),
    ]

    async def collect():
        frames = []
        gen = resume_response._stream_ask_user_response(
            pending={
                "id": "p1",
                "attempt_id": "a1",
                "conversation_id": "c1",
                "state": {"model": "m", "contents": []},
            },
            answers=[{"question": "Pilih?", "selected": ["A"]}],
            current_user={"user_id": "u1"},
        )
        try:
            async for raw in gen:
                frames.extend(_frames([raw]))
                if close_after and len(frames) >= close_after:
                    break
        finally:
            await gen.aclose()
        return frames

    for p in patches:
        p.start()
    try:
        return asyncio.run(collect()), calls
    finally:
        for p in reversed(patches):
            p.stop()


class AskUserResumeStatusTests(unittest.TestCase):
    def test_resume_goes_generating_then_idle_unread(self):
        def resume(**kwargs):
            yield "Terima kasih, ini jawabannya."

        frames, calls = run_resume(resume)
        self.assertEqual(frames[-1]["type"], "done")
        self.assertEqual(calls, [("c1", "generating", False), ("c1", "idle", True)])

    def test_resume_that_asks_again_stays_awaiting_input(self):
        def resume(**kwargs):
            yield ("__paused__", "ask_user_question", {"questions": [{"question": "Lagi?"}]}, {"model": "m"})

        frames, calls = run_resume(resume)
        self.assertEqual(frames[-1]["type"], "ask_user_question")
        self.assertEqual(calls, [("c1", "generating", False), ("c1", "awaiting_input", None)])

    def test_resume_error_resets_to_idle(self):
        def resume(**kwargs):
            raise RuntimeError("gagal")
            yield ""

        frames, calls = run_resume(resume)
        self.assertEqual(frames[-1]["type"], "error")
        self.assertEqual(calls[-1], ("c1", "idle", None))


if __name__ == "__main__":
    unittest.main()
