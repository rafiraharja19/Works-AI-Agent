"""Fase 18.4: penegakan mode Auto (berjalan sendiri hanya bila semua syarat terpenuhi)."""

import tempfile
import unittest
from pathlib import Path
from unittest import mock

import approval_policy
import auto_mode
import permissions
import run_context
import smart_approval
import tools_local as tl
import work_mode
from store import audit, checkpoints, db


class AutoCase(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name).resolve()
        self.work = self.root / "kerja"
        self.work.mkdir()
        self.outside = self.root / "luar"
        self.outside.mkdir()
        audit.add_folder(str(self.work), "readwrite")
        self.conversation = db.insert("conversations", {})["id"]
        work_mode.set_mode(self.conversation, "auto")
        self.enter()
        self.risk = "low"
        for patcher in (
            mock.patch.object(smart_approval, "_light_model", return_value="light-uji"),
            mock.patch.object(smart_approval, "_generate", side_effect=lambda model, prompt: '{"risk": "%s"}' % self.risk),
        ):
            patcher.start()
            self.addCleanup(patcher.stop)

    def enter(self, channel="desktop"):
        token = run_context.set_current(run_context.RunContext(conversation_id=self.conversation, task_id="t1", channel=channel))
        self.addCleanup(run_context._current.reset, token)

    def call(self, name, args):
        return tl.dispatch_local_tool_call(name, args)[0]

    def auto_rows(self):
        return [row for row in audit.recent(80) if "mode_auto" in (row["detail"] or "")]


class AutoRunsTests(AutoCase):
    def test_safe_file_write_inside_the_allowed_folder_runs_without_a_card_and_is_audited(self):
        target = self.work / "a.txt"
        result = self.call("write_file", {"path": str(target), "content": "isi"})
        self.assertTrue(result.get("ok"), result)
        self.assertEqual(target.read_text(encoding="utf-8"), "isi")
        row = self.auto_rows()[0]
        self.assertEqual((row["decision"], row["actor"]), ("approved", "system"))
        self.assertEqual(result.get("auto_source"), "mode_auto")  # 18.8: hasil ditandai supaya chat menampilkan baris "Ran automatically"

    def test_edit_and_move_files_run_automatically_when_low_risk(self):
        (self.work / "b.txt").write_text("satu dua", encoding="utf-8")
        self.assertTrue(self.call("edit", {"path": str(self.work / "b.txt"), "old_text": "satu", "new_text": "tiga"}).get("ok"))
        moved = self.call("move_files", {"moves": [{"from": str(self.work / "b.txt"), "to": str(self.work / "Arsip" / "b.txt")}]})
        self.assertTrue(moved.get("ok"), moved)
        self.assertTrue((self.work / "Arsip" / "b.txt").exists())

    def test_safe_shell_command_runs_automatically(self):
        result = self.call("run_shell", {"command": "echo halo", "cwd": str(self.work)})
        self.assertNotIn("__approval__", result)
        self.assertTrue(self.auto_rows())

    def test_two_hundred_safe_actions_in_a_row_are_not_capped_and_later_risk_still_asks(self):
        for index in range(200):
            self.assertTrue(self.call("write_file", {"path": str(self.work / f"f{index}.txt"), "content": "x"}).get("ok"))
        self.assertEqual(len(list(self.work.glob("f*.txt"))), 200)
        self.assertIn("__approval__", self.call("run_shell", {"command": "rm f1.txt", "cwd": str(self.work)}))


