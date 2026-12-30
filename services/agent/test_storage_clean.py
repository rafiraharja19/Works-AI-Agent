"""36.12c: pembersih penyimpanan. SEMUA penghapusan di folder buatan tes; penjaga di ``setUp`` menggagalkan tes bila sasaran berada di luarnya."""

from __future__ import annotations

import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import browser_control
import file_removal
import local_models
import remote_access
import storage_clean
import storage_scan
import worktrees
from store import agent_runs, audit, checkpoints, db
from test_storage_scan import OLD, ScanCase, find, junction, put, settle
from test_worktrees import run_git

WINDOWS = sys.platform == "win32"


class CleanCase(ScanCase):
    """Data, TEMP, repo git, dan sasaran tautan semuanya buatan tes."""

    def setUp(self) -> None:
        super().setUp()
        storage_scan.reset()
        storage_clean.reset()
        self.sandboxes = [Path(os.path.realpath(self.holder)), Path(os.path.realpath(self.tmp.name))]
        for root in (db.data_dir(), db.files_dir(), Path(db.db_path()), Path(storage_scan.tempfile.gettempdir()), self.repo, browser_control.profile_dir()):
            self.guard(root)
        self.recycled: list[Path] = []
        self.patch(storage_scan, "ENTRIES_PER_SECOND", 0)
        self.patch(local_models, "_request", mock.Mock(side_effect=AssertionError("tes tidak boleh menghubungi Ollama")))
        real_delete, real_remove = file_removal.delete_tree, worktrees.remove

        def delete_tree(path, anchor, *args, **kwargs):
            self.guard(path)
            return real_delete(path, anchor, *args, **kwargs)

        def recycle(path, anchor):  # Recycle Bin palsu: hanya tes sungguhan di bawah yang memakai yang asli
            self.guard(path)
            self.recycled.append(Path(path))
            os.unlink(path)

        def remove(folder, worktree_id, *args, **kwargs):
            self.guard(folder)
            return real_remove(folder, worktree_id, *args, **kwargs)

        self.patch(file_removal, "delete_tree", delete_tree)
        self.real_recycle = file_removal.recycle
        self.patch(file_removal, "recycle", recycle)
        self.patch(worktrees, "remove", remove)
        self.outside = self.holder / "outside"
        put(self.outside / "precious.txt", b"keep me")
        self.addCleanup(storage_clean.reset)
        self.addCleanup(storage_scan.reset)

    def guard(self, path) -> None:
        real = Path(os.path.realpath(path))
        if not any(box == real or box in real.parents for box in self.sandboxes):
            raise AssertionError(f"di luar folder buatan tes: {real}")

    def patch(self, target, name, value):
        patcher = mock.patch.object(target, name, value)
        patcher.start()
        self.addCleanup(patcher.stop)

    # --- alat ---

    def scanned(self) -> dict:
        storage_scan.start()
        self.assertTrue(storage_scan.wait(60))
        view = storage_scan.view()
        self.assertEqual(view["state"], "done")
        return view["result"]

    def leaf(self, result: dict, section: str, *names: str) -> dict:
        return find(find({"children": result["tree"]}, section), *names)

    def clean(self, *items, accept=()) -> dict:
        storage_clean.start([item["id"] for item in items], [item["id"] for item in accept])
        self.assertTrue(storage_clean.wait(60))
        view = storage_clean.view()
        self.assertEqual(view["state"], "done", view)
        return view["result"]

    def only(self, result: dict) -> dict:
        self.assertEqual(len(result["items"]), 1, result)
        return result["items"][0]

    def temp_folder(self, name: str = "works-code-abc", data: bytes = b"x" * 100) -> Path:
        folder = self.temp / name
        put(folder / "sub" / "file.bin", data)
        settle(folder)
        return folder

    def temp_item(self) -> dict:
        return self.leaf(self.scanned(), "Temporary files", "works-code-*")

    def assert_outside_intact(self) -> None:
        self.assertEqual((self.outside / "precious.txt").read_bytes(), b"keep me")


