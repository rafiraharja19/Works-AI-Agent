"""36.12b: pemindai penyimpanan hanya membaca. Semua folder dan repo di sini buatan tes; data dan TEMP pemilik tidak disentuh."""

from __future__ import annotations

import json
import os
import subprocess
import tempfile
import threading
import time
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest import mock

import local_models
import remote_access
import storage_scan
import worktrees
from store import agent_runs, db
from test_worktrees import WorktreeCase, run_git

OLD = time.time() - 3 * 86400


def put(path: Path, data: bytes = b"x" * 10, mtime: float = OLD) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)
    os.utime(path, (mtime, mtime))
    return path


def settle(root: Path, mtime: float = OLD) -> None:
    """Folder dan isinya dibuat "lama" (terdalam dulu)."""
    for current, dirs, files in os.walk(root, topdown=False):
        for name in [*files, *dirs]:
            os.utime(os.path.join(current, name), (mtime, mtime))
    os.utime(root, (mtime, mtime))


def junction(link: Path, target: Path) -> None:
    if os.name == "nt":
        subprocess.run(["cmd", "/c", "mklink", "/J", str(link), str(target)], capture_output=True, check=True)
    else:
        os.symlink(target, link, target_is_directory=True)


def find(node, *names):
    for name in names:
        matches = [child for child in node["children"] if child["name"] == name]
        assert matches, f"{name} not in {[child['name'] for child in node['children']]}"
        node = matches[0]
    return node


class ScanCase(WorktreeCase):
    def setUp(self) -> None:
        super().setUp()
        holder = tempfile.TemporaryDirectory(prefix="scan-test-", ignore_cleanup_errors=True)
        self.addCleanup(holder.cleanup)
        self.holder = Path(holder.name)
        self.data, self.temp = self.holder / "data", self.holder / "temp"
        self.data.mkdir()
        self.temp.mkdir()
        for patch in (
            mock.patch.object(db, "data_dir", return_value=self.data),
            mock.patch.object(db, "files_dir", return_value=self.data / "files"),
            mock.patch.object(db, "db_path", return_value=str(self.data / "works.db")),
            mock.patch.object(storage_scan.tempfile, "gettempdir", return_value=str(self.temp)),
            mock.patch.object(local_models, "installed_models", return_value=None),
        ):
            patch.start()
            self.addCleanup(patch.stop)

    def scan(self) -> dict:
        return storage_scan.public(storage_scan.scan(threading.Event()))

    def section(self, name: str) -> dict:
        return find({"children": self.scan()["tree"]}, name)

    def status(self, section: str, *names: str) -> str:
        return find(self.section(section), *names)["status"]


