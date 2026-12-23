"""Adapter Claude Code (37.2): suite kontrak dengan transport tiruan, batas tool/env/login, dan penerjemah pesan SDK.

Belum menyentuh paket ``claude-agent-sdk``: pembungkus klien aslinya menunggu keputusan versi.
"""

from __future__ import annotations

import json
import os
import unittest
from pathlib import Path
from unittest import mock

from cli_engine import claude
from cli_engine.base import SessionSpec
from cli_engine.testing import fake_claude as fake
from cli_engine.testing.contract import FAKE_SECRETS, EngineContract
from store import db

FIXTURES = Path(__file__).parent / "cli_engine" / "testing" / "fixtures"


class ClaudeContractTests(EngineContract, unittest.IsolatedAsyncioTestCase):
    def make_engine(self):
        return claude.ClaudeEngine(fake.FakeClient)

    async def test_builtin_tool_in_init_stops_the_session(self) -> None:
        with mock.patch.object(fake.FakeClient, "tools", ("Bash",)):
            events = await self.turn("hello")
        self.assertEqual(self.codes(events), ["builtin_tools_present"])
        self.assertEqual(self.text(events), "")

    async def test_works_mcp_tools_in_init_are_accepted(self) -> None:
        with mock.patch.object(fake.FakeClient, "tools", ("mcp__works__marker",)):
            self.assertEqual(self.codes(await self.turn("hello")), [])


class OptionsTests(unittest.TestCase):
    def options(self, **kwargs) -> dict:
        return claude.build_options(SessionSpec(**{"mode": "manual", "read_only": False, **kwargs}))

    def test_builtin_tools_off_and_owner_config_loaded(self) -> None:
        options = self.options()
        self.assertEqual(options["tools"], [])
        self.assertIs(options["strict_mcp_config"], True)
        self.assertEqual(options["setting_sources"], ["user", "project", "local"])
        self.assertEqual(options["system_prompt"]["preset"], "claude_code")

    def test_permission_mode_never_bypasses(self) -> None:
        expected = {"manual": "default", "plan": "plan", "auto": "acceptEdits", "full_access": "default"}
        for mode, value in expected.items():
            self.assertEqual(self.options(mode=mode)["permission_mode"], value)
            self.assertEqual(self.options(mode=mode, read_only=True)["permission_mode"], "plan")

    def test_inherited_keys_are_blanked_and_config_dir_is_kept(self) -> None:
        with mock.patch.dict(os.environ, {**FAKE_SECRETS, "CLAUDE_CONFIG_DIR": "D:/cfg"}):
            env = self.options()["env"]
        for name in FAKE_SECRETS:
            self.assertEqual(env.get(name), "", name)
        self.assertEqual(env["CLAUDE_CONFIG_DIR"], "D:/cfg")


class ErrorTests(unittest.TestCase):
    def test_sign_in_and_provider_errors_are_told_apart(self) -> None:
        cases = [
            (("authentication_failed", None, "Not logged in · Please run /login"), "not_signed_in"),
            (("authentication_failed", 401, "API Error: 401 authentication_error"), "not_signed_in"),
            ((None, 401, ""), "not_signed_in"),
            (("authentication_failed", 529, "overloaded_error"), "provider_error"),
            (("authentication_failed", None, "API Error: 503 Service Unavailable"), "provider_error"),
            (("authentication_failed", None, "<html>Bad gateway</html>"), "provider_error"),
            (("server_error", 500, "Internal server error"), "provider_error"),
            (("rate_limit", 429, "slow down"), "quota_exhausted"),
            (("billing_error", None, ""), "quota_exhausted"),
            (("invalid_request", 400, "bad"), "engine_error"),
            ((None, None, "No conversation found with session ID: x"), "session_not_found"),
        ]
        for args, code in cases:
            self.assertEqual(claude.classify_error(*args), code, args)