class SafeItemTests(CleanCase):
    def test_a_safe_temporary_folder_is_deleted_and_the_bytes_are_counted(self):
        first, second = self.temp_folder("works-code-a"), self.temp_folder("works-code-b")
        result = self.clean(self.temp_item())
        self.assertEqual(self.only(result)["outcome"], "cleaned", result)
        self.assertFalse(first.exists())
        self.assertFalse(second.exists())
        self.assertEqual((result["freed_bytes"], result["recycled_bytes"]), (200, 0))

    def test_every_cleanup_is_audited_without_file_contents(self):
        self.temp_folder(data=b"SECRET-CONTENT")
        self.clean(self.temp_item())
        rows = audit.recent(tool="storage_clean")
        self.assertEqual(len(rows), 1)
        self.assertNotIn("SECRET-CONTENT", str(rows[0]))

    def test_the_status_is_checked_again_right_before_deleting(self):
        folder = self.temp_folder()
        item = self.temp_item()
        put(folder / "sub" / "new.txt", mtime=__import__("time").time())  # dipakai lagi setelah dipindai
        row = self.only(self.clean(item))
        self.assertEqual(row["outcome"], "skipped")
        self.assertEqual(row["reason"], "Used in the last day.")
        self.assertTrue((folder / "sub" / "file.bin").exists())

    def test_changed_contents_are_skipped_even_when_the_status_is_still_safe(self):
        folder = self.temp_folder()
        item = self.temp_item()
        put(folder / "sub" / "extra.txt", mtime=OLD)
        settle(folder)
        row = self.only(self.clean(item))
        self.assertEqual(row["outcome"], "skipped", row)
        self.assertTrue((folder / "sub" / "extra.txt").exists())

    @unittest.skipUnless(WINDOWS, "penguncian berkas gaya Windows")
    def test_a_locked_file_is_left_and_the_rest_is_still_deleted(self):
        folder = self.temp_folder()
        put(folder / "free.bin", b"y" * 10)
        settle(folder)
        item = self.temp_item()
        with open(folder / "sub" / "file.bin", "rb"):
            result = self.clean(item)
        self.assertEqual(self.only(result)["outcome"], "skipped", result)
        self.assertTrue((folder / "sub" / "file.bin").exists())
        self.assertFalse((folder / "free.bin").exists())
        self.assertEqual(result["freed_bytes"], 10)

    def test_an_open_agent_browser_keeps_its_cache(self):
        cache = put(self.data / "browser-profile" / "component_crx_cache" / "a")
        settle(self.data)
        item = self.leaf(self.scanned(), "Works data", "browser-profile", "component_crx_cache")
        with mock.patch.object(browser_control, "running", return_value=True):
            row = self.only(self.clean(item))
        self.assertEqual(row["outcome"], "skipped")
        self.assertTrue(cache.exists())

    def test_cancel_stops_between_items(self):
        self.temp_folder("works-code-a")
        export = self.temp_folder("works-export-a")
        result = self.scanned()
        items = [self.leaf(result, "Temporary files", name) for name in ("works-code-*", "works-export-*")]
        real = file_removal.delete_tree

        def cancel_after(*args, **kwargs):
            outcome = real(*args, **kwargs)
            storage_clean.cancel()
            return outcome

        with mock.patch.object(file_removal, "delete_tree", cancel_after):
            storage_clean.start([item["id"] for item in items], [])
            self.assertTrue(storage_clean.wait(60))
        view = storage_clean.view()
        self.assertEqual(view["state"], "cancelled")
        self.assertEqual([row["outcome"] for row in view["result"]["items"]], ["cleaned", "skipped"])
        self.assertTrue(export.exists())


