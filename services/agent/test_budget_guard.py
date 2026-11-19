"""Fase 22.6-d (M-102, K-17): batas belanja bulanan. Penjaga, notifikasi 80%/100%, dan tiap pemicu otomatis; chat yang diketik tidak terhalang."""

import unittest
import unittest.mock
from datetime import datetime, timezone

from fastapi.testclient import TestClient

import automation_pause
import budget_guard
import main
import proactive
import provider_router
import test_background as tbg
import test_proactive as tpro
import test_schedule as tsch
import test_webhooks as twh
from store import app_settings, db
from store import jobs as js
from store import usage_calls

NOV = datetime(2026, 11, 15, 12, 0, tzinfo=timezone.utc)


def spend(usd, day=None, engine="works"):
    usage_calls.record(day=day or provider_router.today(), provider_id="p", model_id="m", input_tokens=1, output_tokens=1, cached=0, written=0, cost_usd=usd, engine=engine)


def limit(value):
    app_settings.update_settings({"max_usd_per_month": value})


def reset_guard():
    budget_guard._logged.clear()


class GuardCase(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        reset_guard()


class StatusTests(GuardCase):
    def test_below_at_and_above_the_limit(self):
        limit(10)
        spend(7.9, "2026-11-02")
        self.assertEqual((budget_guard.status(NOV)["state"], budget_guard.status(NOV)["pct"]), ("under", 79))
        spend(0.1, "2026-11-03")  # tepat 80%
        self.assertEqual(budget_guard.status(NOV)["state"], "near")
        spend(1.99, "2026-11-04")  # 9.99 < 10
        self.assertEqual((budget_guard.status(NOV)["state"], budget_guard.exceeded(NOV)), ("near", False))
        spend(0.01, "2026-11-05")  # tepat di batas = tercapai
        self.assertEqual((budget_guard.status(NOV)["state"], budget_guard.exceeded(NOV)), ("over", True))
        spend(5, "2026-11-06")
        self.assertEqual((budget_guard.status(NOV)["state"], budget_guard.status(NOV)["pct"]), ("over", 150))

    def test_null_and_zero_mean_no_limit(self):
        spend(99)
        for value in (None, 0):
            limit(value)
            info = budget_guard.status()
            self.assertEqual((info["state"], info["limit_usd"], info["pct"]), ("none", None, None))
            self.assertFalse(budget_guard.exceeded())
            self.assertIsNone(budget_guard.block_reason("schedule"))

    def test_month_rolls_over_in_utc(self):
        limit(5)
        spend(6, "2026-10-31")
        end_of_october = datetime(2026, 10, 31, 23, 59, 59, tzinfo=timezone.utc)
        start_of_november = datetime(2026, 11, 1, 0, 0, 0, tzinfo=timezone.utc)
        self.assertTrue(budget_guard.exceeded(end_of_october))
        self.assertFalse(budget_guard.exceeded(start_of_november))
        self.assertEqual(budget_guard.status(start_of_november)["spent_usd"], 0)

    def test_only_priced_works_calls_count(self):
        limit(1)
        spend(None)
        spend(50, engine="claude_code")
        self.assertEqual(budget_guard.status()["spent_usd"], 0)

    def test_raising_or_clearing_the_limit_restores_at_once(self):
        limit(1)
        spend(2)
        self.assertEqual(budget_guard.block_reason("schedule"), "budget_exceeded")
        limit(5)
        self.assertIsNone(budget_guard.block_reason("schedule"))
        limit(1)
        self.assertEqual(budget_guard.block_reason("schedule"), "budget_exceeded")
        limit(None)
        self.assertIsNone(budget_guard.block_reason("schedule"))


class PauseOrderTests(GuardCase):
    def test_paused_wins_but_budget_exceeded_is_still_audited(self):  # keputusan pemilik 2026-11-19: keduanya dilaporkan
        limit(1)
        spend(2)
        automation_pause.set_paused(True, channel="desktop")
        self.assertEqual(budget_guard.block_reason("webhook"), "paused")
        rows = db.rows("SELECT tool, decision, summary FROM audit_log WHERE tool = 'budget_exceeded'")
        self.assertEqual([(r["tool"], r["decision"]) for r in rows], [("budget_exceeded", "blocked")])
        automation_pause.set_paused(False, channel="desktop")
        self.assertEqual(budget_guard.block_reason("webhook"), "budget_exceeded")

    def test_audit_is_written_once_per_month_and_trigger(self):
        limit(1)
        spend(2)
        for _ in range(3):
            budget_guard.block_reason("schedule")
        budget_guard.block_reason("proactive")
        self.assertEqual(db.scalar("SELECT COUNT(*) FROM audit_log WHERE tool = 'budget_exceeded'"), 2)


class NotificationTests(GuardCase):
    def notes(self):
        return [(r["channel"], r["title"]) for r in db.rows("SELECT channel, title FROM notifications WHERE event = 'budget' ORDER BY id")]

    def test_80_and_100_each_fire_once_per_month(self):
        limit(10)
        spend(5)
        self.assertIsNone(budget_guard.check_thresholds())
        spend(3.5)  # 85%
        self.assertEqual(budget_guard.check_thresholds(), 80)
        self.assertIsNone(budget_guard.check_thresholds())
        self.assertEqual(self.notes(), [("history", "80% of the monthly budget used"), ("desktop", "80% of the monthly budget used")])
        spend(2)  # 105%
        self.assertEqual(budget_guard.check_thresholds(), 100)
        self.assertIsNone(budget_guard.check_thresholds())
        self.assertEqual(len(self.notes()), 4)
        self.assertEqual(self.notes()[-1][1], "Monthly budget reached")

    def test_jumping_straight_past_100_sends_only_the_100_notice(self):
        limit(1)
        spend(3)
        self.assertEqual(budget_guard.check_thresholds(), 100)
        self.assertEqual({title for _c, title in self.notes()}, {"Monthly budget reached"})

    def test_raising_the_limit_and_crossing_again_does_not_repeat_in_the_same_month(self):
        limit(1)
        spend(2)
        budget_guard.check_thresholds()
        limit(100)
        limit(3)
        self.assertIsNone(budget_guard.check_thresholds())
        self.assertEqual(len(self.notes()), 2)

    def test_a_new_month_notifies_again(self):
        limit(1)
        spend(2, "2026-10-10")
        self.assertEqual(budget_guard.check_thresholds(datetime(2026, 10, 20, tzinfo=timezone.utc)), 100)
        spend(2, "2026-11-10")
        self.assertEqual(budget_guard.check_thresholds(NOV), 100)
        self.assertEqual(len(self.notes()), 4)

    def test_recording_a_priced_provider_call_triggers_the_check(self):
        limit(1)
        spend(0.9)
        with unittest.mock.patch.object(budget_guard, "check_thresholds", return_value=None) as check, unittest.mock.patch.object(provider_router.db, "execute"), unittest.mock.patch.object(usage_calls, "record"):
            provider_router._record_model_tokens("p", "m", 1, 1, 0, 0)
        check.assert_called_once()


class RouteTests(GuardCase):
    def test_status_endpoint_and_put_checks_thresholds(self):
        client = TestClient(main.app)
        spend(9)
        self.assertEqual(client.get("/api/settings/budget/status").json()["state"], "none")
        self.assertEqual(client.put("/api/settings/budget", json={"max_usd_per_month": 10}).status_code, 200)
        body = client.get("/api/settings/budget/status").json()
        self.assertEqual((body["state"], body["pct"], body["limit_usd"]), ("near", 90, 10.0))
        self.assertEqual(db.scalar("SELECT COUNT(*) FROM notifications WHERE event = 'budget'"), 2)  # PUT langsung memeriksa
        self.assertEqual(client.put("/api/settings/budget", json={"max_usd_per_month": 0}).status_code, 200)
        self.assertEqual(client.get("/api/settings/budget/status").json()["state"], "none")


class SchedulerBudgetTests(tsch.SchedulerCase):
    async def test_due_jobs_wait_at_the_limit_and_run_once_it_is_raised(self):
        reset_guard()
        job = self.make(catch_up="run_once")
        limit(1)
        spend(1)
        self.assertEqual(await self.scheduler.tick(tsch.utc(2026, 10, 21, 3, 0)), [])
        self.assertEqual((self.started, js.get_job(job["id"])["next_run_at"]), ([], tsch.schedule.iso(tsch.utc(2026, 10, 21, 1, 0))))
        limit(2)
        created = await self.scheduler.tick(tsch.utc(2026, 10, 21, 3, 5))
        await self.scheduler.wait_idle()
        self.assertEqual((len(created), len(self.started)), (1, 1))

    async def test_clearing_the_limit_restores_too(self):
        reset_guard()
        self.make(catch_up="run_once")
        limit(1)
        spend(5)
        self.assertEqual(await self.scheduler.tick(tsch.utc(2026, 10, 21, 3, 0)), [])
        limit(None)
        self.assertEqual(len(await self.scheduler.tick(tsch.utc(2026, 10, 21, 3, 5))), 1)
        await self.scheduler.wait_idle()


class ProactiveBudgetTests(tpro.ProactiveCase):
    def test_silent_at_the_limit_and_runs_after_raise(self):
        reset_guard()
        proactive.set_settings(enabled=True)
        self.assertTrue(proactive.should_run(tpro.NOON, idle_seconds=proactive.IDLE_SECONDS))
        limit(1)
        spend(1)
        self.assertFalse(proactive.should_run(tpro.NOON, idle_seconds=proactive.IDLE_SECONDS))
        limit(None)
        self.assertTrue(proactive.should_run(tpro.NOON, idle_seconds=proactive.IDLE_SECONDS))


class WebhookBudgetTests(twh.AppCase):
    def test_a_hook_answers_503_budget_exceeded_then_works_after_raise(self):
        reset_guard()
        hook = self.hook()
        limit(1)
        spend(1)
        response = self.fire(hook)
        self.assertEqual((response.status_code, response.json()["detail"]["code"]), (503, "budget_exceeded"))
        self.assertEqual(self.started, [])
        limit(5)
        self.assertEqual(self.fire(hook).status_code, 202)

    def test_paused_is_reported_when_both_apply_and_a_bad_token_is_still_401(self):
        reset_guard()
        hook = self.hook()
        limit(1)
        spend(1)
        automation_pause.set_paused(True, channel="desktop")
        self.assertEqual(self.fire(hook).json()["detail"]["code"], "paused")
        self.assertEqual(self.fire(hook, token="salah").status_code, 401)


class BackgroundBudgetTests(tbg.BgCase):
    def test_bg_and_delegate_do_not_start_at_the_limit_but_adopt_is_unaffected(self):
        import background

        reset_guard()
        limit(1)
        spend(1)
        with self.assertRaises(background.BackgroundError) as ctx:
            self.start()
        self.assertEqual(ctx.exception.code, "budget_exceeded")
        self.assertEqual(self.started, [])
        with self.assertRaises(background.BackgroundError) as ctx:
            background.start_delegate([({"id": "p"}, "x")], type("Parent", (), {"conversation_id": "c"})(), max_parallel=1)
        self.assertEqual(ctx.exception.code, "budget_exceeded")
        limit(None)
        row = self.start()
        self.assertEqual((background.get(row["id"])["status"], len(self.started)), ("completed", 1))

    def test_paused_does_not_block_a_typed_bg_task(self):
        reset_guard()
        automation_pause.set_paused(True, channel="desktop")
        self.start()
        self.assertEqual(len(self.started), 1)


if __name__ == "__main__":
    unittest.main()
