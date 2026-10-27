"""15.8-c execute_code: mati bawaan, selalu kartu dengan kode utuh, kontainer dikeraskan, RPC hanya baca berkas dengan nonce, batas waktu/jumlah/keluaran, tanpa rahasia di audit."""

import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

import approval_policy
import executor
import run_context
import tools_execute_code as tec
import tools_local
from store import audit, db, app_settings

SECRET = "sk-test-0123456789abcdef"


def local_launcher(workspace: Path, container: str, nonce: str):
    """Menjalankan pembungkus yang sama dengan interpreter lokal (tanpa Docker) supaya protokol RPC teruji nyata."""
    env = {**os.environ, "WORKS_RPC_NONCE": nonce}
    process = subprocess.Popen([sys.executable, "-u", str(workspace / "runner.py")], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding="utf-8", errors="replace", env=env, bufsize=1)
    return process, process.kill


class ExecCase(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        app_settings.set_outside_access(False)  # kasus lama menguji mode tertutup (Fase 16b menambah akses luar folder lewat kartu)
        self.addCleanup(db.close)
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.work = Path(self.tmp.name).resolve()
        audit.add_folder(str(self.work), "readwrite")
        (self.work / "catatan.txt").write_text("isi catatan uji", encoding="utf-8")
        (self.work / ".env").write_text(f"API_KEY={SECRET}", encoding="utf-8")

    def run_code(self, code: str, **kwargs):
        return tec.run_code(code, launch=local_launcher, **kwargs)

    def audit_text(self) -> str:
        return json.dumps(db.rows("SELECT * FROM audit_log"), default=str)


class SettingsAndCardTests(ExecCase):
    def test_off_by_default_and_not_offered(self):
        self.assertFalse(tec.enabled())
        self.assertFalse(tec.available())
        result, _ = tec.dispatch_execute_code_tool_call("execute_code", {"code": "print(1)"})
        self.assertEqual(result["error"], "disabled")

    def test_enabled_but_docker_down_is_a_clear_error(self):
        tec.set_enabled(True)
        with mock.patch.object(tec, "docker_ready", return_value=False):
            result, _ = tec.dispatch_execute_code_tool_call("execute_code", {"code": "print(1)"})
            self.assertEqual(result["error"], "docker_unavailable")
            self.assertFalse(tec.available())

    def test_every_run_asks_with_the_full_code_and_nothing_runs_before_approval(self):
        tec.set_enabled(True)
        code = "for i in range(3):\n    print(i)\n# komentar penutup"
        with mock.patch.object(tec, "docker_ready", return_value=True), mock.patch.object(tec, "run_code") as run:
            result, _ = tec.dispatch_execute_code_tool_call("execute_code", {"code": code})
        card = result["__approval__"]
        self.assertEqual(card["tool"], "execute_code")
        self.assertIn("# komentar penutup", card["preview"])
        self.assertIn("no network", card["preview"])
        run.assert_not_called()

    def test_never_session_or_rule_approved(self):
        self.assertIn("execute_code", approval_policy.NO_SESSION_TOOLS)
        self.assertIn("execute_code", approval_policy.HIDE_SESSION_OPTION)
        self.assertIn("execute_code", approval_policy.APPROVAL_TOOLS)
        self.assertNotIn("execute_code", getattr(approval_policy, "RULE_TOOLS", ()))

    def test_invalid_input_subagents_and_extra_arguments(self):
        tec.set_enabled(True)
        for args in ({}, {"code": ""}, {"code": "   "}, {"code": "x" * (tec.MAX_CODE_CHARS + 1)}, {"code": "a" + chr(0)}, {"code": "print(1)", "timeout": 999}, {"code": 5}):
            with self.subTest(args=str(args)[:40]):
                result, _ = tec.dispatch_execute_code_tool_call("execute_code", args)
                self.assertIn("error", result)
        with mock.patch.object(run_context, "current", return_value=SimpleNamespace(subagent=True)):
            self.assertEqual(tec.dispatch_execute_code_tool_call("execute_code", {"code": "print(1)"})[0]["error"], "not_available")

    def test_apply_rechecks_everything_and_never_logs_the_code(self):
        self.assertEqual(tec.apply({"code": "print(1)"})["error"], "disabled")
        tec.set_enabled(True)
        with mock.patch.object(tec, "docker_ready", return_value=False):
            self.assertEqual(tec.apply({"code": "print(1)"})["error"], "docker_unavailable")
        with mock.patch.object(tec, "docker_ready", return_value=True), mock.patch.object(tec, "run_code", return_value={"exit_code": 0, "stdout": "ok"}):
            result = tec.apply({"code": "print('RAHASIA-DALAM-KODE')"})
        self.assertEqual(result["stdout"], "ok")
        self.assertNotIn("RAHASIA-DALAM-KODE", self.audit_text())


class ContainerTests(ExecCase):
    def test_docker_argv_is_hardened_and_exposes_no_user_files_or_values(self):
        argv = tec._argv(Path(self.tmp.name), "works-code-abc", "C:/tmp/envfile")
        self.assertEqual(executor.hardening_problems(argv), [])
        joined = " ".join(argv)
        for needle in ("--network none", "--read-only", "--cap-drop ALL", "no-new-privileges", "--memory 512m", "--memory-swap 512m", "--user 1000:1000", "--env-file C:/tmp/envfile"):
            self.assertIn(needle, joined)
        self.assertIn("-i", argv)
        self.assertEqual([argv[i + 1] for i, part in enumerate(argv) if part == "-v"], [f"{self.tmp.name}:/workspace:ro"])  # hanya pembungkus, read-only
        self.assertNotIn(self.work.as_posix(), joined.replace("\\", "/").replace(self.tmp.name.replace("\\", "/"), ""))
        self.assertEqual(argv[-1], "python -u /workspace/runner.py")
        self.assertIn(tec.IMAGE, argv)


class RunTests(ExecCase):
    def test_prints_are_returned_and_marked_for_the_caller(self):
        result = self.run_code("print('halo'); print(sum(range(10)))")
        self.assertEqual((result["exit_code"], result["timed_out"], result["rpc_calls"]), (0, False, 0))
        self.assertEqual(result["stdout"].split(), ["halo", "45"])

    def test_errors_give_a_nonzero_exit_and_a_stderr_tail(self):
        result = self.run_code("raise ValueError('rusak')")
        self.assertNotEqual(result["exit_code"], 0)
        self.assertIn("ValueError", result["stderr"])

    def test_works_call_reads_allowed_files_only(self):
        code = (
            "import json\n"
            f"print(json.dumps(works.call('list_dir', {{'path': r'{self.work}'}}))[:300])\n"
            f"print(works.call('read_file', {{'path': r'{self.work / 'catatan.txt'}'}})['content'][:40])\n"
        )
        result = self.run_code(code)
        self.assertEqual(result["exit_code"], 0, result["stderr"])
        self.assertIn("catatan.txt", result["stdout"])
        self.assertIn("isi catatan uji", result["stdout"])
        self.assertEqual(result["rpc_calls"], 2)

    def test_files_outside_allowed_folders_are_refused_and_secret_values_never_reach_the_output(self):
        outside = Path(tempfile.mkdtemp())
        self.addCleanup(lambda: __import__("shutil").rmtree(outside, ignore_errors=True))
        (outside / "luar.txt").write_text("di luar", encoding="utf-8")
        code = (
            "try:\n"
            "    works.call('read_file', {'path': r'%s'})\n"
            "    print('TERBACA')\n"
            "except RuntimeError as exc:\n"
            "    print('DITOLAK', str(exc).split(':')[0])\n"
            "print(works.call('read_file', {'path': r'%s'})['content'])\n"  # sama seperti tool langsung: folder yang diizinkan; nilai rahasia tersamar di keluaran
        ) % (outside / "luar.txt", self.work / ".env")
        result = self.run_code(code)
        self.assertIn("DITOLAK permission_denied", result["stdout"])
        self.assertNotIn("TERBACA", result["stdout"])
        self.assertNotIn(SECRET, result["stdout"] + result["stderr"])

    def test_other_tools_cannot_be_called_from_code(self):
        code = (
            "for name in ('run_shell', 'write_file', 'web_extract', 'mcp_call', 'send_message', 'execute_code'):\n"
            "    try:\n"
            "        works.call(name, {})\n"
            "        print('JALAN', name)\n"
            "    except RuntimeError as exc:\n"
            "        print('TOLAK', name, str(exc).split(':')[0])\n"
        )
        result = self.run_code(code)
        self.assertNotIn("JALAN", result["stdout"])
        self.assertEqual(result["stdout"].count("not_allowed"), 6)
        self.assertEqual(list(self.work.iterdir()).count(self.work / "hasil.txt"), 0)

    def test_a_forged_nonce_is_rejected(self):
        code = "import sys, json\nsys.__stdout__.write(chr(1) + 'WORKS-RPC ' + json.dumps({'nonce': 'palsu', 'name': 'list_dir', 'args': {}}) + chr(10)); sys.__stdout__.flush()\nprint(sys.__stdin__.readline().strip())\n"
        result = self.run_code(code)
        self.assertIn("bad_nonce", result["stdout"])

    def test_the_number_of_calls_is_capped(self):
        code = (
            f"n = 0\n"
            f"try:\n"
            f"    for _ in range({tec.MAX_RPC_CALLS + 5}):\n"
            f"        works.call('list_dir', {{'path': r'{self.work}'}})\n"
            f"        n += 1\n"
            f"except RuntimeError as exc:\n"
            f"    print('BATAS', n, str(exc).split(':')[0])\n"
        )
        result = self.run_code(code)
        self.assertIn(f"BATAS {tec.MAX_RPC_CALLS} too_many_calls", result["stdout"])

    def test_an_endless_loop_is_killed_at_the_time_limit(self):
        result = self.run_code("while True:\n    pass\n", timeout=1.5)
        self.assertTrue(result["timed_out"])
        self.assertIsNone(result["exit_code"])
        self.assertLess(result["seconds"], 15)

    def test_large_output_is_truncated_and_secrets_in_it_are_redacted(self):
        result = self.run_code(f"print('x' * 50000)\nprint('{SECRET}')\n")
        self.assertTrue(result["truncated"])
        self.assertLessEqual(len(result["stdout"]), tec.MAX_OUTPUT_CHARS)
        small = self.run_code(f"print('{SECRET}')")
        self.assertNotIn(SECRET, small["stdout"])

    def test_a_flood_of_output_cannot_exhaust_host_memory(self):
        result = self.run_code("import sys\nfor _ in range(40):\n    sys.stdout.write('x' * 50000 + chr(10))\n")
        self.assertTrue(result["truncated"])
        self.assertLessEqual(len(result["stdout"]), tec.MAX_OUTPUT_CHARS)
        self.assertEqual(result["exit_code"], 0)

    def test_rpc_calls_are_audited_by_name_without_contents(self):
        self.run_code(f"works.call('read_file', {{'path': r'{self.work / 'catatan.txt'}'}})")
        dump = self.audit_text()
        self.assertIn("works.call read_file", dump)
        self.assertNotIn("isi catatan uji", dump)

    def test_the_wrapper_is_removed_afterwards(self):
        before = {path for path in Path(tempfile.gettempdir()).glob("works-code-*")}
        self.run_code("print(1)")
        after = {path for path in Path(tempfile.gettempdir()).glob("works-code-*")}
        self.assertEqual(after - before, set())


if __name__ == "__main__":
    unittest.main()
