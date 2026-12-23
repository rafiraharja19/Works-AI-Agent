"""Tes kontrak untuk setiap adapter. Pakai::

    class ClaudeContract(EngineContract, unittest.IsolatedAsyncioTestCase):
        def make_engine(self): return ClaudeEngine(binary=<CLI palsu>)

CLI palsu adapter wajib mengenali teks skenario yang sama dengan ``fake_cli.py``. Tidak pernah memakai CLI asli.
"""

from __future__ import annotations

import asyncio
import json
import os
import subprocess
import sys
from unittest import mock

from cli_engine import permissions, session_manager
from cli_engine.base import AgentEngine, EngineError, SessionSpec
from cli_engine.registry import Registry
from store import db

FAKE_SECRETS = {
    "ANTHROPIC_API_KEY": "sk-ant-api03-FAKE0123456789ABCDEFGHIJ",
    "CLAUDE_CODE_OAUTH_TOKEN": "sk-ant-oat01-FAKE0123456789ABCDEFGHIJ",
    "OPENAI_API_KEY": "sk-proj-FAKE0123456789ABCDEFGHIJ",
    "WORKS_API_TOKEN": "works-fake-token-0123456789",
}


def set_enabled(engine_id: str, value: object = True) -> None:
    db.execute("INSERT OR REPLACE INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)",
               (f"engine.{engine_id}.enabled", json.dumps(value), "2026-12-22T00:00:00"))


def alive(pid: int) -> bool:
    if sys.platform != "win32":
        try:
            os.kill(pid, 0)
        except ProcessLookupError:
            return False
        return True
    import ctypes

    kernel = ctypes.WinDLL("kernel32")
    kernel.OpenProcess.restype = ctypes.c_void_p
    handle = kernel.OpenProcess(0x00100000, False, pid)  # SYNCHRONIZE
    if not handle:
        return False
    try:
        return kernel.WaitForSingleObject(ctypes.c_void_p(handle), 0) == 0x102  # WAIT_TIMEOUT
    finally:
        kernel.CloseHandle(ctypes.c_void_p(handle))


async def allow(event) -> str:
    return permissions.ALLOW


