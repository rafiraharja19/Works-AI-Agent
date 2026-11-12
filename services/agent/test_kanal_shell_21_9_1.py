"""Fase 21.9-1 (R-01, R-07): shell dari WhatsApp selalu lewat kartu, dan output shell hanya terbaca dari percakapan asalnya."""

import os
import unittest
from unittest import mock

import approval_policy
import run_context
import shell_output
import smart_approval
import test_shell_output as tso
import tools_local
from store import db

ARGS = {"command": "echo halo", "cwd": "C:/kerja"}


class CardOnlyTests(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        approval_policy.clear_session()  # izin sesi disimpan di memori proses, bukan di DB
        self.addCleanup(approval_policy.clear_session)
        self.ran = []
        patcher = mock.patch.object(tools_local, "_execute_approved", lambda tool, args: self.ran.append((tool, args)) or {"ok": True})
        patcher.start()
        self.addCleanup(patcher.stop)

    def attempt(self, channel: str, tool: str = "run_shell", args=None):
        token = run_context.set_current(run_context.RunContext(channel=channel, task_id="t", conversation_id="conv1"))
        try:
            return tools_local.request_approval(tool, dict(args or ARGS), "jalankan", "p")
        finally:
            run_context._current.reset(token)

    def test_an_allow_rule_does_not_run_shell_from_whatsapp(self):
        approval_policy.add_rule("allow", "run_shell", "^echo", "uji")
        self.assertEqual(self.attempt("desktop"), {"ok": True})  # perilaku lama di desktop
        self.assertEqual(len(self.ran), 1)
        result = self.attempt("whatsapp")
        self.assertIn("__approval__", result)
        self.assertEqual(len(self.ran), 1)

    def test_a_session_grant_does_not_run_shell_from_whatsapp(self):
        approval_policy.remember_session("run_shell", ARGS, "conv1")
        self.assertIn("__approval__", self.attempt("whatsapp"))
        self.assertEqual(self.ran, [])

    def test_smart_approval_is_not_consulted_for_whatsapp_shell(self):
        approval_policy.update_settings({"smart_approval": True})
        with mock.patch.object(smart_approval, "allows", return_value=(True, "aman")) as smart:
            result = self.attempt("whatsapp")
        self.assertIn("__approval__", result)
        smart.assert_not_called()
        self.assertEqual(self.ran, [])
        with mock.patch.object(smart_approval, "allows", return_value=(True, "aman")) as smart:
            self.assertEqual(self.attempt("desktop"), {"ok": True})
        smart.assert_called_once()

    def test_hard_block_and_deny_rules_still_win_on_whatsapp(self):
        approval_policy.add_rule("deny", "run_shell", "^echo", "uji")
        result = self.attempt("whatsapp")
        self.assertEqual(result.get("error"), "denied_by_rule")
        blocked = self.attempt("whatsapp", args={"command": "rm -rf /", "cwd": "C:/kerja"})
        self.assertEqual(blocked.get("error"), "blocked_by_policy")
        self.assertEqual(self.ran, [])

    def test_only_exec_tier_tools_are_card_only(self):
        self.assertTrue(tools_local._card_only("whatsapp", "run_shell"))
        self.assertTrue(tools_local._card_only("whatsapp", "mcp_call"))
        self.assertFalse(tools_local._card_only("whatsapp", "write_file"))
        self.assertFalse(tools_local._card_only("desktop", "run_shell"))
        self.assertFalse(tools_local._card_only("telegram", "run_shell"))


class OutputOwnerTests(tso.OutputCase):
    def make_output(self) -> str:
        return self.shell("print('z'*9000)")["output_id"]

    def read_as(self, output_id: str, conversation_id, channel: str = "desktop") -> dict:
        token = run_context.set_current(run_context.RunContext(channel=channel, task_id="t2", conversation_id=conversation_id))
        try:
            return tools_local.dispatch_local_tool_call("read_shell_output", {"id": output_id})[0]
        finally:
            run_context._current.reset(token)

    def test_the_owner_conversation_can_read_it(self):
        output_id = self.make_output()
        self.assertEqual(shell_output.owner_path(output_id).read_text(encoding="utf-8"), "c1")
        found = self.read_as(output_id, "c1")
        self.assertNotIn("error", found)
        self.assertIn("z" * 100, str(found))

    def test_another_conversation_cannot_read_it_from_any_channel(self):
        output_id = self.make_output()
        for channel in ("desktop", "whatsapp"):
            with self.subTest(channel=channel):
                self.assertEqual(self.read_as(output_id, "c2", channel)["error"], "output_not_found")

    def test_an_output_without_a_conversation_is_not_readable_by_a_conversation(self):
        output_id = shell_output.save("rahasia", None)
        self.assertEqual(self.read_as(output_id, "c1")["error"], "output_not_found")

    def test_old_outputs_without_an_owner_file_are_desktop_only(self):
        output_id = shell_output.save("lama", "c1")
        shell_output.owner_path(output_id).unlink()
        self.assertNotIn("error", self.read_as(output_id, "c9", "desktop"))
        self.assertEqual(self.read_as(output_id, "c1", "whatsapp")["error"], "output_not_found")

    def test_pruning_removes_the_owner_file_too(self):
        output_id = self.make_output()
        text_path = shell_output.path_for(output_id)
        old = text_path.stat().st_mtime - (shell_output.RETENTION_DAYS + 1) * 86400
        os.utime(text_path, (old, old))
        self.make_output()
        self.assertFalse(text_path.exists())
        self.assertFalse(shell_output.owner_path(output_id).exists())

    def test_the_owner_facing_api_is_unchanged(self):
        from fastapi.testclient import TestClient

        import main

        output_id = self.make_output()
        self.assertEqual(TestClient(main.app).get(f"/api/shell-output/{output_id}").status_code, 200)


if __name__ == "__main__":
    unittest.main()
