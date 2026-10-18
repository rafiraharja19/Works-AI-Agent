"""Phase 284 M5: pesan pengguna baru memulihkan percakapan terarsip; jalur lain tidak."""

import unittest
from unittest import mock

import conversations


class UnarchiveConversationTests(unittest.TestCase):
    def test_update_is_scoped_to_owner_and_archived_rows(self) -> None:
        client = mock.Mock(name="supabase")
        query = client.table.return_value
        query.update.return_value = query
        query.eq.return_value = query
        with mock.patch.object(conversations, "supabase", client):
            conversations.unarchive_conversation("c1", "u1")
        client.table.assert_called_once_with("conversations")
        query.update.assert_called_once_with({"archived": False})
        self.assertEqual(
            query.eq.call_args_list,
            [mock.call("id", "c1"), mock.call("user_id", "u1"), mock.call("archived", True)],
        )
        query.execute.assert_called_once_with()

    def test_ownership_lookup_reads_archived_flag(self) -> None:
        client = mock.Mock(name="supabase")
        query = client.table.return_value
        for name in ("select", "eq", "limit"):
            getattr(query, name).return_value = query
        query.execute.return_value = mock.Mock(data=[{"id": "c1", "archived": True}])
        with mock.patch.object(conversations, "supabase", client):
            row = conversations.get_or_create_conversation("c1", "u1")
        self.assertIn("archived", query.select.call_args.args[0])
        self.assertTrue(row["archived"])

    def test_touch_conversation_never_changes_archived(self) -> None:
        client = mock.Mock(name="supabase")
        query = client.table.return_value
        query.update.return_value = query
        query.eq.return_value = query
        with mock.patch.object(conversations, "supabase", client):
            conversations.touch_conversation("c1")
        self.assertNotIn("archived", query.update.call_args.args[0])


if __name__ == "__main__":
    unittest.main()
