"""GET /api/conversations/{id}/session-state (14b-L L1.2): lima data sesi dipulihkan dari tabel yang sudah ada."""

import unittest

from fastapi.testclient import TestClient

import goal as goals
import main
import tools_todo
from store import db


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


if __name__ == "__main__":
    unittest.main()
