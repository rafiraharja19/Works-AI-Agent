"""GET /api/conversations/{id}/session-state (14b-L L1.2): lima data sesi dipulihkan dari tabel yang sudah ada."""

import shutil
import sqlite3
import tempfile
import unittest
from pathlib import Path

from fastapi.testclient import TestClient

import goal as goals
import main
import tools_todo
from store import db, migrate


class SessionStateCase(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.client = TestClient(main.app)
        self.cid = db.new_id()
        db.execute("INSERT INTO conversations (id, title, created_at, updated_at) VALUES (?, 'x', ?, ?)", (self.cid, db.now_iso(), db.now_iso()))

    def get(self, cid=None):
        return self.client.get(f"/api/conversations/{cid or self.cid}/session-state")

    def test_unknown_conversation_is_404(self):
        self.assertEqual(self.get("nope").status_code, 404)

    def test_empty_state(self):
        body = self.get().json()
        self.assertEqual(body["subagents"], [])
        self.assertEqual(body["background"], [])
        self.assertEqual(body["todos"]["items"], [])
        self.assertIsNone(body["goal"])
        self.assertEqual(body["saved_preferences"], [])

    def test_restores_stored_data(self):
        other = db.new_id()
        db.execute("INSERT INTO conversations (id, title, created_at, updated_at) VALUES (?, 'y', ?, ?)", (other, db.now_iso(), db.now_iso()))
        tools_todo.save(self.cid, [{"content": "Tulis tes", "status": "in_progress"}])
        goals.set_goal(self.cid, "Selesaikan L1.2")
        for conv in (self.cid, other):
            db.execute(
                "INSERT INTO background_runs (id, kind, title, instruction, source_conversation_id, created_at) VALUES (?, 'bg', 't', 'i', ?, ?)",
                (db.new_id(), conv, db.now_iso()),
            )
        db.execute(
            "INSERT INTO subagent_runs (id, conversation_id, profile_id, profile_name, instruction, tools) VALUES (?, ?, 'p', 'Peneliti', 'cari', '[]')",
            (db.new_id(), self.cid),
        )
        db.execute(
            "INSERT INTO account_preferences (id, preference_key, preference_value, version, source_conversation_id, created_at, updated_at) VALUES (?, 'response_language', ?, 1, ?, ?, ?)",
            (db.new_id(), db.dumps("id"), self.cid, db.now_iso(), db.now_iso()),
        )
        body = self.get().json()
        self.assertEqual([i["content"] for i in body["todos"]["items"]], ["Tulis tes"])
        self.assertEqual(body["goal"]["text"], "Selesaikan L1.2")
        self.assertEqual(len(body["background"]), 1)
        self.assertEqual(body["subagents"][0]["profile_name"], "Peneliti")
        self.assertEqual(body["saved_preferences"][0]["key"], "response_language")

    def test_turn_anchor_columns_restore_message_ids(self):
        """L5.2b: kolom message_id (id pesan pengguna giliran) ikut di respons; NULL untuk baris tanpa giliran."""
        goals.set_goal(self.cid, "Tujuan")
        self.assertIsNone(self.get().json()["goal"]["message_id"])
        goals.anchor_turn(self.cid, "u-1")
        goals.anchor_turn(self.cid, "u-2")  # sudah bertaut: tidak ditimpa
        db.execute("INSERT INTO background_runs (id, kind, title, instruction, source_conversation_id, created_at, message_id) VALUES (?, 'bg', 't', 'i', ?, ?, 'u-1')", (db.new_id(), self.cid, db.now_iso()))
        db.execute("INSERT INTO subagent_runs (id, conversation_id, profile_id, profile_name, instruction, tools, message_id) VALUES (?, ?, 'p', 'Peneliti', 'cari', '[]', 'u-1')", (db.new_id(), self.cid))
        db.execute("INSERT INTO subagent_runs (id, conversation_id, profile_id, profile_name, instruction, tools) VALUES (?, ?, 'p', 'Lama', 'cari', '[]')", (db.new_id(), self.cid))
        body = self.get().json()
        self.assertEqual(body["goal"]["message_id"], "u-1")
        self.assertEqual(body["background"][0]["message_id"], "u-1")
        self.assertEqual({r["profile_name"]: r["message_id"] for r in body["subagents"]}, {"Peneliti": "u-1", "Lama": None})
        goals.set_goal(self.cid, "Tujuan baru")  # menggantikan: bertaut ulang di giliran berikutnya
        self.assertIsNone(self.get().json()["goal"]["message_id"])

    def test_turn_message_id_reads_outcome_only_inside_a_run(self):
        import run_context

        self.assertIsNone(run_context.turn_message_id())
        ctx = run_context.RunContext(task_id="t-1")
        ctx.outcome[run_context.TURN_MESSAGE_KEY] = "u-9"
        token = run_context.set_current(ctx)
        try:
            self.assertEqual(run_context.turn_message_id(), "u-9")
        finally:
            run_context.reset_current(token) if hasattr(run_context, "reset_current") else run_context.set_current(run_context.RunContext())


class AnchorMigrationCase(unittest.TestCase):
    def test_0074_only_adds_nullable_columns_and_keeps_rows(self):
        """Hanya DB sementara: baris lama tetap utuh, message_id NULL, tanpa tabel dibangun ulang."""
        with tempfile.TemporaryDirectory() as tmp:
            old_dir = Path(tmp) / "migrations"
            old_dir.mkdir()
            for number, path in migrate.migration_files():
                if number <= 73:
                    shutil.copy(path, old_dir / path.name)
            conn = sqlite3.connect(str(Path(tmp) / "works.db"), isolation_level=None)
            conn.execute("PRAGMA foreign_keys = ON")
            self.assertEqual(migrate.migrate(conn, old_dir), 73)
            conn.execute("INSERT INTO conversations (id, title, created_at, updated_at) VALUES ('c', 'x', 'a', 'a')")
            conn.execute("INSERT INTO conversation_goals (conversation_id, text, max_steps, max_tokens, created_at, updated_at) VALUES ('c', 't', 5, 5000, 'a', 'a')")
            conn.execute("INSERT INTO subagent_runs (id, instruction) VALUES ('r', 'i')")
            conn.execute("INSERT INTO background_runs (id, kind, title, instruction, created_at) VALUES ('b', 'bg', 't', 'i', 'a')")
            self.assertEqual(migrate.migrate(conn), migrate.latest_version())
            for table, key in (("conversation_goals", "conversation_id"), ("subagent_runs", "id"), ("background_runs", "id")):
                self.assertIsNone(conn.execute(f"SELECT message_id FROM {table}").fetchone()[0])
                self.assertEqual(conn.execute(f"SELECT count(*) FROM {table}").fetchone()[0], 1)
            self.assertEqual(conn.execute("PRAGMA foreign_key_check").fetchall(), [])
            conn.close()


if __name__ == "__main__":
    unittest.main()
