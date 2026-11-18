"""14c-4 (AS-44): izin kedaluwarsa ditutup proaktif oleh penyapu, tanpa interaksi pengguna. Waktu dipalsukan; DB :memory: sungguhan."""

import time
import unittest
from unittest import mock

import pending_expiry
import pending_tool_calls
import test_resume_guard as guard

TIMEOUT = 600  # bawaan 10 menit


class PendingExpiryTests(guard.PendingStoreTestCase):
    def setUp(self) -> None:
        super().setUp()
        patcher = mock.patch("approval_policy.timeout_seconds", return_value=TIMEOUT)
        patcher.start()
        self.addCleanup(patcher.stop)
        self.asked = time.time()
        self.state["approval"] = {"tool": "run_shell", "args": {"command": "git push"}, "summary": "Run git push",
                                  "asked_at": self.asked, "results": [None], "slot": 0, "call_id": "c1"}
        self.state["tool_activity"] = [{"id": "c1", "kind": "shell", "summary": "git push", "status": "waiting_approval"}]
        self.pending_id = self.save()

    def sweep(self, elapsed: float) -> list:
        with mock.patch("tools_local.time.time", return_value=self.asked + elapsed):
            return pending_expiry.expire_overdue()

    def origin(self, channel: str) -> None:
        self.db.execute("UPDATE conversations SET origin_channel = ? WHERE id = ?", (channel, self.cid))

    def notifications(self, channel: str) -> list:
        return self.db.rows("SELECT * FROM notifications WHERE channel = ? AND event = 'approval_expired'", (channel,))

    def test_not_expired_yet_is_untouched(self) -> None:
        self.assertEqual(self.sweep(TIMEOUT - 5), [])
        self.assertIsNotNone(pending_tool_calls.load_pending_tool_call(self.pending_id))

    def test_expired_card_is_closed_with_not_run_message_and_expired_activity(self) -> None:
        result = self.sweep(TIMEOUT + 1)
        self.assertEqual([r["pending_id"] for r in result], [self.pending_id])
        self.assertIsNone(pending_tool_calls.load_pending_tool_call(self.pending_id))
        message = self.db.row("SELECT * FROM messages WHERE conversation_id = ? AND role = 'assistant'", (self.cid,))
        self.assertEqual(message["content"], pending_expiry.EXPIRED_TEXT)
        self.assertEqual(message["parent_id"], self.user_message)
        item = message["tool_activity"][0]
        self.assertEqual((item["status"], item["error_code"]), ("error", "approval_expired"))
        self.assertEqual(self.db.row("SELECT ai_status FROM conversations WHERE id = ?", (self.cid,))["ai_status"], "idle")

    def test_second_sweep_does_not_send_twice(self) -> None:
        self.sweep(TIMEOUT + 1)
        self.assertEqual(self.sweep(TIMEOUT + 60), [])
        self.assertEqual(len(self.notifications("desktop")), 1)
        self.assertEqual(self.db.row("SELECT COUNT(*) AS n FROM messages WHERE role = 'assistant'")["n"], 1)

    def test_colliding_check_is_skipped_while_another_holds_the_lease(self) -> None:
        pending_tool_calls.claim_pending_tool_call(self.pending_id, conversation_id=self.cid)  # pengguna sedang menjawab
        self.assertEqual(self.sweep(TIMEOUT + 1), [])
        self.assertEqual(self.db.row("SELECT COUNT(*) AS n FROM messages WHERE role = 'assistant'")["n"], 0)

    def test_answered_card_is_not_touched(self) -> None:
        claimed = pending_tool_calls.claim_pending_tool_call(self.pending_id, conversation_id=self.cid)
        pending_tool_calls.finalize_pending_tool_call(
            self.cid, self.pending_id, claimed["attempt_id"], self.user_message, {"content": "Done"}, {"message": "Done"}, unread=True)
        self.assertEqual(self.sweep(TIMEOUT + 1), [])
        self.assertEqual(self.db.row("SELECT content FROM messages WHERE role = 'assistant'")["content"], "Done")
        self.assertEqual(self.notifications("desktop"), [])

    def test_plain_question_without_approval_is_ignored(self) -> None:
        del self.state["approval"]
        self.db.execute("DELETE FROM pending_tool_calls")
        self.save()
        self.assertEqual(self.sweep(TIMEOUT * 100), [])

    def test_origin_telegram_queues_telegram_and_desktop(self) -> None:
        self.origin("telegram")
        self.assertEqual(self.sweep(TIMEOUT + 1)[0]["origin"], "telegram")
        self.assertEqual((len(self.notifications("telegram")), len(self.notifications("desktop"))), (1, 1))
        self.assertIn(pending_expiry.EXPIRED_TEXT, self.notifications("telegram")[0]["body"])

    def test_origin_chat_queues_desktop_only(self) -> None:
        self.sweep(TIMEOUT + 1)
        self.assertEqual((len(self.notifications("telegram")), len(self.notifications("desktop"))), (0, 1))

    def test_closing_leaves_no_unread_dot_and_no_waiting_status(self) -> None:
        self.sweep(TIMEOUT + 1)
        row = self.db.row("SELECT ai_status, unread FROM conversations WHERE id = ?", (self.cid,))
        self.assertEqual((row["ai_status"], row["unread"]), ("idle", 0))

    def test_inbox_drops_the_waiting_item_and_shows_done_as_expired(self) -> None:
        from routers import inbox
        waiting = lambda: [i for i in inbox.collect()["items"] if i["kind"] == "question" and not i.get("done")]  # noqa: E731
        self.assertEqual(len(waiting()), 1)
        self.sweep(TIMEOUT + 1)
        self.assertEqual(waiting(), [])
        done = [i for i in inbox.collect()["items"] if i.get("done")]
        self.assertEqual([i["detail"] for i in done], ["Expired; the action was not run."])
        self.assertEqual(inbox.collect()["count"], 0)

    def test_reading_the_pending_question_after_expiry_closes_it_now(self) -> None:
        import os
        from routers import chat_resume
        with mock.patch.dict(os.environ, {"AI_CONVERSATION_TREE": "on"}), mock.patch("tools_local.time.time", return_value=self.asked + TIMEOUT + 1):
            before = chat_resume._read_pending_question(self.cid)
        self.assertIsNone(before["pending_question"])
        self.assertIsNone(pending_tool_calls.load_pending_tool_call(self.pending_id))
        self.assertEqual(self.sweep(TIMEOUT + 60), [])  # penyapu tidak mengulang
        self.assertEqual(len(self.notifications("desktop")), 1)

    def test_stale_branch_drops_the_orphan_card(self) -> None:
        other = self.db.insert("messages", {"conversation_id": self.cid, "role": "user", "content": "baru"})["id"]
        import conversations
        conversations.advance_active_leaf(self.cid, self.user_message, other)
        self.assertEqual(self.sweep(TIMEOUT + 1), [])
        self.assertIsNone(pending_tool_calls.load_pending_tool_call(self.pending_id))


