"""Proses latar (15.1-h): run_shell background=true + process_manage, batas 4 proses dan buffer 1 MB, notifikasi, berhenti bersih."""

import os
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path
from unittest import mock

import process_manager as pm
import run_context
import tools_local as tl
from store import audit, db, jobs


def py(code: str) -> str:
    exe = sys.executable
    return f'& "{exe}" -c "{code}"' if sys.platform == "win32" else f"'{exe}' -c \"{code}\""


class BackgroundCase(unittest.TestCase):
    def setUp(self):
        pm.reset()  # proses bocor dari berkas uji lain pada shard yang sama tidak boleh ikut terlihat
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        root = Path(self.tmp.name).resolve()
        patcher = mock.patch.dict(os.environ, {"WORKS_FILES_DIR": str(root / "files")})
        patcher.start()
        self.addCleanup(patcher.stop)
        self.addCleanup(pm.reset)  # LIFO: berjalan sebelum folder sementara dihapus
        self.work = root / "kerja"
        self.work.mkdir()
        audit.add_folder(str(self.work), "readwrite")
        token = run_context.set_current(run_context.RunContext(channel="desktop", task_id="t1", conversation_id="c1"))
        self.addCleanup(run_context._current.reset, token)

    def start(self, code: str) -> dict:
        card = tl.dispatch_local_tool_call("run_shell", {"command": py(code), "cwd": str(self.work), "background": True})[0]
        self.assertIn("__approval__", card)
        return tl.run_approval(card["__approval__"], True)

    def manage(self, **args) -> dict:
        return tl.dispatch_local_tool_call("process_manage", args)[0]


class BackgroundTests(BackgroundCase):
    def test_background_shell_returns_at_once_and_wait_collects_the_result(self):  # C12-10
        started = self.start("import time;time.sleep(0.5);print(42)")
        self.assertEqual(started["status"], "running")
        pid = started["process_id"]
        self.assertEqual(self.manage(action="status", id=pid)["status"], "running")
        done = self.manage(action="wait", id=pid, timeout_seconds=20)
        self.assertEqual((done["status"], done["exit_code"]), ("exited", 0))
        self.assertIn("42", self.manage(action="output", id=pid)["output"])
        self.assertEqual([item["id"] for item in self.manage(action="list")["processes"]], [pid])

    def test_a_foreground_shell_is_unchanged(self):
        card = tl.dispatch_local_tool_call("run_shell", {"command": py("print(7)"), "cwd": str(self.work)})[0]
        result = tl.run_approval(card["__approval__"], True)
        self.assertEqual(result["stdout"].strip(), "7")
        self.assertNotIn("process_id", result)

    def test_at_most_four_run_at_once(self):  # C12-10
        for _ in range(pm.MAX_CONCURRENT):
            self.assertEqual(self.start("import time;time.sleep(60)")["status"], "running")
        self.assertEqual(self.start("print(1)")["error"], "too_many_processes")
        first = self.manage(action="list")["processes"][0]["id"]
        self.manage(action="stop", id=first)
        self.assertEqual(self.start("import time;time.sleep(60)")["status"], "running")

    def test_stop_ends_the_process_cleanly(self):  # C12-10
        pid = self.start("import time;time.sleep(60)")["process_id"]
        handle = pm.get(pid).process
        stopped = self.manage(action="stop", id=pid)
        self.assertEqual(stopped["status"], "stopped")
        self.assertIsNotNone(handle.poll())
        self.assertEqual(self.manage(action="status", id=pid)["status"], "stopped")
        self.assertEqual(self.manage(action="stop", id=pid)["status"], "stopped")  # idempoten

    def test_stop_all_stops_everything(self):  # C12-10
        handles = [pm.get(self.start("import time;time.sleep(60)")["process_id"]).process for _ in range(2)]
        pm.stop_all()
        self.assertTrue(all(handle.poll() is not None for handle in handles))

    def test_output_buffer_keeps_only_the_last_megabyte(self):  # C12-10
        pid = self.start("import sys;sys.stdout.write('x'*(2*1024*1024)+'END');sys.stdout.flush()")["process_id"]
        self.manage(action="wait", id=pid, timeout_seconds=30)
        info = pm.get(pid)
        self.assertLessEqual(len(info.buffer), pm.BUFFER_BYTES)
        self.assertGreater(info.dropped, 0)
        shown = self.manage(action="output", id=pid)
        self.assertTrue(shown["output"].endswith("END"))
        self.assertGreater(shown["dropped_bytes"], 0)

    def test_finishing_creates_a_notification(self):  # C12-10
        pid = self.start("print(1)")["process_id"]
        self.manage(action="wait", id=pid, timeout_seconds=20)
        rows = jobs.list_notifications(None, False, 10)
        self.assertTrue(any(row["event"] == "completed" and pid in row["body"] for row in rows), rows)

    def test_a_failing_process_notifies_as_failed(self):
        pid = self.start("import sys;sys.exit(3)")["process_id"]
        done = self.manage(action="wait", id=pid, timeout_seconds=20)
        self.assertEqual((done["status"], done["exit_code"]), ("exited", 3))
        self.assertTrue(any(row["event"] == "failed" for row in jobs.list_notifications(None, False, 10)))

    def test_telegram_cannot_touch_background_processes_or_shell_output(self):
        token = run_context.set_current(run_context.RunContext(channel="telegram", task_id="t2", conversation_id="c2"))
        self.addCleanup(run_context._current.reset, token)
        self.assertEqual(self.manage(action="list")["error"], "denied_by_policy")
        self.assertEqual(tl.dispatch_local_tool_call("read_shell_output", {"id": "a" * 32})[0]["error"], "denied_by_policy")

    def test_unknown_id_and_bad_action(self):
        self.assertEqual(self.manage(action="status", id="nope")["error"], "process_not_found")
        self.assertEqual(self.manage(action="explode")["error"], "invalid_arguments")

    def test_blocklist_still_applies_to_background_commands(self):  # C12-10
        result = tl.dispatch_local_tool_call("run_shell", {"command": "format C:", "cwd": str(self.work), "background": True})[0]
        self.assertEqual(result["error"], "blocked_by_policy")

    def test_docker_backend_cannot_run_in_the_background(self):
        card = tl.dispatch_local_tool_call("run_shell", {"command": py("print(1)"), "cwd": str(self.work), "background": True})[0]
        with mock.patch.dict(os.environ, {"WORKS_EXEC_BACKEND": "docker"}):
            self.assertEqual(tl.run_approval(card["__approval__"], True)["error"], "background_unsupported")

    def test_process_events_are_audited(self):  # C12-10
        pid = self.start("import time;time.sleep(60)")["process_id"]
        self.manage(action="stop", id=pid)
        decisions = [row["decision"] for row in audit.recent(10, "run_shell")]
        self.assertIn("executed", decisions)
        self.assertEqual(audit.recent(1, "process_manage")[0]["decision"], "executed")


