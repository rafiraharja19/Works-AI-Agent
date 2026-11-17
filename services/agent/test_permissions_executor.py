"""Fase 4: izin folder, keputusan per kanal, log audit append-only, dan executor (host + argv Docker)."""

import os
import sqlite3
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path
from unittest import mock

import executor
import permissions
from permissions import PermissionDenied
from store import audit, db


def python_command(code: str) -> str:
    """Perintah shell yang menjalankan Python uji, benar untuk PowerShell (Windows) maupun sh."""
    exe = sys.executable
    return f'& "{exe}" -c "{code}"' if sys.platform == "win32" else f"'{exe}' -c \"{code}\""


class DbCase(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name).resolve()


class FolderPermissionTests(DbCase):
    def test_paths_inside_allowed_folder_resolve_and_outside_is_denied(self):
        work = self.root / "kerja"
        work.mkdir()
        audit.add_folder(str(work), "readwrite")
        (work / "a.txt").write_text("x")
        self.assertEqual(permissions.resolve_path(str(work / "a.txt")), Path(audit.normalize(str(work / "a.txt"))))
        self.assertEqual(permissions.resolve_path(str(work / "baru" / "b.txt"), "readwrite").name, "b.txt")  # belum ada: boleh ditulis
        for bad in (str(self.root), str(self.root / "lain.txt"), str(work / ".." / "lain.txt"), str(work) + "-saudara", "", "a\x00b"):
            with self.subTest(path=bad), self.assertRaises(PermissionDenied):
                permissions.resolve_path(bad)

    def test_read_only_folder_rejects_write_access(self):
        ro = self.root / "baca"
        ro.mkdir()
        audit.add_folder(str(ro), "read")
        permissions.resolve_path(str(ro / "x"), "read")
        with self.assertRaises(PermissionDenied):
            permissions.resolve_path(str(ro / "x"), "readwrite")
        with self.assertRaises(PermissionDenied):
            permissions.resolve_cwd(str(ro))

    def test_no_folders_means_everything_is_denied(self):
        with self.assertRaises(PermissionDenied):
            permissions.resolve_path(str(self.root))

    def test_symlink_escaping_the_folder_is_denied(self):
        work, outside = self.root / "kerja", self.root / "luar"
        work.mkdir()
        outside.mkdir()
        (outside / "rahasia.txt").write_text("x")
        link = work / "tautan"
        try:
            os.symlink(outside, link, target_is_directory=True)
        except (OSError, NotImplementedError):
            self.skipTest("symlink tidak diizinkan di mesin ini")
        audit.add_folder(str(work), "readwrite")
        with self.assertRaises(PermissionDenied):
            permissions.resolve_path(str(link / "rahasia.txt"))

    def test_drive_root_and_non_directories_cannot_be_allowed(self):
        with self.assertRaises(ValueError):
            audit.add_folder(os.path.abspath(os.sep))
        with self.assertRaises(ValueError):
            audit.add_folder(str(self.root / "tidak-ada"))
        with self.assertRaises(ValueError):
            audit.add_folder(str(self.root), "rw")

    def test_add_is_idempotent_updates_access_and_remove_works(self):
        folder = self.root / "f"
        folder.mkdir()
        audit.add_folder(str(folder), "read")
        audit.add_folder(str(folder), "readwrite")
        self.assertEqual([f["access"] for f in audit.list_folders()], ["readwrite"])
        self.assertTrue(audit.remove_folder(str(folder)))
        self.assertFalse(audit.remove_folder(str(folder)))


class DecisionMatrixTests(unittest.TestCase):
    def test_read_is_automatic_and_risky_tiers_ask(self):
        for channel in ("desktop", "web-remote", "telegram"):
            self.assertEqual(permissions.decide("read", channel).action, "allow")
            self.assertEqual(permissions.decide("write", channel).action, "ask")
        self.assertEqual(permissions.decide("exec", "desktop").action, "ask")
        self.assertEqual(permissions.decide("exec", "web-remote").action, "ask")

    def test_telegram_exec_is_disabled_unless_enabled(self):
        self.assertEqual(permissions.decide("exec", "telegram").action, "deny")
        with mock.patch.dict(os.environ, {"WORKS_TELEGRAM_EXEC": "on"}):
            self.assertEqual(permissions.decide("exec", "telegram").action, "ask")

    def test_unknown_tier_is_denied(self):
        self.assertEqual(permissions.decide("sihir", "desktop").action, "deny")