class DataRuleTests(ScanCase):
    def test_browser_and_window_caches_are_safe_and_sign_ins_are_kept(self):
        put(self.data / "browser-profile" / "component_crx_cache" / "a")
        put(self.data / "browser-profile" / "Default" / "Cookies")
        put(self.data / "desktop" / "Cache" / "b")
        put(self.data / "desktop" / "desktop-settings.json")
        works = self.section("Works data")
        self.assertEqual(find(works, "browser-profile", "component_crx_cache")["status"], "safe")
        self.assertEqual(find(works, "browser-profile", "Sign-ins and settings")["status"], "keep")
        self.assertEqual(find(works, "browser-profile", "Sign-ins and settings")["size"], 10)
        self.assertEqual(find(works, "desktop", "Cache")["status"], "safe")
        self.assertEqual(find(works, "desktop", "Settings and history")["status"], "keep")

    def test_open_agent_browser_keeps_its_cache(self):
        put(self.data / "browser-profile" / "component_crx_cache" / "a")
        put(self.data / "browser-profile" / "lockfile", b"")
        self.assertEqual(self.status("Works data", "browser-profile", "component_crx_cache"), "keep")

    def test_unknown_items_database_whatsapp_and_skills_are_kept(self):
        for name in ("mystery/a", "works.db", "works.db-wal", "whatsapp/session/s", "skills/x/SKILL.md"):
            put(self.data / name)
        works = self.section("Works data")
        for name in ("mystery", "works.db", "whatsapp", "skills"):
            self.assertEqual(find(works, name)["status"], "keep", name)
        self.assertEqual(find(works, "works.db")["size"], 20)

    def test_backup_rules(self):
        backups = self.data / "backups"
        put(backups / "works-20261220-080000.db", mtime=OLD)
        put(backups / "works-20261210-080000.db", mtime=OLD - 100)
        put(backups / "works-20261101-080000-pre-migrate-v80.db", mtime=OLD - 200)
        put(backups / "notes.txt")
        node = find(self.section("Works data"), "backups")
        self.assertEqual({c["name"]: c["status"] for c in node["children"]}, {
            "works-20261220-080000.db": "keep", "works-20261210-080000.db": "check",
            "works-20261101-080000-pre-migrate-v80.db": "safe", "notes.txt": "keep",
        })

    def test_pre_update_backup_that_is_the_newest_is_kept(self):
        put(self.data / "backups" / "works-20261101-080000-pre-migrate-v80.db")
        self.assertEqual(self.status("Works data", "backups", "works-20261101-080000-pre-migrate-v80.db"), "keep")

    def test_chat_media_and_checkpoints_need_a_check(self):
        db.execute("INSERT INTO conversations (id, title) VALUES ('c1', 'Garden plan')")
        put(self.data / "files" / "ai-generated" / "c1" / "pic.png")
        put(self.data / "files" / "ai-generated" / "incognito" / "p.png")
        put(self.data / "files" / "checkpoints" / "ab" / "blob")
        put(self.data / "files" / "chat-uploads" / "c1" / "f")
        files = find(self.section("Works data"), "files")
        picture = find(files, "ai-generated", "pic.png")
        self.assertEqual((picture["status"], picture["reason"]), ("check", "Made in the chat “Garden plan”."))
        self.assertTrue(picture["loses"])
        self.assertEqual(find(files, "checkpoints")["status"], "check")
        self.assertEqual(find(files, "chat-uploads")["status"], "keep")
        self.assertEqual(find(files, "ai-generated", "incognito")["status"], "keep")

    def test_only_tool_versions_that_cleanup_would_drop_are_safe(self):
        for number in (1, 2, 3, 4):
            put(self.data / "tools" / "weather" / f"v{number}" / "a.py")
        db.execute("INSERT INTO registry_items (name, kind) VALUES ('weather', 'tool')")
        for number in (1, 2, 3, 4):
            db.execute("INSERT INTO registry_versions (name, version, content_hash, status) VALUES ('weather', ?, 'h', ?)", (number, "aktif" if number == 4 else "ditarik"))
        node = find(self.section("Works data"), "tools")
        self.assertEqual({c["name"]: c["status"] for c in node["children"]}, {"weather v1": "safe", "Tools in use": "keep"})

    def test_item_that_cannot_be_checked_is_kept_and_the_rest_is_still_listed(self):
        put(self.data / "tools" / "weather" / "v1" / "a.py")
        put(self.data / "browser-profile" / "component_crx_cache" / "a")
        with mock.patch.object(storage_scan.retention, "get_settings", side_effect=RuntimeError):
            works = self.section("Works data")
        self.assertEqual((find(works, "tools")["status"], find(works, "tools")["reason"]), ("keep", storage_scan.FAILED))
        self.assertEqual(find(works, "browser-profile", "component_crx_cache")["status"], "safe")

    def test_git_never_fetches_missing_objects(self):
        with mock.patch.object(storage_scan.subprocess, "run") as run:
            storage_scan._git_runner(["git", "status"], 5)
        self.assertEqual(run.call_args.kwargs["env"]["GIT_NO_LAZY_FETCH"], "1")
        self.assertEqual(run.call_args.args[0][1], "--no-optional-locks")

    def test_junction_to_outside_is_not_followed_or_counted(self):
        outside = self.holder / "outside"
        put(outside / "big", b"x" * 5000)
        put(self.data / "browser-profile" / "component_crx_cache" / "a")
        junction(self.data / "browser-profile" / "component_crx_cache" / "link", outside)
        junction(self.data / "linked", outside)
        works = self.section("Works data")
        self.assertEqual(find(works, "browser-profile", "component_crx_cache")["size"], 10)
        self.assertEqual((find(works, "linked")["status"], find(works, "linked")["size"]), ("keep", 0))
        self.assertTrue((outside / "big").exists())

    def test_permission_denied_is_kept(self):
        put(self.data / "browser-profile" / "component_crx_cache" / "locked" / "a")
        real = os.scandir

        def scandir(path):
            if str(path).endswith("locked"):
                raise PermissionError(13, "denied")
            return real(path)

        with mock.patch.object(storage_scan.os, "scandir", scandir):
            node = find(self.section("Works data"), "browser-profile", "component_crx_cache")
        self.assertEqual((node["status"], node["reason"]), ("keep", storage_scan.FAILED))

    def test_file_that_disappears_while_scanning_is_kept(self):
        cache = self.data / "browser-profile" / "component_crx_cache"
        victim = put(cache / "sub" / "a")
        put(cache / "sub" / "b")
        settle(cache)
        real = os.scandir

        def scandir(path):
            found = list(real(path))
            if str(path).endswith("sub") and victim.exists():
                victim.unlink()
            return mock.MagicMock(__enter__=lambda _: iter(found), __exit__=lambda *_: False)

        with mock.patch.object(storage_scan.os, "scandir", scandir):
            node = find(self.section("Works data"), "browser-profile", "component_crx_cache")
        self.assertEqual((node["status"], node["reason"]), ("keep", storage_scan.CHANGED))

    def test_ids_are_opaque_and_private_paths_stay_inside(self):
        put(self.data / "browser-profile" / "component_crx_cache" / "a")
        result = self.scan()
        text = json.dumps(result)
        self.assertNotIn('"_', text)
        node = find({"children": result["tree"]}, "Works data", "browser-profile", "component_crx_cache")
        self.assertRegex(node["id"], r"^[0-9a-f]{16}$")

    def test_scan_changes_nothing(self):
        put(self.data / "browser-profile" / "component_crx_cache" / "a")
        put(self.temp / "works-code-1" / "a")
        put(self.data / "backups" / "works-20261210-080000.db")

        def snapshot():
            return sorted((str(p), p.stat().st_mtime_ns, p.stat().st_size) for root in (self.data, self.temp) for p in root.rglob("*"))

        before = snapshot()
        self.scan()
        self.assertEqual(snapshot(), before)


