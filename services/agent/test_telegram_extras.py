"""Fase 12.5: Telegram sebagai tujuan notifikasi jadwal dan persetujuan aksi staged lewat tombol."""

import json
import unittest
from datetime import datetime, timedelta, timezone

import telegram_gateway as tg
from conversations import insert_message
from store.chat_data import create_conversation
from store import db
from store import jobs as job_store
from store import remote as store
from test_telegram_gateway import OWNER, STRANGER, FakeClient, FakeLayer, GatewayCase, callback, frame, message


def old_timestamp(hours: float) -> str:
    return (datetime.now(timezone.utc) - timedelta(hours=hours)).strftime("%Y-%m-%dT%H:%M:%S.%f+00:00")


class NotificationDeliveryTests(GatewayCase):
    def test_telegram_is_a_selectable_channel(self):
        notify = job_store.normalize_notify({"channels": ["history", "telegram"], "on": ["completed"]})
        self.assertEqual(notify["channels"], ["history", "telegram"])

    async def test_pending_notifications_go_to_allowed_ids_once_and_are_marked_delivered(self):
        store.update_settings({"telegram_allowed_ids": [OWNER, OWNER + 1]})
        job_store.add_notification("telegram", "completed", "Daily: finished", "All good.")
        job_store.add_notification("history", "completed", "Daily: finished", "bukan untuk Telegram")
        self.assertEqual(await self.gateway.deliver_notifications(), 1)
        sent = self.client.sent()
        self.assertEqual({item["chat_id"] for item in sent}, {OWNER, OWNER + 1})
        self.assertEqual(sent[0]["text"], "Daily: finished\nAll good.")
        self.assertEqual(await self.gateway.deliver_notifications(), 0)  # tidak dikirim dua kali
        self.assertEqual(len(self.client.sent()), 2)
        self.assertIsNone(db.row("SELECT 1 FROM notifications WHERE channel = 'history' AND delivered_at IS NOT NULL"))

    async def test_stale_notifications_are_marked_without_sending(self):
        row_id = job_store.add_notification("telegram", "missed", "Old", "x")
        db.execute("UPDATE notifications SET created_at = ? WHERE id = ?", (old_timestamp(30), row_id))
        self.assertEqual(await self.gateway.deliver_notifications(), 0)
        self.assertEqual(self.client.calls, [])
        self.assertIsNotNone(db.row("SELECT 1 FROM notifications WHERE id = ? AND delivered_at IS NOT NULL", (row_id,)))

    async def test_nothing_is_lost_while_no_id_is_allowed_or_sending_fails(self):
        row_id = job_store.add_notification("telegram", "failed", "Job: failed", "boom")
        store.update_settings({"telegram_allowed_ids": []})
        self.assertEqual(await self.gateway.deliver_notifications(), 0)
        self.assertIsNone(db.row("SELECT 1 FROM notifications WHERE id = ? AND delivered_at IS NOT NULL", (row_id,)))
        store.update_settings({"telegram_allowed_ids": [OWNER]})

        async def failing(method, **params):
            raise tg.TelegramError("Forbidden: bot was blocked")

        self.client.call = failing
        self.assertEqual(await self.gateway.deliver_notifications(), 0)
        self.assertIsNone(db.row("SELECT 1 FROM notifications WHERE id = ? AND delivered_at IS NOT NULL", (row_id,)))  # dicoba lagi nanti


