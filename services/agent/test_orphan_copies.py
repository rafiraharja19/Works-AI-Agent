"""36.12a: catatan tugas koding bertahan selama salinannya ada, salinan yatim bisa dihapus, folder sementara milik aplikasi disapu."""

from __future__ import annotations

import os
import re
import subprocess
import sys
import threading
import time
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest import mock

import external_agents
import tools_coding_agent
import worktrees
from store import agent_runs, db, retention
from test_worktrees import WorktreeCase, run_git

LATER = datetime.now(timezone.utc) + timedelta(days=200)
APP_ROOT = Path(__file__).resolve().parent


def junction(link: Path, target: Path) -> None:
    if os.name == "nt":
        subprocess.run(["cmd", "/c", "mklink", "/J", str(link), str(target)], capture_output=True, check=True)
    else:
        os.symlink(target, link, target_is_directory=True)


class CopyCase(WorktreeCase):
    def run_record(self, status: str = "completed") -> tuple[dict, dict]:
        created = worktrees.create(str(self.repo))
        row = agent_runs.create("claude", str(self.repo), created, "Do it")
        agent_runs.finish(row["id"], status)
        return created, row

    def orphan(self, age_days: float = 100) -> dict:
        created = worktrees.create(str(self.repo))
        self.age(created, age_days)
        return created

    def age(self, created: dict, days: float) -> None:
        stamp = time.time() - days * 86400
        os.utime(Path(created["path"]) / ".git", (stamp, stamp))

    def records(self) -> list[dict]:
        return db.rows("SELECT * FROM agent_runs ORDER BY worktree_id")


class RetentionKeepsRecordsTests(CopyCase):
    def test_record_stays_while_its_copy_exists_and_goes_after_removal(self):
        created, row = self.run_record()
        settings = retention.get_settings()
        self.assertEqual(retention.prune_tables(settings, LATER)["agent_runs"], 0)
        self.assertIsNotNone(agent_runs.get(row["id"]))
        worktrees.remove(str(self.repo), created["id"])
        self.assertEqual(retention.prune_tables(settings, LATER)["agent_runs"], 1)

    def test_record_stays_when_the_repository_cannot_be_checked(self):
        created, row = self.run_record()
        db.execute("UPDATE agent_runs SET repo = ?, worktree_path = ?", (str(self.repo) + "-unplugged", str(self.repo) + "-unplugged/x"))
        self.assertEqual(retention.prune_tables(retention.get_settings(), LATER)["agent_runs"], 0)


class OrphanCopyTests(CopyCase):
    def test_old_orphans_come_back_as_runs_and_no_copy_or_commit_is_deleted(self):
        clean, dirty, ahead = self.orphan(), self.orphan(), self.orphan()
        (Path(dirty["path"]) / "a.txt").write_text("changed\n", encoding="utf-8")
        (Path(ahead["path"]) / "new.txt").write_text("x", encoding="utf-8")
        run_git(Path(ahead["path"]), "add", "new.txt")
        run_git(Path(ahead["path"]), "commit", "-q", "-m", "only here")
        retention.run_all()
        rows = self.records()
        self.assertEqual([r["worktree_id"] for r in rows], sorted(c["id"] for c in (clean, dirty, ahead)))
        self.assertEqual({(r["status"], r["error_kind"], r["base_commit"]) for r in rows}, {("interrupted", "orphan", clean["base_commit"])})
        for created in (clean, dirty, ahead):
            self.assertTrue(Path(created["path"]).is_dir())
        self.assertEqual((Path(dirty["path"]) / "a.txt").read_text(encoding="utf-8"), "changed\n")
        self.assertIn(ahead["branch"], run_git(self.repo, "branch", "--list"))

    def test_young_copies_and_copies_on_another_branch_are_left_alone(self):
        self.orphan(age_days=0)
        other = self.orphan()
        run_git(Path(other["path"]), "switch", "-q", "-c", "mine")
        self.age(other, 100)
        self.assertEqual(agent_runs.adopt_orphans(str(self.repo)), set())
        self.assertEqual(self.records(), [])

    def test_two_adopters_at_once_make_one_record(self):
        self.orphan()
        threads = [threading.Thread(target=agent_runs.adopt_orphans, args=(str(self.repo),)) for _ in range(4)]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join()
        self.assertEqual(len(self.records()), 1)

    def test_a_full_set_of_orphans_no_longer_blocks_a_new_task(self):
        for _ in range(worktrees.MAX_WORKTREES):
            self.orphan()
        with self.assertRaises(worktrees.WorktreeError):
            worktrees.create(str(self.repo))
        with mock.patch.object(external_agents, "enabled", return_value=True), mock.patch.object(external_agents, "start", side_effect=external_agents.ExternalAgentError("stub", "stub")):
            result = tools_coding_agent.apply({"action": "start", "repo": str(self.repo), "task": "go"})
        self.assertEqual(result["error"], "stub")  # lolos batas worktree, gagal baru saat menjalankan agent

    def test_removing_a_copy_never_follows_a_junction_out_of_it(self):
        outside = Path(self.tmp.name) / "outside"
        outside.mkdir()
        (outside / "keep.txt").write_text("keep", encoding="utf-8")
        created = self.orphan()
        junction(Path(created["path"]) / "linked", outside)
        self.assertTrue(worktrees.remove(str(self.repo), created["id"]))
        self.assertFalse(Path(created["path"]).exists())
        self.assertEqual((outside / "keep.txt").read_text(encoding="utf-8"), "keep")


