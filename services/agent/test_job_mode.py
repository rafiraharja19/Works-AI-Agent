"""Fase 18.5: mode pengerjaan per jadwal (manual / plan / auto) dan kebijakan mode per kanal."""

import asyncio
import json
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from fastapi.testclient import TestClient

import auto_mode
import main
import plan_mode
import remote_access
import run_context
import scheduler
import smart_approval
import work_mode
from store import audit, db
from store import jobs as job_store

SPEC = {"time": "03:00"}


def frame(**data):
    return "data: " + json.dumps(data)


class JobStoreTests(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)

    def test_default_is_manual_and_modes_are_validated(self):
        job = job_store.create_job("j", "isi", "daily", SPEC)
        self.assertEqual(job["mode"], "manual")
        self.assertEqual(job_store.create_job("p", "isi", "daily", SPEC, mode="plan")["mode"], "plan")
        with self.assertRaises(job_store.JobError):
            job_store.create_job("x", "isi", "daily", SPEC, mode="bebas")
        self.assertEqual(job_store.update_job(job["id"], {"mode": "auto"})["mode"], "auto")
        with self.assertRaises(job_store.JobError):
            job_store.update_job(job["id"], {"mode": "bebas"})

    def test_api_accepts_the_mode_and_rejects_unknown_values(self):
        client = TestClient(main.app)
        body = {"name": "uji", "instruction": "isi", "schedule_kind": "daily", "schedule_spec": SPEC}
        created = client.post("/api/schedule/jobs", json={**body, "mode": "plan"})
        self.assertEqual(created.status_code, 201, created.text)
        job_id = created.json()["id"]
        self.assertEqual(created.json()["mode"], "plan")
        self.assertEqual(client.post("/api/schedule/jobs", json=body).json()["mode"], "manual")
        self.assertEqual(client.post("/api/schedule/jobs", json={**body, "mode": "bebas"}).status_code, 422)
        self.assertEqual(client.patch(f"/api/schedule/jobs/{job_id}", json={"mode": "manual"}).json()["mode"], "manual")

    def test_remote_devices_cannot_write_jobs(self):
        self.assertFalse(any("POST" in methods and pattern.match("/api/schedule/jobs") for methods, pattern in remote_access.ALLOWED))
        self.assertFalse(any("PATCH" in methods and pattern.match("/api/schedule/jobs/abc") for methods, pattern in remote_access.ALLOWED))


class RunModeTests(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.work = Path(self.tmp.name).resolve()
        audit.add_folder(str(self.work), "readwrite")
        self.conversation = db.insert("conversations", {})["id"]

    def enter(self, **kwargs):
        token = run_context.set_current(run_context.RunContext(conversation_id=self.conversation, task_id="t1", **kwargs))
        self.addCleanup(run_context._current.reset, token)

    def test_the_run_override_beats_the_conversation_mode(self):
        self.enter()
        self.assertEqual(work_mode.get(self.conversation), "manual")
        self.enter(work_mode="plan", channel="scheduler")
        self.assertEqual(work_mode.get(self.conversation), "plan")
        self.assertEqual(plan_mode.blocked("write_file", {})["error"], "plan_mode_blocked")

    def test_policy_per_channel_for_new_conversations(self):
        work_mode.set_last_mode("auto")
        for channel, mode, expected in (("desktop", None, "auto"), ("scheduler", "plan", "plan"), ("scheduler", None, "manual"), ("webhook", "auto", "manual"), ("telegram", None, "manual"), ("web-remote", "plan", "manual")):
            with self.subTest(channel=channel, mode=mode):
                created = db.insert("conversations", {})["id"]
                self.assertEqual(work_mode.apply_channel_policy(created, channel, mode), expected)
                self.assertEqual(work_mode.get(created), expected)

    def test_auto_is_only_possible_for_desktop_telegram_and_scheduled_jobs(self):
        for channel in ("webhook", "web-remote", "kanal-baru"):
            with self.subTest(channel=channel):
                self.assertFalse(work_mode.allowed_for_channel("auto", channel))
        for channel in ("scheduler", "desktop", "telegram"):
            self.assertTrue(work_mode.allowed_for_channel("auto", channel))
        self.assertTrue(work_mode.allowed_for_channel("plan", "telegram"))

    def test_an_auto_job_runs_safe_actions_without_a_card_but_a_webhook_run_never_does(self):
        patchers = (
            mock.patch.object(smart_approval, "_light_model", return_value="light-uji"),
            mock.patch.object(smart_approval, "_generate", return_value='{"risk": "low"}'),
        )
        for patcher in patchers:
            patcher.start()
            self.addCleanup(patcher.stop)
        args = {"path": str(self.work / "job.txt"), "content": "x"}
        self.enter(work_mode="auto", channel="scheduler")
        self.assertTrue(auto_mode.allows("write_file", args, conversation_id=self.conversation, channel="scheduler")[0])
        self.enter(work_mode="auto", channel="webhook")
        self.assertFalse(auto_mode.allows("write_file", args, conversation_id=self.conversation, channel="webhook")[0])

    def test_a_manual_job_keeps_the_old_behaviour(self):
        self.enter(work_mode="manual", channel="scheduler")
        self.assertIsNone(plan_mode.blocked("write_file", {}))
        self.assertFalse(auto_mode.allows("write_file", {"path": str(self.work / "x.txt")}, conversation_id=self.conversation, channel="scheduler")[0])


class SchedulerWiringTests(unittest.IsolatedAsyncioTestCase):
    async def test_default_start_run_passes_the_job_mode(self):
        captured = {}

        async def fake_receive(principal, text, **kwargs):
            captured.update(kwargs)
            return SimpleNamespace(conversation_id=None)

        fake_layer = SimpleNamespace(receive_message=fake_receive)
        with mock.patch("channels.layer", fake_layer):
            for mode in ("plan", "auto", None):
                await scheduler.default_start_run({"id": "j1", "instruction": "isi", "max_seconds": 60, "max_steps": 3, "name": "n", "mode": mode})
                self.assertEqual(captured["work_mode"], mode or "manual")

    def test_a_plan_card_is_kept_as_the_run_result(self):
        run = SimpleNamespace(
            status="completed",
            events=[frame(type="status", stage="generating"), frame(type="ask_user_question", questions=[{"header": "Plan", "kind": "plan", "question": "Review this plan.\n\nGoal: sortir"}])],
        )
        status, text, error = scheduler.summarize(run)
        self.assertEqual((status, error), ("needs_approval", None))
        self.assertIn("Goal: sortir", text)

    def test_other_cards_still_just_need_approval(self):
        run = SimpleNamespace(status="completed", events=[frame(type="ask_user_question", questions=[{"header": "Approval", "kind": "approval", "question": "Allow?"}])])
        self.assertEqual(scheduler.summarize(run), ("needs_approval", None, None))


if __name__ == "__main__":
    unittest.main()
