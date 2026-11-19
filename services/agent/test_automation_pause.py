"""Fase 22.6-b (M-80, K-14): henti darurat. Tiap pemicu saat dijeda dan sesudah dilanjutkan; /pause dan /resume hanya dari pengirim di daftar izin."""

import asyncio
import unittest
from datetime import datetime, timedelta, timezone
from unittest import mock

from fastapi.testclient import TestClient

import automation_pause
import email_gateway as eg
import learning_turn
import main
import proactive
import test_email_gateway as tem
import test_proactive as tpro
import test_schedule as tsch
import test_telegram_gateway as ttg
import test_webhooks as twh
import test_whatsapp as twa
from store import app_settings, db
from store import jobs as js


def pause():
    automation_pause.set_paused(True, channel="desktop")


def resume():
    automation_pause.set_paused(False, channel="desktop")


class SettingTests(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)

    def test_off_by_default_and_exposed_through_ui_settings(self):
        self.assertFalse(app_settings.automation_paused())
        client = TestClient(main.app)
        self.assertIs(client.get("/api/ui-settings").json()["automation_paused"], False)
        self.assertIs(client.put("/api/ui-settings", json={"automation_paused": True}).json()["automation_paused"], True)
        self.assertTrue(app_settings.automation_paused())
        self.assertTrue(client.get("/api/ui-settings").json()["automation_paused_since"])
        self.assertEqual(client.put("/api/ui-settings", json={"automation_paused": "ya"}).status_code, 422)
        self.assertTrue(app_settings.automation_paused())
        client.put("/api/ui-settings", json={"automation_paused": False})
        self.assertFalse(app_settings.automation_paused())
        self.assertIsNone(client.get("/api/ui-settings").json()["automation_paused_since"])

    def test_pause_and_resume_are_audited_with_their_channel(self):
        pause()
        automation_pause.set_paused(False, channel="telegram")
        rows = [(row["tool"], row["channel"]) for row in db.rows("SELECT tool, channel FROM audit_log ORDER BY id")]
        self.assertEqual(rows, [("automation_pause", "desktop"), ("automation_resume", "telegram")])

    def test_a_corrupt_stored_value_does_not_pause(self):
        db.execute("INSERT INTO app_settings (key, value, updated_at) VALUES ('ui.automation_paused', '\"true\"', ?)", (db.now_iso(),))
        self.assertFalse(app_settings.automation_paused())


class SchedulerPauseTests(tsch.SchedulerCase):
    async def test_a_due_job_waits_while_paused_then_follows_catch_up_after_resume(self):
        job = self.make(catch_up="run_once")
        pause()
        self.assertEqual(await self.scheduler.tick(tsch.utc(2026, 10, 21, 3, 0)), [])
        self.assertEqual((self.started, js.get_job(job["id"])["next_run_at"]), ([], tsch.schedule.iso(tsch.utc(2026, 10, 21, 1, 0))))  # tidak maju
        resume()
        created = await self.scheduler.tick(tsch.utc(2026, 10, 21, 3, 5))
        await self.scheduler.wait_idle()
        self.assertEqual((len(created), js.get_run(created[0])["trigger"], len(self.started)), (1, "catch_up", 1))

    async def test_skip_jobs_are_only_recorded_as_missed_after_resume(self):
        self.make(catch_up="skip")
        pause()
        await self.scheduler.tick(tsch.utc(2026, 10, 21, 3, 0))
        resume()
        created = await self.scheduler.tick(tsch.utc(2026, 10, 21, 3, 5))
        self.assertEqual((js.get_run(created[0])["status"], self.started), ("skipped", []))

    async def test_a_run_that_is_already_running_is_not_affected(self):
        self.gate = asyncio.Event()
        self.make()
        created = await self.scheduler.tick(tsch.utc(2026, 10, 21, 1, 0, 30))
        pause()
        self.gate.set()
        await self.scheduler.wait_idle()
        self.assertEqual(js.get_run(created[0])["status"], "completed")

    async def test_catch_up_count_ignores_skip_jobs(self):
        self.make(catch_up="run_once", now=datetime.now(timezone.utc) - timedelta(hours=3))
        self.make(name="Lain", catch_up="skip", now=datetime.now(timezone.utc) - timedelta(hours=3))
        self.assertEqual(automation_pause.catch_up_count(), 1)


class ProactivePauseTests(tpro.ProactiveCase):
    def test_silent_while_paused_and_runs_after_resume(self):
        proactive.set_settings(enabled=True)
        self.assertTrue(proactive.should_run(tpro.NOON, idle_seconds=proactive.IDLE_SECONDS))
        pause()
        self.assertFalse(proactive.should_run(tpro.NOON, idle_seconds=proactive.IDLE_SECONDS))
        resume()
        self.assertTrue(proactive.should_run(tpro.NOON, idle_seconds=proactive.IDLE_SECONDS))


class LearningPauseTests(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)

    def schedule(self):
        return learning_turn.schedule("p", "j", [], [], "c1", owner_turn=True, incognito=False, save_failed=False, side_chat=False, runner=lambda *a, **k: None)

    def test_background_learning_is_silent_while_paused(self):
        thread = self.schedule()
        self.assertIsNotNone(thread)
        thread.join()
        pause()
        self.assertIsNone(self.schedule())
        resume()
        thread = self.schedule()
        self.assertIsNotNone(thread)
        thread.join()


