"""Fase 5: mesin jadwal, penyimpanan tugas, scheduler, notifikasi pilihan pengguna, dan API."""

import asyncio
import json
import os
import sqlite3
import unittest
from datetime import datetime, timedelta, timezone
from unittest import mock

from fastapi import HTTPException

import notifier
import schedule
import scheduler as scheduler_module
from routers import schedule as router
from run_manager import RunManager
from scheduler import Scheduler, summarize
from store import db
from store import jobs as js

WIB = timezone(timedelta(hours=7))


def utc(*args) -> datetime:
    return datetime(*args, tzinfo=timezone.utc)


def wib_str(moment: datetime) -> str:
    return moment.astimezone(WIB).strftime("%Y-%m-%d %H:%M")


class EngineTests(unittest.TestCase):
    def nxt(self, kind, spec, after):
        return schedule.next_run(kind, spec, after, WIB)

    def test_daily_picks_today_or_tomorrow_in_local_time(self):
        spec = {"time": "07:00"}
        self.assertEqual(wib_str(self.nxt("daily", spec, utc(2026, 10, 20, 23, 0))), "2026-10-21 07:00")  # 06:00 WIB -> hari ini
        self.assertEqual(wib_str(self.nxt("daily", spec, utc(2026, 10, 21, 0, 0))), "2026-10-22 07:00")  # tepat 07:00 -> besok (strictly after)
        self.assertEqual(wib_str(self.nxt("daily", spec, utc(2026, 10, 21, 0, 30))), "2026-10-22 07:00")

    def test_weekly_uses_monday_zero_and_skips_other_days(self):
        spec = {"days": [0, 4], "time": "17:30"}
        wednesday = utc(2026, 10, 21, 3, 0)  # Rabu
        friday = self.nxt("weekly", spec, wednesday)
        self.assertEqual((friday.astimezone(WIB).weekday(), wib_str(friday)), (4, "2026-10-23 17:30"))
        monday = self.nxt("weekly", spec, friday)
        self.assertEqual((monday.astimezone(WIB).weekday(), wib_str(monday)), (0, "2026-10-26 17:30"))

    def test_interval_is_anchored_by_start_or_by_the_reference_time(self):
        spec = {"every_minutes": 90, "start": "2026-10-22T08:00+07:00"}
        self.assertEqual(wib_str(self.nxt("interval", spec, utc(2026, 10, 21, 0, 0))), "2026-10-22 08:00")
        self.assertEqual(wib_str(self.nxt("interval", spec, utc(2026, 10, 22, 1, 0))), "2026-10-22 09:30")  # 08:00 WIB -> 09:30
        self.assertEqual(wib_str(self.nxt("interval", spec, utc(2026, 10, 22, 2, 31))), "2026-10-22 11:00")
        free = self.nxt("interval", {"every_minutes": 15}, utc(2026, 10, 21, 0, 0))
        self.assertEqual(free, utc(2026, 10, 21, 0, 15))

    def test_once_returns_none_after_it_has_passed(self):
        spec = {"at": "2026-10-22T07:00+07:00"}
        self.assertEqual(self.nxt("once", spec, utc(2026, 10, 21, 0, 0)), utc(2026, 10, 22, 0, 0))
        self.assertIsNone(self.nxt("once", spec, utc(2026, 10, 22, 0, 0)))

    def test_cron_fields_lists_ranges_steps_and_sunday(self):
        weekdays = {"expr": "0 7 * * 1-5"}
        self.assertEqual(wib_str(self.nxt("cron", weekdays, utc(2026, 10, 23, 1, 0))), "2026-10-26 07:00")  # Jumat 08:00 -> Senin
        self.assertEqual(wib_str(self.nxt("cron", {"expr": "*/15 9-10 * * *"}, utc(2026, 10, 21, 2, 1))), "2026-10-21 09:15")
        self.assertEqual(wib_str(self.nxt("cron", {"expr": "30 8 1,15 * *"}, utc(2026, 10, 21, 0, 0))), "2026-11-01 08:30")
        for sunday in ("0 9 * * 0", "0 9 * * 7"):
            moment = self.nxt("cron", {"expr": sunday}, utc(2026, 10, 21, 0, 0))
            self.assertEqual(moment.astimezone(WIB).weekday(), 6)

    def test_cron_day_of_month_and_weekday_are_ored_when_both_restricted(self):
        # "0 0 13 * 5": tanggal 13 ATAU hari Jumat (perilaku cron standar)
        moment = self.nxt("cron", {"expr": "0 0 13 * 5"}, utc(2026, 10, 12, 0, 0))
        self.assertEqual(wib_str(moment), "2026-10-13 00:00")  # Selasa tgl 13
        moment = self.nxt("cron", {"expr": "0 0 13 * 5"}, utc(2026, 10, 13, 17, 0))
        self.assertEqual(wib_str(moment), "2026-10-16 00:00")  # Jumat

    def test_impossible_cron_returns_none(self):
        self.assertIsNone(self.nxt("cron", {"expr": "0 0 31 2 *"}, utc(2026, 1, 1)))

    def test_validation_errors_are_clear(self):
        bad = [
            ("harian", {}),
            ("daily", {"time": "25:00"}),
            ("daily", {"time": "7"}),
            ("weekly", {"days": [], "time": "07:00"}),
            ("weekly", {"days": [7], "time": "07:00"}),
            ("weekly", {"days": [True], "time": "07:00"}),
            ("interval", {"every_minutes": 0}),
            ("interval", {"every_minutes": "5"}),
            ("interval", {"every_minutes": True}),
            ("once", {"at": "besok"}),
            ("once", {}),
            ("cron", {"expr": "* * * *"}),
            ("cron", {"expr": "61 * * * *"}),
            ("cron", {"expr": "*/0 * * * *"}),
            ("cron", {"expr": "a b c d e"}),
            ("cron", {"expr": 5}),
            ("daily", "07:00"),
        ]
        for kind, spec in bad:
            with self.subTest(kind=kind, spec=spec), self.assertRaises(schedule.ScheduleError):
                schedule.validate(kind, spec)

    def test_validate_normalizes(self):
        self.assertEqual(schedule.validate("daily", {"time": "7:05"}), {"time": "07:05"})
        self.assertEqual(schedule.validate("weekly", {"days": [4, 0, 4], "time": "17:30"}), {"days": [0, 4], "time": "17:30"})
        self.assertEqual(schedule.validate("cron", {"expr": "  0   7 * * *  "}), {"expr": "0 7 * * *"})

    def test_preview_lists_consecutive_runs(self):
        times = schedule.preview("daily", {"time": "07:00"}, 3, utc(2026, 10, 21, 0, 30), WIB)
        self.assertEqual([wib_str(t) for t in times], ["2026-10-22 07:00", "2026-10-23 07:00", "2026-10-24 07:00"])
        self.assertEqual(len(schedule.preview("once", {"at": "2026-10-22T07:00+07:00"}, 5, utc(2026, 10, 21), WIB)), 1)

    def test_timezone_env(self):
        with mock.patch.dict(os.environ, {"WORKS_TIMEZONE": "Tidak/Ada"}), self.assertRaises(schedule.ScheduleError):
            schedule.local_tz()


