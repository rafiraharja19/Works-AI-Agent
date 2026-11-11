"""14b 3.6: ganti branch dan pilih worktree. Git sungguhan di repo sementara; DB di memori."""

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
from store import audit, chat_data, db

GIT = shutil.which("git")
IDENTITY = {"GIT_AUTHOR_NAME": "t", "GIT_AUTHOR_EMAIL": "t@example.com", "GIT_COMMITTER_NAME": "t", "GIT_COMMITTER_EMAIL": "t@example.com"}


def git(repo: Path, *args: str) -> str:
    env = {**os.environ, **IDENTITY, "GIT_CONFIG_NOSYSTEM": "1"}
    return subprocess.run(["git", "-C", str(repo), *args], capture_output=True, check=True, env=env).stdout.decode().strip()


def make_repo(path: Path) -> Path:
    path.mkdir()
    git(path, "init", "-q", "-b", "main")
    (path / "a.txt").write_text("x\n", encoding="utf-8")
    git(path, "add", "a.txt")
    git(path, "commit", "-q", "-m", "c")
    return path


@unittest.skipUnless(GIT, "git tidak terpasang")
class SwitchApiCase(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        worktrees._info_cache.clear()
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        root = Path(self.tmp.name).resolve()
        self.repo = make_repo(root / "repo")
        self.other = make_repo(root / "other")
        git(self.repo, "branch", "feat")
        self.wt = root / "wt"
        git(self.repo, "worktree", "add", "-q", "-b", "wtb", str(self.wt))
        self.cid = db.insert("conversations", {})["id"]
        chat_data.set_work_folder(self.cid, str(self.repo))
        self.client = TestClient(main.app)
        self.url = f"/api/conversations/{self.cid}/git"

    def head(self) -> str:
        return git(self.repo, "symbolic-ref", "--short", "HEAD")

    def test_clean_switch_updates_info_and_audits(self):
        self.assertEqual(self.client.get(self.url).json()["git"]["branch"], "main")  # mengisi cache
        res = self.client.post(self.url + "/switch", json={"branch": "feat"})
        self.assertEqual(res.status_code, 200, res.text)
        body = res.json()
        self.assertEqual((body["from"], body["to"], body["git"]["branch"]), ("main", "feat", "feat"))
        self.assertEqual(self.head(), "feat")
        self.assertEqual(self.client.get(self.url).json()["git"]["branch"], "feat")  # cache dibuang
        self.assertEqual(audit.recent(1, tool="git:switch")[0]["conversation_id"], self.cid)

    def test_dirty_tree_refused(self):
        (self.repo / "a.txt").write_text("ubah\n", encoding="utf-8")
        res = self.client.post(self.url + "/switch", json={"branch": "feat"})
        self.assertEqual(res.status_code, 409)
        self.assertIn("Commit atau simpan perubahan dulu", res.text)
        self.assertEqual(self.head(), "main")
        self.assertEqual((self.repo / "a.txt").read_text(encoding="utf-8"), "ubah\n")

    def test_untracked_file_also_refused(self):
        (self.repo / "baru.txt").write_text("x", encoding="utf-8")
        self.assertEqual(self.client.post(self.url + "/switch", json={"branch": "feat"}).status_code, 409)

    def test_running_turn_refused(self):
        import channels

        with mock.patch.object(channels.layer.runs, "active_for", return_value=True):
            res = self.client.post(self.url + "/switch", json={"branch": "feat"})
            res2 = self.client.post(self.url + "/worktree", json={"path": str(self.wt)})
        self.assertEqual((res.status_code, res2.status_code), (409, 409))
        self.assertEqual(self.head(), "main")
        self.assertEqual(chat_data.get_work_folder(self.cid), str(self.repo))

    def _fake_run(self, conversation_id: str, **flags):
        import channels
        from run_manager import Run

        run = Run(id="r-shared", kind="chat", conversation_id=conversation_id, persistent=False, **flags)
        channels.layer.runs.runs[run.id] = run
        self.addCleanup(channels.layer.runs.runs.pop, run.id, None)
        return run

    def _try_switch(self):
        return self.client.post(self.url + "/switch", json={"branch": "feat"}).status_code

    def test_run_in_other_conversation_same_folder_refused(self):
        other = db.insert("conversations", {})["id"]
        chat_data.set_work_folder(other, str(self.repo))
        self._fake_run(other)
        self.assertEqual(self._try_switch(), 409)
        self.assertEqual(self.client.post(self.url + "/worktree", json={"path": str(self.wt)}).status_code, 409)
        self.assertEqual(self.head(), "main")

    def test_run_in_other_conversation_other_folder_allowed(self):
        other = db.insert("conversations", {})["id"]
        chat_data.set_work_folder(other, str(self.other))
        self._fake_run(other)
        self.assertEqual(self._try_switch(), 200)

    def test_stop_requested_unfinished_run_still_blocks(self):
        other = db.insert("conversations", {})["id"]
        chat_data.set_work_folder(other, str(self.repo))
        self._fake_run(other, stop_requested=True)
        self.assertEqual(self._try_switch(), 409)
        self.assertEqual(self.head(), "main")

    def test_finished_run_allows_switch(self):
        other = db.insert("conversations", {})["id"]
        chat_data.set_work_folder(other, str(self.repo))
        run = self._fake_run(other)
        run.status = "done"
        self.assertEqual(self._try_switch(), 200)

    def test_malicious_and_unknown_names_refused(self):
        git(self.repo, "branch", "has-b")
        for name in ("--force", "-b", "-", "../x", "feat ", "fe at", "@{-1}", "feat;x", "feat\n", "--orphan=x", "x/../feat", "feat.lock", "feat~1", "nope", "", "origin/feat"):
            with self.subTest(name=name):
                res = self.client.post(self.url + "/switch", json={"branch": name})
                self.assertEqual(res.status_code, 400, (name, res.text))
                self.assertEqual(self.head(), "main")
        self.assertFalse((self.repo.parent / "x").exists())

    def test_unknown_conversation_and_extra_fields(self):
        self.assertEqual(self.client.post("/api/conversations/nope/git/switch", json={"branch": "feat"}).status_code, 404)
        self.assertEqual(self.client.post(self.url + "/switch", json={"branch": "feat", "force": True}).status_code, 422)

    def test_branch_checked_out_elsewhere_refused(self):
        res = self.client.post(self.url + "/switch", json={"branch": "wtb"})
        self.assertEqual(res.status_code, 400)
        self.assertEqual(self.head(), "main")

    def test_select_worktree_sets_folder_and_refreshes(self):
        self.client.get(self.url)
        res = self.client.post(self.url + "/worktree", json={"path": str(self.wt)})
        self.assertEqual(res.status_code, 200, res.text)
        body = res.json()
        self.assertEqual(os.path.normcase(body["work_folder"]), os.path.normcase(str(self.wt)))
        self.assertEqual((body["git"]["branch"], body["git"]["is_worktree"]), ("wtb", True))
        self.assertEqual(os.path.normcase(chat_data.get_work_folder(self.cid)), os.path.normcase(str(self.wt)))
        # dari worktree kembali ke repo utama juga boleh (masih repo yang sama)
        back = self.client.post(self.url + "/worktree", json={"path": str(self.repo)})
        self.assertEqual(back.status_code, 200, back.text)

    def test_worktree_of_other_repo_or_plain_dir_refused(self):
        plain = Path(self.tmp.name) / "plain"
        plain.mkdir()
        for path in (str(self.other), str(plain), str(self.repo / "sub-tidak-ada"), "relatif", "  ", str(self.wt) + "x"):
            with self.subTest(path=path):
                res = self.client.post(self.url + "/worktree", json={"path": path})
                self.assertEqual(res.status_code, 400, (path, res.text))
        self.assertEqual(chat_data.get_work_folder(self.cid), str(self.repo))

    def test_no_work_folder(self):
        cid = db.insert("conversations", {})["id"]
        self.assertEqual(self.client.post(f"/api/conversations/{cid}/git/switch", json={"branch": "feat"}).status_code, 400)


class PureTests(unittest.TestCase):
    def test_not_a_repo(self):
        with tempfile.TemporaryDirectory() as tmp, self.assertRaises(worktrees.WorktreeError):
            worktrees.switch_branch(tmp, "main")

    def test_git_timeout_becomes_error(self):
        def boom(argv, timeout, cwd=None):
            raise subprocess.TimeoutExpired(argv, timeout)

        with tempfile.TemporaryDirectory() as tmp, self.assertRaises(worktrees.WorktreeError):
            worktrees.switch_branch(tmp, "main", boom)


if __name__ == "__main__":
    unittest.main()
