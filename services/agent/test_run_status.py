"""15.11-a: pemetaan status semua sumber ke satu kamus (``run_status``)."""

from __future__ import annotations

import unittest

import run_status as rs


class SourceMappingTests(unittest.TestCase):
    def test_tasks(self):
        cases = {
            "running": ("running", None), "completed": ("done", None), "failed": ("failed", "error"), "cancelled": ("cancelled", None),
            "interrupted": ("failed", "interrupted"), "budget_exceeded": ("failed", "budget"),
        }
        for raw, expected in cases.items():
            entry = rs.from_task({"id": "t1", "status": raw, "kind": "chat", "created_at": "2026-01-01T00:00:00+00:00", "updated_at": "2026-01-01T00:01:00+00:00"})
            self.assertEqual((entry["status"], entry["reason"]), expected, raw)
            self.assertEqual(entry["source"], "task")

    def test_restart_marker_in_error_gives_reason_restart(self):
        for builder, raw in ((rs.from_task, "failed"), (rs.from_task, "interrupted"), (rs.from_background_run, "failed")):
            entry = builder({"id": "x", "status": raw, "error": "backend_restarted"})
            self.assertEqual((entry["status"], entry["reason"], entry["summary"]), ("failed", "restart", ""), raw)

    def test_job_runs(self):
        cases = {"needs_approval": ("waiting", "approval"), "skipped": ("done", "skipped"), "completed": ("done", None), "budget_exceeded": ("failed", "budget"), "interrupted": ("failed", "interrupted")}
        for raw, expected in cases.items():
            entry = rs.from_job_run({"id": 3, "status": raw}, "Daily digest")
            self.assertEqual((entry["status"], entry["reason"]), expected, raw)
        self.assertEqual(rs.from_job_run({"id": 3, "status": "running"}, "Daily digest")["title"], "Scheduled: Daily digest")

    def test_subagent_runs(self):
        cases = {"running": ("running", None), "completed": ("done", None), "failed": ("failed", "error"), "cancelled": ("cancelled", None), "budget_exceeded": ("failed", "budget"), "needs_approval": ("waiting", "approval")}
        for raw, expected in cases.items():
            entry = rs.from_subagent_run({"id": "s1", "status": raw, "profile_name": "researcher"})
            self.assertEqual((entry["status"], entry["reason"]), expected, raw)

    def test_background_runs(self):
        cases = {"running": ("running", None), "completed": ("done", None), "failed": ("failed", "error"), "needs_approval": ("waiting", "approval"), "cancelled": ("cancelled", None)}
        for raw, expected in cases.items():
            self.assertEqual(tuple(rs.from_background_run({"id": "b1", "status": raw})[key] for key in ("status", "reason")), expected, raw)

    def test_workflow_runs_including_paused_variants(self):
        def run(status, error=None):
            entry = rs.from_workflow_run({"id": "w1", "name": "Weekly", "status": status, "error": error})
            return entry["status"], entry["reason"]

        self.assertEqual(run("running"), ("running", None))
        self.assertEqual(run("waiting"), ("waiting", "approval"))
        self.assertEqual(run("paused"), ("paused", None))
        self.assertEqual(run("paused", "needs_approval"), ("waiting", "approval"))
        self.assertEqual(run("paused", "backend_restarted"), ("paused", "resume"))
        self.assertEqual(run("completed"), ("done", None))
        self.assertEqual(run("failed", "boom"), ("failed", "error"))
        self.assertEqual(run("cancelled"), ("cancelled", None))

    def test_goal_phases(self):
        cases = {"working": "running", "judging": "running", "continue": "running", "waiting": "waiting", "paused": "paused", "done": "done", "stopped": "cancelled"}
        for raw, expected in cases.items():
            entry = rs.from_goal({"conversation_id": "c1", "phase": raw, "text": "ship it"})
            self.assertEqual(entry["status"], expected, raw)
            self.assertEqual(entry["conversation_id"], "c1")

    def test_pending_distinguishes_approval_cards_from_questions(self):
        approval = rs.from_pending({"id": "p1", "conversation_id": "c1", "created_at": "2026-01-01T00:00:00+00:00"}, [{"header": "Approval", "kind": "approval", "question": "Run git push?"}], "Deploy chat")
        question = rs.from_pending({"id": "p2", "conversation_id": "c2"}, [{"header": "Pilihan", "question": "Which one?"}])
        self.assertEqual((approval["status"], approval["reason"], approval["summary"]), ("waiting", "approval", "Run git push?"))
        self.assertEqual((question["status"], question["reason"]), ("waiting", "question"))
        self.assertEqual(rs.from_pending({"id": "p3"})["reason"], "question")

    def test_processes_never_expose_the_command(self):
        done = rs.from_process({"id": "pr1", "status": "exited", "exit_code": 0, "label": "npm", "command": "npm run x --token=AIzaSyA1234567890123456789012345678901", "started_at": 1700000000.0})
        failed = rs.from_process({"id": "pr2", "status": "exited", "exit_code": 2, "label": "pytest", "command": "secret"})
        stopped = rs.from_process({"id": "pr3", "status": "stopped", "label": "dev"})
        running = rs.from_process({"id": "pr4", "status": "running", "label": "dev"})
        self.assertEqual([(item["status"], item["reason"]) for item in (done, failed, stopped, running)], [("done", None), ("failed", "exit_code"), ("cancelled", None), ("running", None)])
        self.assertEqual(failed["summary"], "exit code 2")
        self.assertNotIn("AIza", repr(done))
        self.assertNotIn("secret", repr(failed))
        self.assertTrue(done["created_at"].startswith("2023-11-14"))

    def test_unknown_status_is_failed_not_an_error(self):
        for builder in (rs.from_task, rs.from_job_run, rs.from_subagent_run, rs.from_background_run, rs.from_workflow_run):
            entry = builder({"id": "u", "status": "something_new"})
            self.assertEqual((entry["status"], entry["reason"]), ("failed", "unknown"), builder.__name__)
        self.assertEqual(rs.from_goal({"conversation_id": "c", "phase": "zzz"})["status"], "failed")
        self.assertEqual(rs.from_process({"id": "p", "status": "zzz"})["status"], "failed")

    def test_every_mapping_lands_in_the_six_statuses(self):
        tables = (rs._TASK, rs._JOB_RUN, rs._SUBAGENT, rs._BACKGROUND, rs._WORKFLOW, rs._GOAL, rs._PROCESS)
        for table in tables:
            for status, _reason in table.values():
                self.assertIn(status, rs.STATUSES)
        self.assertEqual(set(rs.DISPLAY_ORDER), set(rs.STATUSES))