class DbCase(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)

    def make(self, **overrides):
        values = dict(name="Berita AI", instruction="Ringkas berita AI hari ini", schedule_kind="daily", schedule_spec={"time": "07:00"})
        values.update(overrides)
        return js.create_job(values.pop("name"), values.pop("instruction"), values.pop("schedule_kind"), values.pop("schedule_spec"), **values)


class JobStoreTests(DbCase):
    def test_create_defaults_and_next_run(self):
        now = utc(2026, 10, 21, 0, 30)
        job = self.make(now=now)
        self.assertEqual((job["status"], job["catch_up"], job["max_seconds"], job["max_steps"]), ("active", "run_once", 600, 4))
        self.assertEqual(job["notify"], js.DEFAULT_NOTIFY)
        self.assertEqual(job["schedule_spec"], {"time": "07:00"})
        self.assertIsNotNone(schedule.parse_iso(job["next_run_at"]))

    def test_validation_errors_raise_joberror(self):
        for kwargs in (
            dict(name=" "), dict(instruction=""), dict(name="x" * 121), dict(catch_up="kejar"), dict(max_seconds=5), dict(max_steps=0), dict(max_steps=True),
            dict(schedule_kind="daily", schedule_spec={"time": "99:99"}), dict(schedule_kind="once", schedule_spec={"at": "2020-01-01T00:00+00:00"}),
        ):
            with self.subTest(kwargs=kwargs), self.assertRaises(js.JobError):
                self.make(**kwargs)
        self.assertEqual(js.list_jobs(), [])

    def test_notify_choices_are_validated(self):
        job = self.make(notify={"channels": ["desktop", "history", "desktop"], "on": ["failed"]})
        self.assertEqual(job["notify"], {"channels": ["desktop", "history"], "on": ["failed"]})
        for bad in ({"channels": ["telegram"]}, {"channels": ["fax"]}, {"on": ["selesai"]}, {"channels": "history"}, "history"):
            with self.subTest(bad=bad), self.assertRaises(js.JobError):
                self.make(notify=bad)
        self.assertEqual(self.make(notify={"channels": []})["notify"]["channels"], [])  # tanpa notifikasi diperbolehkan

    def test_update_changes_fields_and_recomputes_schedule(self):
        job = self.make(now=utc(2026, 10, 21, 0, 30))
        updated = js.update_job(job["id"], {"name": "Baru", "schedule_kind": "weekly", "schedule_spec": {"days": [0], "time": "09:00"}, "max_steps": 8}, now=utc(2026, 10, 21, 0, 30))
        self.assertEqual((updated["name"], updated["schedule_kind"], updated["max_steps"]), ("Baru", "weekly", 8))
        self.assertNotEqual(updated["next_run_at"], job["next_run_at"])
        self.assertIsNone(js.update_job("tidak-ada", {"name": "x"}))
        with self.assertRaises(js.JobError):
            js.update_job(job["id"], {"id": "lain"})
        with self.assertRaises(js.JobError):
            js.update_job(job["id"], {"schedule_spec": {"time": "salah"}})

    def test_pause_resume_and_delete(self):
        job = self.make(now=utc(2026, 10, 21, 0, 30))
        self.assertEqual(js.set_status(job["id"], "paused")["status"], "paused")
        self.assertEqual(js.due_jobs("9999-01-01T00:00:00+00:00"), [])  # ditahan: tidak pernah jatuh tempo
        resumed = js.set_status(job["id"], "active", now=utc(2026, 11, 1))
        self.assertEqual(resumed["status"], "active")
        self.assertGreater(resumed["next_run_at"], schedule.iso(utc(2026, 11, 1)))  # dihitung dari sekarang, tidak mengejar yang terlewat
        with self.assertRaises(js.JobError):
            js.set_status(job["id"], "selesai")
        self.assertTrue(js.delete_job(job["id"]))
        self.assertFalse(js.delete_job(job["id"]))

    def test_delete_removes_run_history(self):
        job = self.make()
        js.create_run(job["id"], "manual", None)
        js.delete_job(job["id"])
        self.assertEqual(db.scalar("SELECT count(*) FROM job_runs"), 0)

    def test_due_jobs_only_active_and_past(self):
        job = self.make(now=utc(2026, 10, 21, 0, 30))
        self.assertEqual(js.due_jobs(schedule.iso(utc(2026, 10, 21, 0, 31))), [])
        self.assertEqual([j["id"] for j in js.due_jobs(schedule.iso(utc(2026, 10, 22, 1, 0)))], [job["id"]])