class LinkTests(CleanCase):
    def test_a_junction_inside_a_folder_is_removed_without_following_it(self):
        folder = self.temp_folder()
        junction(folder / "way-out", self.outside)
        settle(folder / "sub")
        os.utime(folder, (OLD, OLD))
        item = self.temp_item()
        self.clean(item)
        self.assert_outside_intact()
        self.assertFalse(folder.exists())

    def test_a_folder_swapped_for_a_junction_after_the_check_is_not_followed(self):
        folder = self.temp_folder()
        item = self.temp_item()
        real = file_removal.delete_tree

        def swap(path, anchor, *args, **kwargs):
            os.rename(path, self.holder / "moved")
            junction(Path(path), self.outside)
            return real(path, anchor, *args, **kwargs)

        with mock.patch.object(file_removal, "delete_tree", swap):
            row = self.only(self.clean(item))
        self.assertNotEqual(row["outcome"], "cleaned", row)
        self.assert_outside_intact()
        self.assertTrue((self.holder / "moved" / "sub" / "file.bin").exists())
        self.assertTrue(folder.exists())

    def test_a_parent_swapped_for_a_junction_after_the_check_is_refused(self):
        put(self.data / "browser-profile" / "Default" / "Cache" / "a")
        settle(self.data)
        put(self.outside / "Cache" / "a", b"not yours")
        item = self.leaf(self.scanned(), "Works data", "browser-profile", "Default/Cache")
        real = file_removal.delete_tree

        def swap(path, anchor, *args, **kwargs):
            parent = Path(path).parent
            os.rename(parent, self.holder / "moved")
            junction(parent, self.outside)
            return real(path, anchor, *args, **kwargs)

        with mock.patch.object(file_removal, "delete_tree", swap):
            row = self.only(self.clean(item))
        self.assertEqual(row["outcome"], "skipped", row)
        self.assertEqual((self.outside / "Cache" / "a").read_bytes(), b"not yours")

    @unittest.skipUnless(WINDOWS, "pegangan Windows")
    def test_a_subfolder_swapped_during_the_walk_is_not_followed(self):
        folder = self.temp_folder()
        item = self.temp_item()
        real = os.listdir

        def swap(path):
            names = real(path)
            if "sub" in names and not (self.holder / "moved").exists():
                os.rename(Path(path) / "sub", self.holder / "moved")
                junction(Path(path) / "sub", self.outside)
            return names

        with mock.patch.object(file_removal.os, "listdir", swap):
            self.clean(item)
        self.assert_outside_intact()
        self.assertTrue((self.holder / "moved" / "file.bin").exists())
        self.assertFalse(folder.exists())

    def test_a_target_outside_the_known_folder_is_refused(self):
        with self.assertRaises(file_removal.Refused):
            file_removal.delete_tree(self.outside, self.temp)
        self.assert_outside_intact()


class RequestTests(CleanCase):
    def rejected(self, ids, accept=()):
        with self.assertRaises(storage_clean.Rejected) as caught:
            storage_clean.start(ids, list(accept))
        return caught.exception.code

    def test_fake_expired_kept_and_folder_ids_are_refused_and_nothing_is_deleted(self):
        folder = self.temp_folder()
        put(self.data / "skills" / "s")
        first = self.scanned()
        old = self.leaf(first, "Temporary files", "works-code-*")["id"]
        self.assertEqual(self.rejected(["0123456789abcdef"]), "unknown_item")
        second = self.scanned()
        good = self.leaf(second, "Temporary files", "works-code-*")["id"]
        self.assertEqual(self.rejected([good, old]), "unknown_item")
        self.assertEqual(self.rejected([self.leaf(second, "Works data", "skills")["id"]]), "kept_item")
        self.assertEqual(self.rejected([find({"children": second["tree"]}, "Temporary files")["id"]]), "unknown_item")
        self.assertEqual(self.rejected([]), "nothing_selected")
        self.assertTrue(folder.exists())

    def test_an_item_that_loses_something_needs_its_id_in_accept_loss(self):
        backup = put(self.data / "backups" / "works-20260101-000000.db")
        put(self.data / "backups" / "works-20260102-000000.db", mtime=OLD + 100)
        item = self.leaf(self.scanned(), "Works data", "backups", backup.name)
        self.assertEqual(self.rejected([item["id"]]), "loss_not_accepted")
        self.assertTrue(backup.exists())

    def test_cleaning_and_scanning_do_not_run_together(self):
        self.temp_folder()
        item = self.temp_item()
        with mock.patch.object(storage_scan, "_thread", mock.Mock(is_alive=lambda: True)):
            self.assertEqual(self.rejected([item["id"]]), "scan_running")
        with mock.patch.object(storage_clean, "_thread", mock.Mock(is_alive=lambda: True)):
            self.assertEqual(self.rejected([item["id"]]), "clean_running")
            with self.assertRaises(storage_scan.Busy):
                storage_scan.start()

    def test_it_is_not_reachable_remotely_and_is_not_an_agent_tool(self):
        for path in ("/api/storage/clean", "/api/storage/clean/cancel"):
            self.assertFalse(remote_access.is_allowed("POST", path))
        root = Path(__file__).resolve().parent
        importers = {path.name for path in root.glob("*.py") if not path.name.startswith("test_") and "import storage_clean" in path.read_text(encoding="utf-8")}
        self.assertEqual(importers, {"storage_compact.py"})  # 36.12c2: hanya untuk saling menolak; bukan tool agent
        self.assertIn("storage_clean", (root / "routers" / "storage.py").read_text(encoding="utf-8"))