class TempSweepTests(CopyCase):
    def setUp(self):
        super().setUp()
        self.base = Path(self.tmp.name) / "temp"
        self.base.mkdir()
        self.later = time.time() + 2 * 86400

    def folder(self, name: str) -> Path:
        path = self.base / name
        path.mkdir()
        (path / "f.txt").write_text("x", encoding="utf-8")
        return path

    def sweep(self) -> int:
        return retention.prune_temp(now=self.later, temp_dir=self.base)

    def test_every_temp_prefix_the_application_creates_is_swept(self):
        skipped = {"works-test-data-", "works-offline-tests-"}  # milik pengujian
        found = set()
        for path in APP_ROOT.rglob("*.py"):
            relative = path.relative_to(APP_ROOT)
            if relative.parts[0] in (".venv", "scripts", "evaluation") or relative.name.startswith("test_"):
                continue
            found |= set(re.findall(r'prefix="(works-[a-z0-9-]*-)"', path.read_text(encoding="utf-8")))
        desktop = APP_ROOT.parents[1] / "apps" / "desktop" / "src"
        for path in desktop.rglob("*.mjs"):
            found |= set(re.findall(r'tmpdir\(\), "(works-[a-z0-9-]*-)"', path.read_text(encoding="utf-8")))
        self.assertIn("works-export-", found)
        missed = [prefix for prefix in found - skipped if not (prefix + "abc").startswith(retention.TEMP_PREFIXES)]
        self.assertEqual(missed, [])
        for prefix in skipped | {"works-live-judge-", "works-gerbang-"}:
            self.assertFalse((prefix + "abc").startswith(retention.TEMP_PREFIXES), prefix)

    def test_old_folders_go_including_read_only_files(self):
        code = self.folder("works-code-1")
        os.chmod(code / "f.txt", 0o444)
        self.folder("works-export-1")
        self.assertEqual(self.sweep(), 2)
        self.assertEqual(list(self.base.iterdir()), [])

    def test_junctions_are_not_followed(self):
        outside = Path(self.tmp.name) / "outside"
        outside.mkdir()
        (outside / "keep.txt").write_text("keep", encoding="utf-8")
        junction(self.base / "works-code-link", outside)
        junction(self.folder("works-code-inner") / "linked", outside)
        self.assertEqual(self.sweep(), 1)
        self.assertEqual((outside / "keep.txt").read_text(encoding="utf-8"), "keep")

    @unittest.skipUnless(os.name == "nt", "hanya Windows menolak rename folder yang sedang dipakai")
    def test_folders_a_live_process_holds_are_left_whole(self):
        cwd, held = self.folder("works-run-cwd"), self.folder("works-run-open")
        process = subprocess.Popen([sys.executable, "-I", "-c", "print('up', flush=True); input()"], cwd=cwd, stdin=subprocess.PIPE, stdout=subprocess.PIPE)
        self.addCleanup(process.communicate, b"\n")
        process.stdout.readline()
        with (held / "f.txt").open(encoding="utf-8"):
            self.assertEqual(self.sweep(), 0)
        self.assertTrue((cwd / "f.txt").exists() and (held / "f.txt").exists())

    def test_two_sweepers_at_once_count_each_folder_once(self):
        for index in range(40):
            self.folder(f"works-run-{index}")
        counts: list[int] = []
        threads = [threading.Thread(target=lambda: counts.append(self.sweep())) for _ in range(2)]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join()
        self.assertEqual(sum(counts), 40)
        self.assertEqual(list(self.base.iterdir()), [])


del WorktreeCase  # jangan jalankan ulang kasus dasar dari test_worktrees

if __name__ == "__main__":
    unittest.main()
