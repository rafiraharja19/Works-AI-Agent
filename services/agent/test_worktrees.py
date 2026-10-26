"""15.12-a: git worktree terpisah untuk agent coding eksternal. Memakai git sungguhan di repo sementara (dilewati bila git tidak ada)."""

from __future__ import annotations

import os
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import worktrees
from store import audit, db

GIT = shutil.which("git")
IDENTITY = {"GIT_AUTHOR_NAME": "t", "GIT_AUTHOR_EMAIL": "t@example.com", "GIT_COMMITTER_NAME": "t", "GIT_COMMITTER_EMAIL": "t@example.com"}


def run_git(repo: Path, *args: str) -> str:
    env = {**os.environ, **IDENTITY, "GIT_CONFIG_NOSYSTEM": "1"}
    return subprocess.run(["git", "-C", str(repo), *args], capture_output=True, check=True, env=env).stdout.decode().strip()


@unittest.skipUnless(GIT, "git tidak terpasang")
class WorktreeCase(unittest.TestCase):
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


class CreateListRemoveTests(WorktreeCase):
    def test_create_list_and_remove_a_worktree_on_its_own_branch(self):
        created = worktrees.create(str(self.repo))
        self.assertRegex(created["id"], r"^[0-9a-f]{12}$")
        self.assertEqual(created["branch"], "works/agent-" + created["id"])
        self.assertTrue((Path(created["path"]) / "a.txt").exists())
        self.assertEqual(created["base_commit"], run_git(self.repo, "rev-parse", "HEAD"))
        self.assertEqual([item["id"] for item in worktrees.list_worktrees(str(self.repo))], [created["id"]])
        self.assertIn(".works-worktrees/", (self.repo / ".git" / "info" / "exclude").read_text(encoding="utf-8"))
        self.assertEqual(run_git(self.repo, "status", "--porcelain"), "")  # worktree tidak mengotori repo utama
        self.assertTrue(worktrees.remove(str(self.repo), created["id"]))
        self.assertEqual(worktrees.list_worktrees(str(self.repo)), [])
        self.assertFalse(Path(created["path"]).exists())
        self.assertNotIn(created["branch"], run_git(self.repo, "branch", "--list"))
        self.assertFalse(worktrees.remove(str(self.repo), created["id"]))

    def test_the_exclude_entry_is_written_once(self):
        first, second = worktrees.create(str(self.repo)), worktrees.create(str(self.repo))
        lines = (self.repo / ".git" / "info" / "exclude").read_text(encoding="utf-8").splitlines()
        self.assertEqual(lines.count(".works-worktrees/"), 1)
        self.assertNotEqual(first["id"], second["id"])

    def test_the_number_of_worktrees_is_limited(self):
        with mock.patch.object(worktrees, "MAX_WORKTREES", 2):
            worktrees.create(str(self.repo))
            worktrees.create(str(self.repo))
            with self.assertRaisesRegex(worktrees.WorktreeError, "At most 2"):
                worktrees.create(str(self.repo))

    def test_git_hooks_do_not_run_while_creating(self):
        hooks = self.repo / ".git" / "hooks"
        hooks.mkdir(exist_ok=True)
        marker = Path(self.tmp.name) / "hook-ran"
        (hooks / "post-checkout").write_text(f"#!/bin/sh\necho x > '{marker.as_posix()}'\n", encoding="utf-8", newline="\n")
        os.chmod(hooks / "post-checkout", 0o755)
        worktrees.create(str(self.repo))
        self.assertFalse(marker.exists())


