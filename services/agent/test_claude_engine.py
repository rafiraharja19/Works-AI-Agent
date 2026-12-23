"""Adapter Claude Code (37.2): suite kontrak dengan transport tiruan, batas tool/env/login, dan penerjemah pesan SDK.

``SdkClientTests`` memuat paket ``claude-agent-sdk`` yang dipin, tanpa menjalankan CLI asli.
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
import unittest
from pathlib import Path
from unittest import mock

import anyio

import process_manager
import work_mode
from cli_engine import claude
from cli_engine.base import EngineError, SessionSpec
from cli_engine.testing import fake_claude as fake
from cli_engine.testing.contract import FAKE_SECRETS, EngineContract, alive
from store import db

FIXTURES = Path(__file__).parent / "cli_engine" / "testing" / "fixtures"
# Jalan pintas "tanpa izin" milik Claude, Codex, dan ACP. Tidak satu pun boleh dirakit, di mode apa pun (sesi 37.3).
BYPASS = ("bypassPermissions", "dangerously-skip-permissions", "dangerously_skip", "dangerously-bypass-approvals-and-sandbox", "danger-full-access",
          "dangerFullAccess", "approval_policy=never", "approvalPolicy", "ask-for-approval", "--full-auto", "--yolo", "allow_all", "dontAsk")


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


class SdkClientTests(unittest.IsolatedAsyncioTestCase):
    async def refuse(*_args) -> bool:
        return False

    def test_never_falls_back_to_the_cli_shipped_in_the_wheel(self) -> None:
        spec = SessionSpec(mode="manual", read_only=False)
        with self.assertRaises(EngineError) as caught:
            claude.SdkClient(spec, {**claude.build_options(spec), "cli_path": None}, self.refuse)
        self.assertEqual(caught.exception.code, "not_installed")

    async def test_options_are_accepted_by_the_pinned_sdk(self) -> None:
        spec = SessionSpec(mode="manual", read_only=False, append_instructions="x")
        client = claude.SdkClient(spec, {**claude.build_options(spec), "cli_path": sys.executable}, self.refuse)
        command = client._transport
        self.assertEqual(command._options.permission_prompt_tool_name, "stdio")
        self.assertIn("--tools=", command._build_command())

    async def test_only_true_allows_and_the_refusal_text_reaches_the_model(self) -> None:
        spec = SessionSpec(mode="manual", read_only=False)
        for verdict, expected in ((True, ("allow", None)), (False, ("deny", "Denied by the user.")), ("Refused: why", ("deny", "Refused: why"))):
            async def answer(*_args, value=verdict):
                return value

            client = claude.SdkClient(spec, {**claude.build_options(spec), "cli_path": sys.executable}, answer)
            result = await client._transport._options.can_use_tool("Bash", {}, None)
            self.assertEqual((result.behavior, getattr(result, "message", None)), expected)

    async def test_no_work_mode_builds_a_bypass_flag(self) -> None:
        for mode in work_mode.MODES:
            for read_only in (False, True):
                spec = SessionSpec(mode=mode, read_only=read_only)
                client = claude.SdkClient(spec, {**claude.build_options(spec), "cli_path": sys.executable}, self.refuse)
                command = " ".join(client._transport._build_command())
                self.assertIn("--permission-mode", command)
                for needle in BYPASS:
                    self.assertNotIn(needle, command, f"{mode} read_only={read_only}")

    @unittest.skipUnless(sys.platform == "win32", "Job Object Windows")
    async def test_job_kills_the_children_of_an_sdk_process(self) -> None:
        python = sys._base_executable  # python venv adalah peluncur: interpreternya anak yang bisa lahir sebelum job
        code = ("import subprocess,sys,time; sys.stdin.readline(); "
                "child=subprocess.Popen([sys.executable,'-c','import time;time.sleep(60)'],stdout=subprocess.DEVNULL); "
                "print(child.pid,flush=True); time.sleep(60)")
        process = await anyio.open_process([python, "-c", code], stdin=subprocess.PIPE, stdout=subprocess.PIPE)
        job = claude._job_for(process)
        try:
            self.assertIsNotNone(job)
            await process.stdin.send(b"go\n")  # anak lahir sesudah job terpasang
            with anyio.fail_after(20):
                child = int((await process.stdout.receive()).strip())
            self.assertTrue(alive(child))
        finally:
            process_manager._close_job(job, terminate=True)
        with anyio.fail_after(10):
            await process.wait()
            while alive(child):
                await anyio.sleep(0.05)
        await process.aclose()

    @unittest.skipUnless(sys.platform == "win32", "taskkill /T")
    async def test_stop_kills_children_that_escaped_the_job(self) -> None:
        """``pwsh`` Microsoft Store tidak masuk Job Object, jadi Stop harus mematikan lewat pohon proses juga."""
        spec = SessionSpec(mode="manual", read_only=False)
        client = claude.SdkClient(spec, {**claude.build_options(spec), "cli_path": sys.executable}, self.refuse)
        client._client = mock.AsyncMock()
        code = ("import subprocess,sys,time; child=subprocess.Popen([sys.executable,'-c','import time;time.sleep(60)'],"
                "stdout=subprocess.DEVNULL); print(child.pid,flush=True); time.sleep(60)")
        for stopped in (False, True):
            process = await anyio.open_process([sys._base_executable, "-c", code], stdout=subprocess.PIPE)
            with anyio.fail_after(20):
                child = int((await process.stdout.receive()).strip())
            client._transport._process, client._transport.job = process, None  # seperti anak yang lolos dari job
            await client.connect()
            if stopped:
                await client.interrupt()
            await client.disconnect()
            with anyio.move_on_after(10):
                while stopped and alive(child):
                    await anyio.sleep(0.05)
            self.assertEqual(alive(child), not stopped, f"stopped={stopped}")  # penutupan biasa tetap tertib
            subprocess.run(["taskkill", "/PID", str(process.pid), "/T", "/F"], capture_output=True)
            await process.aclose()


class BoundaryTests(unittest.TestCase):
    def test_no_engine_source_knows_a_bypass_flag(self) -> None:
        sources = [path for path in Path(claude.__file__).parent.rglob("*.py") if "testing" not in path.parts]
        self.assertIn("claude.py", [path.name for path in sources])
        for path in sources:
            source = path.read_text(encoding="utf-8")
            for needle in BYPASS:
                self.assertNotIn(needle, source, path.name)

    def test_adapter_never_reads_credentials_or_registers_itself(self) -> None:
        source = Path(claude.__file__).read_text(encoding="utf-8")
        for needle in (".credentials", "credentials.json", "open(", "read_text", "registry.register"):
            self.assertNotIn(needle, source)


if __name__ == "__main__":
    unittest.main()
