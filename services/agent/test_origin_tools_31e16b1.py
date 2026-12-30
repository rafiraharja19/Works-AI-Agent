"""31e.16b1: apa yang dapat dilakukan giliran dari webhook, email, dan jadwal pada tool dan skrip skill buatan."""
from __future__ import annotations

import unittest
from unittest import mock

import executor as host_executor
import run_context
import test_skill_sandbox
import test_tool_authoring
import test_tool_runtime
import tool_runtime
import work_mode
from store import db

INBOUND = ("webhook", "email")
CHANNELS = ("desktop", "scheduler", *INBOUND)
MODES = ("manual", "auto", "full_access")


def enter(case, channel, mode):
    """Konteks satu giliran seperti yang dipasang RunManager untuk kanal dan mode itu."""
    conversation = db.insert("conversations", {"origin_channel": channel})["id"]
    db.execute("UPDATE conversations SET work_mode = ? WHERE id = ?", (mode, conversation))
    outcome = {work_mode.TURN_MODE_KEY: mode, **({run_context.TAINT_KEY: run_context.WEBHOOK_TAINT} if channel == "webhook" else {})}
    token = run_context.set_current(run_context.RunContext(channel=channel, task_id=f"{channel}-{mode}", conversation_id=conversation, outcome=outcome))
    case.addCleanup(run_context._current.reset, token)


def cards() -> int:
    return db.row("SELECT COUNT(*) AS n FROM pending_tool_calls")["n"]


class AuthoringOriginTests(test_tool_authoring.Case):
    def test_a_run_started_by_webhook_or_email_cannot_write_a_tool(self):
        for channel in INBOUND:
            for mode in MODES:
                for name in ("create_tool", "update_tool"):
                    with self.subTest(channel=channel, mode=mode, tool=name):
                        enter(self, channel, mode)
                        self.assertEqual(self.call(name, **test_tool_authoring.ARGS).get("error"), "untrusted_origin")
        self.assertEqual(db.row("SELECT COUNT(*) AS n FROM skill_requests")["n"], 0)

    def test_the_owner_and_a_schedule_still_can(self):
        for channel in ("desktop", "scheduler"):
            with self.subTest(channel=channel):
                enter(self, channel, "manual")
                result = self.call("create_tool", **{**test_tool_authoring.ARGS, "name": f"penjumlah-{channel}"})
                self.assertTrue(result.get("ok"), result)


class RunToolOriginTests(test_tool_runtime.RuntimeCase):
    """Pilihan A (menunggu keputusan pemilik): webhook/email tidak menjalankan tool yang punya jaringan atau bisa menulis."""

    def run_from(self, channel, mode):
        enter(self, channel, mode)
        self.runner = test_tool_runtime.FakeRunner()
        with mock.patch.object(tool_runtime.tool_net, "ToolNetwork"), mock.patch.object(host_executor, "DockerExecutor", return_value=self.runner):
            return self.call("run_tool", name="penjumlah", function="add_numbers", args={"a": 1, "b": 2})

    def check(self, refused_channels, **manifest):
        code = test_tool_runtime.NET_CODE if "network" in manifest else "def add_numbers(a, b):\n    return a + b\n"
        self.approve(code=code, **manifest)
        for channel in CHANNELS:
            for mode in MODES:
                with self.subTest(channel=channel, mode=mode):
                    result = self.run_from(channel, mode)
                    if channel in refused_channels:
                        self.assertEqual(result.get("error"), "untrusted_origin", result)
                        self.assertEqual(self.runner.calls, [])
                    else:
                        self.assertNotIn("error", result)
        self.assertEqual(cards(), 0)

    def test_a_tool_with_network_is_refused_from_webhook_and_email(self):
        self.check(INBOUND, network=["api.example.com"])

    def test_a_tool_that_can_write_is_refused_from_webhook_and_email(self):
        self.check(INBOUND, mounts=[{"path": "data", "access": "rw"}])

    def test_a_read_only_tool_without_network_runs_from_every_origin(self):
        self.check((), mounts=[{"path": "data", "access": "ro"}])


class RunScriptOriginTests(test_skill_sandbox.Case):
    """Pilihan A untuk skrip skill: jaringan hanya ada bila ``_reachable_hosts`` tidak kosong (salinan skill selalu hanya-baca)."""

    def check(self, hosts, refused_channels):
        import skill_sandbox
        import tools_skills

        self.install()
        sandbox = mock.MagicMock()
        sandbox.run.return_value = host_executor.ExecResult(exit_code=0, stdout="", stderr="")
        for channel in CHANNELS:
            for mode in MODES:
                with self.subTest(channel=channel, mode=mode):
                    enter(self, channel, mode)
                    sandbox.run.reset_mock()
                    with mock.patch.object(skill_sandbox, "_reachable_hosts", return_value=hosts), mock.patch.object(skill_sandbox.tool_net, "ToolNetwork"), mock.patch.object(host_executor, "DockerExecutor", return_value=sandbox):
                        result = tools_skills.dispatch_skill_tool_call("run_skill_script", {"name": "converter", "script": "scripts/convert.py"})[0]
                    if channel in refused_channels:
                        self.assertEqual(result.get("error"), "untrusted_origin", result)
                        sandbox.run.assert_not_called()
                    else:
                        self.assertNotIn("error", result)
        self.assertEqual(cards(), 0)

    def test_a_script_with_network_is_refused_from_webhook_and_email(self):
        self.check(["api.example.com"], INBOUND)

    def test_a_script_without_network_runs_from_every_origin(self):
        self.check([], ())


if __name__ == "__main__":
    unittest.main()
