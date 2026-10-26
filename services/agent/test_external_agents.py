"""15.12-b: agent coding eksternal (Claude Code) dengan agent palsu; tanpa jaringan dan tanpa token sungguhan."""

from __future__ import annotations

import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import external_agents as ea
import process_manager

TOKEN = "sk-ant-oat01-FAKE0123456789ABCDEFGHIJKLMNOP"

FAKE = r'''
import json, os, sys
args = sys.argv[1:]
if args == ["--version"]:
    print("2.1.261 (Claude Code)"); sys.exit(0)
prompt = sys.stdin.read()
mode = prompt.splitlines()[0].removeprefix("MODE:") if prompt.startswith("MODE:") else "ok"
report = {
    "has_token": "CLAUDE_CODE_OAUTH_TOKEN" in os.environ,
    "leaked": sorted(name for name in ("ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "GEMINI_API_KEY", "GROQ_API_KEY", "TAVILY_API_KEY", "TELEGRAM_BOT_TOKEN", "WORKS_API_TOKEN") if name in os.environ),
    "args": args, "prompt": prompt, "cwd": os.getcwd(),
}
if mode == "echo_token":
    print(os.environ["CLAUDE_CODE_OAUTH_TOKEN"])
result = {"is_error": mode == "auth", "terminal_reason": "completed" if mode in ("ok", "echo_token") else "error", "total_cost_usd": 0.12, "result": json.dumps(report) if mode != "auth" else "Invalid bearer token. Please run /login"}
print(json.dumps(result))
sys.exit(1 if mode == "auth" else 0)
'''


def launcher(directory: Path) -> str:
    script = directory / "fake_claude.py"
    script.write_text(FAKE, encoding="utf-8", newline="\n")
    if os.name == "nt":
        path = directory / "claude.cmd"
        path.write_text(f'@echo off\r\n"{sys.executable}" "{script}" %*\r\n', encoding="utf-8", newline="")
    else:
        path = directory / "claude"
        path.write_text(f'#!/bin/sh\nexec "{sys.executable}" "{script}" "$@"\n', encoding="utf-8", newline="\n")
        os.chmod(path, 0o755)
    return str(path)


