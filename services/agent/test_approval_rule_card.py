"""Aturan dari kartu izin (26.2): pola, cakupan folder, rute, dan penolakan."""

import os
import unittest
from pathlib import Path
from unittest import mock

from fastapi.responses import StreamingResponse
from fastapi.testclient import TestClient

import approval_policy as policy
import approval_rule_card as card_rule
import conversations
import main
import pending_tool_calls
import remote_access
import tools_local as tl
from routers import approvals
from store import audit, db
from test_approval_policy import PolicyCase
from test_resume_guard import valid_state


class CardCase(PolicyCase):
    def setUp(self):
        super().setUp()
        self.new_conversation()
        self.other = self.root / "lain"
        self.other.mkdir()
        audit.add_folder(str(self.other), "readwrite")

    def new_conversation(self):
        self.cid = db.insert("conversations", {})["id"]
        self.message = db.insert("messages", {"conversation_id": self.cid, "role": "user", "content": "uji"})["id"]
        conversations.advance_active_leaf(self.cid, None, self.message)
        self.enter(self.cid)

    def run_in(self, command: str, folder: Path, **extra) -> dict:
        return tl.dispatch_local_tool_call("run_shell", {"command": command, "cwd": str(folder), **extra})[0]

    def save(self, approval: dict) -> str:
        self.new_conversation()  # satu kartu tertunda per percakapan
        state = {**valid_state(), "tree_parent_id": self.message, "tree_expected_leaf_id": self.message, "approval": {**approval, "results": [None], "slot": 0}}
        return pending_tool_calls.save_pending_tool_call(self.cid, "ask_user_question", state)

    def card(self, command: str = "npm test -- --watch") -> str:
        return self.save(self.run_in(command, self.work)["__approval__"])

    def assert_rejected(self, code: str, pending_id: str, pattern: str, scope: str = "everywhere"):
        with self.assertRaises(card_rule.CardRuleError) as caught:
            card_rule.create_rule(pending_id, pattern, scope)
        self.assertEqual(caught.exception.code, code, caught.exception.message)
        self.assertEqual(policy.list_rules(), [])


class PatternTests(CardCase):
    def matches(self, pattern: str, command: str) -> bool:
        return policy.rule_covers({"pattern": card_rule.to_regex("run_shell", pattern, {"command": "x"}), "folder": ""}, "run_shell", {"command": command})

    def test_wildcard_covers_arguments_but_never_a_second_command(self):
        for pattern in ("npm test*", "npm test *"):
            for command in ("npm test", "npm test -- --watch", 'npm test "a b"'):
                self.assertTrue(self.matches(pattern, command), (pattern, command))
            for command in (
                "npm install", "npm test; rm -rf .", "npm test && del x", "npm test | sh", "npm test & calc", "npm test\ncalc", "npm test\rcalc",
                "npm test > a", "npm test < a", "npm test `calc`", "npm test $(calc)", "npm test (Remove-Item x)", "npm test @{a=1}", "x; npm test", "npm test \u2028calc",
            ):
                self.assertFalse(self.matches(pattern, command), (pattern, command))
        self.assertTrue(self.matches("npm test*", "npm test:unit"))
        self.assertFalse(self.matches("npm test *", "npm test:unit"))

    def test_exact_pattern_is_literal(self):
        self.assertTrue(policy.rule_covers({"pattern": card_rule.to_regex("run_shell", "ls *.txt", {"command": "ls *.txt"}), "folder": ""}, "run_shell", {"command": "ls *.txt"}))
        self.assertFalse(self.matches("npm test", "npm test --watch"))

    def test_too_broad_patterns_are_rejected(self):
        shell = (
            "", "*", " * ", "**", "* test", "npm * test", "npm*", "n *;*", "npm test;*", "echo $(x) *", "sudo *", "bash *", "sudo bash -c *", "env X=1 pwsh *",
            "powershell -Command *", "C:\\Windows\\System32\\cmd.exe /c *", "iex *", "ssh host *", "python *", "python3.12 *", "python -c *", "python -u *", "node -e *", "env A=1 python *",
            ". *", "sudo . *", "env -S *", "mshta *", "rundll32 *", "runas *", "conhost *", "ii *", 'pow"er"shell *', "powershell.exe. *",
            "python -X dev *", "python -W ignore *", "node -r x *", "uv run *", "npm exec *", "bun x *",
        )
        for pattern in shell:
            with self.subTest(pattern), self.assertRaises(card_rule.CardRuleError):
                card_rule.to_regex("run_shell", pattern, {"command": "x"})
        root = os.path.abspath(os.sep)
        for pattern in ("*", "relative/*", root + "*", str(self.work) + "*", str(self.work / "*" / "a")):
            with self.subTest(pattern), self.assertRaises(card_rule.CardRuleError):
                card_rule.to_regex("file", pattern, {})
        for pattern in ("*", "*:*", "server", "server:", "ser*:tool", "server:to*"):
            with self.subTest(pattern), self.assertRaises(card_rule.CardRuleError):
                card_rule.to_regex("mcp_call", pattern, {})
        self.assertTrue(card_rule.to_regex("run_shell", "python -m pytest *", {"command": "x"}))

    def test_a_command_longer_than_the_target_limit_is_never_allowed(self):
        policy.add_rule("allow", "run_shell", "^echo")
        long = "echo " + "a" * policy.MAX_TARGET_CHARS + "; calc"
        self.assertEqual(policy.evaluate("run_shell", {"command": long, "cwd": str(self.work)}).kind, "ask")

    def test_deny_rules_do_not_take_a_folder(self):
        with self.assertRaises(ValueError):
            policy.add_rule("deny", "run_shell", "^x$", folder=str(self.work))