class SummaryTests(unittest.TestCase):
    def test_summary_is_one_line_redacted_and_bounded(self):
        entry = rs.from_task({"id": "t", "status": "failed", "error": "line one\nline two key=AIzaSyA1234567890123456789012345678901 " + "x" * 400})
        self.assertNotIn("\n", entry["summary"])
        self.assertNotIn("AIzaSyA1234567890123456789012345678901", entry["summary"])
        self.assertLessEqual(len(entry["summary"]), rs.SUMMARY_CHARS)

    def test_empty_summary_and_title_fallbacks(self):
        self.assertEqual(rs.summarize(None), "")
        entry = rs.from_background_run({"id": "b", "status": "running"})
        self.assertEqual(entry["title"], "Background: task")
        self.assertEqual(entry["summary"], "")


class OrderTests(unittest.TestCase):
    def test_display_order_and_recency(self):
        def make(status, stamp):
            return {"source": "task", "id": f"{status}-{stamp}", "status": status, "updated_at": stamp}

        entries = [make("done", "2026-01-03"), make("running", "2026-01-01"), make("waiting", "2026-01-01"), make("failed", "2026-01-02"), make("running", "2026-01-02"), make("paused", "2026-01-01"), make("cancelled", "2026-01-09"), make("waiting", "2026-01-05")]
        ordered = [item["id"] for item in rs.order(entries)]
        self.assertEqual(ordered, ["waiting-2026-01-05", "waiting-2026-01-01", "running-2026-01-02", "running-2026-01-01", "paused-2026-01-01", "failed-2026-01-02", "done-2026-01-03", "cancelled-2026-01-09"])

    def test_numeric_timestamps_are_normalised_to_iso(self):
        entry = rs.from_process({"id": "p", "status": "running", "label": "dev", "started_at": 1700000000.5})
        self.assertRegex(entry["updated_at"], r"^2023-11-14T22:13:20\.500000\+00:00$")


if __name__ == "__main__":
    unittest.main()
