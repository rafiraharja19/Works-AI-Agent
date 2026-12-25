"""Fase 35.9: jadwal dan pekerjaan latar menghormati Team/Bot (audit D1-D3, C5, C6)."""

import asyncio
import unittest
from datetime import datetime, timedelta, timezone
from unittest import mock

import background
import channels
import run_context
import webhooks
import workflows
from run_manager import Run, RunManager
from scheduler import SKIP_REASONS, Scheduler
from store import auto_continue as ac_store
from store import bot_teams, bots, db
from store import jobs as js


def utc(*args) -> datetime:
    return datetime(*args, tzinfo=timezone.utc)


async def _stream():
    yield 'data: {"type": "done", "message": "ok"}\n\n'


class Case(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.team = bot_teams.create_team("alpha", "Alpha")
        self.bot = bots.create_bot(self.team["id"], "rina", "Rina")
        self.manager = RunManager()
        self.addAsyncCleanup(self.manager.shutdown)
        self.started = []

        async def start_run(job):
            self.started.append(job["name"])
            return await self.manager.start("chat", _stream(), persistent=False, channel="scheduler", seconds=5)

        self.scheduler = Scheduler(start_run=start_run)
        self.addAsyncCleanup(self.scheduler.shutdown)

    def job(self, name, *, at=0, **scope):
        """Jadwal per jam; ``at`` = menit pembuatan, jadi urutan ``next_run_at`` terkendali."""
        return js.create_job(name, "Ringkas", "interval", {"every_minutes": 60}, now=utc(2026, 10, 21, 0, at), **scope)

    def bot_job(self, name="Bot job"):
        return self.job(name, team_id=self.team["id"], bot_id=self.bot["id"])

    async def tick(self, hour):
        created = await self.scheduler.tick(utc(2026, 10, 21, hour, 30))
        await self.scheduler.wait_idle()
        return created

    def outcomes(self, job):
        return [(r["status"], r["error"]) for r in reversed(js.list_runs(job["id"]))]

    def notices(self, job):
        return [n for n in js.list_notifications() if n["job_id"] == job["id"]]


class DeadScopeJobTests(Case):  # D1
    async def check(self, break_bot, code):
        dead = self.bot_job()
        plain = self.job("Plain", at=1)
        break_bot()
        with mock.patch.object(self.scheduler, "_tick_auto_continue", wraps=self.scheduler._tick_auto_continue) as auto:
            await self.tick(1)
            await self.tick(2)
        self.assertEqual(auto.await_count, 2)
        self.assertEqual(self.started, ["Plain", "Plain"])
        self.assertEqual(self.outcomes(dead), [("skipped", SKIP_REASONS[code])] * 2)
        self.assertEqual(len(self.notices(dead)), 1)  # sekali, bukan tiap tick
        self.assertEqual([s for s, _ in self.outcomes(plain)], ["completed", "completed"])

    async def test_archived_bot(self):
        await self.check(lambda: bots.archive_bot(self.bot["id"]), "bot_archived")

    async def test_moved_bot(self):
        other = bot_teams.create_team("beta", "Beta")
        await self.check(lambda: bots.move_bot(self.bot["id"], other["id"]), "bot_team_mismatch")

    async def test_deleted_bot(self):
        await self.check(lambda: bots.delete_bot(self.bot["id"]), "bot_not_found")

    async def test_job_already_stuck_in_the_database_recovers_on_the_first_tick(self):
        dead = self.bot_job()
        self.job("Plain", at=1)
        bots.archive_bot(self.bot["id"])
        await self.scheduler.tick(utc(2026, 10, 25, 9, 0))  # empat hari macet
        await self.scheduler.wait_idle()
        self.assertEqual(self.started, ["Plain"])
        self.assertEqual(self.outcomes(dead), [("skipped", SKIP_REASONS["bot_archived"])])
        self.assertGreater(js.get_job(dead["id"])["next_run_at"], "2026-10-25T09:00")

    async def test_any_other_error_in_one_job_does_not_hold_the_rest(self):
        broken = self.job("Broken")
        self.job("Plain", at=1)
        real = self.scheduler._fire

        async def fire(job, now):
            if job["id"] == broken["id"]:
                raise RuntimeError("rusak")
            return await real(job, now)

        with mock.patch.object(self.scheduler, "_fire", fire):
            await self.tick(1)
        self.assertEqual(self.started, ["Plain"])
        self.assertEqual(self.outcomes(broken), [("skipped", "The job could not be run (RuntimeError).")])


class CorruptRowTests(Case):  # D1
    async def test_a_corrupt_row_does_not_hold_the_rest(self):
        bad = self.job("Rusak")
        self.job("Plain", at=1)
        db.execute("UPDATE scheduled_jobs SET envelope = '{' WHERE id = ?", (bad["id"],))
        await self.tick(1)
        self.assertEqual(self.started, ["Plain"])


class ArchivedTeamTests(Case):  # D2
    async def asyncSetUp(self):
        await super().asyncSetUp()
        bots.archive_bot(self.bot["id"])  # Team hanya bisa diarsipkan tanpa Bot aktif

    async def test_team_job_waits_for_restore_without_catching_up(self):
        job = self.job("Team job", team_id=self.team["id"])
        bot_teams.archive_team(self.team["id"])
        await self.tick(1)
        await self.tick(2)
        self.assertEqual(self.started, [])
        self.assertEqual(self.outcomes(job), [("skipped", SKIP_REASONS["team_archived"])] * 2)
        bot_teams.update_team(self.team["id"], archived=False)
        await self.tick(3)
        self.assertEqual(self.started, ["Team job"])

    async def test_run_now_on_an_archived_team_is_skipped(self):
        job = self.job("Team job", team_id=self.team["id"])
        bot_teams.archive_team(self.team["id"])
        self.assertTrue(await self.scheduler.run_now(job["id"]))
        self.assertEqual(self.started, [])
        self.assertEqual(self.outcomes(job), [("skipped", SKIP_REASONS["team_archived"])])

    async def test_webhook_of_an_archived_team_does_not_start(self):
        bot_teams.archive_team(self.team["id"])
        row = {"id": "h1", "name": "H", "instruction": "x", "team_id": self.team["id"], "bot_id": None}
        started = []

        async def start_run(*_args):
            started.append(1)

        with self.assertRaises(webhooks.HookError) as caught:
            await webhooks.fire(row, b"", start_run=start_run)
        self.assertEqual((caught.exception.code, started), ("team_archived", []))

    async def test_workflow_of_an_archived_team_does_not_start(self):
        workflow = workflows.create_workflow("W", [{"id": "a", "type": "agent", "instruction": "x"}], team_id=self.team["id"])
        bot_teams.archive_team(self.team["id"])
        with self.assertRaises(workflows.WorkflowError) as caught:
            workflows.start(workflow["id"])
        self.assertEqual(caught.exception.code, "team_archived")


class AutoContinueScopeTests(Case):  # D3 (+ D1: satu tugas tidak menahan yang lain)
    NOW = utc(2026, 12, 10, 12, 0)

    def task(self, **scope):
        conv = db.insert("conversations", scope)
        msg = db.insert("messages", {"conversation_id": conv["id"], "role": "user", "content": "halo"})
        return ac_store.schedule_task(
            conversation_id=conv["id"], user_message_id=msg["id"], expected_leaf_id=msg["id"], mode="retry_turn",
            provider_id="gemini", model_id="m", resume_at=self.NOW + timedelta(seconds=60), now=self.NOW,
        )

    async def run_tick(self):
        called = []

        async def start(task):
            called.append(task["id"])
            return await self.manager.start("chat", _stream(), persistent=False, channel="scheduler", seconds=5)

        scheduler = Scheduler(start_auto_continue=start)
        await scheduler._tick_auto_continue(self.NOW + timedelta(seconds=120))
        await scheduler.wait_idle()
        return called

    def spend(self, usd):
        db.execute(
            "INSERT INTO usage_calls (created_at, day, engine, origin, cost_usd, team_id, bot_id) VALUES (?, '2026-12-10', 'works', 'chat', ?, ?, ?)",
            (db.now_iso(), usd, self.team["id"], self.bot["id"]),
        )

    async def check_budget(self):
        blocked = self.task(team_id=self.team["id"], bot_id=self.bot["id"])
        plain = self.task()
        self.spend(5.0)
        self.assertEqual(await self.run_tick(), [plain["id"]])
        self.assertEqual(ac_store.get_task(blocked["id"])["status"], "pending")

    async def test_bot_budget(self):
        db.execute("UPDATE bots SET max_usd_per_month_override = 1 WHERE id = ?", (self.bot["id"],))
        await self.check_budget()

    async def test_team_budget(self):
        db.execute("UPDATE bot_teams SET max_usd_per_month = 1 WHERE id = ?", (self.team["id"],))
        await self.check_budget()

    async def test_archived_bot_task_is_dropped_and_others_still_run(self):
        dead = self.task(team_id=self.team["id"], bot_id=self.bot["id"])
        plain = self.task()
        bots.archive_bot(self.bot["id"])
        self.assertEqual(await self.run_tick(), [plain["id"]])
        row = ac_store.get_task(dead["id"])
        self.assertEqual((row["status"], row["error_code"]), ("superseded", "bot_archived"))


class BackgroundScopeTests(Case):
    def source(self, **scope):
        return db.insert("conversations", scope)["id"]

    async def start_bg(self, source):
        seen = {}

        async def start(kind, stream, **kwargs):
            seen.update(kwargs)
            await stream.aclose()
            return Run(id="r1", kind=kind, conversation_id=kwargs.get("conversation_id"), persistent=True, status="completed")

        with mock.patch.object(channels.layer.runs, "start", start):
            row = await background.start_bg("cek laporan", source)
            await asyncio.gather(*background._watchers)
        conv = db.row("SELECT team_id, bot_id FROM conversations WHERE id = ?", (row["conversation_id"],))
        return (seen.get("team_id"), seen.get("bot_id")), (conv["team_id"], conv["bot_id"])

    async def test_bg_from_a_bot_chat_runs_as_that_bot(self):  # C5
        scope = (self.team["id"], self.bot["id"])
        self.assertEqual(await self.start_bg(self.source(team_id=scope[0], bot_id=scope[1])), (scope, scope))

    async def test_bg_from_a_plain_chat_is_unchanged(self):  # C5
        run, conv = await self.start_bg(self.source())
        self.assertEqual((run[1], conv), (None, ("umum", None)))

    async def test_bg_checks_the_bots_budget(self):  # C5
        source = self.source(team_id=self.team["id"], bot_id=self.bot["id"])
        db.execute("UPDATE bots SET max_usd_per_month_override = 1 WHERE id = ?", (self.bot["id"],))
        db.execute(
            "INSERT INTO usage_calls (created_at, day, engine, origin, cost_usd, team_id, bot_id) VALUES (?, ?, 'works', 'chat', 5, ?, ?)",
            (db.now_iso(), db.now_iso()[:10], self.team["id"], self.bot["id"]),
        )
        with self.assertRaises(background.BackgroundError) as caught:
            await self.start_bg(source)
        self.assertEqual(caught.exception.code, "budget_exceeded")

    async def test_bg_from_an_archived_bot_chat_is_refused(self):  # C5
        source = self.source(team_id=self.team["id"], bot_id=self.bot["id"])
        bots.archive_bot(self.bot["id"])
        with self.assertRaises(background.BackgroundError) as caught:
            await self.start_bg(source)
        self.assertEqual(caught.exception.code, "bot_archived")

    async def test_delegate_result_stays_with_the_source_bot(self):  # C6
        source = self.source(team_id=self.team["id"], bot_id=self.bot["id"])
        written = background._write_conversation({"title": "riset", "source_conversation_id": source}, "temuan")
        conv = db.row("SELECT team_id, bot_id FROM conversations WHERE id = ?", (written,))
        self.assertEqual((conv["team_id"], conv["bot_id"]), (self.team["id"], self.bot["id"]))


if __name__ == "__main__":
    unittest.main()
