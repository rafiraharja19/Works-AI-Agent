"""Fase 9.6b: runtime tool aktif. Tiap panggilan = satu kontainer tanpa jaringan dari salinan tersimpan yang hash-nya cocok dengan registry."""

import asyncio
import base64
import json
import unittest
import urllib.parse
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

import executor as host_executor
import tool_net
import tool_runtime
from fastapi import HTTPException
from routers import supervisor as router
from store import db
from supervisor import registry
from test_tool_authoring import ARGS, Case


class FakeRunner:
    """Pengganti DockerExecutor: membaca call.json yang ditulis runtime dan menjawab seperti harness."""

    def __init__(self, outcome=None, exit_code=0, timed_out=False, down=False, stderr="boom"):
        self.stderr = stderr
        self.outcome = outcome if outcome is not None else {"ok": True, "value": 3}
        self.exit_code, self.timed_out, self.down, self.calls = exit_code, timed_out, down, []

    def run(self, command, cwd, **kwargs):
        if self.down:
            raise host_executor.ExecutorError("Docker tidak berjalan.")
        call = json.loads((Path(cwd) / "_run" / "call.json").read_text(encoding="utf-8"))
        self.calls.append({"command": command, "call": call, "kwargs": kwargs, "harness": (Path(cwd) / "_run" / "harness.py").is_file(), "server": (Path(cwd) / "server.py").is_file()})
        stdout = "" if self.timed_out else "HASIL:" + json.dumps(self.outcome) + "\n"
        return SimpleNamespace(exit_code=None if self.timed_out else self.exit_code, stdout=stdout, stderr="" if self.exit_code == 0 else self.stderr, timed_out=self.timed_out)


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
        self.assertEqual(self.call("list_tools")["tools"], [])
        self.assertEqual(self.call("run_tool", name="penjumlah", function="add_numbers", args={"a": 1, "b": 2})["error"], "not_found")

    def test_list_tools_shows_only_active_tools_with_their_functions(self):
        self.approve()
        self.assertEqual(self.call("list_tools")["tools"], [{"name": "penjumlah", "version": 1, "description": ARGS["description"], "functions": ["add_numbers"]}])  # H-10: daftar juga bertanda tidak tepercaya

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
        docker.assert_called_once_with(network=False, network_name=None, env=None, mounts=None)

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

    def test_malformed_mounts_or_env_in_the_active_manifest_are_refused(self):
        self.approve()
        for extra in ({"mounts": [{"path": "../etc", "access": "rw"}]}, {"mounts": [{"path": "/etc", "access": "ro"}]}, {"mounts": [{"path": "data", "access": "x"}]}, {"env": [5]}):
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
        self.assertEqual((self.call("list_tools")["tools"], runner.calls), ([], []))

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


class FakeNet:
    def __init__(self, hosts, fail=None):
        self.hosts, self.fail, self.name, self.env, self.closed = hosts, fail, "works-tool-abc", {"HTTPS_PROXY": "http://10.0.0.2:3128"}, False

    def __enter__(self):
        if self.fail:
            raise self.fail
        return self

    def __exit__(self, *exc):
        self.closed = True


NET_CODE = "import urllib.request\n\n\ndef add_numbers(a, b):\n    return a + b\n\n\ndef fetch():\n    return urllib.request.urlopen('https://api.example.com/x').read().decode()\n"


class NetworkTests(RuntimeCase):
    def approve_net(self):
        self.approve(code=NET_CODE, network=["api.example.com"])

    def test_tool_with_domains_runs_on_the_proxy_network_and_it_is_torn_down(self):
        self.approve_net()
        made = []
        with mock.patch.object(host_executor, "DockerExecutor") as docker:
            docker.return_value = FakeRunner()
            result = tool_runtime.run("penjumlah", "add_numbers", {"a": 1, "b": 2}, network_factory=lambda hosts: made.append(FakeNet(hosts)) or made[-1])
        self.assertEqual(result["result"], 3)
        self.assertEqual(made[0].hosts, ["api.example.com"])
        docker.assert_called_once_with(network=False, network_name="works-tool-abc", env={"HTTPS_PROXY": "http://10.0.0.2:3128"}, mounts=None)
        self.assertTrue(made[0].closed)

    def test_tool_without_domains_never_touches_the_network_setup(self):
        self.approve()
        result = tool_runtime.run("penjumlah", "add_numbers", {"a": 1, "b": 2}, executor=FakeRunner(), network_factory=lambda hosts: self.fail("jaringan tidak boleh dibuat"))
        self.assertTrue(result["ok"])

    def test_proxy_failure_is_reported_and_nothing_runs(self):
        self.approve_net()
        runner = FakeRunner()
        result = tool_runtime.run("penjumlah", "add_numbers", {}, executor=runner, network_factory=lambda hosts: FakeNet(hosts, fail=tool_net.ToolNetError("proxy mati")))
        self.assertEqual(result["error"], "sandbox_unavailable")
        self.assertEqual(runner.calls, [])


