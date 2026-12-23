"""Id resume mesin CLI tersimpan di SQLite (37.2): migrasi 0091, bertahan setelah restart, kedaluwarsa, ikut terhapus."""

from __future__ import annotations

import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from cli_engine import session_manager
from cli_engine.base import EngineError, SessionSpec
from cli_engine.registry import Registry
from cli_engine.testing.contract import set_enabled
from cli_engine.testing.fake_engine import FakeEngine
from store import db, engine_sessions


class StoreTests(unittest.TestCase):
    def setUp(self) -> None:
        db.reset(":memory:")
        self.conversation = db.insert("conversations", {})["id"]

    def test_new_columns_default_to_works_loop(self) -> None:
        row = db.row("SELECT engine_id, engine_model FROM conversations WHERE id = ?", (self.conversation,))
        self.assertEqual((row["engine_id"], row["engine_model"]), (None, None))

    def test_round_trip_is_bound_to_the_work_folder(self) -> None:
        engine_sessions.save(self.conversation, "claude-code", "s1", "D:/a", "2.1.357")
        self.assertEqual(engine_sessions.load(self.conversation, "claude-code", "D:/a"), "s1")
        self.assertIsNone(engine_sessions.load(self.conversation, "claude-code", "D:/b"))
        self.assertIsNone(engine_sessions.load(self.conversation, "codex", "D:/a"))

    def test_idle_for_thirty_days_expires(self) -> None:
        engine_sessions.save(self.conversation, "claude-code", "s1", None, None)
        db.execute("UPDATE conversation_engine_sessions SET last_used_at = '2000-01-01T00:00:00+00:00'")
        self.assertIsNone(engine_sessions.load(self.conversation, "claude-code", None))

    def test_forget_and_mark_seen(self) -> None:
        engine_sessions.save(self.conversation, "claude-code", "s1", None, None)
        engine_sessions.mark_seen(self.conversation, "claude-code", "m1")
        self.assertEqual(db.row("SELECT last_message_id AS m FROM conversation_engine_sessions")["m"], "m1")
        engine_sessions.forget(self.conversation, "claude-code")
        self.assertIsNone(engine_sessions.load(self.conversation, "claude-code", None))

    def test_unknown_conversation_is_ignored_and_delete_cascades(self) -> None:
        engine_sessions.save("missing", "claude-code", "s1", None, None)
        engine_sessions.save(self.conversation, "claude-code", "s2", None, None)
        db.execute("DELETE FROM conversations WHERE id = ?", (self.conversation,))
        self.assertEqual(db.row("SELECT COUNT(*) AS n FROM conversation_engine_sessions")["n"], 0)


class RestartTests(unittest.IsolatedAsyncioTestCase):
    async def test_resume_survives_a_new_session_manager(self) -> None:
        db.reset(":memory:")
        registry = Registry()
        registry.register(FakeEngine())
        set_enabled("fake", True)
        conversation = db.insert("conversations", {})["id"]
        with tempfile.TemporaryDirectory() as folder:
            spec = SessionSpec(mode="manual", read_only=False, cwd=str(Path(folder)))
            first = session_manager.SessionManager(registry)
            [event async for event in first.run_turn(conversation, "fake", spec, "hello", None)]
            await first.stop_all()
            self.assertEqual(engine_sessions.load(conversation, "fake", spec.cwd), "fake-session-1")
            second = session_manager.SessionManager(registry)
            events = [event async for event in second.run_turn(conversation, "fake", spec, "state", None)]
            await second.stop_all()
        self.assertIn('"resume_id": "fake-session-1"', "".join(str(event.data.get("text", "")) for event in events))

    async def test_session_not_found_is_forgotten(self) -> None:
        db.reset(":memory:")
        engine = FakeEngine()
        registry = Registry()
        registry.register(engine)
        set_enabled("fake", True)
        conversation = db.insert("conversations", {})["id"]
        engine_sessions.save(conversation, "fake", "stale", None, None)
        manager = session_manager.SessionManager(registry)
        spec = SessionSpec(mode="manual", read_only=False)
        with mock.patch.object(engine, "start", side_effect=EngineError("session_not_found")):
            events = [event async for event in manager.run_turn(conversation, "fake", spec, "hello", None)]
        self.assertEqual(events[0].data, {"code": "session_not_found"})
        self.assertIsNone(engine_sessions.load(conversation, "fake", None))


if __name__ == "__main__":
    unittest.main()