class FakeStream:
    """Generator frame sederhana untuk Run Manager."""

    def __init__(self, frames, gate: asyncio.Event | None = None):
        self.frames, self.gate = frames, gate

    async def __aiter__(self):
        if self.gate is not None:
            await self.gate.wait()
        for frame in self.frames:
            yield "data: " + json.dumps(frame, ensure_ascii=False) + "\n\n"


class SchedulerCase(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.manager = RunManager()
        self.addAsyncCleanup(self.manager.shutdown)
        self.frames = [{"type": "done", "message": "Ringkasan: AI makin pintar.", "conversation_id": "c1"}]
        self.gate: asyncio.Event | None = None
        self.started = []

        async def start_run(job):
            self.started.append(job["id"])
            return await self.manager.start("chat", FakeStream(self.frames, self.gate).__aiter__(), conversation_id="c1", persistent=False, channel="scheduler", seconds=5)

        self.scheduler = Scheduler(start_run=start_run)
        self.addAsyncCleanup(self.scheduler.shutdown)

    def make(self, **overrides):
        values = dict(name="Berita AI", instruction="Ringkas berita", schedule_kind="interval", schedule_spec={"every_minutes": 60}, now=utc(2026, 10, 21, 0, 0))
        values.update(overrides)
        return js.create_job(values.pop("name"), values.pop("instruction"), values.pop("schedule_kind"), values.pop("schedule_spec"), **values)

    def runs(self, job_id):
        return list(reversed(js.list_runs(job_id)))

    def notified(self):
        return [(n["channel"], n["event"]) for n in reversed(js.list_notifications())]


class SchedulerTickTests(SchedulerCase):
    async def test_due_job_runs_records_result_and_advances(self):
        job = self.make()
        self.assertEqual(await self.scheduler.tick(utc(2026, 10, 21, 0, 30)), [])  # belum jatuh tempo
        created = await self.scheduler.tick(utc(2026, 10, 21, 1, 0, 30))
        self.assertEqual(len(created), 1)
        await self.scheduler.wait_idle()
        run = js.get_run(created[0])
        self.assertEqual((run["status"], run["trigger"], run["result_text"], run["conversation_id"]), ("completed", "schedule", "Ringkasan: AI makin pintar.", "c1"))
        self.assertIsNotNone(run["task_id"])
        updated = js.get_job(job["id"])
        self.assertEqual(updated["next_run_at"], schedule.iso(utc(2026, 10, 21, 2, 0, 30)))
        self.assertIsNotNone(updated["last_run_at"])
        self.assertEqual(self.notified(), [("history", "completed")])

    async def test_notifications_follow_the_users_channel_and_event_choices(self):
        both = self.make(name="A", notify={"channels": ["history", "desktop"], "on": ["completed", "failed"]})
        quiet = self.make(name="B", notify={"channels": ["desktop"], "on": ["failed"]})
        none = self.make(name="C", notify={"channels": [], "on": ["completed"]})
        await self.scheduler.tick(utc(2026, 10, 21, 1, 0, 30))
        await self.scheduler.wait_idle()
        by_job = {}
        for n in js.list_notifications():
            by_job.setdefault(n["job_id"], []).append((n["channel"], n["event"]))
        self.assertEqual(sorted(by_job[both["id"]]), [("desktop", "completed"), ("history", "completed")])
        self.assertNotIn(quiet["id"], by_job)  # hanya ingin kabar gagal
        self.assertNotIn(none["id"], by_job)

    async def test_error_frame_marks_failed_and_notifies(self):
        self.frames = [{"type": "error", "message": "Maaf, terjadi kendala."}]
        job = self.make(notify={"channels": ["history"], "on": ["failed"]})
        created = await self.scheduler.tick(utc(2026, 10, 21, 1, 0, 30))
        await self.scheduler.wait_idle()
        run = js.get_run(created[0])
        self.assertEqual((run["status"], run["error"]), ("failed", "Maaf, terjadi kendala."))
        self.assertEqual(self.notified(), [("history", "failed")])

    async def test_paused_question_becomes_needs_approval_and_nothing_executes(self):
        self.frames = [{"type": "ask_user_question", "pending_id": "p1", "conversation_id": "c1", "questions": []}]
        job = self.make(notify={"channels": ["history", "desktop"], "on": ["needs_approval"]})
        created = await self.scheduler.tick(utc(2026, 10, 21, 1, 0, 30))
        await self.scheduler.wait_idle()
        self.assertEqual(js.get_run(created[0])["status"], "needs_approval")
        self.assertEqual(self.notified(), [("history", "needs_approval"), ("desktop", "needs_approval")])

    async def test_overlapping_firing_is_skipped_not_stacked(self):
        self.gate = asyncio.Event()
        job = self.make()
        first = await self.scheduler.tick(utc(2026, 10, 21, 1, 0, 30))
        second = await self.scheduler.tick(utc(2026, 10, 21, 2, 0, 30))
        self.assertEqual(len(self.started), 1)
        self.assertEqual([r["status"] for r in self.runs(job["id"])], ["running", "skipped"])
        self.assertEqual(js.get_run(second[0])["error"], "overlap")
        self.gate.set()
        await self.scheduler.wait_idle()
        self.assertEqual(js.get_run(first[0])["status"], "completed")

    async def test_missed_schedule_run_once_runs_a_single_catch_up(self):
        job = self.make(catch_up="run_once")
        created = await self.scheduler.tick(utc(2026, 10, 22, 0, 0))  # laptop mati ~23 jam: terlewat jauh
        await self.scheduler.wait_idle()
        self.assertEqual(len(created), 1)
        self.assertEqual(js.get_run(created[0])["trigger"], "catch_up")
        self.assertEqual(len(self.started), 1)  # tidak mengejar setiap jam yang terlewat
        self.assertEqual(js.get_job(job["id"])["next_run_at"], schedule.iso(utc(2026, 10, 22, 1, 0)))

    async def test_missed_schedule_skip_only_records_and_notifies_if_asked(self):
        job = self.make(catch_up="skip", notify={"channels": ["history"], "on": ["missed"]})
        created = await self.scheduler.tick(utc(2026, 10, 22, 0, 0))
        run = js.get_run(created[0])
        self.assertEqual((run["status"], run["error"], run["trigger"]), ("skipped", "missed", "catch_up"))
        self.assertEqual(self.started, [])
        self.assertEqual(self.notified(), [("history", "missed")])
        self.assertEqual(js.get_job(job["id"])["next_run_at"], schedule.iso(utc(2026, 10, 22, 1, 0)))

    async def test_once_job_becomes_done_after_running(self):
        job = self.make(schedule_kind="once", schedule_spec={"at": "2026-10-21T08:00+00:00"})
        await self.scheduler.tick(utc(2026, 10, 21, 8, 0, 20))
        await self.scheduler.wait_idle()
        done = js.get_job(job["id"])
        self.assertEqual((done["status"], done["next_run_at"]), ("done", None))
        self.assertEqual(await self.scheduler.tick(utc(2026, 10, 22)), [])
        updated = js.update_job(job["id"], {"schedule_spec": {"at": "2026-12-01T08:00+00:00"}}, now=utc(2026, 10, 22))
        self.assertEqual(updated["status"], "active")  # mengubah waktu menghidupkan kembali

    async def test_paused_job_never_fires(self):
        job = self.make()
        js.set_status(job["id"], "paused")
        self.assertEqual(await self.scheduler.tick(utc(2026, 11, 1)), [])
        self.assertEqual(self.started, [])

    async def test_run_now_does_not_shift_the_schedule_and_refuses_overlap(self):
        self.gate = asyncio.Event()
        job = self.make()
        before = js.get_job(job["id"])["next_run_at"]
        run_id = await self.scheduler.run_now(job["id"])
        self.assertTrue(run_id)
        self.assertEqual(js.get_run(run_id)["trigger"], "manual")
        self.assertEqual(await self.scheduler.run_now(job["id"]), "")  # masih berjalan
        self.assertIsNone(await self.scheduler.run_now("tidak-ada"))
        self.assertEqual(js.get_job(job["id"])["next_run_at"], before)
        self.gate.set()
        await self.scheduler.wait_idle()

    async def test_start_failure_is_recorded_and_notified(self):
        async def broken(job):
            raise RuntimeError("tidak bisa mulai")

        self.scheduler._start_run = broken
        job = self.make(notify={"channels": ["history"], "on": ["failed"]})
        created = await self.scheduler.tick(utc(2026, 10, 21, 1, 0, 30))
        run = js.get_run(created[0])
        self.assertEqual((run["status"], run["error"]), ("failed", "start_failed:RuntimeError"))
        self.assertEqual(self.notified(), [("history", "failed")])
        self.assertGreater(js.get_job(job["id"])["next_run_at"], schedule.iso(utc(2026, 10, 21, 1, 0, 30)))

    async def test_one_failing_job_does_not_block_the_others(self):
        calls = []

        async def flaky(job):
            calls.append(job["name"])
            if job["name"] == "buruk":
                raise RuntimeError("x")
            return await self.manager.start("chat", FakeStream(self.frames).__aiter__(), persistent=False, channel="scheduler")

        self.scheduler._start_run = flaky
        self.make(name="buruk")
        self.make(name="baik")
        await self.scheduler.tick(utc(2026, 10, 21, 1, 0, 30))
        await self.scheduler.wait_idle()
        self.assertEqual(sorted(calls), ["baik", "buruk"])

    async def test_restart_marks_running_runs_interrupted(self):
        job = self.make()
        run = js.create_run(job["id"], "schedule", None)
        self.assertEqual(js.mark_interrupted_runs(), 1)
        row = js.get_run(run["id"])
        self.assertEqual((row["status"], row["error"]), ("interrupted", "backend_restarted"))


class SummarizeTests(unittest.IsolatedAsyncioTestCase):
    async def test_status_mapping_from_run_state(self):
        manager = RunManager()
        self.addAsyncCleanup(manager.shutdown)

        async def run_with(frames, seconds=5):
            run = await manager.start("chat", FakeStream(frames).__aiter__(), persistent=False, seconds=seconds)
            await run.task
            return run

        done = await run_with([{"type": "done", "message": "ok"}])
        self.assertEqual(summarize(done), ("completed", "ok", None))
        v2 = await run_with([{"type": "response_done", "content": "isi v2"}])
        self.assertEqual(summarize(v2)[:2], ("completed", "isi v2"))
        errored = await run_with([{"type": "response_error", "message": "rusak"}])
        self.assertEqual(summarize(errored), ("failed", None, "rusak"))
        asked = await run_with([{"type": "ask_user_question"}, {"type": "done", "message": "x"}])
        self.assertEqual(summarize(asked)[0], "needs_approval")

        async def slow():
            await asyncio.sleep(5)
            yield "data: {}\n\n"

        timed_out = await manager.start("chat", slow(), persistent=False, seconds=0.05)
        await timed_out.task
        self.assertEqual(summarize(timed_out)[0], "budget_exceeded")


class NotifierTests(DbCase):
    def test_event_filter_and_channel_fanout(self):
        job = self.make(notify={"channels": ["history", "desktop"], "on": ["failed"]})
        self.assertEqual(notifier.notify(job, {"id": "r"}, "completed", "t"), [])
        ids = notifier.notify(job, {"id": "r"}, "failed", "Gagal", "detail")
        self.assertEqual(len(ids), 2)
        self.assertEqual(sorted(n["channel"] for n in js.list_notifications()), ["desktop", "history"])

    def make(self, **kw):
        return js.create_job("N", "i", "daily", {"time": "07:00"}, **kw)

    def test_read_state_and_streaming_cursor(self):
        job = self.make(notify={"channels": ["desktop", "history"], "on": ["completed"]})
        notifier.notify(job, {"id": "r1"}, "completed", "Satu")
        notifier.notify(job, {"id": "r2"}, "completed", "Dua")
        self.assertEqual(len(js.list_notifications(unread_only=True)), 4)
        first = js.list_notifications("desktop")[-1]
        self.assertEqual(js.mark_read(first["id"]), 1)
        self.assertEqual(js.mark_read(first["id"]), 0)
        self.assertEqual(js.mark_read(), 3)
        self.assertEqual([n["title"] for n in js.notifications_after("desktop", first["id"])], ["Dua"])
        js.mark_delivered(first["id"])
        self.assertIsNotNone(js.list_notifications("desktop")[-1]["delivered_at"])


class RouterTests(DbCase):
    def run_async(self, coro):
        return asyncio.run(coro)

    def body(self, **kw):
        values = dict(name="Pagi", instruction="Ringkas berita", schedule_kind="daily", schedule_spec={"time": "07:00"})
        values.update(kw)
        return router.JobCreate(**values)

    def test_crud_pause_resume_and_errors(self):
        job = self.run_async(router.create_job(self.body(notify={"channels": ["history", "desktop"], "on": ["completed"]})))
        self.assertEqual(self.run_async(router.get_job(job["id"]))["name"], "Pagi")
        listed = self.run_async(router.list_jobs(status=None))["jobs"]
        self.assertEqual([j["id"] for j in listed], [job["id"]])
        patched = self.run_async(router.update_job(job["id"], router.JobUpdate(name="Sore", schedule_kind="weekly", schedule_spec={"days": [4], "time": "17:00"})))
        self.assertEqual((patched["name"], patched["schedule_kind"]), ("Sore", "weekly"))
        self.assertEqual(self.run_async(router.pause_job(job["id"]))["status"], "paused")
        self.assertEqual(self.run_async(router.list_jobs(status="active"))["jobs"], [])
        self.assertEqual(self.run_async(router.resume_job(job["id"]))["status"], "active")
        self.assertEqual(self.run_async(router.delete_job(job["id"])), {"removed": True})
        for call in (lambda: router.get_job("x"), lambda: router.delete_job("x"), lambda: router.pause_job("x"), lambda: router.list_runs("x", limit=5), lambda: router.update_job("x", router.JobUpdate(name="y"))):
            with self.assertRaises(HTTPException) as caught:
                self.run_async(call())
            self.assertEqual(caught.exception.status_code, 404)
        for body in (self.body(schedule_spec={"time": "99:99"}), self.body(notify={"channels": ["telegram"]}), self.body(schedule_kind="once", schedule_spec={"at": "2020-01-01T00:00+00:00"})):
            with self.assertRaises(HTTPException) as caught:
                self.run_async(router.create_job(body))
            self.assertEqual(caught.exception.status_code, 400)

    def test_update_rejects_unknown_fields_via_the_model(self):
        with self.assertRaises(Exception):
            router.JobUpdate(id="x")

    def test_preview_channels_and_runs(self):
        preview = self.run_async(router.preview(router.PreviewRequest(schedule_kind="daily", schedule_spec={"time": "7:00"}, count=3)))
        self.assertEqual((len(preview["next"]), preview["schedule_spec"]), (3, {"time": "07:00"}))
        with self.assertRaises(HTTPException):
            self.run_async(router.preview(router.PreviewRequest(schedule_kind="cron", schedule_spec={"expr": "x"})))
        channels = self.run_async(router.notification_channels())
        self.assertEqual((channels["available"], channels["planned"]), (["history", "desktop"], ["telegram"]))
        job = self.run_async(router.create_job(self.body()))
        js.create_run(job["id"], "manual", None, "skipped", "x")
        self.assertEqual(len(self.run_async(router.list_runs(job["id"], limit=10))["runs"]), 1)

    def test_run_now_conflicts_and_stop(self):
        job = self.run_async(router.create_job(self.body()))
        with mock.patch.object(scheduler_module.scheduler, "run_now", mock.AsyncMock(side_effect=["run-1", "", None])):
            self.assertEqual(self.run_async(router.run_job_now(job["id"])), {"run_id": "run-1"})
            with self.assertRaises(HTTPException) as busy:
                self.run_async(router.run_job_now(job["id"]))
            self.assertEqual(busy.exception.status_code, 409)
            with self.assertRaises(HTTPException) as missing:
                self.run_async(router.run_job_now("x"))
            self.assertEqual(missing.exception.status_code, 404)
        run = js.create_run(job["id"], "manual", None)
        with self.assertRaises(HTTPException) as notrunning:
            self.run_async(router.stop_run(run["id"]))  # belum punya task
        self.assertEqual(notrunning.exception.status_code, 409)
        js.attach_task(run["id"], "task-1")
        with mock.patch.object(router.run_manager, "stop", return_value=True) as stop:
            self.assertEqual(self.run_async(router.stop_run(run["id"])), {"run_id": run["id"], "stopping": True})
            stop.assert_called_once_with("task-1")
        with self.assertRaises(HTTPException) as unknown:
            self.run_async(router.stop_run("tidak-ada"))
        self.assertEqual(unknown.exception.status_code, 404)

    def test_notification_list_read_and_stream(self):
        job = js.create_job("N", "i", "daily", {"time": "07:00"}, notify={"channels": ["desktop", "history"], "on": ["completed"]})
        notifier.notify(job, {"id": "r"}, "completed", "Selesai", "isi")
        self.assertEqual(len(self.run_async(router.list_notifications(channel=None, unread=True, limit=10))["notifications"]), 2)
        self.assertEqual(self.run_async(router.read_notifications(router.ReadRequest())), {"updated": 2})

        async def first_chunk():
            response = await router.stream_notifications(last_event_id=None, after=0)
            return await anext(response.body_iterator)

        chunk = self.run_async(first_chunk())
        self.assertTrue(chunk.startswith("id: "))
        payload = json.loads(chunk.split("data: ", 1)[1])
        self.assertEqual((payload["title"], payload["event"]), ("Selesai", "completed"))
        self.assertIsNotNone(js.list_notifications("desktop")[0]["delivered_at"])

        async def resumed():
            response = await router.stream_notifications(last_event_id=str(payload["id"]), after=0)
            with mock.patch.object(router, "NOTIFY_POLL_SECONDS", 0.01), mock.patch.object(router, "NOTIFY_KEEPALIVE_SECONDS", 0.02):
                return await anext(response.body_iterator)

        self.assertTrue(self.run_async(resumed()).startswith(": keepalive"))  # tidak mengirim ulang yang sudah diterima


class EnvTests(unittest.TestCase):
    def test_scheduler_can_be_disabled(self):
        self.assertTrue(scheduler_module.enabled())
        with mock.patch.dict(os.environ, {"AGENT_SCHEDULER": "off"}):
            self.assertFalse(scheduler_module.enabled())

    def test_scheduled_runs_get_their_own_step_budget(self):
        import gemini_client
        import run_context

        token = run_context.set_current(run_context.RunContext(channel="scheduler", max_steps=7))
        try:
            self.assertEqual(gemini_client.max_tool_iterations(), 7)
        finally:
            run_context._current.reset(token)
        self.assertEqual(gemini_client.max_tool_iterations(), gemini_client.MAX_TOOL_ITERATIONS)


if __name__ == "__main__":
    unittest.main()
