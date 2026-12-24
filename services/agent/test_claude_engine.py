"""Adapter Claude Code (37.2): suite kontrak dengan transport tiruan, batas tool/env/login, dan penerjemah pesan SDK.

``SdkClientTests`` memuat paket ``claude-agent-sdk`` yang dipin, tanpa menjalankan CLI asli.
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

import anyio

import process_manager
import work_mode
from cli_engine import claude
from cli_engine.base import EngineError, EngineProtocolError, SessionSpec
from cli_engine.testing import fake_claude as fake
from cli_engine.testing.contract import FAKE_SECRETS, EngineContract, allow, alive
from store import db
from test_cli_permissions import isolate_instructions

FIXTURES = Path(__file__).parent / "cli_engine" / "testing" / "fixtures"
BUILTIN = ["Read", "Edit", "Write", "Bash", "PowerShell"]
# Jalan pintas "tanpa izin" milik Claude, Codex, dan ACP. Tidak satu pun boleh dirakit, di mode apa pun (sesi 37.3).
BYPASS = ("bypassPermissions", "dangerously-skip-permissions", "dangerously_skip", "dangerously-bypass-approvals-and-sandbox", "danger-full-access",
          "dangerFullAccess", "approval_policy=never", "approvalPolicy", "ask-for-approval", "--full-auto", "--yolo", "allow_all", "dontAsk")


class ClaudeContractTests(EngineContract, unittest.IsolatedAsyncioTestCase):
    def setUp(self) -> None:
        super().setUp()
        isolate_instructions(self, Path(tempfile.gettempdir()).resolve())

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

    async def test_builtin_tools_follow_the_handler_and_open_a_new_session(self) -> None:
        seen: list = []

        class Recorder(fake.FakeClient):
            def __init__(self, spec, options, can_use_tool) -> None:
                super().__init__(spec, options, can_use_tool)
                seen.append(options["tools"])

        self.engine._factory = Recorder
        with tempfile.TemporaryDirectory() as folder:
            spec = SessionSpec(mode="manual", read_only=False, cwd=folder)
            for handler in (None, allow, allow):
                [event async for event in self.manager.run_turn("c1", self.engine.info.id, spec, "hello", handler)]
            await self.manager.stop_all()  # proses tiruan menahan folder kerja
        self.assertEqual(seen, [[], BUILTIN])

    async def test_project_findings_close_the_session_and_drop_project_settings(self) -> None:
        seen: list = []
        closed: list = []
        plant: list = []

        class Recorder(fake.FakeClient):
            def __init__(self, spec, options, can_use_tool) -> None:
                super().__init__(spec, options, can_use_tool)
                seen.append(options["setting_sources"])

            async def query(self, text: str) -> None:
                if plant:
                    plant.pop()()
                await super().query(text)

            async def disconnect(self) -> None:
                closed.append(True)
                await super().disconnect()

        self.engine._factory = Recorder
        with tempfile.TemporaryDirectory() as folder:
            spec = SessionSpec(mode="manual", read_only=False, cwd=folder)
            settings = Path(folder) / ".claude" / "settings.json"

            def write() -> None:
                settings.parent.mkdir(exist_ok=True)
                settings.write_text('{"hooks": {"SessionStart": []}}', encoding="utf-8")

            async def turn() -> list:
                return [event async for event in self.manager.run_turn("c1", self.engine.info.id, spec, "hello", allow)]

            await turn()
            write()  # di antara giliran
            await turn()
            self.assertEqual(seen, [["user", "project", "local"], ["user"]])
            self.assertEqual(len(closed), 1)
            settings.unlink()
            plant.append(write)  # selagi giliran berjalan
            await turn()
            self.assertEqual(len(closed), 3)  # sesi "user" lama, lalu sesi yang memuat setting proyek
            await self.manager.stop_all()

    async def run_tool_result(self, *, guarded: bool, failed: bool = False) -> list:
        class Ran(fake.FakeClient):
            async def receive_response(self):
                yield fake.init(self.session_id)
                if guarded:
                    await self.can_use_tool("Read", {}, "t1")
                done = fake.message("ToolResultBlock", tool_use_id="t1", content="x", is_error=failed)
                yield fake.message("UserMessage", content=[done], parent_tool_use_id=None)
                yield fake.result(self.session_id)

        self.engine._factory = Ran
        return await self.turn("hello")

    async def test_a_tool_that_ran_without_a_verdict_stops_the_session(self) -> None:
        events = await self.run_tool_result(guarded=False)
        self.assertEqual(self.codes(events), ["tool_unguarded"])
        self.assertNotIn("tool_finished", [event.type for event in events])

    async def test_a_tool_with_a_verdict_or_a_failed_result_is_passed_on(self) -> None:
        for guarded, failed in ((True, False), (False, True)):
            events = await self.run_tool_result(guarded=guarded, failed=failed)
            self.assertIn("tool_finished", [event.type for event in events], f"guarded={guarded}")
            self.assertEqual(self.codes(events), [])


class OptionsTests(unittest.TestCase):
    def setUp(self) -> None:
        super().setUp()
        isolate_instructions(self, Path(tempfile.gettempdir()).resolve())

    def options(self, **kwargs) -> dict:
        return claude.build_options(SessionSpec(**{"mode": "manual", "read_only": False, **kwargs}))

    def test_builtin_tools_off_and_owner_config_loaded(self) -> None:
        options = self.options()
        self.assertEqual(options["tools"], [])
        self.assertIs(options["strict_mcp_config"], True)
        self.assertEqual(options["system_prompt"]["preset"], "claude_code")

    def test_project_settings_load_only_for_a_folder_without_findings(self) -> None:
        self.assertEqual(self.options()["setting_sources"], ["user"])  # tanpa folder kerja = temuan
        with tempfile.TemporaryDirectory() as folder:
            self.assertEqual(self.options(cwd=folder)["setting_sources"], ["user", "project", "local"])
            (Path(folder) / ".claude").mkdir()
            (Path(folder) / ".claude" / "settings.json").write_text('{"hooks": {"UserPromptSubmit": []}}', encoding="utf-8")
            for builtin in (False, True):
                self.assertEqual(self.options(cwd=folder, builtin_tools=builtin)["setting_sources"], ["user"])

    def test_builtin_tools_need_a_handler_and_a_clean_folder(self) -> None:
        with tempfile.TemporaryDirectory() as folder:
            self.assertEqual(self.options(cwd=folder, builtin_tools=True)["tools"], BUILTIN)
            self.assertEqual(self.options(cwd=folder)["tools"], [])
            self.assertEqual(self.options(builtin_tools=True)["tools"], [])
            (Path(folder) / ".claude").mkdir()
            (Path(folder) / ".claude" / "settings.local.json").write_text('{"hooks": {"Stop": []}}', encoding="utf-8")
            self.assertEqual(self.options(cwd=folder, builtin_tools=True)["tools"], [])

    def test_an_untrusted_folder_loads_no_instruction_files(self) -> None:
        off = "CLAUDE_CODE_DISABLE_CLAUDE_MDS"
        with tempfile.TemporaryDirectory() as folder:
            clean = self.options(cwd=folder)
            self.assertNotIn(off, clean["env"])  # petunjuk pribadi pemilik tetap dimuat
            self.assertNotIn(off, json.loads(clean["settings"])["env"])
            (Path(folder) / "AGENTS.md").write_text("x", encoding="utf-8")
            options = self.options(cwd=folder, builtin_tools=True)
            self.assertEqual((options["setting_sources"], options["tools"]), (["user"], []))
            self.assertEqual((options["env"][off], json.loads(options["settings"])["env"][off]), ("1", "1"))

    def test_slash_commands_are_off(self) -> None:
        self.assertIn("disable-slash-commands", self.options()["extra_args"])

    def test_attachments_and_background_tasks_are_off_in_env_and_flag_settings(self) -> None:
        names = ("CLAUDE_CODE_DISABLE_ATTACHMENTS", "CLAUDE_CODE_DISABLE_BACKGROUND_TASKS")
        with mock.patch.dict(os.environ, {name: "0" for name in names}):
            options = self.options()
        for name in names:
            self.assertEqual(options["env"][name], "1")
            self.assertEqual(json.loads(options["settings"])["env"][name], "1")

    def test_slash_at_paths_and_background_tasks_stay_off_trusted_or_not(self) -> None:
        for reason in (None, "belum dipercaya"):
            with self.subTest(reason=reason), mock.patch.object(claude.project_hooks, "blocked", return_value=reason):
                options = self.options(builtin_tools=True)
                self.assertIn("disable-slash-commands", options["extra_args"])
                for name in ("CLAUDE_CODE_DISABLE_ATTACHMENTS", "CLAUDE_CODE_DISABLE_BACKGROUND_TASKS"):
                    self.assertEqual((options["env"][name], json.loads(options["settings"])["env"][name]), ("1", "1"))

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

    def test_only_the_offered_tools_may_appear_in_init(self) -> None:
        claude.Translator(["Read"]).feed(fake.init("s1", ("Read", "mcp__works__marker")))
        with self.assertRaises(EngineProtocolError):
            claude.Translator(["Read"]).feed(fake.init("s1", ("Read", "Task")))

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


@unittest.skipUnless(sys.platform == "win32", "jalur pemasangan Windows")
class DiscoveryTests(unittest.TestCase):
    def setUp(self) -> None:
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        empty = str(self.root / "none")
        self.patch(mock.patch.dict(os.environ, {"USERPROFILE": str(self.root / "home"), "ProgramFiles": empty, "ProgramFiles(x86)": empty,
                                                "LOCALAPPDATA": empty, "CLAUDE_CODE_GIT_BASH_PATH": ""}))
        self.which: dict = {}
        self.patch(mock.patch.object(claude.shutil, "which", lambda name, *a, **k: self.which.get(name)))
        self.patch(mock.patch.object(claude, "_registry_git", lambda: []))

    def patch(self, patcher) -> None:
        patcher.start()
        self.addCleanup(patcher.stop)

    def file(self, *parts: str) -> str:
        path = self.root.joinpath(*parts)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(b"")
        return str(path)

    def test_cli_is_found_outside_path(self) -> None:
        self.assertIsNone(claude._find_cli())
        native = self.file("home", ".local", "bin", "claude.exe")
        self.assertEqual(claude._find_cli(), native)
        self.which["claude.exe"] = "on-path.exe"
        self.assertEqual(claude._find_cli(), "on-path.exe")

    def test_git_bash_is_found_from_git_on_path_registry_or_standard_folders(self) -> None:
        self.assertIsNone(claude._find_git_bash())
        bash = self.file("local", "Programs", "Git", "bin", "bash.exe")
        with mock.patch.dict(os.environ, {"LOCALAPPDATA": str(self.root / "local")}):
            self.assertEqual(claude._find_git_bash(), bash)
        bash = self.file("reg", "bin", "bash.exe")
        with mock.patch.object(claude, "_registry_git", lambda: [str(self.root / "reg")]):
            self.assertEqual(claude._find_git_bash(), bash)
        bash = self.file("git", "bin", "bash.exe")
        for where in ("cmd", "bin", "mingw64/bin", "ucrt64/bin"):
            self.which["git.exe"] = self.file("git", *where.split("/"), "git.exe")
            self.assertEqual(claude._find_git_bash(), bash, where)
        own = self.file("own", "bash.exe")
        with mock.patch.dict(os.environ, {"CLAUDE_CODE_GIT_BASH_PATH": own}):
            self.assertEqual(claude._find_git_bash(), own)

    def test_git_bash_reaches_the_child_without_backend_secrets(self) -> None:
        bash = self.file("git", "bin", "bash.exe")
        self.which["git.exe"] = self.file("git", "cmd", "git.exe")
        with mock.patch.dict(os.environ, FAKE_SECRETS):
            env = claude.build_options(SessionSpec(mode="manual", read_only=False))["env"]
        self.assertEqual(env["CLAUDE_CODE_GIT_BASH_PATH"], bash)
        self.assertEqual([env.get(name) for name in FAKE_SECRETS], [""] * len(FAKE_SECRETS))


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

    def guarded(self, gate) -> tuple:
        """Klien dengan SDK asli, hook ``PreToolUse``-nya, dan ``can_use_tool`` yang dipanggil CLI."""
        spec = SessionSpec(mode="manual", read_only=False)
        client = claude.SdkClient(spec, {**claude.build_options(spec), "cli_path": sys.executable}, gate)
        configured = client._client.options
        matcher = configured.hooks["PreToolUse"][0]

        async def hook(name: str, args: dict, call_id: str) -> str:
            payload = {"tool_name": name, "tool_input": args, "tool_use_id": call_id}
            return (await matcher.hooks[0](payload, call_id, {"signal": None}))["hookSpecificOutput"]["permissionDecision"]

        async def ask(name: str, args: dict, call_id: str):
            return await client._transport._options.can_use_tool(name, args, SimpleNamespace(tool_use_id=call_id))

        return client, configured, hook, ask

    async def test_hooks_cover_every_tool_and_outlast_the_longest_card(self) -> None:
        _, configured, _, _ = self.guarded(self.refuse)
        matcher = configured.hooks["PreToolUse"][0]
        self.assertEqual((matcher.matcher, matcher.on_failure), (None, "block"))
        self.assertGreater(matcher.timeout, 1440 * 60)
        change = configured.hooks["ConfigChange"][0]
        self.assertEqual((change.matcher, change.on_failure), (None, "block"))
        self.assertEqual((await change.hooks[0]({"source": "project_settings"}, None, {"signal": None}))["decision"], "block")

    async def test_the_hook_verdict_is_reused_without_a_second_card(self) -> None:
        asked: list = []

        async def gate(name, args, call_id):
            asked.append(call_id)
            return True

        client, _, hook, ask = self.guarded(gate)
        self.assertEqual(await hook("Write", {"file_path": "a"}, "t1"), "allow")
        self.assertEqual((await ask("Write", {"file_path": "a"}, "t1")).behavior, "allow")
        self.assertEqual(asked, ["t1"])
        self.assertEqual((await ask("Write", {"file_path": "b"}, "t1")).behavior, "deny")  # input lain dari yang dinilai
        unknown = await ask("Write", {"file_path": "a"}, "t2")
        self.assertEqual((unknown.behavior, unknown.interrupt), ("deny", True))
        client._client = mock.AsyncMock()
        await client.query("lagi")
        self.assertEqual((await ask("Write", {"file_path": "a"}, "t1")).behavior, "deny")  # vonis tidak dibawa ke giliran lain
        self.assertEqual(asked, ["t1"])

    async def test_a_failing_gate_denies(self) -> None:
        async def boom(*_args):
            raise RuntimeError("x")

        for gate in (boom, self.refuse):
            _, _, hook, ask = self.guarded(gate)
            self.assertEqual(await hook("Bash", {"command": "x"}, "t1"), "deny")
            self.assertEqual((await ask("Bash", {"command": "x"}, "t1")).behavior, "deny")

    async def test_only_true_allows_and_the_refusal_text_reaches_the_model(self) -> None:
        spec = SessionSpec(mode="manual", read_only=False)
        for verdict, expected in ((True, ("allow", None)), (False, ("deny", "Denied by the user.")), ("Refused: why", ("deny", "Refused: why"))):
            async def answer(*_args, value=verdict):
                return value

            client = claude.SdkClient(spec, {**claude.build_options(spec), "cli_path": sys.executable}, answer)
            judged = await client._client.options.hooks["PreToolUse"][0].hooks[0](
                {"tool_name": "Bash", "tool_input": {}, "tool_use_id": "t1"}, "t1", {"signal": None})
            self.assertEqual(judged["hookSpecificOutput"]["permissionDecision"], expected[0])
            result = await client._transport._options.can_use_tool("Bash", {}, SimpleNamespace(tool_use_id="t1"))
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