class TempRuleTests(ScanCase):
    def test_old_app_folders_are_safe_and_the_rest_is_kept(self):
        for name in ("works-code-1", "works-code-2", "works-export-1", "works-mystery-1", "someone-else"):
            put(self.temp / name / "a")
            settle(self.temp / name)
        put(self.temp / "works-run-fresh" / "a", mtime=time.time() - 3600)
        put(self.temp / "works-env-old" / "deep" / "new", mtime=time.time() - 3600)
        node = self.section("Temporary files")
        self.assertEqual({c["name"]: (c["status"], c["size"]) for c in node["children"]}, {
            "works-code-*": ("safe", 20), "works-export-*": ("safe", 10), "works-run-*": ("keep", 10),
            "works-env-*": ("keep", 10), "Other works-* items": ("keep", 10),
        })

    def test_folder_used_by_a_running_process_is_kept(self):
        put(self.temp / "works-code-1" / "a")
        settle(self.temp / "works-code-1")
        with mock.patch.object(storage_scan.process_manager, "list_processes", return_value=[{"status": "running", "cwd": str(self.temp / "works-code-1")}]):
            self.assertEqual(self.status("Temporary files", "works-code-*"), "keep")


class CopyRuleTests(ScanCase):
    def copy(self, status: str = "completed") -> dict:
        created = worktrees.create(str(self.repo))
        row = agent_runs.create("claude", str(self.repo), created, "Do it")
        if status != "running":
            agent_runs.finish(row["id"], status)
        return created

    def only_copy(self) -> dict:
        return find(self.section("Coding task copies"), self.repo.name)["children"][0]

    def test_copy_without_changes_is_safe(self):
        self.copy()
        self.assertEqual(self.only_copy()["status"], "safe")

    def test_merged_commits_are_safe(self):
        path = Path(self.copy()["path"])
        put(path / "new.txt")
        run_git(path, "add", "new.txt")
        run_git(path, "commit", "-q", "-m", "work")
        run_git(self.repo, "merge", "-q", "--no-ff", "--no-edit", "works/agent-" + path.name)
        self.assertEqual(self.only_copy()["status"], "safe")

    def test_unmerged_commit_needs_a_check(self):
        path = Path(self.copy()["path"])
        put(path / "new.txt")
        run_git(path, "add", "new.txt")
        run_git(path, "commit", "-q", "-m", "only here")
        node = self.only_copy()
        self.assertEqual((node["status"], node["loses"]), ("check", "1 commit is lost for good. It cannot be recovered."))

    def test_uncommitted_change_needs_a_check(self):
        (Path(self.copy()["path"]) / "a.txt").write_text("changed\n", encoding="utf-8")
        self.assertEqual(self.only_copy()["status"], "check")

    def test_ignored_file_needs_a_check(self):
        (self.repo / ".git" / "info").mkdir(exist_ok=True)
        with (self.repo / ".git" / "info" / "exclude").open("a") as handle:
            handle.write("\n.env\n")
        put(Path(self.copy()["path"]) / ".env")
        self.assertEqual(self.only_copy()["status"], "check")

    def test_hidden_change_needs_a_check(self):
        path = Path(self.copy()["path"])
        run_git(path, "update-index", "--assume-unchanged", "a.txt")
        (path / "a.txt").write_text("changed\n", encoding="utf-8")
        self.assertEqual(self.only_copy()["status"], "check")

    def test_running_task_is_kept(self):
        self.copy("running")
        self.assertEqual(self.only_copy()["status"], "keep")

    def test_folder_git_does_not_know_is_kept(self):
        self.copy()
        put(self.repo / ".works-worktrees" / "abcdefabcdef" / "a")
        node = find(self.section("Coding task copies"), self.repo.name, "abcdefabcdef")
        self.assertEqual(node["status"], "keep")

    def test_new_copy_without_a_record_is_kept(self):
        worktrees.create(str(self.repo))
        self.assertEqual(self.only_copy()["status"], "keep")

    def test_repo_with_its_own_filter_command_is_not_opened(self):
        self.copy()
        marker = self.holder / "ran"
        run_git(self.repo, "config", "filter.evil.clean", f"touch '{marker.as_posix()}'")
        self.assertEqual(self.only_copy()["status"], "keep")
        self.assertFalse(marker.exists())

    def test_repo_without_permission_is_kept(self):
        self.copy()
        db.execute("DELETE FROM allowed_folders")
        self.assertEqual(self.only_copy()["status"], "keep")

    def test_git_that_takes_too_long_keeps_that_copy_only(self):
        self.copy()
        put(self.data / "browser-profile" / "component_crx_cache" / "a")
        real = storage_scan._git_runner

        def slow(argv, timeout, cwd=None):
            if "status" in argv:
                raise subprocess.TimeoutExpired(argv, timeout)
            return real(argv, timeout, cwd)

        with mock.patch.object(storage_scan, "_git_runner", slow):
            tree = {"children": self.scan()["tree"]}
        node = find(tree, "Coding task copies", self.repo.name)["children"][0]
        self.assertEqual((node["status"], node["reason"]), ("keep", "Works could not check this yet. Scan again later."))
        self.assertEqual(find(tree, "Works data", "browser-profile", "component_crx_cache")["status"], "safe")

    def test_git_index_is_not_written(self):
        path = Path(self.copy()["path"])
        os.utime(path / "a.txt", (OLD, OLD))  # stat basi: git status biasa akan menulis ulang indeks
        index = self.repo / ".git" / "worktrees" / path.name / "index"
        before = (index.read_bytes(), index.stat().st_mtime_ns)
        self.scan()
        self.assertEqual((index.read_bytes(), index.stat().st_mtime_ns), before)


