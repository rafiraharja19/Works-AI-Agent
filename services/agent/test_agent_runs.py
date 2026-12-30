"""15.12-c: tabel agent_runs, pemetaan status, pemulihan saat restart, feed Activity, dan retensi."""

from __future__ import annotations

import os
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest import mock

import run_status
from store import activity, db, retention
from store import agent_runs as runs

NOW = datetime(2026, 10, 25, 12, 0, tzinfo=timezone.utc)
WORKTREE = {"id": "0123456789ab", "path": "D:/repo/.works-worktrees/0123456789ab", "branch": "works/agent-0123456789ab", "base_commit": "a" * 40}
SECRET = "AIzaSyA1234567890123456789012345678901"


def ago(days: float) -> str:
    return (NOW - timedelta(days=days)).strftime("%Y-%m-%dT%H:%M:%S.%f+00:00")


class RunCase(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        patcher = mock.patch.dict(os.environ, {"WORKS_DATA_DIR": self.tmp.name})
        patcher.start()
        self.addCleanup(patcher.stop)
        db.reset(str(Path(self.tmp.name) / "works.db"))
        self.addCleanup(db.close)

    def make(self, prompt="Fix the failing test"):
        return runs.create("claude", "D:/repo", WORKTREE, prompt, process_id="p1")


class StoreTests(RunCase):
    def test_create_stores_a_hash_and_a_redacted_title_but_never_the_prompt(self):
        prompt = f"Use key {SECRET} and fix the test\nplease"
        row = self.make(prompt)
        self.assertEqual((row["status"], row["agent"], row["worktree_id"], row["process_id"]), ("running", "claude", "0123456789ab", "p1"))
        self.assertEqual(row["prompt_hash"], runs.prompt_hash(prompt))
        self.assertNotIn(SECRET, row["title"])
        self.assertNotIn("\n", row["title"])
        self.assertLessEqual(len(row["title"]), runs.TITLE_CHARS)
        stored = " ".join(str(value) for value in db.row("SELECT * FROM agent_runs").values())
        self.assertNotIn(SECRET, stored)
        self.assertNotIn("please", stored.replace(row["title"], ""))  # prompt penuh tidak ada di kolom lain

    def test_finish_happens_once_and_redacts(self):
        row = self.make()
        self.assertTrue(runs.finish(row["id"], "completed", summary=f"done {SECRET}", exit_code=0, cost_usd=0.2))
        self.assertFalse(runs.finish(row["id"], "failed", error="late"))  # selesai hanya sekali
        done = runs.get(row["id"])
        self.assertEqual((done["status"], done["exit_code"], done["cost_usd"]), ("completed", 0, 0.2))
        self.assertNotIn(SECRET, done["summary"])
        self.assertIsNotNone(done["finished_at"])
        with self.assertRaises(ValueError):
            runs.finish(row["id"], "running")

    def test_check_constraints_reject_unknown_agent_and_status(self):
        with self.assertRaises(Exception):
            runs.create("codex", "D:/repo", WORKTREE, "x")
        row = self.make()
        with self.assertRaises(Exception):
            db.execute("UPDATE agent_runs SET status = 'weird' WHERE id = ?", (row["id"],))

    def test_restart_marks_running_runs_interrupted_and_keeps_finished_ones(self):
        running, finished = self.make("one"), self.make("two")
        runs.finish(finished["id"], "completed", summary="ok", exit_code=0)
        self.assertEqual(runs.mark_interrupted(), 1)
        self.assertEqual(runs.mark_interrupted(), 0)
        self.assertEqual((runs.get(running["id"])["status"], runs.get(running["id"])["error"]), ("interrupted", "backend_restarted"))
        self.assertEqual(runs.get(finished["id"])["status"], "completed")
        self.assertEqual(runs.active(), [])


class StatusTests(RunCase):
    def test_mapping_of_every_status_and_error_kind(self):
        def entry(**over):
            return run_status.from_agent_run({"id": "r", "agent": "claude", "title": "Fix it", "status": "running", **over})

        cases = [
            (dict(status="running"), ("running", None)),
            (dict(status="completed", summary="Changed 2 files"), ("done", None)),
            (dict(status="cancelled"), ("cancelled", None)),
            (dict(status="failed", error="x", error_kind="failed"), ("failed", "error")),
            (dict(status="failed", error="x", error_kind="auth"), ("failed", "auth")),
            (dict(status="failed", error="x", error_kind="budget"), ("failed", "budget")),
            (dict(status="interrupted", error="backend_restarted"), ("failed", "restart")),
            (dict(status="interrupted", error=None), ("failed", "interrupted")),
            (dict(status="surprise"), ("failed", "unknown")),
        ]
        for row, expected in cases:
            result = entry(**row)
            self.assertEqual((result["status"], result["reason"]), expected, row)
            self.assertEqual(result["source"], "agent_run")
        self.assertEqual(entry(status="completed", summary="Changed 2 files")["summary"], "Changed 2 files")
        self.assertEqual(entry()["title"], "Agent: claude · Fix it")
        self.assertNotIn("backend_restarted", entry(status="interrupted", error="backend_restarted")["summary"])


class FeedTests(RunCase):
    def test_feed_lists_agent_runs_and_marks_them_read(self):
        running, done = self.make("one"), self.make("two")
        runs.finish(done["id"], "completed", summary="Changed README", exit_code=0)
        feed = activity.collect()
        by_id = {item["id"]: item for item in feed["items"]}
        self.assertEqual((by_id[running["id"]]["status"], by_id[done["id"]]["status"]), ("running", "done"))
        self.assertTrue(by_id[done["id"]]["unread"])
        self.assertEqual(activity.mark_seen([{"source": "agent_run", "id": done["id"]}, {"source": "agent_run", "id": running["id"]}]), 1)  # yang berjalan tidak ditandai
        self.assertEqual(activity.collect()["unread_count"], 0)

    def test_old_finished_runs_are_hidden_from_the_feed_and_pruned_but_running_ones_stay(self):
        old_done, old_running = self.make("old"), self.make("older")
        runs.finish(old_done["id"], "completed")
        db.execute("UPDATE agent_runs SET created_at = ?, repo = ?", (ago(100), self.tmp.name))  # repo ada, salinan tidak
        self.assertEqual({item["id"] for item in activity.collect(now=NOW)["items"]}, {old_running["id"]})
        removed = retention.prune_tables(retention.get_settings(), NOW)
        self.assertEqual(removed["agent_runs"], 1)
        self.assertEqual([row["id"] for row in db.rows("SELECT id FROM agent_runs")], [old_running["id"]])


if __name__ == "__main__":
    unittest.main()