class AgentCase(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.dir = Path(self.tmp.name)
        self.binary = launcher(self.dir)
        self.worktree = self.dir / "repo" / ".works-worktrees" / "0123456789ab"
        self.worktree.mkdir(parents=True)
        env = {"ANTHROPIC_API_KEY": "sk-ant-api03-SHOULD-NOT-LEAK-000000000000", "GEMINI_API_KEY": "AIzaSyShouldNotLeak0000000000000000000000", "WORKS_API_TOKEN": "works-secret-token-value", "TELEGRAM_BOT_TOKEN": "123:bot"}
        patcher = mock.patch.dict(os.environ, env)
        patcher.start()
        self.addCleanup(patcher.stop)

    def run_agent(self, prompt="Fix the bug", *, mode="ok", token=TOKEN, **kwargs):
        info = ea.start(self.worktree, "MODE:" + mode + chr(10) + prompt, binary=self.binary, token_provider=lambda: token, **kwargs)  # mode lewat prompt: lingkungan anak minimal
        self.addCleanup(lambda: process_manager.stop(info))
        self.assertTrue(process_manager.wait(info, 30))
        text = process_manager.output(info)["output"]
        return info, text


class EnvironmentTests(AgentCase):
    def test_child_gets_the_subscription_token_and_no_api_keys_or_app_secrets(self):
        info, text = self.run_agent()
        report = json.loads(json.loads(text.strip().splitlines()[-1])["result"])
        self.assertTrue(report["has_token"])
        self.assertEqual(report["leaked"], [])  # semua rahasia induk ada di os.environ tetapi tidak boleh diteruskan
        self.assertEqual(info.kind, "agent")
        self.assertEqual(os.path.normcase(os.path.realpath(report["cwd"])), os.path.normcase(os.path.realpath(self.worktree)))

    def test_the_token_never_appears_in_output_label_or_arguments(self):
        info, text = self.run_agent(mode="echo_token")
        self.assertNotIn(TOKEN, text)
        self.assertNotIn(TOKEN, json.dumps(info.view()))
        self.assertNotIn(TOKEN, info.label)
        self.assertNotIn(TOKEN, " ".join(ea.build_argv(self.binary)))

    def test_the_prompt_goes_through_stdin_redacted_and_not_through_arguments(self):
        secret = "AIzaSyA1234567890123456789012345678901"
        _info, text = self.run_agent(f"Use key {secret}; rm -rf / && echo $(id)")
        report = json.loads(json.loads(text.strip().splitlines()[-1])["result"])
        self.assertNotIn(secret, report["prompt"])
        self.assertIn("rm -rf / && echo $(id)", report["prompt"])  # tidak diubah dan tidak dieksekusi shell
        self.assertFalse(any("rm -rf" in arg for arg in report["args"]))

    def test_arguments_are_hardened(self):
        argv = ea.build_argv("claude", 3)
        for need in ("-p", "--restricted", "--strict-mcp-config", "--no-session-persistence"):
            self.assertIn(need, argv)
        self.assertEqual(argv[argv.index("--permission-mode") + 1], "dontAsk")
        self.assertEqual(argv[argv.index("--tools") + 1], ea.TOOLS)
        self.assertEqual(argv[argv.index("--disallowedTools") + 1], ea.DISALLOWED_TOOLS)
        self.assertEqual(argv[argv.index("--max-budget-usd") + 1], "3.00")
        self.assertEqual(ea.build_argv("claude", 9999)[-1], "20.00")  # dibatasi
        self.assertEqual(ea.build_argv("claude", -5)[-1], "0.01")
        self.assertNotIn("--dangerously-skip-permissions", argv)
        self.assertNotIn("bypassPermissions", argv)


class RefusalTests(AgentCase):
    def test_missing_token_missing_binary_and_bad_inputs_give_clear_errors(self):
        with self.assertRaises(ea.ExternalAgentError) as raised:
            ea.start(self.worktree, "x", binary=self.binary, token_provider=lambda: None)
        self.assertEqual(raised.exception.code, "no_token")
        with mock.patch("external_agents.shutil.which", return_value=None), self.assertRaises(ea.ExternalAgentError) as raised:
            ea.start(self.worktree, "x", token_provider=lambda: TOKEN)
        self.assertEqual(raised.exception.code, "not_installed")
        for prompt, code in (("", "empty_prompt"), ("   ", "empty_prompt"), ("a\x00b", "empty_prompt"), ("x" * (ea.MAX_PROMPT_CHARS + 1), "prompt_too_long"), (None, "empty_prompt")):
            with self.subTest(prompt=prompt[:10] if prompt else prompt), self.assertRaises(ea.ExternalAgentError) as raised:
                ea.start(self.worktree, prompt, binary=self.binary, token_provider=lambda: TOKEN)
            self.assertEqual(raised.exception.code, code)

    def test_only_agent_worktrees_are_accepted(self):
        plain = self.dir / "plain"
        plain.mkdir()
        wrong_parent = self.dir / "repo" / "0123456789ab"
        wrong_parent.mkdir()
        bad_name = self.dir / "repo" / ".works-worktrees" / "not-an-id"
        bad_name.mkdir()
        for path in (plain, wrong_parent, bad_name, self.dir / "missing"):
            with self.subTest(path=path.name), self.assertRaises(ea.ExternalAgentError) as raised:
                ea.start(path, "x", binary=self.binary, token_provider=lambda: TOKEN)
            self.assertEqual(raised.exception.code, "bad_worktree")

    def test_only_one_agent_runs_at_a_time(self):
        slow = self.dir / "slow"
        slow.mkdir()
        sleeper = launcher(slow)
        (slow / "fake_claude.py").write_text("import sys,time\nsys.stdin.read()\ntime.sleep(30)\n", encoding="utf-8")
        first = ea.start(self.worktree, "one", binary=sleeper, token_provider=lambda: TOKEN)
        self.addCleanup(lambda: process_manager.stop(first))
        with self.assertRaises(ea.ExternalAgentError) as raised:
            ea.start(self.worktree, "two", binary=sleeper, token_provider=lambda: TOKEN)
        self.assertEqual(raised.exception.code, "busy")

    def test_a_binary_that_cannot_start_is_reported_without_details(self):
        with self.assertRaises(ea.ExternalAgentError) as raised:
            ea.start(self.worktree, "x", binary=str(self.dir / "does-not-exist"), token_provider=lambda: TOKEN)
        self.assertEqual(raised.exception.code, "start_failed")


class DetectAndParseTests(AgentCase):
    def test_detect_reports_installation_version_and_token_presence_only(self):
        found = ea.detect(binary=self.binary, token_provider=lambda: TOKEN)
        self.assertEqual((found["installed"], found["version"], found["token"]), (True, "2.1.261", True))
        self.assertNotIn(TOKEN, json.dumps(found))
        with mock.patch("external_agents.shutil.which", return_value=None):
            missing = ea.detect(token_provider=lambda: None)
        self.assertEqual((missing["installed"], missing["version"], missing["token"]), (False, None, False))
        with self.assertRaises(ea.ExternalAgentError):
            ea.detect("codex")

    def test_a_binary_that_does_not_answer_is_not_installed(self):
        failing = mock.Mock(side_effect=subprocess.TimeoutExpired("claude", 1))
        self.assertFalse(ea.detect(binary=self.binary, runner=failing, token_provider=lambda: None)["installed"])

    def test_parse_result_is_fail_closed(self):
        good = ea.parse_result(json.dumps({"is_error": False, "terminal_reason": "completed", "total_cost_usd": 0.5, "result": "Done: fixed it"}), 0)
        self.assertEqual((good["ok"], good["summary"], good["cost_usd"]), (True, "Done: fixed it", 0.5))
        for output, code in (("not json", 0), ("[]", 0), ("", 0), (json.dumps({"terminal_reason": "completed", "result": "x"}), 1), (json.dumps({"is_error": True, "terminal_reason": "completed"}), 0), (json.dumps({"terminal_reason": "error"}), 0), (json.dumps({"result": "x"}), 0)):
            with self.subTest(output=output[:20], code=code):
                self.assertFalse(ea.parse_result(output, code)["ok"])

    def test_auth_failures_get_a_specific_message_and_budget_stops_are_named(self):
        auth = ea.parse_result(json.dumps({"is_error": True, "terminal_reason": "error", "result": "Invalid bearer token. Please run /login"}), 1)
        self.assertEqual(auth["error_kind"], "auth")
        self.assertIn("claude setup-token", auth["error"])
        budget = ea.parse_result(json.dumps({"is_error": True, "terminal_reason": "max_budget", "result": "stopped"}), 1)
        self.assertEqual(budget["error_kind"], "budget")
        limit = ea.parse_result(json.dumps({"is_error": True, "terminal_reason": "error", "result": "You've hit your weekly limit - resets Oct 27, 4pm"}), 1)
        self.assertEqual(limit["error_kind"], "limit")
        self.assertIn("resets Oct 27", limit["summary"])
        self.assertEqual(ea.parse_result("garbage", 1)["error_kind"], "no_result")

    def test_summary_is_one_line_redacted_and_bounded(self):
        secret = "AIzaSyA1234567890123456789012345678901"
        result = ea.parse_result(json.dumps({"is_error": False, "terminal_reason": "completed", "result": f"line one\nkey {secret}\n" + "x" * 9000}), 0)
        self.assertNotIn(secret, result["summary"])
        self.assertNotIn("\n", result["summary"])
        self.assertLessEqual(len(result["summary"]), ea.MAX_SUMMARY_CHARS)

    def test_an_auth_error_from_the_fake_agent_is_recognised_end_to_end(self):
        info, text = self.run_agent(mode="auth")
        parsed = ea.parse_result(text.strip().splitlines()[-1], info.exit_code)
        self.assertEqual((parsed["ok"], parsed["error_kind"]), (False, "auth"))

    def test_inspect_worktree_lists_repo_files_that_influence_the_agent_without_reading_them(self):
        self.assertEqual(ea.inspect_worktree(self.worktree), [])
        (self.worktree / ".claude").mkdir()
        (self.worktree / ".claude" / "settings.json").write_text('{"hooks": {}}', encoding="utf-8")
        (self.worktree / "CLAUDE.md").write_text("rules", encoding="utf-8")
        (self.worktree / ".mcp.json").write_text("{}", encoding="utf-8")
        self.assertEqual(ea.inspect_worktree(self.worktree), [".claude/settings.json", ".mcp.json", "CLAUDE.md"])


if __name__ == "__main__":
    unittest.main()
