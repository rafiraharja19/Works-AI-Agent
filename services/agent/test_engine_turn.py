"""Penyambungan mesin CLI ke alur chat (37.2): ``_stream_chat_response`` dengan mesin tiruan dan SQLite :memory:."""

from __future__ import annotations

import asyncio
import json
import os
import unittest
from unittest import mock

import main  # noqa: F401 - mendaftarkan modul yang ditambal `patch_main`
from chat_pipeline import engine_turn
import offline_stubs
import run_context
from chat_pipeline import stream_response
from cli_engine.registry import registry
from cli_engine.session_manager import sessions
from cli_engine.testing.contract import alive, set_enabled
from cli_engine.testing.fake_engine import FakeEngine
from conversations import get_or_create_conversation, set_engine
from store import chat_data, db
from test_support_patching import patch_main


def _works_loop(**kwargs):
    yield "dari loop Works"


class EngineTurnTests(unittest.TestCase):
    def setUp(self) -> None:
        db.reset(":memory:")
        self.addCleanup(db.close)
        offline_stubs.block(self, "generate", "embed")
        self.works = mock.Mock(side_effect=_works_loop)
        for patcher in (
            mock.patch.dict(registry._engines, clear=True),
            mock.patch.dict(os.environ, {"AI_CANARY_MODE": "all"}),
            mock.patch.dict(engine_turn.USAGE_ENGINES, {"fake": "claude_code"}),
            patch_main("generate_agentic_stream", self.works),
            patch_main("schedule_summary_refresh", lambda *a, **k: None),
            patch_main("_maybe_generate_title", lambda **k: None),
        ):
            patcher.start()
            self.addCleanup(patcher.stop)
        registry.register(FakeEngine())
        set_enabled("fake", True)
        self.cid = chat_data.create_conversation()["id"]
        set_engine(self.cid, "fake", None)

    async def frames(self, message: str, channel: str = "desktop", **kwargs):
        run_context.set_current(run_context.RunContext(channel=channel))
        conversation = get_or_create_conversation(self.cid)
        async for raw in stream_response._stream_chat_response(
            message=message, conversation=conversation, user_name="Uji", file_refs=kwargs.pop("file_refs", []),
            file_context=None, temporary_file_paths=[], **kwargs,
        ):
            line = raw.strip()
            if line.startswith("data:"):
                yield json.loads(line[5:])

    def turn(self, message: str, channel: str = "desktop", **kwargs) -> list[dict]:
        async def run() -> list[dict]:
            try:
                return [frame async for frame in self.frames(message, channel, **kwargs)]
            finally:
                await sessions.stop_all()

        return asyncio.run(run())

    def messages(self) -> list[dict]:
        return db.rows("SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at, rowid", (self.cid,))

    def text(self, frames: list[dict]) -> str:
        return "".join(frame["text"] for frame in frames if frame["type"] == "token")

    def error(self, frames: list[dict]) -> dict:
        found = [frame for frame in frames if frame["type"] in ("error", "response_error")]
        self.assertEqual(len(found), 1, frames)
        return found[0]

    def test_reply_is_streamed_saved_and_marked_seen(self) -> None:
        frames = self.turn("halo")
        self.assertEqual(self.text(frames), "halo")
        self.assertEqual(frames[-1]["type"], "done")
        self.works.assert_not_called()
        user, reply = self.messages()
        self.assertEqual((user["role"], user["content"]), ("user", "halo"))
        self.assertEqual((reply["role"], reply["content"], reply["model"]), ("assistant", "halo", "fake"))
        saved = db.row("SELECT * FROM conversation_engine_sessions WHERE conversation_id = ?", (self.cid,))
        self.assertEqual((saved["engine"], saved["session_id"], saved["last_message_id"]), ("fake", "fake-session-1", reply["id"]))

    def test_engine_model_and_usage_are_recorded_without_cost(self) -> None:
        set_engine(self.cid, "fake", "opus[1m]")
        frames = self.turn("usage:jawaban")
        done = frames[-1]
        self.assertEqual((done["model"], done["input_tokens"], done["output_tokens"]), ("opus[1m]", 12, 3))
        self.assertNotIn("cost_usd", done)
        calls = db.rows("SELECT * FROM usage_calls WHERE conversation_id = ?", (self.cid,))
        self.assertEqual(len(calls), 1, calls)
        call = calls[0]
        self.assertEqual((call["engine"], call["model_id"], call["cost_usd"]), ("claude_code", "opus[1m]", None))
        self.assertEqual((call["input_tokens"], call["output_tokens"], call["cached_tokens"]), (12, 3, 5))

    def test_mode_work_folder_and_resume_reach_the_engine(self) -> None:
        first = json.loads(self.text(self.turn("state")))
        self.assertEqual((first["mode"], first["read_only"], first["resume_id"]), ("manual", False, None))
        second = json.loads(self.text(self.turn("state")))
        self.assertEqual(second["resume_id"], "fake-session-1")

    def test_disabled_or_unknown_engine_fails_without_falling_back(self) -> None:
        for engine_id in ("fake", "tidak-ada"):
            with self.subTest(engine_id):
                set_engine(self.cid, engine_id, None)
                set_enabled("fake", False)
                frames = self.turn("halo")
                self.assertEqual(self.error(frames)["code"], "engine_disabled")
                self.assertEqual(self.text(frames), "")
        self.works.assert_not_called()
        self.assertEqual([m["role"] for m in self.messages()], ["user", "user"])

    def test_engine_error_has_a_clear_message(self) -> None:
        error = self.error(self.turn("fail:rahasia-mentah"))
        self.assertEqual(error["code"], "quota_exhausted")
        self.assertIn("usage limit", error["message"])
        self.assertNotIn("rahasia-mentah", error["message"])
        self.works.assert_not_called()

    def test_permission_request_fails_closed(self) -> None:  # tanpa name/input (dan tanpa run): tolak dan hentikan
        self.assertEqual(self.error(self.turn("permission:shell"))["code"], "permission_handler_error")

    def test_turn_from_someone_else_never_starts_the_cli(self) -> None:
        # Hook dari folder proyek jalan saat sesi CLI dimulai, jadi giliran orang lain tidak boleh memulai proses apa pun.
        engine = registry.get("fake")
        with mock.patch.object(engine, "detect", wraps=engine.detect) as detect, \
                mock.patch.object(engine, "start", wraps=engine.start) as start:
            for channel in sorted(run_context.UNTRUSTED_CHANNELS):
                with self.subTest(channel):
                    self.assertEqual(self.error(self.turn("halo", channel=channel))["code"], "engine_owner_only")
            detect.assert_not_called()
            start.assert_not_called()
            self.assertEqual(self.messages(), [])
            self.works.assert_not_called()
            self.turn("halo")
            start.assert_called_once()  # pembanding: giliran pemilik memang lewat mata-mata ini

    def test_conversations_started_by_email_or_webhook_never_reach_the_engine(self) -> None:
        engine = registry._engines["fake"]
        with mock.patch.object(engine, "start", wraps=engine.start) as start:
            for origin in ("email", "webhook"):
                with self.subTest(origin):
                    db.execute("UPDATE conversations SET origin_channel = ? WHERE id = ?", (origin, self.cid))
                    error = self.error(self.turn("halo"))
                    self.assertEqual(error["code"], "engine_others_conversation")
                    self.assertIn("email or webhook", error["message"])
            start.assert_not_called()
            self.assertEqual(self.messages(), [])
            self.works.assert_not_called()

    def test_attachments_are_refused(self) -> None:
        frames = self.turn("baca ini", upload_candidates=[{"name": "a.txt"}])
        self.assertEqual(self.error(frames)["code"], "engine_attachments_unsupported")
        self.assertEqual(self.messages(), [])
        self.works.assert_not_called()

    def test_side_chat_and_incognito_stay_on_the_works_loop(self) -> None:
        for kwargs in ({"incognito": True}, {"side_chat_mode": True, "client_history": []}):
            with self.subTest(kwargs=kwargs):
                self.works.reset_mock()
                self.assertIn("dari loop Works", self.text(self.turn("halo", **kwargs)))
                self.works.assert_called_once()

    def test_conversation_without_engine_uses_the_works_loop(self) -> None:
        set_engine(self.cid, None, None)
        self.assertEqual(self.text(self.turn("halo")), "dari loop Works")
        self.assertIsNone(db.row("SELECT 1 FROM conversation_engine_sessions"))

    def test_stop_saves_the_partial_reply_and_kills_the_engine(self) -> None:
        async def run() -> int:
            seen: list[str] = []
            got = asyncio.Event()

            async def drive() -> None:  # sama dengan RunManager: Stop = batalkan tugas yang membaca generator
                async for frame in self.frames("stall"):
                    if frame["type"] == "token":
                        seen.append(frame["text"])
                        got.set()

            task = asyncio.create_task(drive())
            try:
                await asyncio.wait_for(got.wait(), 20)
                task.cancel()
                with self.assertRaises(asyncio.CancelledError):
                    await task
                self.assertNotIn(self.cid, sessions._entries)
                pid = int("".join(seen).strip())
                for _ in range(100):
                    if not alive(pid):
                        break
                    await asyncio.sleep(0.1)
                return pid
            finally:
                await sessions.stop_all()

        pid = asyncio.run(run())
        self.assertFalse(alive(pid))
        _, reply = self.messages()
        self.assertEqual((reply["role"], reply["content"]), ("assistant", str(pid)))
        self.assertEqual(reply["final_status"], "stopped")


if __name__ == "__main__":
    unittest.main()
