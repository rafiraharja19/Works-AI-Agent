"""Listener MCP per sesi mesin CLI (37.4): token, gerbang, dan pencabutan. Mesin tiruan saja."""

from __future__ import annotations

import asyncio
import contextlib
import dataclasses
import json
import os
import tempfile
import threading
import unittest
from pathlib import Path
from unittest import mock

import httpx2
from mcp.client.session import ClientSession
from mcp.client.streamable_http import streamable_http_client

import run_context
import tool_registry
from chat_pipeline import helpers
from cli_engine import claude, permissions
from cli_engine.base import EngineError, SessionSpec
from cli_engine.registry import Registry
from cli_engine.session_manager import SessionManager
from cli_engine.testing.contract import set_enabled
from cli_engine.testing.fake_engine import FakeEngine
from mcp_serve import Gate
from store import audit, db
from test_cli_permissions import isolate_instructions


class McpEngine(FakeEngine):
    capabilities = dataclasses.replace(FakeEngine.capabilities, mcp_tools=True)

    def __init__(self) -> None:
        super().__init__()
        self.specs: list[SessionSpec] = []

    async def start(self, spec: SessionSpec):
        self.specs.append(spec)
        return await super().start(spec)


async def status(url: str, token: str | None = None, **headers: str) -> int:
    sent = {"Accept": "application/json, text/event-stream", **headers}
    if token:
        sent["Authorization"] = f"Bearer {token}"
    async with httpx2.AsyncClient(trust_env=False) as http:
        return (await http.post(url, json={"jsonrpc": "2.0", "id": 1, "method": "ping"}, headers=sent)).status_code


class Case(unittest.IsolatedAsyncioTestCase):
    engine_class = McpEngine

    def setUp(self) -> None:
        db.reset(":memory:")
        self.addCleanup(db.close)
        tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name).resolve()
        self.work = root / "kerja"
        self.work.mkdir()
        patched = mock.patch.object(db, "data_dir", return_value=root / "data")
        patched.start()
        self.addCleanup(patched.stop)
        isolate_instructions(self, root)
        registry = Registry()
        self.engine = self.engine_class()
        registry.register(self.engine)
        set_enabled("fake", True)
        self.manager = SessionManager(registry)
        self.a, self.b = (db.insert("conversations", {})["id"] for _ in range(2))

    async def asyncTearDown(self) -> None:
        await self.manager.stop_all()

    def spec(self, mode: str = "manual") -> SessionSpec:
        return SessionSpec(mode=mode, read_only=False, cwd=str(self.work), model=None)

    async def turn(self, cid: str, text: str = "halo", mode: str = "manual", handler: bool = True) -> list:
        ask = permissions.make_handler(str(self.work), mock.AsyncMock(return_value=None)) if handler else None
        return [event async for event in self.manager.run_turn(cid, "fake", self.spec(mode), text, ask)]

    async def session(self, cid: str, mode: str = "manual") -> tuple[str, str]:
        events = await self.turn(cid, mode=mode)
        self.assertEqual(events[-1].type, "turn_done", events)
        spec = self.engine.specs[-1]
        return spec.mcp_endpoint, spec.mcp_token

    async def settle(self) -> None:
        for _ in range(200):
            await asyncio.sleep(0.02)
            if not self.manager._closing:
                return