class RefusalTests(WorktreeCase):
    def test_folders_outside_the_allowed_ones_or_read_only_are_refused(self):
        other = Path(self.tmp.name) / "other"
        other.mkdir()
        run_git(other, "init", "-q")
        with self.assertRaisesRegex(worktrees.WorktreeError, "luar folder"):
            worktrees.create(str(other))
        audit.add_folder(str(other), "read")
        with self.assertRaises(worktrees.WorktreeError):
            worktrees.create(str(other))

    def test_a_subfolder_or_a_non_repo_is_refused(self):
        (self.repo / "sub").mkdir()
        with self.assertRaisesRegex(worktrees.WorktreeError, "not the root"):
            worktrees.create(str(self.repo / "sub"))
        plain = Path(self.tmp.name) / "plain"
        plain.mkdir()
        audit.add_folder(str(plain), "readwrite")
        with self.assertRaisesRegex(worktrees.WorktreeError, "not the root"):
            worktrees.create(str(plain))

    def test_a_repository_without_commits_or_with_uncommitted_changes_is_refused(self):
        empty = Path(self.tmp.name) / "empty"
        empty.mkdir()
        run_git(empty, "init", "-q")
        audit.add_folder(str(empty), "readwrite")
        with self.assertRaisesRegex(worktrees.WorktreeError, "no commits"):
            worktrees.create(str(empty))
        (self.repo / "a.txt").write_text("changed\n", encoding="utf-8")
        with self.assertRaisesRegex(worktrees.WorktreeError, "uncommitted"):
            worktrees.create(str(self.repo))
        (self.repo / "untracked.txt").write_text("x", encoding="utf-8")
        run_git(self.repo, "checkout", "--", "a.txt")
        self.assertTrue(worktrees.create(str(self.repo))["id"])  # berkas tak terlacak tidak menghalangi

    def test_dangerous_refs_and_ids_are_refused_before_git_sees_them(self):
        for ref in ("", "--help", "-b", "../x", "a b", "a;b", "x\ny", "$(id)", "a" * 101):
            with self.subTest(ref), self.assertRaises(worktrees.WorktreeError):
                worktrees.create(str(self.repo), ref)
        with self.assertRaisesRegex(worktrees.WorktreeError, "not found"):
            worktrees.create(str(self.repo), "no-such-branch")
        for bad in ("", "../x", "..", "abc", "A" * 12, "g" * 12, "0" * 13, "../../etc"):
            with self.subTest(bad), self.assertRaises(worktrees.WorktreeError):
                worktrees.remove(str(self.repo), bad)
            with self.subTest(bad), self.assertRaises(worktrees.WorktreeError):
                worktrees.diff(str(self.repo), bad, "0" * 40)

    def test_a_worktrees_folder_that_is_a_link_is_refused(self):
        target = Path(self.tmp.name) / "elsewhere"
        target.mkdir()
        link = self.repo / ".works-worktrees"
        if os.name == "nt":
            made = subprocess.run(["cmd", "/c", "mklink", "/J", str(link), str(target)], capture_output=True).returncode == 0
        else:
            try:
                os.symlink(target, link)
                made = True
            except OSError:
                made = False
        if not made:
            self.skipTest("tautan tidak bisa dibuat di lingkungan ini")
        with self.assertRaisesRegex(worktrees.WorktreeError, "link"):
            worktrees.create(str(self.repo))
        self.assertEqual(list(target.iterdir()), [])

    def test_a_branch_other_than_the_agent_branch_is_never_deleted(self):
        run_git(self.repo, "branch", "keep-me")
        created = worktrees.create(str(self.repo))
        worktrees.remove(str(self.repo), created["id"])
        self.assertIn("keep-me", run_git(self.repo, "branch", "--list"))


