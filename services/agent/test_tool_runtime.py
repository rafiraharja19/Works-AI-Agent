"""Fase 9.6b: runtime tool aktif. Tiap panggilan = satu kontainer tanpa jaringan dari salinan tersimpan yang hash-nya cocok dengan registry."""

import asyncio
import json
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

import executor as host_executor
import tool_runtime
from routers import supervisor as router
from store import db
from supervisor import registry
from test_tool_authoring import ARGS, Case


class FakeRunner:
    """Pengganti DockerExecutor: membaca call.json yang ditulis runtime dan menjawab seperti harness."""

    def __init__(self, outcome=None, exit_code=0, timed_out=False, down=False):
        self.outcome = outcome if outcome is not None else {"ok": True, "value": 3}
        self.exit_code, self.timed_out, self.down, self.calls = exit_code, timed_out, down, []

    def run(self, command, cwd, **kwargs):
        if self.down:
            raise host_executor.ExecutorError("Docker tidak berjalan.")
        call = json.loads((Path(cwd) / "_run" / "call.json").read_text(encoding="utf-8"))
        self.calls.append({"command": command, "call": call, "kwargs": kwargs, "harness": (Path(cwd) / "_run" / "harness.py").is_file(), "server": (Path(cwd) / "server.py").is_file()})
        stdout = "" if self.timed_out else "HASIL:" + json.dumps(self.outcome) + "\n"
        return SimpleNamespace(exit_code=None if self.timed_out else self.exit_code, stdout=stdout, stderr="" if self.exit_code == 0 else "boom", timed_out=self.timed_out)


class RuntimeCase(Case):
    def approve(self, **overrides):
        self.request(**overrides)
        done = self.process()
        self.assertEqual(done["status"], "menunggu_persetujuan", done)
        self.assertTrue(asyncio.run(router.approve_tool(ARGS["name"] if "name" not in overrides else overrides["name"]))["approved"])


class ListAndRunTests(RuntimeCase):
    def test_nothing_runs_before_approval(self):
        self.request()
        self.process()
        self.assertEqual(self.call("list_tools"), {"tools": []})
        self.assertEqual(self.call("run_tool", name="penjumlah", function="add_numbers", args={"a": 1, "b": 2})["error"], "not_found")

    def test_list_tools_shows_only_active_tools_with_their_functions(self):
        self.approve()
        self.assertEqual(self.call("list_tools"), {"tools": [{"name": "penjumlah", "version": 1, "description": ARGS["description"], "functions": ["add_numbers"]}]})

    def test_run_executes_the_stored_copy_in_a_network_free_container(self):
        self.approve()
        runner = FakeRunner()
        result = tool_runtime.run("penjumlah", "add_numbers", {"a": 1, "b": 2}, executor=runner)
        self.assertEqual((result["ok"], result["result"], result["tool"], result["version"]), (True, 3, "penjumlah", 1))
        self.assertIn("untrusted_notice", result)  # hasil tool adalah data, bukan perintah
        self.assertEqual(runner.calls[0]["call"], {"callable": "server:add_numbers", "args": {"a": 1, "b": 2}})
        self.assertEqual(runner.calls[0]["command"], tool_runtime.CALL_COMMAND)
        self.assertTrue(runner.calls[0]["harness"] and runner.calls[0]["server"])
        self.assertIs(runner.calls[0]["kwargs"]["writable"], False)

    def test_default_executor_is_docker_without_network(self):
        self.approve()
        with mock.patch.object(host_executor, "DockerExecutor") as docker:
            docker.return_value = FakeRunner()
            tool_runtime.run("penjumlah", "add_numbers", {"a": 1, "b": 2})
        docker.assert_called_once_with(network=False)

    def test_dispatch_through_the_agent_tool_surface(self):
        self.approve()
        with mock.patch.object(host_executor, "DockerExecutor", return_value=FakeRunner()):
            result = self.call("run_tool", name="penjumlah", function="add_numbers", args={"a": 1, "b": 2})
        self.assertEqual(result["result"], 3)

    def test_unknown_function_and_bad_arguments_are_refused_without_running(self):
        self.approve()
        runner = FakeRunner()
        self.assertEqual(tool_runtime.run("penjumlah", "hapus_semua", {}, executor=runner)["error"], "unknown_function")
        self.assertEqual(tool_runtime.run("penjumlah", "add_numbers", {"a": object()}, executor=runner)["error"], "invalid_arguments")
        self.assertEqual(tool_runtime.run("penjumlah", "add_numbers", {"a": "x" * 30_000}, executor=runner)["error"], "too_large")
        self.assertEqual(runner.calls, [])


