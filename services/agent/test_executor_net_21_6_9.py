"""Fase 21.6-9 (H-03, H-05, H-08, H-12, H-15, H-16, H-17): executor menjaga ekor keluaran, timeout/kill tidak melempar, runtime tool tidak bocor galat, jaringan tool tidak yatim."""

import math
import subprocess
import unittest
from pathlib import Path
from unittest import mock

import executor
import tool_net
import tool_runtime
from test_tool_runtime import Completed, FakeRunner, RuntimeCase


class CapTests(unittest.TestCase):
    def test_the_tail_of_long_output_survives_the_cap(self):  # H-03
        data = b"a" * 5000 + b"\nHASIL:{\"ok\": true}\n"
        text, cut = executor._cap(data, 200)
        self.assertTrue(cut)
        self.assertIn("HASIL:", text)
        self.assertIn(executor.TRUNCATION_MARKER.strip(), text)
        self.assertLessEqual(len(text), 200 + len(executor.TRUNCATION_MARKER))

    def test_short_output_is_untouched(self):
        self.assertEqual(executor._cap(b"halo", 200), ("halo", False))


class TimeoutTests(unittest.TestCase):
    def test_non_finite_timeouts_fall_back_to_the_default(self):  # H-08
        for bad in (float("nan"), float("inf"), float("-inf")):
            self.assertTrue(math.isfinite(executor.clamp_timeout(bad)), bad)
        self.assertEqual(executor.clamp_timeout(float("nan")), executor.DEFAULT_TIMEOUT_SECONDS)

    def test_a_failing_docker_kill_after_a_timeout_still_reports_the_timeout(self):  # H-05
        calls = []

        def runner(argv, timeout):
            calls.append(list(argv))
            if argv[1] == "kill":
                raise subprocess.TimeoutExpired(argv, timeout)
            raise subprocess.TimeoutExpired(argv, timeout)

        result = executor.DockerExecutor(runner=runner).run("sleep 99", Path("C:/kerja"), timeout=1)
        self.assertTrue(result.timed_out)
        self.assertTrue(any(call[1] == "kill" for call in calls))


class RuntimeLeakTests(RuntimeCase):
    def test_an_unexpected_executor_error_becomes_an_internal_error(self):  # H-12
        self.approve()

        class Boom:
            def run(self, *args, **kwargs):
                raise RuntimeError("kebocoran /home/pengguna/rahasia")

        result = tool_runtime.run("penjumlah", "add_numbers", {"a": 1, "b": 2}, executor=Boom())
        self.assertEqual(result["error"], "internal")
        self.assertNotIn("rahasia", str(result))

    def test_a_result_that_is_not_an_object_is_a_tool_failure(self):
        self.approve()
        result = tool_runtime.run("penjumlah", "add_numbers", {"a": 1, "b": 2}, executor=FakeRunner(outcome=[1, 2]))
        self.assertEqual(result["error"], "tool_failed")


class ToolNetCleanupTests(unittest.TestCase):
    def test_a_create_that_fails_after_the_network_exists_still_removes_it(self):  # H-15
        calls = []

        def run(argv, timeout):
            calls.append(list(argv[1:]))
            if argv[1:3] == ["network", "create"] and "--internal" in argv:
                raise subprocess.TimeoutExpired(argv, timeout)  # perintah terlambat: jaringan mungkin sudah terbentuk
            if argv[1:3] == ["network", "ls"]:
                return Completed("works-tool-egress")
            return Completed()

        with self.assertRaises(tool_net.ToolNetError):
            with tool_net.ToolNetwork(["api.example.com"], runner=run):
                self.fail("tidak boleh masuk")
        self.assertTrue(any(call[:2] == ["network", "rm"] for call in calls))

    def test_close_never_raises_and_attempts_every_step(self):  # H-16
        calls = []

        def run(argv, timeout):
            calls.append(list(argv[1:]))
            if argv[1] == "rm":
                raise subprocess.TimeoutExpired(argv, timeout)
            return Completed()

        net = tool_net.ToolNetwork(["api.example.com"], runner=run)
        net._made_proxy = net._made_network = True
        net.close()
        net.__exit__(None, None, None)
        self.assertIn(["network", "rm", net.name], calls)

    def test_an_already_existing_egress_network_is_not_an_error(self):  # H-17
        def run(argv, timeout):
            if argv[1:3] == ["network", "ls"]:
                return Completed("")
            if argv[1:3] == ["network", "create"] and "--internal" not in argv:
                return Completed(code=1, err="Error response from daemon: network with name works-tool-egress already exists")
            if argv[1] == "logs":
                return Completed("proxy listening 3128")
            if argv[1] == "inspect":
                return Completed("172.30.0.2")
            return Completed()

        with tool_net.ToolNetwork(["api.example.com"], runner=run) as net:
            self.assertIn("HTTPS_PROXY", net.env)

    def test_orphans_from_a_crashed_process_are_reaped_but_live_ones_are_kept(self):
        calls = []

        def run(argv, timeout):
            calls.append(list(argv[1:]))
            if argv[1:3] == ["network", "ls"]:
                return Completed("works-tool-egress\nworks-tool-old1\nbridge")
            if argv[1:2] == ["ps"]:
                return Completed("works-tool-proxy-old1")
            return Completed()

        tool_net.reap_orphans(runner=run, force=True)
        self.assertIn(["rm", "-f", "works-tool-proxy-old1"], calls)
        self.assertIn(["network", "rm", "works-tool-old1"], calls)
        self.assertNotIn(["network", "rm", "works-tool-egress"], calls)
        self.assertNotIn(["network", "rm", "bridge"], calls)


if __name__ == "__main__":
    unittest.main()
