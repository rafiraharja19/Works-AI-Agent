"""31e.16b1: apa yang dapat dilakukan giliran dari webhook, email, dan jadwal pada tool dan skrip skill buatan."""
from __future__ import annotations

import dataclasses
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

    def test_an_email_or_webhook_chat_continued_on_the_desktop_cannot_write_a_tool(self):
        for channel in INBOUND:
            with self.subTest(channel=channel):
                enter(self, channel, "manual")
                run_context.set_current(dataclasses.replace(run_context.current(), channel="desktop", outcome={}))
                self.assertEqual(self.call("create_tool", **test_tool_authoring.ARGS).get("error"), "untrusted_origin")

    def test_the_owner_and_a_schedule_still_can(self):
        for channel in ("desktop", "scheduler"):
            with self.subTest(channel=channel):
                enter(self, channel, "manual")
                result = self.call("create_tool", **{**test_tool_authoring.ARGS, "name": f"penjumlah-{channel}"})
                self.assertTrue(result.get("ok"), result)


class RunToolOriginTests(test_tool_runtime.RuntimeCase):
    """Keputusan pemilik 2026-12-30: webhook/email tidak menjalankan tool yang punya jaringan atau bisa menulis."""

    def run_from(self, channel, mode):
        enter(self, channel, mode)
        self.runner = test_tool_runtime.FakeRunner()
        with mock.patch.object(tool_runtime.tool_net, "ToolNetwork"), mock.patch.object(host_executor, "DockerExecutor", return_value=self.runner):
            return self.call("run_tool", name="penjumlah", function="add_numbers", args={"a": 1, "b": 2})

    def refused_after(self, channel, make_context=None, call=None):
        """Satu tool berjaringan dari percakapan ``channel``; hasil dan bukti bahwa kontainer tidak pernah jalan."""
        self.approve(code=test_tool_runtime.NET_CODE, network=["api.example.com"])
        enter(self, channel, "auto")
        if make_context:
            run_context.set_current(make_context(run_context.current()))
        runner = test_tool_runtime.FakeRunner()
        arguments = {"name": "penjumlah", "function": "add_numbers", "args": {"a": 1, "b": 2}}
        with mock.patch.object(tool_runtime.tool_net, "ToolNetwork"), mock.patch.object(host_executor, "DockerExecutor", return_value=runner):
            result = call(arguments) if call else self.call("run_tool", **arguments)
        self.assertEqual(runner.calls, [], result)
        return result

    def test_an_email_chat_continued_on_the_desktop_is_refused(self):
        result = self.refused_after("email", lambda context: dataclasses.replace(context, channel="desktop", outcome={}))
        self.assertEqual(result.get("error"), "untrusted_origin", result)

    def test_a_webhook_chat_continued_on_the_desktop_is_refused(self):
        result = self.refused_after("webhook", lambda context: dataclasses.replace(context, channel="desktop", outcome={}))
        self.assertEqual(result.get("error"), "untrusted_origin", result)

    def test_a_subagent_of_an_email_turn_is_refused(self):
        result = self.refused_after("email", lambda context: dataclasses.replace(context, subagent=True, outcome={}))
        self.assertEqual(result.get("error"), "untrusted_origin", result)

    def test_the_refusal_is_audited_and_says_why(self):
        result = self.refused_after("email")
        self.assertIn("email or webhook", result["message"])
        self.assertIsNotNone(db.row("SELECT id FROM audit_log WHERE tool = 'run_tool' AND decision = 'blocked' AND channel = 'email'"))

    def test_use_tool_is_refused_too(self):
        from agent_context import lookup
        from chat_pipeline import helpers

        declarations = {d.name: d for d in tool_runtime.DECLARATIONS}
        with mock.patch.object(lookup, "reachable", return_value=declarations):
            result = self.refused_after("email", call=lambda arguments: helpers._make_agentic_dispatcher()("use_tool", {"name": "run_tool", "arguments": arguments})[0])
        self.assertEqual(result.get("error"), "untrusted_origin", result)

    def test_dispatch_action_does_not_reach_a_tool(self):
        from chat_pipeline import helpers

        result = self.refused_after("email", call=lambda arguments: helpers._make_agentic_dispatcher()("dispatch_action", {"name": "run_tool", "arguments": arguments})[0])
        self.assertIn("error", result)

    def test_a_tool_whose_access_is_unclear_never_runs(self):
        self.approve()
        row = tool_runtime.active_version("penjumlah")
        enter(self, "email", "auto")
        for unclear in ({"mounts": [{"path": "data"}]}, {"mounts": [{"path": "data", "access": "RO"}]}, {"mounts": {"data": "ro"}}, {"network": "api.example.com"}):
            with self.subTest(unclear=unclear):
                runner = test_tool_runtime.FakeRunner()
                with mock.patch.object(tool_runtime, "active_version", return_value={**row, "manifest": {**row["manifest"], **unclear}}):
                    result = tool_runtime.run("penjumlah", "add_numbers", {"a": 1, "b": 2}, executor=runner)
                self.assertIn("error", result)
                self.assertEqual(runner.calls, [])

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
    """Keputusan yang sama untuk skrip skill: jaringan hanya ada bila ``_reachable_hosts`` tidak kosong (salinan skill selalu hanya-baca)."""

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
