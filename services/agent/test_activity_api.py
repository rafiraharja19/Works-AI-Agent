"""15.11-c: GET /api/activity, POST /api/activity/read, dan retensi background_runs/workflow_runs."""

from __future__ import annotations

import os
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest import mock

from fastapi.testclient import TestClient

import main
from store import db, retention

NOW = datetime(2026, 10, 25, 12, 0, tzinfo=timezone.utc)


def ago(days: float) -> str:
    return (NOW - timedelta(days=days)).strftime("%Y-%m-%dT%H:%M:%S.%f+00:00")


class ActivityApiCase(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        patcher = mock.patch.dict(os.environ, {"WORKS_DATA_DIR": self.tmp.name})
        patcher.start()
        self.addCleanup(patcher.stop)
        db.reset(str(Path(self.tmp.name) / "works.db"))
        self.addCleanup(db.close)
        self.client = TestClient(main.app)

    def task(self, task_id: str, status: str) -> None:
        stamp = db.now_iso()
        db.execute("INSERT INTO agent_tasks (id, kind, status, created_at, updated_at) VALUES (?, 'chat', ?, ?, ?)", (task_id, status, stamp, stamp))


class ActivityEndpointTests(ActivityApiCase):
    def test_feed_filter_and_validation(self):
        self.task("t-run", "running")
        self.task("t-done", "completed")
        body = self.client.get("/api/activity").json()
        self.assertEqual([item["id"] for item in body["items"]], ["t-run", "t-done"])
        self.assertEqual((body["waiting_count"], body["unread_count"]), (0, 1))
        self.assertEqual([item["id"] for item in self.client.get("/api/activity", params={"status": "done"}).json()["items"]], ["t-done"])
        self.assertEqual(self.client.get("/api/activity", params={"status": "weird"}).status_code, 422)
        self.assertEqual(self.client.get("/api/activity", params={"limit": 0}).status_code, 422)
        self.assertEqual(self.client.get("/api/activity", params={"limit": 1}).json()["total"], 2)

    def test_background_processes_appear_by_label_never_by_command(self):
        info = mock.Mock(label="pytest")
        view = {"id": "pr1", "command": "pytest --token=AIzaSyA1234567890123456789012345678901", "cwd": ".", "status": "exited", "exit_code": 1, "started_at": 1700000000.0, "finished_at": 1700000050.0}
        with mock.patch("process_manager.list_processes", return_value=[view]), mock.patch("process_manager.get", return_value=info):
            text = self.client.get("/api/activity").text
        self.assertIn("pytest", text)
        self.assertNotIn("AIza", text)
        self.assertIn('"failed"', text)

    def test_agent_processes_are_left_out_because_agent_runs_have_their_own_rows(self):
        view = {"id": "p9", "command": "claude", "cwd": ".", "status": "running", "exit_code": None, "started_at": 1700000000.0, "finished_at": None}
        with mock.patch("process_manager.list_processes", return_value=[view]), mock.patch("process_manager.get", return_value=mock.Mock(label="claude", kind="agent")):
            self.assertEqual(self.client.get("/api/activity").json()["items"], [])

    def test_read_marks_finished_rows_and_rejects_bad_input(self):
        self.task("t-done", "completed")
        self.assertEqual(self.client.get("/api/activity").json()["unread_count"], 1)
        response = self.client.post("/api/activity/read", json={"items": [{"source": "task", "id": "t-done"}]})
        self.assertEqual(response.json(), {"changed": 1})
        self.assertEqual(self.client.get("/api/activity").json()["unread_count"], 0)
        self.assertEqual(self.client.post("/api/activity/read", json={"items": []}).status_code, 400)
        self.assertEqual(self.client.post("/api/activity/read", json={"items": [{"source": "process", "id": "x"}]}).status_code, 422)
        self.assertEqual(self.client.post("/api/activity/read", json={"items": [{"source": "agent_run", "id": "none"}]}).json(), {"changed": 0})
        self.assertEqual(self.client.post("/api/activity/read", json={"items": [{"source": "task", "id": "x"}] * 201}).status_code, 422)


class RetentionTests(ActivityApiCase):
    def test_finished_background_and_workflow_runs_expire_but_active_ones_stay(self):
        for status in ("completed", "needs_approval", "running"):
            db.execute("INSERT INTO background_runs (id, kind, title, instruction, status, created_at) VALUES (?, 'bg', 't', 'x', ?, ?)", (f"b-{status}", status, ago(100)))
        db.execute("INSERT INTO background_runs (id, kind, title, instruction, status, created_at) VALUES ('b-new', 'bg', 't', 'x', 'completed', ?)", (ago(1),))
        for status in ("failed", "waiting", "paused"):
            db.execute("INSERT INTO workflow_runs (id, name, steps, status, created_at, updated_at) VALUES (?, 'w', '[]', ?, ?, ?)", (f"w-{status}", status, ago(100), ago(100)))
        removed = retention.prune_tables(retention.get_settings(), NOW)
        self.assertEqual((removed["background_runs"], removed["workflow_runs"]), (1, 1))
        self.assertEqual(sorted(r["id"] for r in db.rows("SELECT id FROM background_runs")), ["b-needs_approval", "b-new", "b-running"])
        self.assertEqual(sorted(r["id"] for r in db.rows("SELECT id FROM workflow_runs")), ["w-paused", "w-waiting"])


if __name__ == "__main__":
    unittest.main()