class AutoStillAsksTests(AutoCase):
    def assertCard(self, result):
        self.assertIn("__approval__", result, result)
        self.assertFalse(self.auto_rows())

    def test_manual_mode_asks_as_before(self):
        work_mode.set_mode(self.conversation, "manual")
        self.assertCard(self.call("write_file", {"path": str(self.work / "m.txt"), "content": "x"}))

    def test_medium_or_high_risk_failed_classifier_and_missing_light_model_ask(self):
        for risk in ("medium", "high"):
            self.risk = risk
            self.assertCard(self.call("write_file", {"path": str(self.work / f"{risk}.txt"), "content": "x"}))
        self.risk = "low"
        with mock.patch.object(smart_approval, "_generate", side_effect=RuntimeError("model mati")):
            self.assertCard(self.call("write_file", {"path": str(self.work / "galat.txt"), "content": "x"}))
        with mock.patch.object(smart_approval, "_light_model", return_value=None):
            self.assertCard(self.call("write_file", {"path": str(self.work / "tanpa.txt"), "content": "x"}))

    def test_risky_and_network_shell_commands_ask(self):
        for command in ("rm -rf build", "curl https://contoh.id", "git push origin x", "pip install paket", "Invoke-WebRequest https://x", "del a.txt", "powershell -c x"):
            with self.subTest(command=command):
                self.assertCard(self.call("run_shell", {"command": command, "cwd": str(self.work)}))

    def test_secrets_always_ask(self):
        from store import app_settings  # noqa: F401 - jaga impor lazy store

        with mock.patch.object(tl, "_check_secret_refs", return_value=["secret:uji_tok"]), mock.patch.object(tl, "_secret_values", return_value={"UJI_TOK": "nilai-uji-1234"}):
            result = self.call("run_shell", {"command": "echo hi", "cwd": str(self.work), "secrets": ["secret:uji_tok"]})
        self.assertCard(result)

    def test_paths_outside_the_allowed_folders_ask_even_when_granted(self):
        target = self.outside / "x.txt"
        card = self.call("write_file", {"path": str(target), "content": "x"})["__approval__"]
        self.assertEqual(card["tool"], "outside_access")
        permissions.grant_session(self.conversation, str(self.outside))  # izin sesi 16b tidak membuat penulisan otomatis
        self.assertFalse(permissions.inside_allowed(str(target), "readwrite"))
        self.assertFalse(auto_mode.allows("write_file", {"path": str(target), "content": "x"}, conversation_id=self.conversation)[0])

    def test_read_only_folder_and_protected_paths_ask_or_refuse(self):
        read_only = self.root / "baca"
        read_only.mkdir()
        audit.add_folder(str(read_only), "read")
        self.assertFalse(auto_mode.allows("write_file", {"path": str(read_only / "x.txt")}, conversation_id=self.conversation)[0])

    def test_tools_that_never_run_automatically(self):
        for name in ("mcp_call", "send_message", "vault_fill", "schedule_manage", "coding_agent", "execute_code", "tool_gate", "outside_access", "propose_plan"):
            with self.subTest(tool=name):
                self.assertEqual(auto_mode.allows(name, {"x": 1}, conversation_id=self.conversation), (False, "tool never runs automatically"))

    def test_web_remote_and_webhook_never_run_automatically(self):
        for channel in ("web-remote", "webhook"):
            with self.subTest(channel=channel):
                self.assertFalse(auto_mode.allows("write_file", {"path": str(self.work / "r.txt")}, conversation_id=self.conversation, channel=channel)[0])

    def test_telegram_runs_safe_actions_but_the_same_limits_apply(self):  # Fase 18.9
        self.assertTrue(auto_mode.allows("write_file", {"path": str(self.work / "t.txt")}, conversation_id=self.conversation, channel="telegram")[0])
        outside = self.root / "luar" / "t.txt"
        self.assertFalse(auto_mode.allows("write_file", {"path": str(outside)}, conversation_id=self.conversation, channel="telegram")[0])
        self.assertFalse(auto_mode.allows("run_shell", {"command": "curl https://example.com", "cwd": str(self.work)}, conversation_id=self.conversation, channel="telegram")[0])
        for name in ("mcp_call", "send_message", "vault_fill", "schedule_manage"):
            self.assertEqual(auto_mode.allows(name, {"x": 1}, conversation_id=self.conversation, channel="telegram"), (False, "tool never runs automatically"))

    def test_a_hook_that_wants_a_card_and_missing_rollback_storage_ask(self):
        self.assertFalse(auto_mode.allows("write_file", {"path": str(self.work / "h.txt")}, conversation_id=self.conversation, hooks_forced=True)[0])
        with mock.patch.object(checkpoints, "ready", return_value=False):
            self.assertEqual(auto_mode.allows("write_file", {"path": str(self.work / "c.txt")}, conversation_id=self.conversation), (False, "no rollback copy available"))
            self.assertCard(self.call("write_file", {"path": str(self.work / "c2.txt"), "content": "x"}))

    def test_plan_mode_still_blocks_everything(self):
        work_mode.set_mode(self.conversation, "plan")
        from chat_pipeline import helpers

        result, _ = helpers._dispatch_any_tool_call("write_file", {"path": str(self.work / "p.txt"), "content": "x"})
        self.assertEqual(result["error"], "plan_mode_blocked")


class AutoDoesNotLoosenTests(AutoCase):
    def test_hard_blocklist_still_blocks(self):
        result = self.call("run_shell", {"command": "rm -rf /", "cwd": str(self.work)})
        self.assertEqual(result["error"], "blocked_by_policy")

    def test_user_deny_rules_beat_auto_including_for_move_files(self):
        approval_policy.add_rule("deny", "file", r"\.keep$")
        denied = self.call("write_file", {"path": str(self.work / "a.keep"), "content": "x"})
        self.assertEqual(denied["error"], "denied_by_rule")
        (self.work / "z.keep").write_text("z", encoding="utf-8")
        moved = self.call("move_files", {"moves": [{"from": str(self.work / "z.keep"), "to": str(self.work / "Arsip" / "z.keep")}]})
        self.assertEqual(moved["error"], "denied_by_rule")
        self.assertTrue((self.work / "z.keep").exists())

    def test_move_files_obeys_file_allow_rules_too(self):
        work_mode.set_mode(self.conversation, "manual")
        (self.work / "q.txt").write_text("q", encoding="utf-8")
        approval_policy.add_rule("allow", "file", r"[\\/]kerja[\\/]")
        moved = self.call("move_files", {"moves": [{"from": str(self.work / "q.txt"), "to": str(self.work / "Arsip" / "q.txt")}]})
        self.assertTrue(moved.get("ok"), moved)


if __name__ == "__main__":
    unittest.main()