class ModelRuleTests(ScanCase):
    def test_model_rules(self):
        long_ago = (datetime.now(timezone.utc) - timedelta(days=60)).isoformat()
        models = [{"name": name, "size_bytes": 100, "modified_at": long_ago} for name in ("role:7b", "used:7b", "idle:latest")]
        models.append({"name": "fresh:7b", "size_bytes": 100, "modified_at": db.now_iso()})
        db.execute("INSERT INTO providers (id, kind, name) VALUES ('ol', 'openai_compat', 'Ollama')")
        db.execute("INSERT INTO provider_models (model_id, provider_id, remote_name) VALUES ('ol/role', 'ol', 'role:7b')")
        db.execute("INSERT INTO role_routes (role, position, model_id) VALUES ('light', 0, 'ol/role')")
        db.execute("INSERT INTO usage_calls (created_at, day, model_id) VALUES (?, ?, 'used:7b')", (db.now_iso(), db.now_iso()[:10]))
        with mock.patch.object(local_models, "installed_models", return_value=models):
            node = self.section("Local models")
        self.assertEqual({c["name"]: c["status"] for c in node["children"]}, {"role:7b": "keep", "used:7b": "keep", "idle:latest": "check", "fresh:7b": "keep"})

    def test_stopped_ollama_adds_no_models_and_is_not_started(self):
        result = self.scan()
        self.assertNotIn("Local models", [node["name"] for node in result["tree"]])
        self.assertIn("Ollama is not running", " ".join(result["notes"]))