class RecycleTests(CleanCase):
    def backup_item(self):
        backup = put(self.data / "backups" / "works-20260101-000000.db", b"b" * 50)
        put(self.data / "backups" / "works-20260102-000000.db", mtime=OLD + 100)
        return backup, self.leaf(self.scanned(), "Works data", "backups", backup.name)

    def test_backups_and_chat_files_go_to_the_recycle_bin_and_are_counted_apart(self):
        backup, item = self.backup_item()
        result = self.clean(item, accept=[item])
        self.assertEqual(self.recycled, [backup])
        self.assertEqual((result["freed_bytes"], result["recycled_bytes"]), (0, 50))

    def test_a_recycle_bin_failure_never_deletes_for_good(self):
        backup, item = self.backup_item()
        with mock.patch.object(file_removal, "recycle", side_effect=file_removal.Refused("The Recycle Bin is not available.")):
            result = self.clean(item, accept=[item])
        self.assertEqual(self.only(result)["outcome"], "skipped")
        self.assertEqual(self.only(result)["reason"], "The Recycle Bin is not available.")
        self.assertTrue(backup.exists())

    @unittest.skipUnless(WINDOWS, "Recycle Bin Windows")
    def test_a_file_that_does_not_fit_the_recycle_bin_is_refused(self):
        target = put(self.holder / "too-big.txt", b"z" * 10)
        with mock.patch.object(file_removal, "_bin_limit", return_value=5):
            with self.assertRaises(file_removal.Refused):
                self.real_recycle(target, self.holder)
        self.assertTrue(target.exists())

    @unittest.skipUnless(WINDOWS, "Recycle Bin Windows")
    def test_the_shell_is_stopped_before_it_deletes_for_good(self):
        target = put(self.holder / "would-be-permanent.txt", b"z")
        permanent = 0x4 | 0x10 | 0x400  # tanpa ALLOWUNDO dan RECYCLEONDELETE: shell hendak menghapus permanen tanpa bertanya
        with mock.patch.object(file_removal, "_RECYCLE_FLAGS", permanent):
            with self.assertRaises(file_removal.Refused):
                self.real_recycle(target, self.holder)
        self.assertTrue(target.exists())

    @unittest.skipUnless(WINDOWS and os.getenv("WORKS_TEST_RECYCLE") == "1","uji Recycle Bin sungguhan: set WORKS_TEST_RECYCLE=1")
    def test_a_real_file_lands_in_the_recycle_bin(self):
        target = put(self.holder / "works-36-12c-recycle-test.txt", b"recycle me")
        self.guard(target)
        self.real_recycle(target, self.holder)
        self.assertFalse(target.exists())


class OtherKindsTests(CleanCase):
    def test_checkpoints_are_removed_with_their_database_rows(self):
        source = put(self.holder / "source.txt", b"before")
        checkpoints.snapshot([source], tool="write_file")
        settle(self.data)
        item = self.leaf(self.scanned(), "Works data", "files", "checkpoints")
        result = self.clean(item, accept=[item])
        self.assertEqual(self.only(result)["outcome"], "cleaned", result)
        self.assertEqual(db.scalar("SELECT COUNT(*) FROM checkpoints"), 0)
        self.assertEqual(checkpoints.total_bytes(), 0)
        self.assertEqual([p for p in (self.data / "files" / "checkpoints").rglob("*") if p.is_file()], [])

    def test_a_local_model_is_removed_through_ollama_only_when_it_is_running(self):
        model = {"name": "old:latest", "size_bytes": 7, "modified_at": "2020-01-01T00:00:00+00:00"}
        calls = []

        def request(method, path, body=None, **_):
            calls.append((method, path, body))
            return 200, b""

        with mock.patch.object(local_models, "installed_models", return_value=[model]):
            item = self.leaf(self.scanned(), "Local models", "old:latest")
            with mock.patch.object(local_models, "_request", request):
                result = self.clean(item, accept=[item])
        self.assertEqual(calls, [("DELETE", "/api/delete", {"model": "old:latest"})])
        self.assertEqual(result["freed_bytes"], 7)
        with mock.patch.object(local_models, "installed_models", return_value=[model]):
            item = self.leaf(self.scanned(), "Local models", "old:latest")
        row = self.only(self.clean(item, accept=[item]))  # Ollama sudah mati
        self.assertEqual(row["outcome"], "skipped")