class AuditLogTests(DbCase):
    def test_records_and_truncates(self):
        row_id = audit.record("write_file", "write", "asked", summary="x" * 1000, detail={"path": "a"}, channel="telegram", task_id="t1")
        row = db.row("SELECT * FROM audit_log WHERE id = ?", (row_id,))
        self.assertEqual((row["tool"], row["decision"], row["channel"], row["task_id"], row["actor"]), ("write_file", "asked", "telegram", "t1", "agent"))
        self.assertEqual(len(row["summary"]), audit.MAX_SUMMARY_CHARS)
        self.assertEqual([r["id"] for r in audit.recent(5, tool="write_file")], [row_id])

    def test_log_is_append_only(self):
        row_id = audit.record("run_shell", "exec", "approved")
        with self.assertRaises(sqlite3.DatabaseError):
            db.execute("UPDATE audit_log SET decision = 'denied' WHERE id = ?", (row_id,))
        with self.assertRaises(sqlite3.DatabaseError):
            db.execute("DELETE FROM audit_log WHERE id = ?", (row_id,))
        self.assertEqual(db.scalar("SELECT decision FROM audit_log WHERE id = ?", (row_id,)), "approved")

    def test_invalid_tier_or_decision_is_rejected(self):
        with self.assertRaises(sqlite3.IntegrityError):
            audit.record("x", "sihir", "allowed")
        with self.assertRaises(sqlite3.IntegrityError):
            audit.record("x", "read", "mungkin")


class HostExecutorTests(DbCase):
    def test_runs_command_in_cwd_and_captures_output(self):
        result = executor.HostExecutor().run(python_command("import os;print(os.getcwd())"), self.root)
        self.assertTrue(result.ok, result)
        self.assertEqual(os.path.normcase(result.stdout.strip()), os.path.normcase(str(self.root)))
        self.assertEqual(result.backend, "host")

    def test_nonzero_exit_and_stderr(self):
        result = executor.HostExecutor().run(python_command("import sys;sys.stderr.write('galat');sys.exit(3)"), self.root)
        self.assertEqual((result.exit_code, result.ok), (3, False))
        self.assertIn("galat", result.stderr)

    def test_timeout_kills_the_process(self):
        started = time.monotonic()
        result = executor.HostExecutor().run(python_command("import time;time.sleep(30)"), self.root, timeout=1)
        self.assertTrue(result.timed_out)
        self.assertIsNone(result.exit_code)
        self.assertLess(time.monotonic() - started, 15)

    def _stop_after(self, command: str, delay: float = 1.0):
        """Jalankan ``command`` dengan cancel_event yang diset ``delay`` detik kemudian; kembalikan (hasil, detik sejak Stop)."""
        import threading

        import run_context

        event = threading.Event()
        token = run_context.set_current(run_context.RunContext(cancel_event=event))
        stopped_at: list[float] = []
        timer = threading.Timer(delay, lambda: (stopped_at.append(time.monotonic()), event.set()))
        timer.start()
        try:
            result = executor.HostExecutor().run(command, self.root, timeout=120)
        finally:
            run_context._current.reset(token)
            timer.cancel()
        return result, time.monotonic() - stopped_at[0]

    def test_stop_kills_process_tree_within_5_seconds(self):
        result, after = self._stop_after(python_command("import time;time.sleep(60)"))
        self.assertTrue(result.cancelled)
        self.assertFalse(result.timed_out)
        self.assertIsNone(result.exit_code)
        self.assertLess(after, 5)

    @unittest.skipUnless(sys.platform == "win32", "ping -t dan taskkill khusus Windows")
    def test_stop_kills_ping_t(self):
        result, after = self._stop_after("ping -t 127.0.0.1")
        self.assertTrue(result.cancelled)
        self.assertLess(after, 5)

    def test_output_is_capped(self):
        result = executor.HostExecutor().run(python_command("print('a'*5000)"), self.root, max_output=100)
        self.assertTrue(result.truncated)
        self.assertLessEqual(len(result.stdout), 100 + len(executor.TRUNCATION_MARKER))

    def test_secrets_are_not_inherited(self):
        with mock.patch.dict(os.environ, {"GEMINI_API_KEY": "rahasia-123", "GROQ_API_KEY": "rahasia-456", "WORKS_API_TOKEN": "token-789"}):
            result = executor.HostExecutor().run(python_command("import os;print(os.environ.get('GEMINI_API_KEY'), os.environ.get('GROQ_API_KEY'), os.environ.get('WORKS_API_TOKEN'))"), self.root)
        self.assertEqual(result.stdout.strip(), "None None None")

    def test_stdin_is_closed(self):
        result = executor.HostExecutor().run(python_command("import sys;print(repr(sys.stdin.read()))"), self.root, timeout=10)
        self.assertEqual(result.stdout.strip(), "''")

    def test_timeout_is_clamped(self):
        self.assertEqual(executor.clamp_timeout(None), executor.DEFAULT_TIMEOUT_SECONDS)
        self.assertEqual(executor.clamp_timeout(99999), executor.MAX_TIMEOUT_SECONDS)
        self.assertEqual(executor.clamp_timeout(0), 1.0)
        self.assertEqual(executor.clamp_timeout("x"), executor.DEFAULT_TIMEOUT_SECONDS)