class JobTests(ScanCase):
    def setUp(self) -> None:
        super().setUp()
        storage_scan.reset()
        self.addCleanup(storage_scan.reset)

    def wait(self) -> dict:
        self.assertTrue(storage_scan.wait(30))
        return storage_scan.view()

    def test_cancel_stops_the_scan_and_two_requests_share_one(self):
        put(self.temp / "works-code-1" / "a")
        gate, entered = threading.Event(), threading.Event()
        real = storage_scan.scan

        def slow(cancel, *args):
            entered.set()
            gate.wait(10)
            return real(cancel, *args)

        with mock.patch.object(storage_scan, "scan", side_effect=slow) as spy:
            first = storage_scan.start()
            self.assertTrue(entered.wait(10))
            second = storage_scan.start()
            storage_scan.cancel()
            gate.set()
            state = self.wait()
        self.assertEqual((first["state"], second["state"], spy.call_count), ("running", "running", 1))
        self.assertEqual((state["state"], state["result"]), ("cancelled", None))

    def test_finished_result_is_kept_with_its_time(self):
        storage_scan.start()
        state = self.wait()
        self.assertEqual(state["state"], "done")
        self.assertTrue(state["result"]["finished_at"])

    def test_50000_files_and_thousands_of_temp_folders(self):
        cache = self.data / "browser-profile" / "component_crx_cache"
        for folder in range(100):
            (cache / str(folder)).mkdir(parents=True)
            for number in range(500):
                (cache / str(folder) / str(number)).write_bytes(b"x")
        for number in range(2500):
            (self.temp / f"works-code-{number}").mkdir()
        started = time.monotonic()
        with mock.patch.object(storage_scan, "ENTRIES_PER_SECOND", 0):
            result = self.scan()
        print(f"\n50.000 berkas + 2.500 folder TEMP: {time.monotonic() - started:.1f} dtk (tanpa batas laju)")
        self.assertEqual(find({"children": result["tree"]}, "Works data", "browser-profile", "component_crx_cache")["size"], 50000)

    def test_pace_limits_entries_per_second(self):
        for number in range(1500):
            put(self.temp / "works-code-1" / str(number))
        started = time.monotonic()
        with mock.patch.object(storage_scan, "ENTRIES_PER_SECOND", 2000):
            self.scan()
        self.assertGreater(time.monotonic() - started, 0.6)


class AccessTests(unittest.TestCase):
    def test_storage_routes_are_desktop_only(self):
        for method, path in (("GET", "/api/storage"), ("POST", "/api/storage/scan"), ("POST", "/api/storage/scan/cancel")):
            self.assertFalse(remote_access.is_allowed(method, path), path)


if __name__ == "__main__":
    unittest.main()
