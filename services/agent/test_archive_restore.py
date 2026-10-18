"""Phase 284 M5: pesan pengguna baru memulihkan percakapan terarsip; jalur lain tidak."""

import unittest

import conversations
from store import db


class UnarchiveConversationTests(unittest.TestCase):
    def setUp(self) -> None:
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.archived = db.insert("conversations", {"archived": True})["id"]
        self.active = db.insert("conversations", {})["id"]

    def archived_flag(self, conversation_id: str) -> bool:
        return db.row("SELECT archived FROM conversations WHERE id = ?", (conversation_id,))["archived"]

    def test_update_restores_only_the_archived_conversation(self) -> None:
        conversations.unarchive_conversation(self.archived, "u1")
        self.assertFalse(self.archived_flag(self.archived))
        self.assertFalse(self.archived_flag(self.active))
        other = db.insert("conversations", {"archived": True})["id"]
        conversations.unarchive_conversation(self.archived, "u1")
        self.assertTrue(self.archived_flag(other))

    def test_ownership_lookup_reads_archived_flag(self) -> None:
        row = conversations.get_or_create_conversation(self.archived, "u1")
        self.assertIs(row["archived"], True)
        self.assertEqual(row["id"], self.archived)

    def test_touch_conversation_never_changes_archived(self) -> None:
        conversations.touch_conversation(self.archived)
        self.assertTrue(self.archived_flag(self.archived))
        self.assertTrue(db.row("SELECT last_message_at FROM conversations WHERE id = ?", (self.archived,))["last_message_at"])

    def test_title_and_summary_updates_never_change_archived(self) -> None:
        conversations.set_conversation_title(self.archived, "judul")
        conversations.save_conversation_summary(self.archived, "u1", "ringkasan", db.now_iso())
        row = db.row("SELECT archived, title, running_summary FROM conversations WHERE id = ?", (self.archived,))
        self.assertEqual((row["archived"], row["title"], row["running_summary"]), (True, "judul", "ringkasan"))


if __name__ == "__main__":
    unittest.main()