class TokenTests(Case):
    async def test_only_the_own_token_opens_a_session_and_sessions_do_not_see_each_other(self) -> None:
        url_a, token_a = await self.session(self.a)
        url_b, token_b = await self.session(self.b)
        self.assertRegex(url_a, r"^http://127\.0\.0\.1:\d+/mcp/[0-9a-f]+$")
        self.assertNotEqual(url_a, url_b)
        self.assertNotEqual(token_a, token_b)
        self.assertEqual(await status(url_a, token_a), 200)
        self.assertEqual(await status(url_b, token_b), 200)
        for url, token in ((url_a, token_b), (url_b, token_a), (url_a, "salah"), (url_a, None), (url_a.rsplit("/", 1)[0], token_a)):
            self.assertEqual(await status(url, token), 401, (url, token))

    async def test_foreign_host_and_origin_are_refused(self) -> None:
        url, token = await self.session(self.a)
        self.assertEqual(await status(url, token, Host="evil.example"), 403)
        self.assertEqual(await status(url, token, Origin="http://127.0.0.1"), 403)
        self.assertEqual(await status(url, token, Origin="https://evil.example"), 403)

    async def test_a_peer_that_is_not_loopback_is_refused_before_the_token(self) -> None:
        sent: list[dict] = []

        async def inner(scope, receive, send):
            raise AssertionError("tidak boleh sampai ke aplikasi")

        async def send(message):
            sent.append(message)

        headers = [(b"host", b"127.0.0.1:1"), (b"authorization", b"Bearer x")]
        for client in (("192.168.1.5", 4000), None):
            sent.clear()
            await Gate(inner, lambda scope, token: True)({"type": "http", "path": "/mcp/x", "headers": headers, "client": client}, None, send)
            self.assertEqual(sent[0]["status"], 403, client)

    async def test_no_grant_without_a_handler(self) -> None:
        await self.turn(self.a, handler=False)
        self.assertIsNone(self.engine.specs[-1].mcp_endpoint)
        self.assertIsNone(self.engine.specs[-1].mcp_token)

    async def test_the_token_reaches_only_the_child_env_and_is_redacted_from_events(self) -> None:
        url, token = await self.session(self.a)
        self.assertNotIn(token, repr(self.engine.specs[-1]))
        self.assertNotIn(token, repr(self.manager._entries[self.a].key))
        self.assertNotIn(token, json.dumps(db.rows("SELECT * FROM conversation_engine_sessions"), default=str))
        events = await self.turn(self.a, f"usage:{token}")
        self.assertNotIn(token, json.dumps([event.data for event in events]))


class NoCapabilityTests(Case):
    engine_class = type("Plain", (McpEngine,), {"capabilities": FakeEngine.capabilities})

    async def test_an_engine_without_mcp_tools_gets_nothing(self) -> None:
        await self.turn(self.a)
        self.assertIsNone(self.engine.specs[-1].mcp_endpoint)
        self.assertIsNone(self.engine.specs[-1].mcp_token)


class RevokeTests(Case):
    async def assert_revoked(self, url: str, token: str) -> None:
        self.assertEqual(await status(url, token), 401)

    async def test_stop_revokes(self) -> None:
        url, token = await self.session(self.a)
        other = await self.session(self.b)
        await self.manager.cancel(self.a)
        await self.assert_revoked(url, token)
        self.assertEqual(await status(*other), 200)

    async def test_hard_stop_revokes_every_tokened_session_in_any_mode(self) -> None:
        first = await self.session(self.a, "manual")
        second = await self.session(self.b, "full_access")
        self.manager.stop_full_access()
        await asyncio.sleep(0)
        await self.settle()
        await self.assert_revoked(*first)
        await self.assert_revoked(*second)

    async def test_a_replaced_session_loses_its_token(self) -> None:
        url, token = await self.session(self.a, "manual")
        fresh = await self.session(self.a, "auto")
        await self.assert_revoked(url, token)
        self.assertEqual(await status(*fresh), 200)

    async def test_a_session_that_fails_to_start_leaves_no_grant(self) -> None:
        self.engine.binary = self.work / "tidak-ada"
        with self.assertRaises(EngineError):
            events = await self.turn(self.a)
            if events[-2].type == "error":  # galat start dikabarkan lewat event
                raise EngineError(events[-2].data["code"])
        self.assertEqual(self.manager.works.grants, {})

    async def test_closing_the_app_revokes_and_stops_the_listener(self) -> None:
        url, token = await self.session(self.a)
        await self.manager.stop_all()
        self.assertEqual(self.manager.works.grants, {})
        with self.assertRaises(httpx2.TransportError):
            await status(url, token)
        self.assertEqual(await status(*await self.session(self.a)), 200)  # hidup lagi saat dibutuhkan