class RuleFromCardTests(CardCase):
    def test_folder_rule_only_applies_inside_the_folder(self):
        rule = card_rule.create_rule(self.card(), "npm test*", "folder")
        self.assertEqual((rule["folder"], rule["note"]), (audit.normalize(str(self.work)), f"npm test* in {self.work}"))
        inner = self.work / "sub"
        inner.mkdir()
        for folder in (self.work, inner):
            self.assertEqual(policy.evaluate("run_shell", {"command": "npm test", "cwd": str(folder)}).kind, "allow")
        for cwd in (str(self.other), str(self.work / ".." / "lain"), str(self.work) + "-lain", "", None):
            self.assertEqual(policy.evaluate("run_shell", {"command": "npm test", "cwd": cwd}).kind, "ask", cwd)
        self.assertIn("__approval__", self.run_in("npm install", self.work))
        self.assertIn("__approval__", self.run_in("npm test", self.other))

    def test_next_matching_command_gets_no_card(self):
        card_rule.create_rule(self.card(), "npm test*", "everywhere")
        with mock.patch.object(tl, "_execute_approved", return_value={"ok": True}) as execute:
            self.assertEqual(self.run_in("npm test", self.other), {"ok": True})
        execute.assert_called_once()
        self.assertIn("__approval__", self.run_in("npm test; echo x", self.other))

    def test_file_rule_stays_in_its_folder(self):
        approval = tl.dispatch_local_tool_call("write_file", {"path": str(self.work / "a.txt"), "content": "x"})[0]["__approval__"]
        pending = self.save(approval)
        view = card_rule.preview(pending)
        self.assertEqual((view["scopes"], view["suggestion"]), (["folder", "everywhere"], os.path.join(view["folder"], "*")))
        card_rule.create_rule(pending, view["suggestion"], "folder")
        write = lambda path: policy.evaluate("write_file", {"path": str(path)}).kind  # noqa: E731
        self.assertEqual(write(self.work / "b.txt"), "allow")
        self.assertEqual(write(self.other / "b.txt"), "ask")
        self.assertEqual(write(f"{self.work}{os.sep}..{os.sep}lain{os.sep}b.txt"), "ask")
        moves = {"moves": [{"from": str(self.work / "b.txt"), "to": str(self.other / "b.txt")}]}
        self.assertEqual(policy.evaluate("move_files", moves, self.cid).kind, "ask")

    def test_preview_suggests_and_shows_matches(self):
        view = card_rule.preview(self.card())
        self.assertEqual((view["suggestion"], view["scope"]), ("npm test *", "folder"))
        self.assertIn("npm test -- --watch", view["matches"])
        self.assertIn("npm test *; rm -rf .".replace(" *", ""), view["excludes"])
        self.assertEqual(policy.list_rules(), [])
        self.assertEqual(card_rule.preview(self.card("npm test; echo x"))["suggestion"], "npm test; echo x")

    def test_mcp_rules_have_no_folder(self):
        approval = {"tool": "mcp_call", "args": {"server": "notes", "tool": "add", "arguments": {}}, "tier": "network", "summary": "s", "preview": "", "asked_at": __import__("time").time()}
        approval["args_sha"] = tl._args_sha(approval["tool"], approval["args"])
        pending = self.save(approval)
        self.assertEqual(card_rule.preview(pending)["scopes"], ["everywhere"])
        self.assert_rejected("rule_pattern_rejected", pending, "notes:add", "folder")
        card_rule.create_rule(pending, "notes:*", "everywhere")
        self.assertEqual(policy.evaluate("mcp_call", {"server": "notes", "tool": "list"}).kind, "allow")
        self.assertEqual(policy.evaluate("mcp_call", {"server": "notes2", "tool": "list"}).kind, "ask")

    def test_cards_that_cannot_get_a_rule(self):
        base = self.run_in("npm test", self.work)["__approval__"]

        def forged(tool, args, **changes):
            approval = {**base, "tool": tool, "args": args}
            approval["args_sha"] = tl._args_sha(tool, args)
            return self.save({**approval, **changes})

        shell = base["args"]
        google = {"server": policy.GOOGLE_SERVER_ID, "tool": "send_gmail_message"}
        browser = {"server": policy.BROWSER_SERVER_ID, "tool": "browser_click"}
        outside = {"moves": [{"from": str(self.work / "a"), "to": str(self.root / "luar")}]}
        self.assert_rejected("rule_not_allowed", forged("execute_code", {"code": "1"}), "npm test")
        self.assert_rejected("rule_not_allowed", forged("mcp_call", google), "google-workspace:*")
        self.assert_rejected("rule_not_allowed", forged("mcp_call", browser), "playwright-browser:*")
        self.assert_rejected("rule_not_allowed", forged("move_files", outside), str(self.work / "*"))
        self.assert_rejected("rule_not_allowed", forged("run_shell", {**shell, "secrets": ["secret:x"]}), "npm test")
        self.assert_rejected("rule_not_allowed", forged("run_shell", {**shell, "command": "format C:"}), "format C:")
        self.assert_rejected("rule_not_allowed", forged("run_shell", {**shell, "command": "git reset --hard"}), "git reset *")
        self.assert_rejected("approval_expired", forged("run_shell", shell, asked_at=1.0), "npm test")
        self.assert_rejected("approval_args_changed", self.save({**base, "args": {**shell, "command": "calc"}}), "calc")
        self.assert_rejected("rule_pattern_mismatch", self.card(), "git status *")
        self.assert_rejected("approval_not_found", "tidak-ada", "npm test")


