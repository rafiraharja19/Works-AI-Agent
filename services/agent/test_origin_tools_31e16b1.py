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
    def test_an_approved_networked_tool_runs_without_a_card_from_every_origin(self):
        """Perilaku sekarang (belum diputuskan): tidak ada kartu; pembatasnya hanya sandbox dan daftar host yang disetujui."""
        self.approve(code=test_tool_runtime.NET_CODE, network=["api.example.com"])
        before = cards()
        for channel in CHANNELS:
            for mode in MODES:
                with self.subTest(channel=channel, mode=mode):
                    enter(self, channel, mode)
                    with mock.patch.object(tool_runtime.tool_net, "ToolNetwork"), mock.patch.object(host_executor, "DockerExecutor", return_value=test_tool_runtime.FakeRunner()):
                        result = self.call("run_tool", name="penjumlah", function="add_numbers", args={"a": 1, "b": 2})
                    self.assertEqual(result.get("result"), 3, result)
        self.assertEqual(cards(), before)


class RunScriptOriginTests(test_skill_sandbox.Case):
    def test_a_skill_script_runs_without_a_card_from_every_origin(self):
        """Perilaku sekarang (belum diputuskan)."""
        import tools_skills

        self.install()
        for channel in CHANNELS:
            for mode in MODES:
                with self.subTest(channel=channel, mode=mode):
                    enter(self, channel, mode)
                    result = tools_skills.dispatch_skill_tool_call("run_skill_script", {"name": "converter", "script": "scripts/convert.py"})[0]
                    self.assertNotIn("error", result)
        self.assertEqual(len(self.runner.calls), len(CHANNELS) * len(MODES))
        self.assertEqual(cards(), 0)


if __name__ == "__main__":
    unittest.main()
