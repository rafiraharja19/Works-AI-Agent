"""Fase 21.6-6d (D2-34, D2-35, D2-36): langkah yang gagal karena galat tak terduga tidak macet `running`, pembatalan menjangkau agent run yang baru terdaftar, validasi referensi dan batas atomik."""

import asyncio
import threading
import unittest
from types import SimpleNamespace
from unittest import mock

import workflows
from store import db
from test_workflows import STEPS, WfCase


class StepFailureTests(WfCase):
    def test_an_unexpected_error_in_a_step_marks_that_step_failed_with_the_message(self):  # D2-34
        async def boom(text, conversation_id, run_id, name):
            raise RuntimeError("koneksi putus saat langkah berjalan")

        async def scenario():
            workflow = self.workflow([{"id": "satu", "type": "agent", "instruction": "kerjakan"}])
            run = workflows.start(workflow["id"], "")
            workflows.ensure_driver(run["id"], step_runner=boom)
            await self.settle()
            return workflows.get_run(run["id"])

        with mock.patch.object(workflows, "_run_agent_step", new=boom):
            final = self.run_async(scenario)
        self.assertEqual(final["status"], "failed")
        self.assertEqual(final["results"][0]["status"], "failed")
        self.assertIn("koneksi putus", final["results"][0]["error"])
        self.assertIn("RuntimeError", final["error"])
        self.assertIn("koneksi putus", final["error"])

    def test_the_error_text_is_redacted_and_bounded(self):
        async def boom(text, conversation_id, run_id, name):
            raise RuntimeError("gagal dengan kunci sk-test-0123456789abcdef " + "x" * 600)

        async def scenario():
            workflow = self.workflow([{"id": "satu", "type": "agent", "instruction": "kerjakan"}])
            run = workflows.start(workflow["id"], "")
            await self.settle()
            return workflows.get_run(run["id"])

        with mock.patch.object(workflows, "_run_agent_step", new=boom):
            final = self.run_async(scenario)
        self.assertNotIn("sk-test-0123456789abcdef", final["error"])
        self.assertLessEqual(len(final["error"]), 300)


class CancelRaceTests(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        workflows._drivers.clear()
        workflows._agent_runs.clear()

    def test_an_agent_run_started_just_before_a_cancel_is_stopped(self):  # D2-35
        workflow = workflows.create_workflow("Uji", [{"id": "satu", "type": "agent", "instruction": "kerjakan"}])
        run_id = None
        stopped = []

        async def receive_message(*args, **kwargs):
            # run workflow dibatalkan tepat sebelum agent run terdaftar di ``_agent_runs``
            workflows._save(run_id, expect=("running",), status="cancelled", error="cancelled", finished_at=db.now_iso())
            return SimpleNamespace(id="agent-run-1", task=None, conversation_id=None, outcome={})

        async def scenario():
            nonlocal run_id
            run_id = workflows.create_run_for_test(workflow["id"]) if hasattr(workflows, "create_run_for_test") else _make_run(workflow)
            with mock.patch("channels.layer.receive_message", new=receive_message), \
                    mock.patch("scheduler.summarize", return_value=("completed", "ok", None)), \
                    mock.patch("run_manager.manager.stop", side_effect=lambda rid: stopped.append(rid)):
                await workflows._run_agent_step("teks", None, run_id, "Uji")

        asyncio.run(scenario())
        self.assertEqual(stopped, ["agent-run-1"])


def _make_run(workflow):
    import json
    import uuid

    run_id, now = str(uuid.uuid4()), db.now_iso()
    db.execute(
        "INSERT INTO workflow_runs (id, workflow_id, name, steps, input, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
        (run_id, workflow["id"], workflow["name"], json.dumps(workflow["steps"]), "", now, now),
    )
    return run_id


class DefinitionRuleTests(WfCase):
    def test_a_reference_to_an_approval_step_output_is_refused(self):  # D2-36
        steps = [
            {"id": "cek", "type": "approval", "message": "Lanjut?"},
            {"id": "tulis", "type": "agent", "instruction": "Pakai {{steps.cek.output}}"},
        ]
        with self.assertRaises(workflows.WorkflowError) as caught:
            workflows.validate_steps(steps)
        self.assertEqual(caught.exception.code, "unknown_reference")

    def test_a_reference_to_an_agent_step_is_still_fine(self):
        self.assertEqual(len(workflows.validate_steps(STEPS)), 3)

    def test_the_workflow_limit_holds_under_concurrent_creation(self):
        results = []

        def make(index):
            try:
                workflows.create_workflow(f"W{index}", [{"id": "a", "type": "agent", "instruction": "x"}])
                results.append("ok")
            except workflows.WorkflowError:
                results.append("full")

        for index in range(49):
            workflows.create_workflow(f"awal{index}", [{"id": "a", "type": "agent", "instruction": "x"}])
        threads = [threading.Thread(target=make, args=(index,)) for index in range(4)]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join()
        self.assertEqual(results.count("ok"), 1)
        self.assertEqual(int(db.scalar("SELECT COUNT(*) FROM workflows")), 50)


if __name__ == "__main__":
    unittest.main()