class DiffTests(WorktreeCase):
    def test_diff_includes_modified_and_new_files_and_flags_sensitive_ones(self):
        created = worktrees.create(str(self.repo))
        work = Path(created["path"])
        (work / "a.txt").write_text("one\ntwo\n", encoding="utf-8")
        (work / "new.py").write_text("print('hi')\n", encoding="utf-8")
        (work / ".github" / "workflows").mkdir(parents=True)
        (work / ".github" / "workflows" / "ci.yml").write_text("on: push\n", encoding="utf-8")
        (work / ".env.local").write_text("TOKEN=x\n", encoding="utf-8")
        result = worktrees.diff(str(self.repo), created["id"], created["base_commit"])
        self.assertEqual(sorted(result["files"]), [".env.local", ".github/workflows/ci.yml", "a.txt", "new.py"])
        self.assertEqual(sorted(result["sensitive"]), [".env.local", ".github/workflows/ci.yml"])
        self.assertIn("+two", result["patch"])
        self.assertIn("+print('hi')", result["patch"])
        self.assertFalse(result["truncated"])
        self.assertIn("a.txt", result["stat"])

    def test_a_large_patch_is_cut(self):
        created = worktrees.create(str(self.repo))
        (Path(created["path"]) / "big.txt").write_text("line\n" * 5000, encoding="utf-8")
        with mock.patch.object(worktrees, "MAX_DIFF_BYTES", 1000):
            result = worktrees.diff(str(self.repo), created["id"], created["base_commit"])
        self.assertTrue(result["truncated"])
        self.assertLessEqual(len(result["patch"].encode("utf-8")), 1000)

    def test_an_unknown_worktree_or_a_bad_base_commit_is_refused(self):
        created = worktrees.create(str(self.repo))
        with self.assertRaisesRegex(worktrees.WorktreeError, "not found"):
            worktrees.diff(str(self.repo), "0" * 12, created["base_commit"])
        with self.assertRaisesRegex(worktrees.WorktreeError, "base commit"):
            worktrees.diff(str(self.repo), created["id"], "--output=x")

    def test_sensitive_path_rules(self):
        for path in (".git/config", ".GIT/hooks/pre-commit", "sub/.git/hooks/x", "./.git/config", ".Github/Workflows/ci.yml", ".git/hooks/pre-commit", ".github/workflows/x.yml", ".works-worktrees/abc/x", "sub/.env", "id_rsa", "cert.pem"):
            self.assertTrue(worktrees.is_sensitive(path), path)
        for path in ("src/app.py", "README.md", ".github/CODEOWNERS", "docs/gitignore.md"):
            self.assertFalse(worktrees.is_sensitive(path), path)


