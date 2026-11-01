"""Fase 21.6-7 (D2-32, D2-33, C-F17, C-F18, C-F19): workflow tidak mengulang instruksi saat dilanjutkan dan selalu punya driver, scheduler tidak macet atau meluap, pengingat dibandingkan sebagai waktu."""

import asyncio
import os
import unittest
from datetime import datetime, timedelta, timezone
from unittest import mock

import proactive
import schedule
import scheduler as scheduler_module
import workflows
from store import db
from store import jobs as js
from test_proactive import ProactiveCase
from test_schedule import SchedulerCase, utc
from test_workflows import WfCase


class ResumeTests(WfCase):
    def test_resuming_after_a_question_continues_the_step_instead_of_repeating_the_instruction(self):  # D2-33
        self.script = [("needs_approval", "Boleh kirim emailnya?", None), ("completed", "terkirim", None)]

        async def scenario():
            workflow = self.workflow([{"id": "satu", "type": "agent", "instruction": "kirim email laporan ke tim"}])
            run = workflows.start(workflow["id"], "")
            await self.settle()
            self.assertEqual(workflows.get_run(run["id"])["status"], "paused")
            workflows.resume(run["id"])
            await self.settle()
            return workflows.get_run(run["id"])

        final = self.run_async(scenario)
        self.assertEqual(final["status"], "completed")
        self.assertIn("kirim email laporan ke tim", self.calls[0][0])
        self.assertEqual(self.calls[1][0], workflows.RESUME_TEXT)
        self.assertEqual(self.calls[1][1], "conv-1")  # percakapan yang sama

    def test_a_step_after_a_resumed_one_gets_its_own_instruction(self):
        self.script = [("needs_approval", "ok?", None), ("completed", "a", None), ("completed", "b", None)]

        async def scenario():
            workflow = self.workflow([
                {"id": "satu", "type": "agent", "instruction": "langkah satu"},
                {"id": "dua", "type": "agent", "instruction": "langkah dua dari {{steps.satu.output}}"},
            ])
            run = workflows.start(workflow["id"], "")
            await self.settle()
            workflows.resume(run["id"])
            await self.settle()

        self.run_async(scenario)
        self.assertEqual(self.calls[1][0], workflows.RESUME_TEXT)
        self.assertIn("langkah dua", self.calls[2][0])


class DriverGapTests(WfCase):
    def test_approving_while_the_old_driver_is_still_finishing_still_gets_a_driver(self):  # D2-32
        steps = [
            {"id": "cek", "type": "approval", "message": "Lanjut?"},
            {"id": "tulis", "type": "agent", "instruction": "tulis"},
        ]

        async def scenario():
            workflow = self.workflow(steps)
            run = workflows.start(workflow["id"], "")
            await self.settle()
            self.assertEqual(workflows.get_run(run["id"])["status"], "waiting")
            sleeper = asyncio.get_running_loop().create_task(asyncio.sleep(0.05))  # driver lama yang belum ``done()``
            workflows._drivers[run["id"]] = sleeper
            workflows.approve(run["id"])
            await asyncio.sleep(0.2)
            await self.settle()
            return workflows.get_run(run["id"])

        final = self.run_async(scenario)
        self.assertEqual(final["status"], "completed")
        self.assertEqual(len(self.calls), 1)


class WatchTests(SchedulerCase):
    async def test_a_failure_while_finishing_a_run_does_not_leave_it_running(self):  # C-F17
        job = self.make()
        real = js.finish_run
        calls = {"n": 0}

        def flaky(*args, **kwargs):
            calls["n"] += 1
            if calls["n"] == 1:
                raise RuntimeError("database sibuk")
            return real(*args, **kwargs)

        with mock.patch.object(scheduler_module.job_store, "finish_run", side_effect=flaky):
            created = await self.scheduler.tick(utc(2026, 10, 21, 1, 0, 30))
            await self.scheduler.wait_idle()
        run = js.get_run(created[0])
        self.assertEqual(run["status"], "failed")
        self.assertTrue(str(run["error"]).startswith("watch_failed"))

    async def test_an_old_running_row_without_a_watcher_no_longer_blocks_the_job(self):
        job = self.make()
        stale = js.create_run(job["id"], "schedule", None)
        db.execute("UPDATE job_runs SET status = 'running', created_at = ? WHERE id = ?", (schedule.iso(utc(2026, 10, 20, 0, 0)), stale["id"]))
        created = await self.scheduler.tick(utc(2026, 10, 21, 1, 0, 30))
        await self.scheduler.wait_idle()
        self.assertEqual(js.get_run(stale["id"])["status"], "interrupted")
        self.assertEqual(len(self.started), 1)
        self.assertEqual(js.get_run(created[0])["status"], "completed")

    async def test_a_fresh_running_row_still_counts_as_overlap(self):
        job = self.make()
        fresh = js.create_run(job["id"], "schedule", None)
        db.execute("UPDATE job_runs SET status = 'running', created_at = ? WHERE id = ?", (schedule.iso(utc(2026, 10, 21, 1, 0, 0)), fresh["id"]))
        created = await self.scheduler.tick(utc(2026, 10, 21, 1, 0, 30))
        self.assertEqual(self.started, [])
        self.assertEqual(js.get_run(created[0])["error"], "overlap")