class BackgroundLoopPauseTests(unittest.TestCase):
    """Curator memori dan tinjauan kebiasaan memanggil model sendiri; keduanya ikut diam."""

    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)

    def test_curator_and_habits_are_gated_by_the_pause(self):
        import learning_habits
        import memory_curator

        now = datetime.now(timezone.utc)
        pause()
        self.assertFalse(memory_curator.should_run(now, idle_seconds=99999, busy=False))
        with mock.patch.object(learning_habits.learning, "enabled", return_value=True), mock.patch.object(learning_habits, "count_new", return_value=10**6):
            self.assertFalse(learning_habits.should_run(now, idle_seconds=99999, busy=False))
            resume()
            self.assertTrue(learning_habits.should_run(now, idle_seconds=99999, busy=False))


class WebhookPauseTests(twh.AppCase):
    def test_a_paused_hook_answers_503_paused_then_works_after_resume(self):
        hook = self.hook()
        pause()
        response = self.fire(hook)
        self.assertEqual((response.status_code, response.json()["detail"]["code"]), (503, "paused"))
        self.assertEqual(self.started, [])
        resume()
        self.assertEqual(self.fire(hook).status_code, 202)
        self.assertEqual(len(self.started), 1)

    def test_a_bad_token_is_still_401_while_paused(self):
        hook = self.hook()
        pause()
        self.assertEqual(self.fire(hook, token="salah").status_code, 401)


class TelegramPauseTests(ttg.GatewayCase):
    async def say(self, sender, text):
        await self.gateway.handle_update(ttg.message(sender, text))

    async def test_owner_pauses_messages_get_the_paused_reply_then_resume(self):
        await self.say(ttg.OWNER, "/pause")
        self.assertTrue(app_settings.automation_paused())
        self.assertEqual(self.client.texts()[-1], automation_pause.PAUSE_ACK)
        await self.say(ttg.OWNER, "Apa jadwalku besok?")
        self.assertEqual((self.client.texts()[-1], self.layer.received), ("Works is paused. Send /resume to continue.", []))
        await self.say(ttg.OWNER, "/status")  # perintah baca tetap jalan
        self.assertNotIn("paused", self.client.texts()[-1])
        await self.say(ttg.OWNER, "/resume")
        self.assertFalse(app_settings.automation_paused())
        self.assertTrue(self.client.texts()[-1].startswith("Works is running again."))
        await self.say(ttg.OWNER, "halo")
        self.assertEqual(len(self.layer.received), 1)

    async def test_unknown_sender_cannot_pause_or_resume(self):
        await self.say(ttg.STRANGER, "/pause")
        self.assertFalse(app_settings.automation_paused())
        pause()
        await self.say(ttg.STRANGER, "/resume")
        self.assertTrue(app_settings.automation_paused())
        self.assertEqual(self.client.calls, [])

    async def test_resume_reply_counts_due_scheduled_tasks(self):
        js.create_job("A", "x", "interval", {"every_minutes": 60}, now=datetime.now(timezone.utc) - timedelta(hours=3))
        pause()
        await self.say(ttg.OWNER, "/resume")
        self.assertEqual(self.client.texts()[-1], "Works is running again. 1 scheduled task that was due will run now.")


class WhatsAppPauseTests(twa.Case):
    def test_owner_pause_resume_and_paused_reply(self):
        gateway = self.gateway()
        self.deliver(gateway, twa.dm("/pause"))
        self.assertTrue(app_settings.automation_paused())
        self.deliver(gateway, twa.dm("halo"))
        self.assertEqual((self.texts()[-1], self.layer.calls), ("Works is paused. Send /resume to continue.", []))
        self.deliver(gateway, twa.dm("/resume"))
        self.assertFalse(app_settings.automation_paused())
        self.deliver(gateway, twa.dm("halo"))
        self.assertEqual(len(self.layer.calls), 1)

    def test_unknown_number_cannot_pause_or_resume(self):
        gateway = self.gateway()
        jid = "628111111111@s.whatsapp.net"
        self.deliver(gateway, twa.dm("/pause", sender=jid, chat=jid))
        self.assertFalse(app_settings.automation_paused())
        pause()
        self.deliver(gateway, twa.dm("/resume", sender=jid, chat=jid))
        self.assertTrue(app_settings.automation_paused())
        self.assertEqual(self.texts(), [])


class EmailPauseTests(tem.Case):
    def test_no_auto_reply_and_history_not_advanced_while_paused_then_processed_after_resume(self):
        gateway = self.gateway()
        self.gmail.messages["m1"] = tem.make_message()
        self.gmail.history = ("120", ["m1"])
        with mock.patch.object(eg.remote, "get_email_history_id", return_value="100"), mock.patch.object(eg.remote, "set_email_history_id") as set_id:
            pause()
            self.assertEqual(asyncio.run(gateway.poll_once()), 0)
            set_id.assert_not_called()
            self.assertEqual((self.gmail.sent, self.layer.calls), ([], []))
            resume()

            async def go():
                self.assertEqual(await gateway.poll_once(), 1)
                await asyncio.gather(*gateway._tasks)

            asyncio.run(go())
            set_id.assert_called_once_with("120")
        self.assertEqual(len(self.layer.calls), 1)
        self.assertEqual(len(self.gmail.sent), 1)

    def test_a_message_fetched_just_before_the_pause_is_deferred_not_answered_or_lost(self):
        gateway = self.gateway()
        self.gmail.messages["m1"] = tem.make_message()
        pause()
        asyncio.run(gateway.handle_message_id("m1"))
        self.assertEqual((self.gmail.sent, self.layer.calls, gateway._backlog), ([], [], ["m1"]))


if __name__ == "__main__":
    unittest.main()