class MountEnvTests(RuntimeCase):
    def setUp(self):
        super().setUp()
        import secret_store
        self.secrets = secret_store
        self.secrets.set_backend(secret_store.MemoryBackend())
        self.addCleanup(lambda: self.secrets.set_backend(secret_store.MemoryBackend()))

    def approve_with(self, **extra):
        code = "def add_numbers(a, b):" + chr(10) + "    return a + b" + chr(10)
        self.approve(code=code, **extra)

    def test_mounts_become_per_tool_folders_under_mnt(self):
        self.approve_with(mounts=[{"path": "data", "access": "rw"}, {"path": "ref/notes", "access": "ro"}])
        with mock.patch.object(host_executor, "DockerExecutor") as docker:
            docker.return_value = FakeRunner()
            tool_runtime.run("penjumlah", "add_numbers", {"a": 1, "b": 2})
        mounts = docker.call_args.kwargs["mounts"]
        self.assertEqual([(m[1], m[2]) for m in mounts], [("/mnt/data", "rw"), ("/mnt/ref/notes", "ro")])
        base = (tool_runtime.data_root() / "penjumlah").resolve()
        self.assertTrue(all(Path(m[0]).is_dir() and Path(m[0]).resolve().is_relative_to(base) for m in mounts))

    def test_env_values_come_only_from_the_secret_store_and_missing_ones_block_the_run(self):
        self.approve_with(env=["NOTES_TOKEN"])
        runner = FakeRunner()
        missing = tool_runtime.run("penjumlah", "add_numbers", {"a": 1, "b": 2}, executor=runner)
        self.assertEqual(missing["error"], "missing_env")
        self.assertIn("NOTES_TOKEN", missing["message"])
        self.assertEqual(runner.calls, [])
        with mock.patch.dict("os.environ", {"NOTES_TOKEN": "dari-host"}):  # variabel host TIDAK boleh dipakai
            self.assertEqual(tool_runtime.run("penjumlah", "add_numbers", {}, executor=runner)["error"], "missing_env")
        self.secrets.put(tool_runtime.env_secret_name("penjumlah", "NOTES_TOKEN"), "rahasia-uji")
        with mock.patch.object(host_executor, "DockerExecutor") as docker:
            docker.return_value = FakeRunner()
            tool_runtime.run("penjumlah", "add_numbers", {"a": 1, "b": 2})
        self.assertEqual(docker.call_args.kwargs["env"], {"NOTES_TOKEN": "rahasia-uji"})

    def test_secret_values_never_come_back_in_result_errors_or_audit(self):
        secret = "kunci rahasia/uji+123"
        forms = [secret, base64.b64encode(secret.encode()).decode(), urllib.parse.quote(secret, safe="")]
        self.approve_with(env=["NOTES_TOKEN"])
        self.secrets.put(tool_runtime.env_secret_name("penjumlah", "NOTES_TOKEN"), secret)
        value = {secret: [forms, {"url": "https://x.test/?k=" + forms[2]}], "n": 3, "b": True, "kosong": None}
        cases = {
            "result": FakeRunner(outcome={"ok": True, "value": value}),
            "tool_error": FakeRunner(outcome={"ok": False, "error": "x" * 280 + secret}),  # potongan 300 tidak boleh menyisakan awalan kunci
            "tool_failed": FakeRunner(exit_code=1, stderr="x" * 285 + " " + secret),
        }
        for label, runner in cases.items():
            with self.subTest(label):
                text = json.dumps(tool_runtime.run("penjumlah", "add_numbers", {}, executor=runner), ensure_ascii=False)
                self.assertIn("[REDA", text)
                for form in [*forms, "kunci"]:
                    self.assertNotIn(form, text)
        self.assertNotIn("kunci", json.dumps(db.rows("SELECT * FROM audit_log"), default=str))
        kept = tool_runtime.run("penjumlah", "add_numbers", {}, executor=cases["result"])["result"]
        self.assertEqual((kept["n"], kept["b"], kept["kosong"]), (3, True, None))

    def test_a_secret_returned_as_a_number_is_masked(self):
        self.approve_with(env=["NOTES_TOKEN"])
        self.secrets.put(tool_runtime.env_secret_name("penjumlah", "NOTES_TOKEN"), "90817263")
        result = tool_runtime.run("penjumlah", "add_numbers", {}, executor=FakeRunner(outcome={"ok": True, "value": [90817263, 7]}))
        self.assertEqual(result["result"], ["[REDACTED]", 7])

    def test_env_endpoints_only_accept_declared_variables_and_never_return_values(self):
        self.approve_with(env=["NOTES_TOKEN"])
        body = router.ToolEnvBody(value="rahasia-uji")
        with self.assertRaises(HTTPException) as caught:
            asyncio.run(router.set_tool_env("penjumlah", "LAIN", body))
        self.assertEqual(caught.exception.status_code, 404)
        reply = asyncio.run(router.set_tool_env("penjumlah", "NOTES_TOKEN", body))
        self.assertNotIn("rahasia-uji", json.dumps(reply))
        listing = asyncio.run(router.list_tools())
        self.assertNotIn("rahasia-uji", json.dumps(listing))
        self.assertEqual(tool_runtime.env_status("penjumlah", registry.active("penjumlah")["manifest"]), {"NOTES_TOKEN": True})
        asyncio.run(router.clear_tool_env("penjumlah", "NOTES_TOKEN"))
        self.assertEqual(tool_runtime.env_status("penjumlah", registry.active("penjumlah")["manifest"]), {"NOTES_TOKEN": False})

    def test_mounts_and_env_combine_with_the_proxy_environment(self):
        self.approve(code=NET_CODE, network=["api.example.com"], env=["NOTES_TOKEN"])
        self.secrets.put(tool_runtime.env_secret_name("penjumlah", "NOTES_TOKEN"), "rahasia-uji")
        with mock.patch.object(host_executor, "DockerExecutor") as docker:
            docker.return_value = FakeRunner()
            tool_runtime.run("penjumlah", "add_numbers", {"a": 1, "b": 2}, network_factory=lambda hosts: FakeNet(hosts))
        self.assertEqual(docker.call_args.kwargs["env"], {"HTTPS_PROXY": "http://10.0.0.2:3128", "NOTES_TOKEN": "rahasia-uji"})