class ParallelCapTests(SchedulerCase):
    async def test_the_parallel_limit_defers_extra_jobs_without_calling_them_missed(self):  # C-F18
        self.gate = asyncio.Event()
        first = self.make(name="A", catch_up="skip")
        second = self.make(name="B", catch_up="skip")
        with mock.patch.object(scheduler_module, "MAX_PARALLEL_JOBS", 1):
            await self.scheduler.tick(utc(2026, 10, 21, 1, 0, 30))
            self.assertEqual(len(self.started), 1)
            waiting = second if self.started[0] == first["id"] else first
            self.assertEqual(js.get_job(waiting["id"])["next_run_at"], schedule.iso(utc(2026, 10, 21, 1, 0)))  # masih jatuh tempo, tidak digeser
            self.assertEqual(js.list_runs(waiting["id"]), [])
            self.gate.set()
            await self.scheduler.wait_idle()
            await self.scheduler.tick(utc(2026, 10, 21, 1, 10))  # sudah lewat masa toleransi, tetapi hanya karena menunggu giliran
            await self.scheduler.wait_idle()
        self.assertEqual(sorted(self.started), sorted([first["id"], second["id"]]))
        self.assertNotIn("missed", [run.get("error") for run in js.list_runs(waiting["id"])])

    async def test_manual_runs_are_not_blocked_by_the_cap(self):
        self.gate = asyncio.Event()
        first = self.make(name="A")
        second = self.make(name="B")
        with mock.patch.object(scheduler_module, "MAX_PARALLEL_JOBS", 1):
            await self.scheduler.tick(utc(2026, 10, 21, 1, 0, 30))
            other = second if self.started[0] == first["id"] else first
            self.assertTrue(await self.scheduler.run_now(other["id"]))
        self.gate.set()
        await self.scheduler.wait_idle()


class ReminderTimeTests(ProactiveCase):
    def test_reminders_are_compared_as_instants_not_as_text(self):  # C-F19
        now = datetime(2026, 10, 31, 3, 0, tzinfo=timezone.utc)
        rows = {
            "sudah lewat (WIB)": "2026-10-31T09:00+07:00",  # 02:00 UTC
            "belum (WIB)": "2026-10-31T20:00+07:00",  # 13:00 UTC
            "sudah lewat (Z)": "2026-10-31T01:30:00Z",
            "segera (UTC)": "2026-10-31T04:00:00+00:00",
        }
        for title, due in rows.items():
            db.execute("INSERT INTO personal_reminders (id, title, due_at, is_completed) VALUES (?, ?, ?, 0)", (db.new_id(), title, due))
        snapshot = proactive.snapshot(now)
        overdue = sorted(item["title"] for item in snapshot.get("overdue_reminders", []))
        upcoming = sorted(item["title"] for item in snapshot.get("upcoming_reminders", []))
        self.assertEqual(overdue, ["sudah lewat (WIB)", "sudah lewat (Z)"])
        self.assertEqual(upcoming, ["segera (UTC)"])

    def test_a_naive_time_is_read_in_local_time_and_garbage_is_ignored(self):
        now = datetime(2026, 10, 31, 12, 0, tzinfo=timezone.utc)
        local_hour_ago = (now - timedelta(hours=1)).astimezone().replace(tzinfo=None).isoformat()
        for title, due in (("naif", local_hour_ago), ("rusak", "bukan tanggal")):
            db.execute("INSERT INTO personal_reminders (id, title, due_at, is_completed) VALUES (?, ?, ?, 0)", (db.new_id(), title, due))
        snapshot = proactive.snapshot(now)
        self.assertEqual([item["title"] for item in snapshot["overdue_reminders"]], ["naif"])


if __name__ == "__main__":
    unittest.main()