class DockerExecutorTests(unittest.TestCase):
    def argv(self, **kwargs):
        return executor.build_docker_argv("echo hi", Path("C:/kerja"), container="works-test", **kwargs)

    def test_default_argv_is_hardened(self):
        argv = self.argv()
        self.assertEqual(executor.hardening_problems(argv), [])
        self.assertEqual(argv[argv.index("--network") + 1], "none")
        self.assertIn("--read-only", argv)
        self.assertEqual(argv[argv.index("--cap-drop") + 1], "ALL")
        self.assertEqual(argv[argv.index("--user") + 1], "1000:1000")
        self.assertTrue(any(a.endswith(":/workspace:ro") for a in argv))
        self.assertEqual(argv[-3:], ["sh", "-c", "echo hi"])
        self.assertNotIn("--privileged", argv)
        self.assertEqual(argv[argv.index("--memory-swap") + 1], argv[argv.index("--memory") + 1])  # tanpa swap: batas memori benar-benar mematikan (B7)

    def test_writable_workspace_is_rw_but_still_hardened(self):
        argv = self.argv(writable=True)
        self.assertTrue(any(a.endswith(":/workspace:rw") for a in argv))
        self.assertEqual(executor.hardening_problems(argv), [])

    def test_hardening_check_flags_loosened_argv(self):
        base = self.argv()
        for extra in (["--privileged"], ["-v", "/var/run/docker.sock:/var/run/docker.sock"], ["--net=host"], ["--cap-add", "SYS_ADMIN"], ["--pid=host"], ["--device", "/dev/x"]):
            with self.subTest(extra=extra):
                self.assertTrue(executor.hardening_problems(base[:2] + extra + base[2:]))
        self.assertTrue(executor.hardening_problems([a for a in base if a != "--read-only"]))
        no_swap_limit = list(base)
        index = no_swap_limit.index("--memory-swap")
        del no_swap_limit[index : index + 2]
        self.assertTrue(executor.hardening_problems(no_swap_limit))
        self.assertTrue(executor.hardening_problems(base + ["--network", "bridge"]))

    def test_run_uses_runner_and_returns_result(self):
        calls = []

        def runner(argv, timeout):
            calls.append((list(argv), timeout))
            return subprocess.CompletedProcess(argv, 0, stdout=b"halo\n", stderr=b"")

        result = executor.DockerExecutor(runner=runner).run("echo halo", Path("C:/kerja"), timeout=5)
        self.assertEqual((result.ok, result.stdout, result.backend), (True, "halo\n", "docker"))
        self.assertEqual(calls[0][1], 5.0)
        self.assertEqual(executor.hardening_problems(calls[0][0]), [])

    def test_timeout_kills_the_named_container(self):
        calls = []

        def runner(argv, timeout):
            calls.append(list(argv))
            if argv[1] == "run":
                raise subprocess.TimeoutExpired(argv, timeout)
            return subprocess.CompletedProcess(argv, 0, stdout=b"", stderr=b"")

        result = executor.DockerExecutor(runner=runner).run("sleep 99", Path("C:/kerja"), timeout=1)
        self.assertTrue(result.timed_out)
        name = calls[0][calls[0].index("--name") + 1]
        self.assertEqual(calls[1], ["docker", "kill", name])

    def test_daemon_down_raises_executor_error(self):
        def runner(argv, timeout):
            return subprocess.CompletedProcess(argv, 1, stdout=b"", stderr=b"failed to connect to the docker API at npipe")

        with self.assertRaises(executor.ExecutorError):
            executor.DockerExecutor(runner=runner).run("echo", Path("C:/kerja"))

    def test_availability_probe(self):
        ok = lambda argv, timeout: subprocess.CompletedProcess(argv, 0, stdout=b"27", stderr=b"")
        down = lambda argv, timeout: subprocess.CompletedProcess(argv, 1, stdout=b"", stderr=b"x")
        with mock.patch("executor.shutil.which", return_value="docker"):
            self.assertTrue(executor.docker_available(ok))
            self.assertFalse(executor.docker_available(down))
        with mock.patch("executor.shutil.which", return_value=None):
            self.assertFalse(executor.docker_available(ok))

    def test_backend_selection(self):
        self.assertIsInstance(executor.get_executor("docker"), executor.DockerExecutor)
        self.assertIsInstance(executor.get_executor("host"), executor.HostExecutor)
        with mock.patch.dict(os.environ, {"WORKS_EXEC_BACKEND": "docker"}):
            self.assertIsInstance(executor.get_executor(), executor.DockerExecutor)


if __name__ == "__main__":
    unittest.main()