class Completed:
    def __init__(self, out="", code=0, err=""):
        self.stdout, self.returncode, self.stderr = out.encode(), code, err.encode()


class ToolNetTests(unittest.TestCase):
    def docker(self, fail_on=None, existing=()):
        calls = []

        def run(argv, timeout):
            calls.append(list(argv[1:]))
            if fail_on and argv[1:3] == fail_on:
                return Completed(code=1, err="gagal")
            if argv[1:3] == ["network", "ls"]:
                return Completed(chr(10).join(existing))
            if argv[1] == "logs":
                return Completed("proxy listening 3128 ['api.example.com']")
            if argv[1] == "inspect":
                return Completed("172.30.0.2")
            return Completed()

        return run, calls

    def test_hosts_must_be_real_public_domains(self):
        self.assertEqual(tool_net.valid_hosts(["API.Example.com", "api.example.com"]), ["api.example.com"])
        for bad in (["1.2.3.4"], ["localhost"], ["db.internal"], ["x.local"], ["a b.com"], [], "api.example.com", [5]):
            with self.assertRaises(tool_net.ToolNetError, msg=str(bad)):
                tool_net.valid_hosts(bad)

    def test_builds_internal_network_and_proxy_then_removes_both(self):
        run, calls = self.docker()
        with tool_net.ToolNetwork(["api.example.com"], runner=run) as net:
            self.assertTrue(net.name.startswith("works-tool-"))
            self.assertEqual(net.env["HTTPS_PROXY"], "http://172.30.0.2:3128")
            create = next(c for c in calls if c[:2] == ["network", "create"] and "--internal" in c)
            self.assertEqual(create[-1], net.name)
            start = next(c for c in calls if c[0] == "run")
            self.assertIn("ALLOW_HOSTS=api.example.com", start)
            self.assertTrue({"--read-only", "--cap-drop", "no-new-privileges"} <= set(start))
            self.assertNotIn("--privileged", start)
        self.assertIn(["rm", "-f", next(c for c in calls if c[0] == "run")[next(c for c in calls if c[0] == "run").index("--name") + 1]], calls)
        self.assertIn(["network", "rm", net.name], calls)

    def test_cleans_up_when_setup_fails_midway(self):
        run, calls = self.docker(fail_on=["network", "connect"])
        with self.assertRaises(tool_net.ToolNetError):
            with tool_net.ToolNetwork(["api.example.com"], runner=run):
                self.fail("tidak boleh masuk")
        self.assertTrue(any(c[:2] == ["rm", "-f"] for c in calls))
        self.assertTrue(any(c[:2] == ["network", "rm"] for c in calls))

    def test_executor_accepts_only_tool_networks(self):
        argv = host_executor.build_docker_argv("true", __import__("pathlib").Path("/w"), container="c", network_name="works-tool-abc", env_file="/tmp/e.env")
        self.assertEqual(host_executor.hardening_problems(argv), [])
        self.assertEqual(argv[argv.index("--env-file") + 1], "/tmp/e.env")
        argv[argv.index("--network") + 1] = "bridge"
        self.assertTrue(host_executor.hardening_problems(argv))