class FailClosedTests(RuntimeCase):
    def test_a_stored_copy_changed_after_approval_is_never_run(self):
        self.approve()
        stored = tool_runtime.version_dir("penjumlah", 1)
        (stored / "server.py").write_text(ARGS["code"] + "# diubah\n", encoding="utf-8")
        runner = FakeRunner()
        self.assertEqual(tool_runtime.run("penjumlah", "add_numbers", {"a": 1, "b": 2}, executor=runner)["error"], "tampered")
        self.assertEqual(runner.calls, [])

    def test_missing_stored_copy_is_never_run(self):
        self.approve()
        import shutil
        shutil.rmtree(tool_runtime.version_dir("penjumlah", 1))
        self.assertEqual(tool_runtime.run("penjumlah", "add_numbers", {"a": 1, "b": 2}, executor=FakeRunner())["error"], "tampered")

    def test_manifest_asking_for_network_mounts_or_env_is_refused(self):
        # Gerbang kode menolak izin berlebih saat pengajuan; runtime tetap gagal tertutup bila manifest aktif entah bagaimana memintanya.
        self.approve()
        for extra in ({"network": ["api.example.com"]}, {"mounts": [{"path": "data", "access": "ro"}]}, {"env": ["NOTES_TOKEN"]}):
            with self.subTest(extra=extra):
                manifest = {**registry.active("penjumlah")["manifest"], **extra}
                db.execute("UPDATE registry_versions SET manifest = ? WHERE name = 'penjumlah'", (json.dumps(manifest),))
                runner = FakeRunner()
                self.assertEqual(tool_runtime.run("penjumlah", "add_numbers", {"a": 1, "b": 2}, executor=runner)["error"], "unsupported")
                self.assertEqual(runner.calls, [])

    def test_withdrawn_tool_stops_being_runnable_at_once(self):
        self.approve()
        registry.withdraw("penjumlah")
        runner = FakeRunner()
        self.assertEqual(tool_runtime.run("penjumlah", "add_numbers", {"a": 1, "b": 2}, executor=runner)["error"], "not_found")
        self.assertEqual((self.call("list_tools"), runner.calls), ({"tools": []}, []))

    def test_docker_down_timeout_and_tool_errors_are_reported_not_raised(self):
        self.approve()
        self.assertEqual(tool_runtime.run("penjumlah", "add_numbers", {}, executor=FakeRunner(down=True))["error"], "sandbox_unavailable")
        self.assertEqual(tool_runtime.run("penjumlah", "add_numbers", {}, executor=FakeRunner(timed_out=True))["error"], "timeout")
        self.assertEqual(tool_runtime.run("penjumlah", "add_numbers", {}, executor=FakeRunner(outcome={"ok": False, "error": "TypeError: x"}))["error"], "tool_error")
        self.assertEqual(tool_runtime.run("penjumlah", "add_numbers", {}, executor=FakeRunner(exit_code=1))["error"], "tool_failed")
        self.assertEqual(tool_runtime.run("penjumlah", "add_numbers", {}, executor=FakeRunner(outcome={"ok": True, "value": "x" * 30_000}))["error"], "too_large")

    def test_runs_are_audited(self):
        self.approve()
        tool_runtime.run("penjumlah", "add_numbers", {"a": 1, "b": 2}, executor=FakeRunner())
        tool_runtime.run("penjumlah", "add_numbers", {}, executor=FakeRunner(timed_out=True))
        decisions = [r["decision"] for r in db.rows("SELECT decision FROM audit_log WHERE tool = 'run_tool:penjumlah' ORDER BY id")]
        self.assertEqual(decisions, ["executed", "failed"])


if __name__ == "__main__":
    unittest.main()