@contextlib.asynccontextmanager
async def client(url: str, token: str):
    async with httpx2.AsyncClient(headers={"Authorization": f"Bearer {token}"}, trust_env=False) as http:
        async with streamable_http_client(url, http_client=http) as streams:
            async with ClientSession(streams[0], streams[1]) as session:
                await session.initialize()
                yield session


async def call(session: ClientSession, name: str, args: dict) -> tuple[bool, dict]:
    result = await session.call_tool(name, args)
    return bool(result.is_error), json.loads(result.content[0].text)


class CallTests(Case):
    def setUp(self) -> None:
        super().setUp()
        patched = mock.patch.dict(os.environ)
        patched.start()
        self.addCleanup(patched.stop)
        os.environ.pop("WORKS_DISABLE_LOCAL_ACCESS", None)
        audit.add_folder(str(self.work), "readwrite")
        (self.work / "a.txt").write_text("halo\napi_key = sk-proj-abcdefghijklmnopqrstuvwxyz0123456789\n", encoding="utf-8")

    @contextlib.asynccontextmanager
    async def running(self, cid: str):
        """Giliran yang berhenti di tengah: konteks terikat selama blok ini."""
        token = run_context.set_current(run_context.RunContext(conversation_id=cid, task_id=f"t-{cid}"))
        ask = permissions.make_handler(str(self.work), mock.AsyncMock(return_value=None))
        events = self.manager.run_turn(cid, "fake", self.spec(), "stall:", ask)
        try:
            await events.__anext__()
            spec = self.engine.specs[-1]
            yield spec.mcp_endpoint, spec.mcp_token
        finally:
            await self.manager.cancel(cid)
            await events.aclose()
            run_context._current.reset(token)

    async def test_read_tools_are_listed_and_run_like_in_chat(self) -> None:
        async with self.running(self.a) as (url, token), client(url, token) as mcp:
            listed = {tool.name for tool in (await mcp.list_tools()).tools}
            self.assertLessEqual({"read_file", "list_dir", "search_files", "calculate", "web_search", "run_shell"}, listed)
            self.assertLessEqual(listed, tool_registry.names(tool_registry.SELECTABLE))
            failed, result = await call(mcp, "read_file", {"path": str(self.work / "a.txt")})
            self.assertFalse(failed, result)
            self.assertIn("halo", json.dumps(result))
            self.assertNotIn("abcdefghijklmnopqrstuvwxyz", json.dumps(result))

    async def test_tools_that_need_a_card_are_refused_before_they_run(self) -> None:
        async with self.running(self.a) as (url, token), client(url, token) as mcp:
            target = self.work / "baru.txt"
            with mock.patch.object(helpers, "_dispatch_any_tool_call", side_effect=AssertionError("tidak boleh jalan")):
                for name, args in (("write_file", {"path": str(target), "content": "x"}), ("run_shell", {"command": "echo 1"}),
                                   ("memory_save", {"content": "x"})):
                    failed, result = await call(mcp, name, args)
                    self.assertTrue(failed)
                    self.assertIn(result["error"], ("approval_unavailable", "tool_unavailable"), name)
                failed, result = await call(mcp, "request_secret", {})
                self.assertEqual((failed, result["error"]), (True, "tool_unavailable"))
            self.assertFalse(target.exists())

    async def test_a_read_that_would_open_its_own_card_is_refused(self) -> None:
        (self.work / ".env").write_text("RAHASIA=isi-sangat-rahasia", encoding="utf-8")
        async with self.running(self.a) as (url, token), client(url, token) as mcp:
            failed, result = await call(mcp, "read_file", {"path": str(self.work / ".env")})
            self.assertEqual((failed, result["error"]), (True, "approval_unavailable"))
            self.assertNotIn("isi-sangat-rahasia", json.dumps(result))

    async def test_the_token_picks_the_context_and_arguments_cannot(self) -> None:
        def seen(name, args):
            return {"seen": run_context.current().conversation_id}, None

        with mock.patch.object(helpers, "_dispatch_any_tool_call", seen):
            async with self.running(self.a) as first, self.running(self.b) as second:
                for (url, token), own, other in ((first, self.a, self.b), (second, self.b, self.a)):
                    async with client(url, token) as mcp:
                        _, result = await call(mcp, "read_file", {"path": "x", "conversation_id": other})
                        self.assertEqual(result["seen"], own)

    async def test_taint_from_a_call_reaches_the_run(self) -> None:
        def web(name, args):
            run_context.mark_tainted("web_search")
            return {"ok": True}, None

        with mock.patch.object(helpers, "_dispatch_any_tool_call", web):
            async with self.running(self.a) as (url, token), client(url, token) as mcp:
                held = run_context.current()
                await call(mcp, "read_file", {"path": "x"})
                self.assertEqual(held.outcome.get(run_context.TAINT_KEY), "web_search")

    async def test_without_a_running_turn_nothing_is_offered_or_run(self) -> None:
        url, token = await self.session(self.a)
        async with client(url, token) as mcp:
            self.assertEqual((await mcp.list_tools()).tools, [])
            failed, result = await call(mcp, "read_file", {"path": str(self.work / "a.txt")})
            self.assertEqual((failed, result["error"]), (True, "no_running_turn"))

    async def test_tools_can_be_listed_while_the_engine_is_still_starting(self) -> None:
        listed: list[str] = []
        real = self.engine.start

        async def start(spec):
            async with client(spec.mcp_endpoint, spec.mcp_token) as mcp:
                listed.extend(tool.name for tool in (await mcp.list_tools()).tools)
            return await real(spec)

        self.engine.start = start
        await self.turn(self.a)
        self.assertIn("read_file", listed)

    async def test_unbinding_cancels_a_call_in_flight(self) -> None:
        entered, release = threading.Event(), threading.Event()
        self.addCleanup(release.set)

        def slow(name, args):
            entered.set()
            release.wait(30)
            return {"late": True}, None

        with mock.patch.object(helpers, "_dispatch_any_tool_call", slow):
            async with self.running(self.a) as (url, token), client(url, token) as mcp:
                pending = asyncio.create_task(call(mcp, "read_file", {"path": "x"}))
                self.assertTrue(await asyncio.to_thread(entered.wait, 10))
                self.manager._entries[self.a].grant.unbind()
                failed, result = await asyncio.wait_for(pending, 10)
                release.set()
                self.assertEqual((failed, result["error"]), (True, "turn_ended"))