class EnvFileTests(unittest.TestCase):
    """12.3: nilai env tool (bisa rahasia) tidak boleh ada di argv `docker run`."""

    def run_with(self, env, runner):
        ex = host_executor.DockerExecutor(runner=runner, env=env)
        return ex.run("true", __import__("pathlib").Path("/w"), timeout=5)

    def test_secret_values_never_appear_in_argv_and_the_file_is_removed_afterwards(self):
        import os as _os

        seen = {}

        def runner(argv, timeout):
            self.assertNotIn("rahasia-123", " ".join(argv))
            self.assertNotIn("-e", argv)
            path = argv[argv.index("--env-file") + 1]
            seen["path"] = path
            seen["text"] = open(path, encoding="utf-8").read()
            seen["mode"] = _os.stat(path).st_mode & 0o777
            return __import__("subprocess").CompletedProcess(argv, 0, b"", b"")

        self.run_with({"API_TOKEN": "rahasia-123", "HTTPS_PROXY": "http://10.0.0.2:3128"}, runner)
        self.assertIn("API_TOKEN=rahasia-123", seen["text"])
        self.assertFalse(_os.path.exists(seen["path"]))
        if _os.name != "nt":
            self.assertEqual(seen["mode"], 0o600)

    def test_file_is_removed_even_when_the_run_fails(self):
        import os as _os

        paths = []

        def runner(argv, timeout):
            paths.append(argv[argv.index("--env-file") + 1])
            raise RuntimeError("boom")

        with self.assertRaises(RuntimeError):
            self.run_with({"A": "b"}, runner)
        self.assertFalse(_os.path.exists(paths[0]))

    def test_multiline_values_and_bad_names_are_rejected_before_anything_runs(self):
        for env in ({"A": "x" + chr(10) + "y"}, {"A": "x" + chr(13) + "y"}, {"1BAD": "x"}, {"A B": "x"}):
            with self.subTest(env), self.assertRaises(host_executor.ExecutorError):
                self.run_with(env, lambda argv, timeout: self.fail("tidak boleh jalan"))

    def test_hardening_rejects_inline_env_values(self):
        argv = host_executor.build_docker_argv("true", __import__("pathlib").Path("/w"), container="c")
        argv[argv.index("--user"):argv.index("--user")] = ["-e", "SECRET=x"]
        self.assertTrue(any("env-file" in p for p in host_executor.hardening_problems(argv)))


if __name__ == "__main__":
    unittest.main()