class StagedActionTests(GatewayCase):
    def make_action_message(self):
        conversation = create_conversation()
        stored = insert_message(
            conversation["id"], "assistant", "Done.",
            artifacts=[{"type": "action", "operations": [{"id": "op-1", "kind": "create", "resource": "personal_reminder", "summary": 'Create a new reminder: "Call mom"', "payload": {"title": "Call mom", "detail": None, "category": None, "due_at": None}}]}],
        )
        store.set_chat_conversation(OWNER, conversation["id"])
        return conversation["id"], stored["id"]

    def action_frames(self, conversation_id, message_id):
        action = {"type": "action", "operations": [{"id": "op-1", "kind": "create", "resource": "personal_reminder", "summary": 'Create a new reminder: "Call mom"', "payload": {}}]}
        return [frame(type="token", text="Okay."), frame(type="artifacts", artifacts=[action]), frame(type="done", conversation_id=conversation_id, message_id=message_id)]

    async def test_proposed_actions_become_approve_and_reject_buttons(self):
        conversation_id, message_id = self.make_action_message()
        self.layer.frames = self.action_frames(conversation_id, message_id)
        await self.gateway.handle_update(message(OWNER, "remind me to call mom"))
        sent = self.client.sent()
        self.assertEqual(sent[0]["text"], "Okay.")
        proposal = sent[-1]
        self.assertIn("Call mom", proposal["text"])
        buttons = proposal["reply_markup"]["inline_keyboard"][0]
        self.assertEqual([b["text"] for b in buttons], ["Approve all", "Reject all"])
        self.assertEqual(buttons[0]["callback_data"], f"x:{message_id}:y")
        self.assertLessEqual(len(buttons[0]["callback_data"].encode()), 64)

    async def test_approve_applies_the_operation_on_the_telegram_channel_and_is_audited(self):
        conversation_id, message_id = self.make_action_message()
        await self.gateway.handle_update(callback(OWNER, f"x:{message_id}:y"))
        self.assertEqual(db.scalar("SELECT count(*) FROM personal_reminders WHERE title = 'Call mom'"), 1)
        self.assertEqual(self.client.texts()[-1], "✅ 1 saved.")
        self.assertEqual(self.client.sent("editMessageReplyMarkup")[0]["reply_markup"], {"inline_keyboard": []})
        executed = db.row("SELECT * FROM audit_log WHERE tool LIKE 'action:personal_reminder%'")
        self.assertEqual((executed["channel"], executed["decision"]), ("telegram", "executed"))
        decision = db.row("SELECT * FROM audit_log WHERE tool = 'telegram_action'")
        self.assertEqual((decision["channel"], decision["decision"]), ("telegram", "approved"))

    async def test_reject_changes_nothing_and_a_second_tap_is_idempotent(self):
        conversation_id, message_id = self.make_action_message()
        await self.gateway.handle_update(callback(OWNER, f"x:{message_id}:n"))
        self.assertEqual(db.scalar("SELECT count(*) FROM personal_reminders"), 0)
        self.assertEqual(self.client.texts()[-1], "✅ 1 cancelled.")
        await self.gateway.handle_update(callback(OWNER, f"x:{message_id}:y"))  # sudah diputuskan: tidak dijalankan
        self.assertEqual(db.scalar("SELECT count(*) FROM personal_reminders"), 0)

    async def test_buttons_for_a_message_outside_this_chat_do_nothing(self):
        conversation_id, message_id = self.make_action_message()
        other = create_conversation()
        store.set_chat_conversation(OWNER, other["id"])  # chat ini sekarang di percakapan lain
        await self.gateway.handle_update(callback(OWNER, f"x:{message_id}:y"))
        self.assertEqual(db.scalar("SELECT count(*) FROM personal_reminders"), 0)

    async def test_strangers_and_garbage_callbacks_are_ignored(self):
        conversation_id, message_id = self.make_action_message()
        await self.gateway.handle_update(callback(STRANGER, f"x:{message_id}:y"))
        await self.gateway.handle_update(callback(OWNER, "x:abc"))
        await self.gateway.handle_update(callback(OWNER, f"x:{message_id}:z"))
        self.assertEqual(db.scalar("SELECT count(*) FROM personal_reminders"), 0)

    async def test_without_a_saved_message_the_user_is_sent_to_the_desktop(self):
        action = {"type": "action", "operations": [{"id": "op-1", "kind": "create", "resource": "personal_reminder", "summary": "Create x", "payload": {}}]}
        self.layer.frames = [frame(type="artifacts", artifacts=[action]), frame(type="done")]
        await self.gateway.handle_update(message(OWNER, "x"))
        sent = self.client.sent()[-1]
        self.assertNotIn("reply_markup", sent)
        self.assertIn("desktop app", sent["text"])


if __name__ == "__main__":
    unittest.main()
