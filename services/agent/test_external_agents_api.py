"""15.12-f: GET/PUT /api/external-agents dan DELETE /api/agent-runs/{id}/worktree."""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from fastapi.testclient import TestClient

import external_agents
import main
import worktrees
from store import agent_runs, audit, db

GIT = shutil.which("git")
TOKEN = "sk-ant-oat01-FAKE0123456789ABCDEFGHIJKLMNOP"
IDENTITY = {"GIT_AUTHOR_NAME": "t", "GIT_AUTHOR_EMAIL": "t@example.com", "GIT_COMMITTER_NAME": "t", "GIT_COMMITTER_EMAIL": "t@example.com"}


def run_git(repo: Path, *args: str) -> str:
    env = {**os.environ, **IDENTITY, "GIT_CONFIG_NOSYSTEM": "1"}
    return subprocess.run(["git", "-C", str(repo), *args], capture_output=True, check=True, env=env).stdout.decode().strip()


class ApiCase(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        patcher = mock.patch.dict(os.environ, {"WORKS_DATA_DIR": self.tmp.name})
        patcher.start()
        self.addCleanup(patcher.stop)
        db.reset(str(Path(self.tmp.name) / "works.db"))
        self.addCleanup(db.close)
        self.client = TestClient(main.app)


class SettingsTests(ApiCase):
    def test_off_by_default_and_the_switch_is_audited(self):
        with mock.patch("external_agents.shutil.which", return_value=None), mock.patch("external_agents.resolve_token", return_value=None):
            body = self.client.get("/api/external-agents").json()
            self.assertFalse(body["enabled"])
            self.assertEqual(body["agents"], [{"agent": "claude", "installed": False, "version": None, "token": False}])
            self.assertEqual(body["limits"]["max_concurrent"], 1)
            self.assertEqual(body["limits"]["timeout_minutes"], 30)
            on = self.client.put("/api/external-agents/settings", json={"enabled": True}).json()
        self.assertTrue(on["enabled"])
        self.assertTrue(external_agents.enabled())
        self.assertEqual(audit.recent(5, "external_agents:settings")[0]["decision"], "approved")
        self.assertFalse(self.client.put("/api/external-agents/settings", json={"enabled": False}).json()["enabled"])

    def test_detection_reports_presence_only_never_the_token_or_the_binary_path(self):
        fake = mock.Mock(returncode=0, stdout=b"2.1.261 (Claude Code)")
        with mock.patch("external_agents.shutil.which", return_value="C:/tools/claude.exe"), mock.patch("external_agents._version_runner", return_value=fake), mock.patch("external_agents.resolve_token", return_value=TOKEN):
            text = self.client.get("/api/external-agents").text
        body = json.loads(text)
        self.assertEqual(body["agents"][0], {"agent": "claude", "installed": True, "version": "2.1.261", "token": True})
        self.assertNotIn(TOKEN, text)
        self.assertNotIn("claude.exe", text)
        self.assertEqual(body["token_secret"], "claude_code_oauth_token")

    def test_invalid_bodies_are_rejected(self):
        for body in ({}, {"enabled": "yes please"}, {"enabled": True, "extra": 1}):
            self.assertEqual(self.client.put("/api/external-agents/settings", json=body).status_code, 422, body)


@unittest.skipUnless(GIT, "git tidak terpasang")
class WorktreeRemovalTests(ApiCase):
    def setUp(self):
        super().setUp()
        self.repo = Path(self.tmp.name) / "repo"
        self.repo.mkdir()
        run_git(self.repo, "init", "-q")
        (self.repo / "a.txt").write_text("one\n", encoding="utf-8")
        run_git(self.repo, "add", "a.txt")
        run_git(self.repo, "commit", "-q", "-m", "first")
        audit.add_folder(str(self.repo), "readwrite")

    def make_run(self, status="completed"):
        created = worktrees.create(str(self.repo))
        row = agent_runs.create("claude", str(self.repo), created, "Do it")
        if status != "running":
            agent_runs.finish(row["id"], status)
        return row["id"], created

    def test_removing_deletes_the_worktree_and_branch_but_keeps_the_record(self):
        run_id, created = self.make_run()
        listed = self.client.get("/api/agent-runs").json()["runs"][0]
        self.assertTrue(listed["worktree_exists"])
        self.assertEqual(self.client.delete(f"/api/agent-runs/{run_id}/worktree").json(), {"removed": True})
        self.assertFalse(Path(created["path"]).exists())
        self.assertNotIn(created["branch"], run_git(self.repo, "branch", "--list"))
        after = self.client.get("/api/agent-runs").json()["runs"][0]
        self.assertEqual((after["id"], after["worktree_exists"]), (run_id, False))
        self.assertEqual(self.client.delete(f"/api/agent-runs/{run_id}/worktree").json(), {"removed": False})  # idempoten
        self.assertEqual(audit.recent(5, "coding_agent")[0]["actor"], "user")

    def test_a_running_run_unknown_run_and_unavailable_repo_are_refused(self):
        run_id, created = self.make_run("running")
        response = self.client.delete(f"/api/agent-runs/{run_id}/worktree")
        self.assertEqual((response.status_code, response.json()["detail"]["code"]), (409, "run_active"))
        self.assertTrue(Path(created["path"]).is_dir())
        self.assertEqual(self.client.delete("/api/agent-runs/nope/worktree").status_code, 404)
        agent_runs.finish(run_id, "failed")
        audit.remove_folder(str(self.repo)) if hasattr(audit, "remove_folder") else db.execute("DELETE FROM allowed_folders")
        self.assertEqual(self.client.delete(f"/api/agent-runs/{run_id}/worktree").status_code, 409)
        self.assertTrue(Path(created["path"]).is_dir())  # folder tidak lagi diizinkan: tidak disentuh


    def test_the_owner_can_stop_a_running_run_once(self):
        run_id, created = self.make_run("running")
        self.assertEqual(self.client.post(f"/api/agent-runs/{run_id}/stop").json(), {"run_id": run_id, "status": "cancelled"})
        self.assertEqual(agent_runs.get(run_id)["status"], "cancelled")
        self.assertTrue(Path(created["path"]).is_dir())  # worktree dibiarkan
        response = self.client.post(f"/api/agent-runs/{run_id}/stop")
        self.assertEqual((response.status_code, response.json()["detail"]["code"]), (409, "not_running"))
        self.assertEqual(self.client.post("/api/agent-runs/nope/stop").status_code, 404)


if __name__ == "__main__":
    unittest.main()
