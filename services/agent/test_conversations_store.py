"""conversations.py di atas SQLite sungguhan: percakapan, pesan, riwayat linear/pohon, dan laporan riset."""

import os
import unittest
from unittest import mock

from fastapi import HTTPException

import conversations
from store import chat_data, db


class ConversationStoreTests(unittest.TestCase):
    def setUp(self) -> None:
        db.reset(":memory:")
        self.addCleanup(db.close)

    def tree_on(self):
        return mock.patch.dict(os.environ, {"AI_CONVERSATION_TREE": "on"})

    def test_waiting_conversations_carry_the_kind_of_their_main_card(self):
        import json

        ids = {}
        for name, kind in (("approval", "approval"), ("question", "question"), ("none", None), ("idle", "approval")):
            row = chat_data.create_conversation()
            ids[name] = row["id"]
            db.execute("INSERT INTO messages (id, conversation_id, role, content, created_at) VALUES (?, ?, 'user', 'hi', ?)", (f"m-{name}", row["id"], db.now_iso()))
            db.execute("UPDATE conversations SET ai_status = ? WHERE id = ?", ("idle" if name == "idle" else "awaiting_input", row["id"]))
            if kind:
                db.execute("INSERT INTO pending_tool_calls (id, conversation_id, tool_name, state, questions) VALUES (?, ?, 't', '{}', ?)", (f"p-{name}", row["id"], json.dumps([{"kind": kind}])))
        # Urutan waktu ditetapkan agar "percakapan terbaru" tidak bergantung pada jam.
        for hour, name in enumerate(("idle", "none", "question", "approval")):
            at = f"2026-01-01T0{hour}:00:00+00:00"
            db.execute("UPDATE messages SET created_at = ? WHERE id = ?", (at, f"m-{name}"))
            db.execute("UPDATE conversations SET last_message_at = ?, updated_at = ? WHERE id = ?", (at, at, ids[name]))
        rows = {row["id"]: row for row in chat_data.list_conversations()["conversations"]}
        self.assertEqual({name: rows[key].get("waiting_kind") for name, key in ids.items()}, {"approval": "approval", "question": "question", "none": "question", "idle": None})
        self.assertEqual(chat_data.get_conversation(ids["approval"])["waiting_kind"], "approval")
        latest = chat_data.latest_conversation()
        self.assertEqual((latest["id"], latest["waiting_kind"]), (ids["approval"], "approval"))

    def test_include_pinned_adds_old_starred_chats_after_the_recent_page(self):
        # Sisip langsung: pemicu menimpa ``updated_at`` pada setiap UPDATE, jadi urutan ditetapkan saat sisip.
        ids = [f"c{n}" for n in range(6)]
        for n, chat_id in enumerate([*ids, "empty"]):
            at = f"2026-01-01T0{n}:00:00+00:00"
            db.insert("conversations", {"id": chat_id, "updated_at": at, "pinned": chat_id in ("c0", "c1", "c2", "c5", "empty"), "archived": chat_id == "c2"})
            if chat_id != "empty":
                db.execute("INSERT INTO messages (id, conversation_id, role, content, created_at) VALUES (?, ?, 'user', 'hi', ?)", (f"p{n}", chat_id, at))
        plain = chat_data.list_conversations(limit=2)
        self.assertEqual([r["id"] for r in plain["conversations"]], [ids[5], ids[4]])
        full = chat_data.list_conversations(limit=2, include_pinned=True)
        self.assertEqual([r["id"] for r in full["conversations"]], [ids[5], ids[4], ids[1], ids[0]])
        self.assertEqual([bool(r.get("beyond_recent")) for r in full["conversations"]], [False, False, True, True])
        self.assertEqual(full["has_more"], plain["has_more"])
        # Halaman berikutnya dan daftar arsip tidak berubah.
        self.assertEqual(len(chat_data.list_conversations(limit=2, offset=2, include_pinned=True)["conversations"]), 2)
        self.assertEqual([r["id"] for r in chat_data.list_conversations(archived=True, include_pinned=True)["conversations"]], [ids[2]])

    def test_get_or_create_creates_then_finds(self) -> None:
        created = conversations.get_or_create_conversation(None)
        self.assertEqual((created["archived"], created["ai_status"]), (False, "idle"))
        found = conversations.get_or_create_conversation(created["id"])
        self.assertEqual(found["id"], created["id"])
        self.assertNotIn("active_leaf_id", found)  # kolom pohon hanya dibaca saat flag aktif
        with self.tree_on():
            self.assertIn("active_leaf_id", conversations.get_or_create_conversation(created["id"]))

    def test_unknown_conversation_is_404(self) -> None:
        with self.assertRaises(HTTPException) as raised:
            conversations.get_or_create_conversation("tidak-ada")
        self.assertEqual(raised.exception.status_code, 404)

    def test_insert_message_stores_only_given_fields_and_json(self) -> None:
        cid = conversations.get_or_create_conversation(None)["id"]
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
        first = conversations.get_or_create_conversation(None)["id"]
        second = conversations.get_or_create_conversation(None)["id"]
        parent = conversations.insert_message(first, "user", "x")
        with self.assertRaises(Exception):
            conversations.insert_message(second, "user", "y", parent_id=parent["id"])

    def test_recent_messages_are_chronological_and_limited(self) -> None:
        cid = conversations.get_or_create_conversation(None)["id"]
        for index in range(5):
            conversations.insert_message(cid, "user" if index % 2 == 0 else "assistant", f"pesan {index}")
        history = conversations.get_recent_messages(cid, 3)
        self.assertEqual([m["text"] for m in history], ["pesan 2", "pesan 3", "pesan 4"])
        self.assertEqual(set(history[0]), {"role", "text", "created_at", "id"})
        self.assertEqual(conversations.get_recent_messages(cid, 0), [])

    def test_recent_messages_follow_active_path_in_tree_mode(self) -> None:
        cid = conversations.get_or_create_conversation(None)["id"]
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
        cid = conversations.get_or_create_conversation(None)["id"]
        a = conversations.insert_message(cid, "user", "a")
        b = conversations.insert_message(cid, "assistant", "b", parent_id=a["id"])
        conversations.insert_message(cid, "assistant", "cabang", parent_id=a["id"])
        self.assertEqual([m["content"] for m in conversations.get_path_to_message(cid, b["id"])], ["a", "b"])
        self.assertEqual(conversations.get_owned_message(cid, b["id"])["content"], "b")
        for call in (lambda: conversations.get_path_to_message(cid, "x"), lambda: conversations.get_owned_message(cid, "x"),
                     lambda: conversations.get_owned_message("x", b["id"])):
            with self.assertRaises(HTTPException) as raised:
                call()
            self.assertEqual(raised.exception.status_code, 404)

    def test_summary_title_touch_and_unarchive(self) -> None:
        cid = conversations.get_or_create_conversation(None)["id"]
        leaf = conversations.insert_message(cid, "user", "x")["id"]
        conversations.save_conversation_summary(cid, "ringkas", "2026-10-18T00:00:00+00:00", leaf)
        conversations.set_conversation_title(cid, "Judul")
        conversations.touch_conversation(cid)
        row = db.row("SELECT * FROM conversations WHERE id = ?", (cid,))
        self.assertEqual((row["running_summary"], row["summary_upto"], row["summary_leaf_id"], row["title"]),
                         ("ringkas", "2026-10-18T00:00:00+00:00", leaf, "Judul"))
        self.assertTrue(row["last_message_at"])


if __name__ == "__main__":
    unittest.main()