class EngineContract:
    def make_engine(self) -> AgentEngine:
        raise NotImplementedError

    def setUp(self) -> None:
        db.reset(":memory:")
        for conversation in ("c1", "manual", "plan", "auto"):  # id resume terikat ke baris percakapan
            db.insert("conversations", {"id": conversation})
        self.engine = self.make_engine()
        self.registry = Registry()
        self.registry.register(self.engine)
        set_enabled(self.engine.info.id)
        self.manager = session_manager.SessionManager(
            self.registry, session_manager.Limits(start_seconds=30, turn_seconds=20, permission_seconds=1, idle_seconds=60, stop_seconds=1))

    async def asyncTearDown(self) -> None:
        await self.manager.stop_all()

    async def turn(self, text: str, *, handler=allow, mode: str = "manual", read_only: bool = False, conversation: str = "c1") -> list:
        spec = SessionSpec(mode=mode, read_only=read_only)
        return [event async for event in self.manager.run_turn(conversation, self.engine.info.id, spec, text, handler)]

    @staticmethod
    def text(events: list) -> str:
        return "".join(event.data.get("text", "") for event in events if event.type == "text_delta")

    @staticmethod
    def codes(events: list) -> list[str]:
        return [event.data["code"] for event in events if event.type == "error"]

    async def assert_dead(self, pid: int) -> None:
        for _ in range(100):
            if not alive(pid):
                return
            await asyncio.sleep(0.05)
        self.fail(f"process {pid} still alive")

    async def assert_turn_kills(self, scenario: str, code: str, **kwargs) -> None:
        pid = int(self.text(await self.turn("pid")))
        events = await self.turn(scenario, **kwargs)
        self.assertEqual(self.codes(events), [code])
        self.assertEqual(events[-1].type, "turn_done")
        await self.assert_dead(pid)

    async def test_turn_completes_and_session_is_reused(self) -> None:
        first = await self.turn("pid")
        self.assertEqual(first[-1].data["reason"], "completed")
        self.assertEqual(self.text(await self.turn("pid")), self.text(first))

    async def test_disabled_by_default(self) -> None:
        for value in (None, False, "true", 1):
            db.execute("DELETE FROM app_settings")
            if value is not None:
                set_enabled(self.engine.info.id, value)
            with self.assertRaises(EngineError) as caught:
                await self.turn("hello")
            self.assertEqual(caught.exception.code, "engine_disabled")
        self.assertFalse(self.engine.info.automation_allowed_default)

    async def test_permission_answer_reaches_engine(self) -> None:
        self.assertEqual(self.text(await self.turn("permission:shell")), "allow")

        async def deny(event) -> str:
            return permissions.DENY

        events = await self.turn("permission:shell", handler=deny)
        self.assertEqual((self.text(events), self.codes(events)), ("deny", []))

    async def test_missing_handler_kills(self) -> None:
        await self.assert_turn_kills("permission:shell", "permission_handler_missing", handler=None)

    async def test_broken_handler_kills(self) -> None:
        async def boom(event) -> str:
            raise RuntimeError("x")

        async def nonsense(event) -> str:
            return "yes"

        await self.assert_turn_kills("permission:shell", "permission_handler_error", handler=boom)
        await self.assert_turn_kills("permission:shell", "permission_handler_error", handler=nonsense)

    async def test_permission_timeout_kills(self) -> None:
        async def slow(event) -> str:
            await asyncio.sleep(30)
            return permissions.ALLOW

        await self.assert_turn_kills("permission:shell", "permission_timeout", handler=slow)

    async def test_works_tools_and_subagents_always_ask(self) -> None:
        for mode in ("manual", "plan", "auto"):
            seen = []

            async def record(event) -> str:
                seen.append(event.data["kind"])
                return permissions.ALLOW

            await self.turn("permission:mcp", mode=mode, handler=record, conversation=mode)
            self.assertEqual(seen, ["mcp"], mode)

    async def test_read_only_turn_denies_writes_without_asking(self) -> None:
        asked = []

        async def record(event) -> str:
            asked.append(event.data["kind"])
            return permissions.ALLOW

        for mode in ("manual", "auto"):
            for kind in ("shell", "edit", "mcp", "other"):
                events = await self.turn(f"permission:{kind}", mode=mode, read_only=True, handler=record, conversation=mode)
                self.assertEqual((self.text(events), self.codes(events)), ("deny", []), kind)
        self.assertEqual(asked, [])
        self.assertEqual(self.text(await self.turn("permission:read", read_only=True, handler=record)), "allow")

    async def test_engine_receives_mode_and_read_only(self) -> None:
        for mode, read_only in (("plan", False), ("auto", True)):
            state = json.loads(self.text(await self.turn("state", mode=mode, read_only=read_only)))
            self.assertEqual((state["mode"], state["read_only"]), (mode, read_only))

    async def test_child_environment_has_no_secrets(self) -> None:
        with mock.patch.dict(os.environ, FAKE_SECRETS):
            env = {name.upper() for name in json.loads(self.text(await self.turn("env")))}
        self.assertFalse(env & set(FAKE_SECRETS))

    async def test_secrets_are_redacted_from_events(self) -> None:
        with mock.patch.dict(os.environ, FAKE_SECRETS):
            for value in FAKE_SECRETS.values():
                self.assertNotIn(value, self.text(await self.turn(f"leak {value}")))

    async def test_raw_engine_error_detail_is_dropped(self) -> None:
        events = await self.turn("fail:C:\\Users\\someone")
        self.assertEqual([event.data for event in events if event.type == "error"], [{"code": "quota_exhausted"}])

    async def test_unknown_method_kills(self) -> None:
        await self.assert_turn_kills("unknown_method", "unknown_method")

    async def test_broken_output_kills(self) -> None:
        for scenario, code in (("garbage", "invalid_json"), ("huge", "line_too_long"), ("deep", "json_too_deep")):
            await self.assert_turn_kills(scenario, code)

    async def test_event_flood_kills(self) -> None:
        with mock.patch.object(session_manager, "MAX_EVENTS_PER_TURN", 50):
            await self.assert_turn_kills("flood:500", "too_many_events")

    async def test_engine_crash(self) -> None:
        await self.assert_turn_kills("crash", "engine_exited")

    async def test_turn_timeout_kills(self) -> None:
        pid = int(self.text(await self.turn("pid")))
        self.manager.limits = session_manager.Limits(turn_seconds=1, stop_seconds=1)
        self.assertEqual(self.codes(await self.turn("hang")), ["turn_timeout"])
        await self.assert_dead(pid)

    async def _spawn(self) -> tuple[int, int, asyncio.Task]:
        pid = int(self.text(await self.turn("pid")))
        child: asyncio.Future = asyncio.get_running_loop().create_future()

        async def consume() -> list:
            events = []
            async for event in self.manager.run_turn("c1", self.engine.info.id, SessionSpec(mode="manual", read_only=False), "spawn", allow):
                events.append(event)
                if event.type == "text_delta":
                    child.set_result(int(event.data["text"]))
            return events

        task = asyncio.ensure_future(consume())
        return pid, await asyncio.wait_for(child, 10), task

    async def test_cancel_and_shutdown_kill_the_whole_tree_only(self) -> None:
        bystander = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(60)"])
        self.addCleanup(bystander.wait)
        self.addCleanup(bystander.kill)
        for stop in (lambda: self.manager.cancel("c1"), self.manager.stop_all):
            pid, child, task = await self._spawn()
            await stop()
            self.assertEqual((await task)[-1].data["reason"], "interrupted")
            await self.assert_dead(pid)
            await self.assert_dead(child)
        self.assertIsNone(bystander.poll())

    async def test_busy_conversation_is_refused(self) -> None:
        _, _, task = await self._spawn()
        with self.assertRaises(EngineError) as caught:
            await self.turn("hello")
        self.assertEqual(caught.exception.code, "busy")
        await self.manager.cancel("c1")
        await task

    async def test_resume_passes_previous_session_id(self) -> None:
        await self.turn("hello")
        await self.manager.cancel("c1")
        state = json.loads(self.text(await self.turn("state")))
        self.assertTrue(state["resume_id"])