class ExpiryLoopTests(unittest.IsolatedAsyncioTestCase):
    def tearDown(self) -> None:
        pending_expiry._sender = None

    async def test_whatsapp_origin_gets_text_once_from_sweep_and_read(self) -> None:
        import asyncio
        sent = []

        async def send(conversation_id: str, text: str) -> None:
            sent.append((conversation_id, text))

        pending_expiry._sender = (send, asyncio.get_running_loop())
        real_row = {"id": "p1", "conversation_id": "c9", "state": {"approval": {"tool": "run_shell", "summary": "Run git push"}}}
        claimed = {"attempt_id": "a1"}
        with mock.patch("tools_local._approval_expired", return_value=True), mock.patch("tools_local.run_approval"),                 mock.patch("pending_tool_calls.claim_pending_tool_call", side_effect=[claimed, pending_tool_calls.ResumeInProgress()]),                 mock.patch("pending_tool_calls.finalize_pending_tool_call", return_value={"outcome": "finalized"}),                 mock.patch("pending_expiry.db.scalar", return_value="whatsapp"), mock.patch("pending_expiry._notify"):
            first = await asyncio.to_thread(pending_expiry.expire_pending, real_row)  # jalur baca
            second = await asyncio.to_thread(pending_expiry.expire_pending, real_row)  # penyapu bertabrakan: kalah lease
        await asyncio.sleep(0.1)
        self.assertIsNotNone(first)
        self.assertIsNone(second)
        self.assertEqual(sent, [("c9", "Expired. The action was not run. Run git push")])


if __name__ == "__main__":
    unittest.main()