class MergeTests(WorktreeCase):
    def branch(self) -> str:
        return run_git(self.repo, "symbolic-ref", "--short", "HEAD")

    def agent_work(self, files):
        created = worktrees.create(str(self.repo))
        for name, text in files.items():
            target = Path(created["path"]) / name
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(text, encoding="utf-8")
        return created

    def merge(self, created, **over):
        args = dict(folder=str(self.repo), worktree_id=created["id"], base_commit=created["base_commit"], target_branch=over.get("target_branch") or self.branch(), message="Merge agent work")
        args.update(over)
        return worktrees.merge(**args)

    def test_merge_creates_a_merge_commit_on_the_checked_out_branch_and_keeps_the_worktree(self):
        created = self.agent_work({"a.txt": "one\ntwo\n", "new.py": "print(1)\n"})
        before = run_git(self.repo, "rev-parse", "HEAD")
        result = self.merge(created)
        self.assertTrue(result["merged"])
        self.assertEqual(sorted(result["files"]), ["a.txt", "new.py"])
        self.assertEqual(run_git(self.repo, "rev-parse", "HEAD"), result["commit"])
        parents = run_git(self.repo, "rev-list", "--parents", "-n", "1", "HEAD").split()
        self.assertEqual(len(parents), 3)  # --no-ff: commit merge dengan dua induk
        self.assertEqual(parents[1], before)
        self.assertEqual((self.repo / "a.txt").read_text(encoding="utf-8").replace("\r\n", "\n"), "one\ntwo\n")
        self.assertTrue((self.repo / "new.py").exists())
        self.assertTrue(Path(created["path"]).is_dir())
        self.assertIn("Works coding agent", run_git(self.repo, "log", "-1", "--format=%an", result["agent_commit"]))

    def test_protected_and_sensitive_files_block_the_whole_merge(self):
        for files in ({"ok.txt": "x", ".github/workflows/ci.yml": "on: push"}, {"ok.txt": "x", ".env.local": "T=1"}, {"ok.txt": "x", "keys/id_rsa": "k"}):
            with self.subTest(files=sorted(files)):
                created = self.agent_work(files)
                before = run_git(self.repo, "rev-parse", "HEAD")
                with self.assertRaisesRegex(worktrees.WorktreeError, "protected"):
                    self.merge(created)
                self.assertEqual(run_git(self.repo, "rev-parse", "HEAD"), before)
                self.assertFalse((self.repo / "ok.txt").exists())
                self.assertEqual(run_git(Path(created["path"]), "log", "--oneline", "-1").count("Coding agent"), 0)  # tidak sempat di-commit
                worktrees.remove(str(self.repo), created["id"])

    def test_files_protected_by_works_itself_block_the_merge(self):
        created = self.agent_work({"ok.txt": "x"})
        with mock.patch("permissions.is_protected", side_effect=lambda path: Path(path).name == "ok.txt"):
            with self.assertRaisesRegex(worktrees.WorktreeError, "ok.txt"):
                self.merge(created)

    def test_a_conflict_is_reported_not_forced_and_leaves_the_repo_as_it_was(self):
        created = self.agent_work({"a.txt": "agent version\n"})
        (self.repo / "a.txt").write_text("owner version\n", encoding="utf-8")
        run_git(self.repo, "commit", "-q", "-am", "owner edit")
        before = run_git(self.repo, "rev-parse", "HEAD")
        with self.assertRaisesRegex(worktrees.WorktreeError, "conflicts in: a.txt"):
            self.merge(created)
        self.assertEqual(run_git(self.repo, "rev-parse", "HEAD"), before)
        self.assertEqual(run_git(self.repo, "status", "--porcelain", "--untracked-files=no"), "")  # merge dibatalkan
        self.assertEqual((self.repo / "a.txt").read_text(encoding="utf-8").strip(), "owner version")

    def test_other_branches_dirty_repos_and_detached_heads_are_refused_without_switching(self):
        created = self.agent_work({"x.txt": "x"})
        name = self.branch()
        with self.assertRaisesRegex(worktrees.WorktreeError, "not checked out"):
            self.merge(created, target_branch="some-other-branch")
        self.assertEqual(self.branch(), name)
        (self.repo / "a.txt").write_text("dirty\n", encoding="utf-8")
        with self.assertRaisesRegex(worktrees.WorktreeError, "uncommitted"):
            self.merge(created)
        run_git(self.repo, "checkout", "--", "a.txt")
        run_git(self.repo, "checkout", "-q", "--detach")
        with self.assertRaisesRegex(worktrees.WorktreeError, "detached"):
            self.merge(created, target_branch=name)

    def test_nothing_to_merge_and_unknown_worktrees_are_refused(self):
        created = worktrees.create(str(self.repo))
        with self.assertRaisesRegex(worktrees.WorktreeError, "no changes"):
            self.merge(created)
        with self.assertRaisesRegex(worktrees.WorktreeError, "not found"):
            self.merge(created, worktree_id="0" * 12)

    def test_digest_and_branch_helpers(self):
        self.assertEqual(worktrees.current_branch(str(self.repo)), self.branch())
        self.assertEqual(worktrees.diff_digest("a"), worktrees.diff_digest("a"))
        self.assertNotEqual(worktrees.diff_digest("a"), worktrees.diff_digest("b"))
        self.assertEqual(worktrees.blocked_files(str(self.repo), ["src/app.py", ".git/hooks/x", "docs/id_rsa"]), [".git/hooks/x", "docs/id_rsa"])


if __name__ == "__main__":
    unittest.main()
