"""Fase 21.2 (G-07): pesan ringkasan keputusan action tidak menjadi akar yatim di mode percakapan bercabang."""

import os
import unittest
from unittest import mock

import conversations
from routers import chat_actions as action_routes
from schemas import ActionResponseRequest
from store import db

OPERATION = {"id": "op-1", "kind": "create", "resource": "personal_reminder", "summary": "Buat", "payload": {"title": "t"}}


class SummaryParentTests(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        env = mock.patch.dict(os.environ, {"AI_CONVERSATION_TREE": "on"})
        env.start()
        self.addCleanup(env.stop)
        self.conv = conversations.get_or_create_conversation(None)["id"]
        self.user = conversations.insert_message(self.conv, "user", "buat pengingat")["id"]
        self.assistant = conversations.insert_message(self.conv, "assistant", "ini usulannya", parent_id=self.user)["id"]
        self.assertTrue(conversations.advance_active_leaf(self.conv, None, self.user))
        self.assertTrue(conversations.advance_active_leaf(self.conv, self.user, self.assistant))
        message = {"id": self.assistant, "conversation_id": self.conv, "artifacts": [{"type": "action", "operations": [OPERATION]}]}
        for patcher in (
            mock.patch.object(action_routes, "get_owned_message", return_value=message),
            mock.patch.object(action_routes, "apply_operation", return_value={"status": "applied"}),
        ):
            patcher.start()
            self.addCleanup(patcher.stop)

    def test_summary_is_attached_to_the_active_leaf_and_becomes_the_new_leaf(self):
        leaf_before = db.row("SELECT active_leaf_id FROM conversations WHERE id = ?", (self.conv,))["active_leaf_id"]
        self.assertEqual(leaf_before, self.assistant)
        body = ActionResponseRequest(conversation_id=self.conv, message_id=self.assistant, decisions=[{"id": "op-1", "decision": "approve"}])
        action_routes.apply_action_decisions(body)
        summary = db.row("SELECT id, parent_id FROM messages WHERE conversation_id = ? AND content LIKE '%saved%'", (self.conv,))
        self.assertIsNotNone(summary)
        self.assertEqual(summary["parent_id"], self.assistant)  # bukan NULL (akar yatim)
        self.assertEqual(db.row("SELECT active_leaf_id FROM conversations WHERE id = ?", (self.conv,))["active_leaf_id"], summary["id"])
        roots = db.rows("SELECT id FROM messages WHERE conversation_id = ? AND parent_id IS NULL", (self.conv,))
        self.assertEqual([r["id"] for r in roots], [self.user])


if __name__ == "__main__":
    unittest.main()
