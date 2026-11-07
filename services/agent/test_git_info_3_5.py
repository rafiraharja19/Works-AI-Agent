"""14b 3.5: info git baca-saja (cabang, worktree, repo GitHub). Memakai git sungguhan di repo sementara."""

from __future__ import annotations

import os
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

import worktrees

GIT = shutil.which("git")
IDENTITY = {"GIT_AUTHOR_NAME": "t", "GIT_AUTHOR_EMAIL": "t@example.com", "GIT_COMMITTER_NAME": "t", "GIT_COMMITTER_EMAIL": "t@example.com"}


def git(repo: Path, *args: str) -> str:
    env = {**os.environ, **IDENTITY, "GIT_CONFIG_NOSYSTEM": "1"}
    return subprocess.run(["git", "-C", str(repo), *args], capture_output=True, check=True, env=env).stdout.decode().strip()


class GithubRepoTests(unittest.TestCase):
    def test_formats_and_credentials(self):
        for url in ("https://github.com/o/n.git", "git@github.com:o/n.git", "ssh://git@github.com/o/n", "https://user:ghp_SECRET@github.com/o/n.git", "https://github.com/o/n/"):
            self.assertEqual(worktrees.github_repo(url), "o/n", url)
        for url in ("https://gitlab.com/o/n.git", "https://github.com.evil.io/o/n", "https://evil.io/github.com/o/n", "", "/local/path"):
            self.assertIsNone(worktrees.github_repo(url), url)


@unittest.skipUnless(GIT, "git tidak terpasang")
class GitInfoTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        worktrees._info_cache.clear()
        self.repo = Path(self.tmp.name) / "repo"
        self.repo.mkdir()
        git(self.repo, "init", "-q", "-b", "main")
        (self.repo / "a.txt").write_text("x\n", encoding="utf-8")
        git(self.repo, "add", "a.txt")
        git(self.repo, "commit", "-q", "-m", "c")

    def info(self, folder):
        worktrees._info_cache.clear()
        return worktrees.git_info(str(folder))

    def test_plain_repo_without_remote(self):
        info = self.info(self.repo)
        self.assertEqual((info["branch"], info["is_worktree"], info["repo"], info["branches"]), ("main", False, None, ["main"]))
        self.assertEqual(worktrees.info_line(info), "Git: main")

    def test_github_remote_and_credentials_never_leak(self):
        git(self.repo, "remote", "add", "origin", "https://user:ghp_SECRET@github.com/acme/works.git")
        info = self.info(self.repo)
        self.assertEqual(info["repo"], "acme/works")
        self.assertNotIn("ghp_SECRET", repr(info))
        self.assertEqual(worktrees.info_line(info), "Git: acme/works @ main")

    def test_non_github_remote(self):
        git(self.repo, "remote", "add", "origin", "https://gitlab.com/acme/works.git")
        self.assertIsNone(self.info(self.repo)["repo"])

    def test_linked_worktree(self):
        wt = Path(self.tmp.name) / "wt"
        git(self.repo, "worktree", "add", "-q", "-b", "feat", str(wt))
        info = self.info(wt)
        self.assertEqual((info["branch"], info["is_worktree"]), ("feat", True))
        self.assertEqual(len(info["worktrees"]), 2)
        self.assertTrue(worktrees.info_line(info).endswith("@ feat (worktree)") or worktrees.info_line(info) == "Git: feat (worktree)")

    def test_detached_head(self):
        sha = git(self.repo, "rev-parse", "HEAD")
        git(self.repo, "checkout", "-q", "--detach")
        self.assertEqual(self.info(self.repo)["branch"], f"detached@{sha[:7]}")

    def test_not_a_repo_and_missing_folder(self):
        plain = Path(self.tmp.name) / "plain"
        plain.mkdir()
        self.assertIsNone(self.info(plain))
        self.assertIsNone(self.info(Path(self.tmp.name) / "nope"))
        self.assertEqual(worktrees.info_line(None), "")

    def test_branches_capped_and_cache(self):
        for i in range(55):
            git(self.repo, "branch", f"b{i}")
        self.assertEqual(len(self.info(self.repo)["branches"]), worktrees.MAX_INFO_BRANCHES)
        first = worktrees.git_info(str(self.repo))
        git(self.repo, "checkout", "-q", "-b", "other")
        self.assertIs(worktrees.git_info(str(self.repo)), first)  # dalam 10 detik: dari cache

    def test_timeout_and_failure_are_tolerated(self):
        def boom(argv, timeout, cwd=None):
            raise subprocess.TimeoutExpired(argv, timeout)

        worktrees._info_cache.clear()
        self.assertIsNone(worktrees.git_info(str(self.repo), boom))


if __name__ == "__main__":
    unittest.main()
