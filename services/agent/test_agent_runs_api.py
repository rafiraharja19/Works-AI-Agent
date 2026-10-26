"""15.12-e: GET /api/agent-runs dan /diff (hanya tinjau; penggabungan hanya lewat kartu tool)."""

from __future__ import annotations

import os
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from fastapi.testclient import TestClient

import main
import worktrees
from store import agent_runs, audit, db

GIT = shutil.which("git")
IDENTITY = {"GIT_AUTHOR_NAME": "t", "GIT_AUTHOR_EMAIL": "t@example.com", "GIT_COMMITTER_NAME": "t", "GIT_COMMITTER_EMAIL": "t@example.com"}


def run_git(repo: Path, *args: str) -> str:
    env = {**os.environ, **IDENTITY, "GIT_CONFIG_NOSYSTEM": "1"}
    return subprocess.run(["git", "-C", str(repo), *args], capture_output=True, check=True, env=env).stdout.decode().strip()


@unittest.skipUnless(GIT, "git tidak terpasang")
class AgentRunsApiTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        patcher = mock.patch.dict(os.environ, {"WORKS_DATA_DIR": self.tmp.name})
        patcher.start()
        self.addCleanup(patcher.stop)
        db.reset(str(Path(self.tmp.name) / "works.db"))
        self.addCleanup(db.close)
        self.repo = Path(self.tmp.name) / "repo"
        self.repo.mkdir()
        run_git(self.repo, "init", "-q")
        (self.repo / "a.txt").write_text("one\n", encoding="utf-8")
        run_git(self.repo, "add", "a.txt")
        run_git(self.repo, "commit", "-q", "-m", "first")
        audit.add_folder(str(self.repo), "readwrite")
        self.client = TestClient(main.app)

    def make_run(self, files, status="completed"):
        created = worktrees.create(str(self.repo))
        for name, text in files.items():
            target = Path(created["path"]) / name
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(text, encoding="utf-8")
        row = agent_runs.create("claude", str(self.repo), created, "Do it")
        if status != "running":
            agent_runs.finish(row["id"], status, summary="done")
        return row["id"]

    def test_list_is_newest_first_and_never_exposes_the_prompt_hash(self):
        first, second = self.make_run({"x.txt": "1"}), self.make_run({"y.txt": "2"})
        runs = self.client.get("/api/agent-runs").json()["runs"]
        self.assertEqual({run["id"] for run in runs}, {first, second})
        self.assertNotIn("prompt_hash", runs[0])
        self.assertNotIn("process_id", runs[0])
        self.assertEqual(self.client.get("/api/agent-runs", params={"limit": 0}).status_code, 422)

    def test_diff_lists_files_patch_and_whether_the_run_can_be_merged(self):
        run_id = self.make_run({"a.txt": "one\ntwo\n", "new.py": "print(1)\n"})
        body = self.client.get(f"/api/agent-runs/{run_id}/diff").json()
        self.assertEqual(sorted(body["files"]), ["a.txt", "new.py"])
        self.assertIn("+print(1)", body["patch"])
        self.assertEqual((body["blocked"], body["mergeable"], body["run"]["id"]), ([], True, run_id))

    def test_blocked_files_and_unfinished_runs_are_not_mergeable(self):
        blocked = self.make_run({"ok.txt": "x", ".github/workflows/ci.yml": "on: push"})
        body = self.client.get(f"/api/agent-runs/{blocked}/diff").json()
        self.assertEqual((body["blocked"], body["mergeable"]), ([".github/workflows/ci.yml"], False))
        self.assertEqual(body["sensitive"], [".github/workflows/ci.yml"])
        running = self.make_run({"z.txt": "z"}, status="running")
        self.assertFalse(self.client.get(f"/api/agent-runs/{running}/diff").json()["mergeable"])

    def test_unknown_run_and_removed_worktree(self):
        self.assertEqual(self.client.get("/api/agent-runs/nope/diff").status_code, 404)
        run_id = self.make_run({"x.txt": "1"})
        worktrees.remove(str(self.repo), agent_runs.get(run_id)["worktree_id"])
        response = self.client.get(f"/api/agent-runs/{run_id}/diff")
        self.assertEqual((response.status_code, response.json()["detail"]["code"]), (409, "worktree_unavailable"))

    def test_there_is_no_merge_endpoint(self):
        paths = [path for path in main.app.openapi()["paths"] if "agent-runs" in path]
        self.assertEqual(sorted(paths), ["/api/agent-runs", "/api/agent-runs/{run_id}/diff", "/api/agent-runs/{run_id}/stop", "/api/agent-runs/{run_id}/worktree"])
        self.assertFalse([path for path in paths if "merge" in path])


if __name__ == "__main__":
    unittest.main()
