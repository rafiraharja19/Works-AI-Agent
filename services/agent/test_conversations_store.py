"""conversations.py di atas SQLite sungguhan: percakapan, pesan, riwayat linear/pohon, dan laporan riset."""

import os
import unittest
from unittest import mock

from fastapi import HTTPException

import conversations
from store import db


class ConversationStoreTests(unittest.TestCase):
    def setUp(self) -> None:
        db.reset(":memory:")
        self.addCleanup(db.close)

    def tree_on(self):
        return mock.patch.dict(os.environ, {"AI_CONVERSATION_TREE": "on"})

    def test_get_or_create_creates_then_finds(self) -> None:
        created = conversations.get_or_create_conversation(None, "u1")
        self.assertEqual((created["archived"], created["ai_status"]), (False, "idle"))
        found = conversations.get_or_create_conversation(created["id"], "u1")
        self.assertEqual(found["id"], created["id"])
        self.assertNotIn("active_leaf_id", found)  # kolom pohon hanya dibaca saat flag aktif
        with self.tree_on():
            self.assertIn("active_leaf_id", conversations.get_or_create_conversation(created["id"], "u1"))

    def test_unknown_conversation_is_404(self) -> None:
        with self.assertRaises(HTTPException) as raised:
            conversations.get_or_create_conversation("tidak-ada", "u1")
        self.assertEqual(raised.exception.status_code, 404)

    def test_insert_message_stores_only_given_fields_and_json(self) -> None:
        cid = conversations.get_or_create_conversation(None, "u1")["id"]
        plain = conversations.insert_message(cid, "user", "halo")
        self.assertEqual((plain["role"], plain["content"], plain["response_protocol_version"]), ("user", "halo", 1))
        self.assertIsNone(plain["artifacts"])
        rich = conversations.insert_message(
            cid, "assistant", "jawab", model="m", route="r", stages=["a"], artifacts=[{"type": "table"}],
            sources=[{"n": 1}], web_sources=[{"url": "u"}], images=[{"url": "i"}], attachments=[{"name": "f"}],
            segments=[{"kind": "text"}], response_protocol_version=2, parent_id=plain["id"])
        self.assertEqual((rich["artifacts"], rich["segments"], rich["parent_id"], rich["response_protocol_version"]),
                         ([{"type": "table"}], [{"kind": "text"}], plain["id"], 2))

    def test_insert_message_rejects_foreign_parent(self) -> None:
        first = conversations.get_or_create_conversation(None, "u1")["id"]
        second = conversations.get_or_create_conversation(None, "u1")["id"]
        parent = conversations.insert_message(first, "user", "x")
        with self.assertRaises(Exception):
            conversations.insert_message(second, "user", "y", parent_id=parent["id"])

    def test_recent_messages_are_chronological_and_limited(self) -> None:
        cid = conversations.get_or_create_conversation(None, "u1")["id"]
        for index in range(5):
            conversations.insert_message(cid, "user" if index % 2 == 0 else "assistant", f"pesan {index}")
        history = conversations.get_recent_messages(cid, 3)
        self.assertEqual([m["text"] for m in history], ["pesan 2", "pesan 3", "pesan 4"])
        self.assertEqual(set(history[0]), {"role", "text", "created_at", "id"})
        self.assertEqual(conversations.get_recent_messages(cid, 0), [])

    def test_recent_messages_follow_active_path_in_tree_mode(self) -> None:
        cid = conversations.get_or_create_conversation(None, "u1")["id"]
        root = conversations.insert_message(cid, "user", "akar")
        old = conversations.insert_message(cid, "assistant", "lama", parent_id=root["id"])
        new = conversations.insert_message(cid, "assistant", "baru", parent_id=root["id"])
        self.assertTrue(conversations.advance_active_leaf(cid, None, root["id"]))
        self.assertTrue(conversations.advance_active_leaf(cid, root["id"], new["id"]))
        with self.tree_on():
            self.assertEqual([m["text"] for m in conversations.get_recent_messages(cid, 10)], ["akar", "baru"])
            self.assertEqual(conversations.set_active_branch(cid, old["id"]), old["id"])
            self.assertEqual([m["text"] for m in conversations.get_recent_messages(cid, 10)], ["akar", "lama"])
            self.assertEqual([m["text"] for m in conversations.get_recent_messages(cid, 1)], ["lama"])
        self.assertIsNone(conversations.set_active_branch(cid, "tidak-ada"))

    def test_get_path_to_message_and_owned_message(self) -> None:
        cid = conversations.get_or_create_conversation(None, "u1")["id"]
        a = conversations.insert_message(cid, "user", "a")
        b = conversations.insert_message(cid, "assistant", "b", parent_id=a["id"])
        conversations.insert_message(cid, "assistant", "cabang", parent_id=a["id"])
        self.assertEqual([m["content"] for m in conversations.get_path_to_message(cid, b["id"])], ["a", "b"])
        self.assertEqual(conversations.get_owned_message(cid, b["id"], "u1")["content"], "b")
        for call in (lambda: conversations.get_path_to_message(cid, "x"), lambda: conversations.get_owned_message(cid, "x", "u1"),
                     lambda: conversations.get_owned_message("x", b["id"], "u1")):
            with self.assertRaises(HTTPException) as raised:
                call()
            self.assertEqual(raised.exception.status_code, 404)

    def test_summary_title_touch_and_unarchive(self) -> None:
        cid = conversations.get_or_create_conversation(None, "u1")["id"]
        leaf = conversations.insert_message(cid, "user", "x")["id"]
        conversations.save_conversation_summary(cid, "u1", "ringkas", "2026-10-18T00:00:00+00:00", leaf)
        conversations.set_conversation_title(cid, "Judul")
        conversations.touch_conversation(cid)
        row = db.row("SELECT * FROM conversations WHERE id = ?", (cid,))
        self.assertEqual((row["running_summary"], row["summary_upto"], row["summary_leaf_id"], row["title"]),
                         ("ringkas", "2026-10-18T00:00:00+00:00", leaf, "Judul"))
        self.assertTrue(row["last_message_at"])

    def test_find_research_result_message_matches_job_marker(self) -> None:
        cid = conversations.get_or_create_conversation(None, "u1")["id"]
        conversations.insert_message(cid, "assistant", "lain", stages=[{"name": "deep_research", "job_id": "j-lain"}])
        target = conversations.insert_message(cid, "assistant", "hasil", stages=[{"name": "deep_research", "job_id": "j-1"}])
        self.assertEqual(conversations.find_research_result_message(cid, "j-1")["id"], target["id"])
        self.assertIsNone(conversations.find_research_result_message(cid, "j-2"))

    def test_persist_research_report_is_written_once_and_marks_status(self) -> None:
        cid = conversations.get_or_create_conversation(None, "u1")["id"]
        request = conversations.insert_message(cid, "user", "riset")
        conversations.advance_active_leaf(cid, None, request["id"])
        job = {"id": "j-1", "conversation_id": cid, "request_message_id": request["id"], "options": {}}
        material = {"report": "# Laporan\n\nIsi.", "read_sources": [
            {"included": True, "n": 1, "title": "T", "url": "https://x.test", "domain": "x.test", "excerpt": "kutipan"},
            {"included": False, "n": 2, "title": "Tidak"}]}
        with self.tree_on():
            first = conversations.persist_research_report(job, material)
            again = conversations.persist_research_report(job, material)
        self.assertEqual(first, again)
        self.assertEqual(db.scalar("SELECT count(*) FROM messages WHERE route = 'deep_research'"), 1)
        message = db.row("SELECT * FROM messages WHERE id = ?", (first,))
        self.assertEqual((message["parent_id"], message["response_protocol_version"]), (request["id"], 2))
        self.assertEqual([s["url"] for s in message["web_sources"]], ["https://x.test"])
        conversation = db.row("SELECT * FROM conversations WHERE id = ?", (cid,))
        self.assertEqual((conversation["active_leaf_id"], conversation["ai_status"], conversation["unread"]), (first, "idle", True))
        self.assertIsNone(conversations.persist_research_report({**job, "request_message_id": ""}, material))
        self.assertIsNone(conversations.persist_research_report({**job, "id": "j-2"}, {"report": "  "}))


if __name__ == "__main__":
    unittest.main()