class ClaudeOptionsTests(unittest.TestCase):
    def test_only_the_child_env_holds_the_token(self) -> None:
        spec = SessionSpec(mode="manual", read_only=False, cwd=None, model=None, mcp_endpoint="http://127.0.0.1:5/mcp/ab",
                           mcp_token="token-sangat-rahasia")
        options = claude.build_options(spec)
        self.assertEqual(options["mcp_servers"], {"works": {"type": "http", "url": "http://127.0.0.1:5/mcp/ab",
                                                           "headers": {"Authorization": "Bearer ${WORKS_MCP_TOKEN}"}}})
        self.assertEqual(options["env"]["WORKS_MCP_TOKEN"], "token-sangat-rahasia")
        self.assertGreater(int(options["env"]["MCP_TOOL_TIMEOUT"]), claude.HOOK_SECONDS * 1000 - 1)
        rest = {key: value for key, value in options.items() if key != "env"}
        self.assertNotIn("token-sangat-rahasia", json.dumps(rest, default=str))
        self.assertNotIn("token-sangat-rahasia", repr(spec))
        self.assertTrue(claude.ClaudeEngine.capabilities.mcp_tools)

    def test_without_a_grant_there_is_no_server(self) -> None:
        options = claude.build_options(SessionSpec(mode="manual", read_only=False, cwd=None, model=None))
        self.assertNotIn("mcp_servers", options)
        self.assertFalse(options["env"].get("WORKS_MCP_TOKEN"))


if __name__ == "__main__":
    unittest.main()