class TranslateTests(unittest.TestCase):
    def kinds(self, messages: list) -> list:
        translator = claude.Translator()
        return [(event.type, event.data) for item in messages for event in translator.feed(item)]

    def test_tool_round_trip(self) -> None:
        use = fake.message("ToolUseBlock", id="t1", name="mcp__works__marker", input={"a": 1})
        done = fake.message("ToolResultBlock", tool_use_id="t1", content=[{"type": "text", "text": "ok"}], is_error=False)
        events = self.kinds([
            fake.init("s1"), fake.text_delta("Hi"), fake.assistant(fake.message("TextBlock", text="Hi"), use),
            fake.message("UserMessage", content=[done], parent_tool_use_id=None),
            fake.result("s1", usage={"input_tokens": 3, "output_tokens": 2, "cache_read_input_tokens": 1}),
        ])
        self.assertEqual([kind for kind, _ in events], ["text_delta", "tool_started", "message_done", "tool_finished", "usage", "turn_done"])
        self.assertEqual(events[1][1]["kind"], "mcp")
        self.assertEqual(events[3][1], {"call_id": "t1", "output": "ok"})
        self.assertEqual(events[4][1], {"input_tokens": 3, "output_tokens": 2, "cached_tokens": 1, "cache_write_tokens": 0})

    def test_text_without_partial_messages_is_not_lost_and_subagent_text_is_hidden(self) -> None:
        events = self.kinds([
            fake.init("s1"), fake.text_delta("sub", parent="t9"),
            fake.assistant(fake.message("TextBlock", text="Answer")), fake.result("s1"),
        ])
        self.assertEqual([data.get("text") for kind, data in events if kind == "text_delta"], ["Answer"])

    def test_max_turns_is_not_an_error(self) -> None:
        events = self.kinds([fake.init("s1"), fake.result("s1", subtype="error_max_turns", is_error=True)])
        self.assertEqual(events[-1], ("turn_done", {"reason": "max_turns"}))

    def test_recorded_real_cli_stream(self) -> None:
        """Rekaman CLI asli 2.1.357 (tanpa data pribadi): tanpa tool bawaan, teks sampai, giliran selesai."""
        lines = (FIXTURES / "claude_stream_hello.jsonl").read_text(encoding="utf-8").splitlines()
        messages = [claude.from_stream_json(json.loads(line)) for line in lines]
        events = self.kinds([item for item in messages if item is not None])
        self.assertEqual([kind for kind, _ in events][-3:], ["message_done", "usage", "turn_done"])
        self.assertTrue("".join(data["text"] for kind, data in events if kind == "text_delta").strip())


class DetectTests(unittest.IsolatedAsyncioTestCase):
    async def detect(self, outputs: dict, path: str | None = "claude.exe"):
        def run(argv: list, env: dict) -> str:
            self.assertEqual(argv[0], "claude.exe")
            return outputs[argv[1]]

        engine = claude.ClaudeEngine(fake.FakeClient, find=lambda: path, run=run)
        return await engine.detect()

    async def test_states(self) -> None:
        version = "2.1.357 (Claude Code)"
        self.assertEqual((await self.detect({}, path=None)).reason, "not_installed")
        self.assertEqual((await self.detect({"--version": "2.1.0 (Claude Code)"})).reason, "version_too_old")
        signed_out = await self.detect({"--version": version, "auth": '{"loggedIn": false}'})
        self.assertEqual((signed_out.installed, signed_out.signed_in, signed_out.reason), (True, False, "not_signed_in"))
        signed_in = await self.detect({"--version": version, "auth": '{"loggedIn": true, "email": "x@example.com"}'})
        self.assertEqual((signed_in.signed_in, signed_in.reason, signed_in.version), (True, None, "2.1.357"))
        self.assertEqual((await self.detect({"--version": version, "auth": "boom"})).reason, "detection_failed")


class BoundaryTests(unittest.TestCase):
    def test_adapter_never_reads_credentials_or_registers_itself(self) -> None:
        source = Path(claude.__file__).read_text(encoding="utf-8")
        for needle in (".credentials", "credentials.json", "open(", "read_text", "registry.register"):
            self.assertNotIn(needle, source)


if __name__ == "__main__":
    unittest.main()