class RouteTests(CardCase):
    def setUp(self):
        super().setUp()
        tree = mock.patch.dict(os.environ, {"AI_CONVERSATION_TREE": "on"})  # kartu menyimpan cabang pohon percakapan
        tree.start()
        self.addCleanup(tree.stop)
        self.client = TestClient(main.app)
        self.resumed = []

        async def start_resume(principal, pending, answers, protocol):
            self.resumed.append((pending, answers))
            return mock.Mock(id="run-1")

        async def subscribe(run_id):
            yield "data: ok\n\n"

        for patcher in (mock.patch.object(approvals.layer, "start_resume", start_resume), mock.patch.object(approvals.layer, "subscribe", subscribe)):
            patcher.start()
            self.addCleanup(patcher.stop)

    def test_post_saves_the_rule_and_approves_the_card(self):
        pending = self.card()
        self.assertEqual(self.client.get(f"/api/approvals/{pending}/rule").json()["suggestion"], "npm test *")
        response = self.client.post(f"/api/approvals/{pending}/rule", json={"pattern": "npm test*", "scope": "folder"})
        self.assertEqual((response.status_code, response.headers["x-task-id"]), (200, "run-1"))
        [(resumed, answers)] = self.resumed
        self.assertEqual((resumed["state"]["approval"]["args"]["command"], answers[0]["selected"]), ("npm test -- --watch", ["approve"]))
        self.assertEqual(tl.approval_choice(answers), "approve")
        [rule] = policy.list_rules()
        self.assertEqual((rule["action"], rule["folder"]), ("allow", audit.normalize(str(self.work))))
        self.assertEqual(self.client.get("/api/approval-policy").json()["rules"], [rule])
        self.assertEqual(self.client.delete(f"/api/approval-rules/{rule['id']}").status_code, 200)

    def test_rejected_pattern_saves_nothing_and_leaves_the_card(self):
        pending = self.card()
        response = self.client.post(f"/api/approvals/{pending}/rule", json={"pattern": "*", "scope": "everywhere"})
        self.assertEqual((response.status_code, response.json()["detail"]["code"]), (400, "rule_pattern_rejected"))
        extra = self.client.post(f"/api/approvals/{pending}/rule", json={"pattern": "npm test", "scope": "folder", "folder": "C:\\"})
        self.assertEqual(extra.status_code, 422)
        self.assertEqual((policy.list_rules(), self.resumed), ([], []))
        self.assertIsNotNone(pending_tool_calls.load_pending_tool_call(pending))

    def test_rule_is_removed_when_the_card_cannot_be_claimed(self):
        pending = self.card()
        self.assertEqual(self.client.post(f"/api/approvals/{pending}/rule", json={"pattern": "npm test*", "scope": "folder"}).status_code, 200)
        again = self.client.post(f"/api/approvals/{pending}/rule", json={"pattern": "npm test *", "scope": "everywhere"})
        self.assertEqual(again.status_code, 409)
        self.assertEqual(len(policy.list_rules()), 1)
        self.assertEqual(len(self.resumed), 1)

    def test_remote_devices_cannot_reach_the_route(self):
        for method in ("GET", "POST"):
            self.assertFalse(remote_access.is_allowed(method, "/api/approvals/abc/rule"), method)


if __name__ == "__main__":
    unittest.main()