class ArgvModeTests(unittest.TestCase):
    """15.13-d: program langsung tanpa shell, prompt lewat stdin, batas per jenis, notifikasi tanpa perintah, catatan PID."""

    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.work = Path(self.tmp.name).resolve()
        patcher = mock.patch.dict(os.environ, {"WORKS_DATA_DIR": str(self.work / "data")})
        patcher.start()
        self.addCleanup(patcher.stop)
        self.addCleanup(pm.reset)

    def run_argv(self, code: str, *extra: str, **kwargs) -> pm.ProcInfo:
        info = pm.start("ignored display", self.work, argv=[sys.executable, "-c", code, *extra], **kwargs)
        self.assertTrue(pm.wait(info, 30))
        return info

    def test_arguments_are_never_interpreted_by_a_shell(self):
        hostile = 'a & echo PWNED; $(whoami) | more "quoted" `tick`'
        info = self.run_argv("import sys;sys.stdout.write(sys.argv[1])", hostile)
        self.assertEqual(pm.output(info)["output"], hostile)
        self.assertEqual(info.exit_code, 0)

    def test_prompt_goes_through_stdin_not_arguments(self):
        prompt = "buat fungsi\nbaris kedua " + "x" * 200_000  # lebih besar dari buffer pipa
        info = self.run_argv("import sys;d=sys.stdin.read();sys.stdout.write(str(len(d)))", stdin_text=prompt)
        self.assertEqual(pm.output(info)["output"], str(len(prompt)))

    def test_without_stdin_text_the_child_sees_end_of_input(self):
        info = self.run_argv("import sys;sys.stdout.write(repr(sys.stdin.read()))")
        self.assertEqual(pm.output(info)["output"], "''")

    def test_bad_argv_is_rejected(self):
        for argv in ([], [""], ["x", 1], ["a\x00b"]):
            with self.subTest(argv=argv), self.assertRaises(ValueError):
                pm.start("x", self.work, argv=argv)  # type: ignore[arg-type]
        with self.assertRaises(ValueError):
            pm.start("x", self.work, argv=[sys.executable], kind="other")

    def test_notification_never_contains_the_command_or_the_prompt(self):
        info = self.run_argv("print(1)", "--token=sk-secretsecretsecret1234567890", stdin_text="prompt rahasia", label="coding agent", kind="shell")
        self.assertEqual(info.exit_code, 0)
        rows = jobs.list_notifications(None, False, 10)
        self.assertTrue(rows)
        joined = " ".join(f"{row['title']} {row['body']}" for row in rows)
        self.assertIn(info.id, joined)
        self.assertIn("coding agent", joined)
        for leaked in ("sk-secret", "prompt rahasia", "--token", "print(1)"):
            self.assertNotIn(leaked, joined)

    def test_agent_processes_leave_their_notification_to_the_agent_run(self):  # 15.12-d
        info = self.run_argv("print(1)", stdin_text="x", label="claude", kind="agent")
        self.assertEqual(info.exit_code, 0)
        self.assertEqual(jobs.list_notifications(None, False, 10), [])

    def test_shell_label_never_carries_a_leading_assignment_or_secret(self):
        for command in ("API_KEY=abc123 run.sh", "$env:TOKEN='abc'; tool", "& 'C:\\x\\t.exe' --a", "  "):
            with self.subTest(command=command):
                label = pm._label_for(command)
                self.assertNotIn("abc", label)
                self.assertRegex(label, r"^[\w.\-]+$")

    def test_argv_label_keeps_a_program_path_with_spaces(self):
        info = pm.start("x", self.work, argv=[sys.executable, "-c", "print(1)"])
        pm.wait(info, 30)
        self.assertEqual(info.label, os.path.basename(sys.executable)[: pm.LABEL_CHARS])

    def test_shell_notification_shows_only_the_program_name(self):
        info = pm.start(py("print(1)"), self.work)
        pm.wait(info, 30)
        body = [row["body"] for row in jobs.list_notifications(None, False, 10)][0]
        self.assertNotIn("print(1)", body)

    def test_agent_kind_allows_one_at_a_time_and_does_not_use_the_shell_slots(self):
        first = pm.start("a", self.work, argv=[sys.executable, "-c", "import time;time.sleep(60)"], kind="agent")
        with self.assertRaises(pm.TooManyProcesses):
            pm.start("b", self.work, argv=[sys.executable, "-c", "print(1)"], kind="agent")
        shell = [pm.start("x", self.work, argv=[sys.executable, "-c", "import time;time.sleep(60)"]) for _ in range(pm.MAX_CONCURRENT)]
        with self.assertRaises(pm.TooManyProcesses):
            pm.start("y", self.work, argv=[sys.executable, "-c", "print(1)"])
        pm.stop(first)
        self.assertEqual(pm.start("c", self.work, argv=[sys.executable, "-c", "print(1)"], kind="agent").kind, "agent")
        self.assertEqual(len(shell), pm.MAX_CONCURRENT)

    def test_pid_is_recorded_while_running_and_removed_afterwards(self):
        info = pm.start("a", self.work, argv=[sys.executable, "-c", "import time;time.sleep(60)"])
        self.assertIn(info.process.pid, [item["pid"] for item in pm._read_pids()])
        pm.stop(info)
        self.assertNotIn(info.process.pid, [item["pid"] for item in pm._read_pids()])

    @unittest.skipUnless(sys.platform == "win32", "pembuatan waktu proses hanya dibaca di Windows")
    def test_reap_kills_a_matching_orphan_but_not_a_recycled_pid(self):
        orphan = subprocess.Popen([sys.executable, "-c", "import time;time.sleep(60)"], creationflags=subprocess.CREATE_NO_WINDOW)
        self.addCleanup(lambda: orphan.poll() is None and orphan.kill())
        recycled = subprocess.Popen([sys.executable, "-c", "import time;time.sleep(60)"], creationflags=subprocess.CREATE_NO_WINDOW)
        self.addCleanup(lambda: recycled.poll() is None and recycled.kill())
        pm._write_pids([
            {"pid": orphan.pid, "started_at": pm._started_at(orphan.pid), "label": "orphan"},
            {"pid": recycled.pid, "started_at": pm._started_at(recycled.pid) - 3600, "label": "other"},  # PID dipakai ulang proses lain
            {"pid": 999_999, "started_at": time.time(), "label": "gone"},
        ])
        self.assertEqual(pm.reap_orphans(), 1)
        orphan.wait(10)
        self.assertIsNotNone(orphan.poll())
        self.assertIsNone(recycled.poll())
        self.assertEqual(pm._read_pids(), [])


if __name__ == "__main__":
    unittest.main()
