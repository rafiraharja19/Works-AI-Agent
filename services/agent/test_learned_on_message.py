"""14b.B4f: hasil belajar otomatis tertaut ke pesan asisten dan muncul di active-path."""

import unittest
from unittest import mock

from fastapi.testclient import TestClient

import learning_turn
import main
from store import db


class LearnedOnMessageTests(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.cid = db.insert("conversations", {})["id"]
        user = db.insert("messages", {"conversation_id": self.cid, "role": "user", "content": "namaku Budi"})["id"]
        self.answer = db.insert("messages", {"conversation_id": self.cid, "role": "assistant", "content": "Halo Budi", "parent_id": user})["id"]
        db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (self.answer, self.cid))

    def fake_review(self, *args, **kwargs):
        db.execute("INSERT INTO learning_proposals (kind, trigger_kind, payload, conversation_id, status, result) VALUES ('memory', 'turn', ?, ?, 'approved', ?)",
                   ('{"content": "Nama pengguna Budi"}', self.cid, '{"memory_id": "mem-1", "auto": true}'))
        db.execute("INSERT INTO learning_proposals (kind, trigger_kind, payload, conversation_id) VALUES ('skill', 'turn', ?, ?)", ('{"name": "buat-laporan"}', self.cid))

    def test_run_links_new_proposals_and_extraction_rows_to_the_message(self):
        db.execute("INSERT INTO learning_proposals (kind, trigger_kind, payload, conversation_id) VALUES ('memory', 'old', '{\"content\": \"lama\"}', ?)", (self.cid,))
        with mock.patch("learning.enabled", return_value=True), mock.patch("learning.review_after_turn", side_effect=self.fake_review), \
                mock.patch("memory_extract.enabled", return_value=True), \
                mock.patch("memory_extract.extract_and_store", return_value=[{"id": "mem-2", "content": "Suka kopi", "duplicate": False}, {"id": "mem-3", "content": "dup", "duplicate": True}]):
            learning_turn.run("namaku Budi", "Halo Budi", [], [], self.cid, message_id=self.answer)
        path = TestClient(main.app).get(f"/api/conversations/{self.cid}/active-path").json()["messages"]
        learned = path[-1]["learned"]
        self.assertEqual([(item["kind"], item["summary"]) for item in learned], [("memory", "Nama pengguna Budi"), ("skill", "buat-laporan"), ("memory", "Suka kopi")])
        self.assertEqual(learned[0]["memory_id"], "mem-1")
        self.assertEqual(learned[2]["status"], "approved")
        self.assertEqual(path[0]["role"], "user")
        self.assertNotIn("learned", path[0])
        self.assertEqual(db.scalar("SELECT count(*) FROM learning_proposals WHERE message_id IS NULL"), 1)  # usulan lama tidak ikut tertaut

    def test_without_message_id_nothing_is_linked(self):
        with mock.patch("learning.enabled", return_value=True), mock.patch("learning.review_after_turn", side_effect=self.fake_review), mock.patch("memory_extract.enabled", return_value=False):
            learning_turn.run("x", "y", [], [], self.cid)
        self.assertEqual(db.scalar("SELECT count(*) FROM learning_proposals WHERE message_id IS NOT NULL"), 0)


if __name__ == "__main__":
    unittest.main()