class TaskCopyTests(CleanCase):
    def copy(self) -> tuple[str, Path]:
        created = worktrees.create(str(self.repo))
        agent_runs.create("claude", str(self.repo), created, "do it")
        db.execute("UPDATE agent_runs SET status = 'completed'")
        return created["id"], Path(created["path"])

    def item(self) -> dict:
        folder = find({"children": self.scanned()["tree"]}, "Coding task copies", "repo")
        self.assertEqual(len(folder["children"]), 1)
        return folder["children"][0]

    def branches(self) -> str:
        return run_git(self.repo, "branch", "--list")

    def test_a_safe_copy_and_its_branch_are_removed(self):
        copy_id, path = self.copy()
        result = self.clean(self.item())
        self.assertEqual(self.only(result)["outcome"], "cleaned", result)
        self.assertFalse(path.exists())
        self.assertNotIn(copy_id, self.branches())

    def test_a_copy_with_work_needs_consent_and_is_then_removed(self):
        copy_id, path = self.copy()
        (path / "new.txt").write_text("work", encoding="utf-8")
        run_git(path, "add", "new.txt")
        run_git(path, "commit", "-q", "-m", "work")
        item = self.item()
        with self.assertRaises(storage_clean.Rejected):
            storage_clean.start([item["id"]], [])
        self.assertTrue(path.exists())
        self.assertEqual(self.only(self.clean(item, accept=[item]))["outcome"], "cleaned")
        self.assertNotIn(copy_id, self.branches())

    def test_a_copy_that_gains_work_after_the_scan_is_skipped(self):
        _, path = self.copy()
        item = self.item()
        (path / "late.txt").write_text("late", encoding="utf-8")
        row = self.only(self.clean(item))
        self.assertEqual(row["outcome"], "skipped", row)
        self.assertTrue((path / "late.txt").exists())

    def test_a_new_commit_with_the_same_count_still_counts_as_changed(self):
        _, path = self.copy()
        run_git(path, "commit", "-q", "--allow-empty", "-m", "one")
        item = self.item()
        run_git(path, "commit", "-q", "--amend", "--allow-empty", "-m", "another")
        self.assertEqual(self.only(self.clean(item, accept=[item]))["outcome"], "skipped")
        self.assertTrue(path.exists())

    def test_a_running_copy_is_refused(self):
        _, path = self.copy()
        db.execute("UPDATE agent_runs SET status = 'running'")
        item = self.item()
        with self.assertRaises(storage_clean.Rejected):
            storage_clean.start([item["id"]], [item["id"]])
        self.assertTrue(path.exists())

    def test_a_junction_inside_a_copy_is_not_followed(self):
        _, path = self.copy()
        junction(path / "way-out", self.outside)
        item = self.item()
        self.clean(item, accept=[item] if item["loses"] else [])
        self.assert_outside_intact()

    def test_a_junction_added_just_before_git_removes_the_copy_is_not_followed(self):
        _, path = self.copy()
        item = self.item()
        real = worktrees._git

        def late(runner, repo, *args, **kwargs):
            if args[:2] == ("worktree", "remove"):
                junction(path / "way-out", self.outside)
            return real(runner, repo, *args, **kwargs)

        with mock.patch.object(worktrees, "_git", late):
            self.clean(item)
        self.assert_outside_intact()


if __name__ == "__main__":
    unittest.main()
