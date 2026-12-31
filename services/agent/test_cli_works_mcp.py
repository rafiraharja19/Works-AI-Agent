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
from fastapi import HTTPException
from mcp.client.session import ClientSession
from mcp.client.streamable_http import streamable_http_client

import approval_card
import approval_policy
import bot_kickoff
import bot_policy
import channels
import run_context
import tool_registry
import tools_local
import tools_memory
import work_mode
from chat_pipeline import helpers
from cli_engine import claude, live_cards, permissions
from cli_engine.base import EngineError, EngineProtocolError, SessionSpec
from cli_engine.events import EngineEvent
from cli_engine.registry import Registry, registry
from cli_engine.session_manager import SessionManager, sessions
from cli_engine.testing.contract import set_enabled
from cli_engine.testing.fake_engine import FakeEngine
from mcp_serve import Gate
from store import audit, bot_teams, bots, db
from test_cli_cards import Case as PipelineCase, manager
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
        own = Registry()
        self.engine = self.engine_class()
        own.register(self.engine)
        set_enabled("fake", True)
        self.manager = SessionManager(own)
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
    async with httpx2.AsyncClient(headers={"Authorization": f"Bearer {token}"}, trust_env=False, timeout=30) as http:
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
    async def running(self, cid: str, policy: object = None):
        """Giliran yang berhenti di tengah: konteks terikat selama blok ini."""
        token = run_context.set_current(run_context.RunContext(conversation_id=cid, task_id=f"t-{cid}", bot_policy=policy))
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
            self.assertLessEqual(listed, tool_registry.names(tool_registry.SELECTABLE) | set(tool_registry.CLI_CATALOG))
            failed, result = await call(mcp, "read_file", {"path": str(self.work / "a.txt")})
            self.assertFalse(failed, result)
            self.assertIn("halo", json.dumps(result))
            self.assertNotIn("abcdefghijklmnopqrstuvwxyz", json.dumps(result))

    async def test_a_bot_turn_offers_and_runs_only_what_its_policy_allows(self) -> None:
        policy = bot_policy.EffectiveBotPolicy(
            team_id="t1", bot_id="b1", channel="desktop", is_boss=False, allowed_tools=frozenset({"calculate"}), allowed_skills=frozenset(),
            allowed_mcp=frozenset(), folder_grants=(), work_mode="manual", engine="works", model=None, model_fallback_to_routing=False,
            style="", global_max_usd_per_month=None, team_max_usd_per_month=None, bot_max_usd_per_month=None, fields={},
        )
        async with self.running(self.a, policy) as (url, token), client(url, token) as mcp:
            self.assertEqual({tool.name for tool in (await mcp.list_tools()).tools}, {"calculate"})
            failed, result = await call(mcp, "run_shell", {"command": "echo 1"})
            self.assertEqual((failed, result["error"]), (True, "tool_unavailable"))

    async def test_propose_bot_stays_closed_even_when_chat_would_offer_it(self) -> None:
        with mock.patch.object(bot_kickoff, "new_bot_available", return_value=True):
            async with self.running(self.a) as (url, token), client(url, token) as mcp:
                self.assertNotIn("propose_bot", {tool.name for tool in (await mcp.list_tools()).tools})
                failed, result = await call(mcp, "propose_bot", {"name": "X"})
                self.assertEqual((failed, result["error"]), (True, "tool_unavailable"))
        self.assertNotIn("mcp__works__propose_bot", permissions.WORKS_TOOLS)

    async def test_a_bot_mode_lowered_mid_turn_applies_to_the_next_call(self) -> None:
        team = bot_teams.create_team("mcp", "Mcp", default_work_mode="auto", allowed_tools=["memory_save"])
        bot = bots.create_bot(team["id"], "one", "One")
        db.execute("UPDATE conversations SET team_id = ?, bot_id = ? WHERE id = ?", (team["id"], bot["id"], self.a))
        policy = bot_policy.resolve(team["id"], bot["id"], "desktop")
        async with self.running(self.a, policy) as (url, token), client(url, token) as mcp:
            _, before = await call(mcp, "memory_save", {"content": "x"})
            self.assertEqual(before["error"], "approval_unavailable")
            bot_teams.update_team(team["id"], default_work_mode="plan")
            failed, after = await call(mcp, "memory_save", {"content": "x"})
            self.assertTrue(failed)
            self.assertEqual(after["error"], "tool_unavailable")  # Plan: tool tulis hilang dari giliran yang sedang jalan

    async def test_without_a_run_that_can_show_a_card_nothing_is_changed(self) -> None:
        async with self.running(self.a) as (url, token), client(url, token) as mcp:
            target = self.work / "baru.txt"
            with mock.patch.object(tools_local, "_execute_approved", side_effect=AssertionError("tidak boleh jalan")):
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


def asked(name: str, data: dict | None = None) -> EngineEvent:
    return EngineEvent("permission_request", {"request_id": "r1", "name": name, "kind": "mcp", "input": data or {}})


class PermissionTests(Case):
    """``mcp__works__<tool>`` lolos vonis CLI (kartunya ada di listener); selain itu tidak."""

    def setUp(self) -> None:
        super().setUp()
        token = run_context.set_current(run_context.RunContext(conversation_id=self.a, task_id="t1"))
        self.addCleanup(run_context._current.reset, token)
        self.ask = mock.AsyncMock(return_value=[{"selected": [approval_card.DENY_ID]}])
        self.handler = permissions.make_handler(str(self.work), self.ask)

    async def test_without_a_valid_grant_a_works_tool_is_refused(self) -> None:
        grant = self.manager.works.issue(self.a)
        for label, current in (("tanpa grant", None), ("belum terikat", grant)):
            with self.subTest(label):
                self.handler.grant = current
                self.assertEqual(await self.handler(asked("mcp__works__write_file")), "deny")
        grant.bind("x")
        self.handler.grant = grant
        self.assertEqual(await self.handler(asked("mcp__works__write_file")), "allow")
        self.manager.works.revoke(grant)
        self.assertEqual(await self.handler(asked("mcp__works__write_file")), "deny")
        self.ask.assert_not_awaited()

    async def test_lookalike_names_keep_the_cli_card(self) -> None:
        self.handler.grant = self.manager.works.issue(self.a)
        self.handler.grant.bind("x")
        names = ("mcp__works2__write_file", "mcp__Works__write_file", "mcp__plugin_p_works__write_file", "mcp__works__srv__write_file",
                 "mcp__works__request_secret", "mcp__works__write_file ", "write_file")
        for name in names:
            with self.subTest(name):
                self.ask.reset_mock()
                self.assertEqual(await self.handler(asked(name)), "deny")
                self.assertEqual(self.ask.await_args.args[0]["tool"], "tool_gate")

    async def test_a_works_tool_does_not_count_as_outside_content_for_the_cli(self) -> None:
        self.handler.grant = self.manager.works.issue(self.a)
        self.handler.grant.bind("x")
        await self.handler(asked("mcp__works__write_file"))
        self.handler.observe(EngineEvent("tool_started", {"name": "mcp__works__write_file", "kind": "mcp", "input": {}}))
        self.assertIsNone(self.handler.outside())


class CardCase(PipelineCase):
    """Satu giliran pipeline chat yang mesinnya diam, sehingga klien MCP bisa memanggil tool di tengahnya."""

    def setUp(self) -> None:
        super().setUp()
        patched = mock.patch.dict(os.environ, {"WORKS_TELEGRAM_EXEC": "1"})
        patched.start()
        self.addCleanup(patched.stop)
        os.environ.pop("WORKS_DISABLE_LOCAL_ACCESS", None)
        tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.addCleanup(tmp.cleanup)
        self.work = Path(tmp.name).resolve()
        audit.add_folder(str(self.work), "readwrite")
        self.engine = McpEngine()
        registry._engines.pop("fake")  # dict ini sudah ditambal ``PipelineCase``
        registry.register(self.engine)

    @contextlib.asynccontextmanager
    async def turn_open(self, channel: str = "desktop", ident: str = ""):
        before = len(self.engine.specs)
        run = await channels.layer.receive_message(channels.Principal(channel, ident), "stall:", conversation_id=self.cid)
        try:
            async with asyncio.timeout(20):
                while len(self.engine.specs) == before or not sessions._entries[self.cid].grant.dispatch:
                    await asyncio.sleep(0.05)
                # Baris pertama mesin ("stall") menandai giliran tercemar; tanpa menunggunya, tool bisa mendahului tanda itu.
                while not sessions._entries[self.cid].grant.context.run(run_context.tainted_by):
                    await asyncio.sleep(0.05)
            spec = self.engine.specs[-1]
            async with client(spec.mcp_endpoint, spec.mcp_token) as mcp:
                yield run, mcp
        finally:
            manager.stop(run.id)
            await asyncio.wait({run.task}, timeout=10)

    def call_later(self, mcp: ClientSession, name: str, args: dict) -> asyncio.Task:
        return asyncio.create_task(call(mcp, name, args))

    async def next_card(self):
        async with asyncio.timeout(20):
            while (card := live_cards.waiting(self.cid)) is None:
                await asyncio.sleep(0.02)
        return card

    def press(self, card, choice: str = "approve") -> None:
        live_cards.answer(card, [{"question": "Approval", "selected": [choice]}], channels.Principal("desktop", ""))


class CardTests(CardCase):
    """Fase 37.4 langkah 5: panggilan tool berefek lewat MCP menunggu kartu pemilik (pipeline chat penuh, mesin tiruan)."""

    async def test_full_access_waits_for_the_card_then_runs_exactly_what_was_shown(self) -> None:
        work_mode.set_mode(self.cid, "full_access", channel="desktop")
        target = self.work / "baru.txt"
        async with self.turn_open() as (run, mcp):
            pending = self.call_later(mcp, "write_file", {"path": str(target), "content": "isi kartu"})
            card = await self.next_card()
            question = card.questions[0]
            self.assertIn(str(target), question["question"])
            self.assertEqual([o["id"] for o in question["options"]], ["approve", "deny"])
            self.assertFalse(pending.done())
            self.assertFalse(target.exists())
            self.press(card)
            failed, result = await pending
        self.assertFalse(failed, result)
        self.assertEqual(target.read_text(encoding="utf-8"), "isi kartu")

    async def test_one_call_shows_exactly_one_card(self) -> None:
        made: list = []
        real = permissions.make_handler

        def capture(cwd, ask):
            made.append(real(cwd, ask))
            return made[-1]

        target = self.work / "x.txt"
        with mock.patch.object(permissions, "make_handler", capture), mock.patch.object(live_cards, "ask", wraps=live_cards.ask) as shown:
            async with self.turn_open() as (run, mcp):
                async with asyncio.timeout(20):
                    while made[-1].grant is None:  # diisi sesudah ``engine.start`` kembali
                        await asyncio.sleep(0.02)
                self.assertEqual(await made[-1](asked("mcp__works__write_file", {"path": str(target), "content": "x"})), "allow")
                self.assertEqual(shown.await_count, 0)
                pending = self.call_later(mcp, "write_file", {"path": str(target), "content": "x"})
                self.press(await self.next_card())
                self.assertFalse((await pending)[0])
        self.assertEqual(shown.await_count, 1)

    async def test_allow_rules_and_session_grants_still_card_and_deny_stops(self) -> None:
        approval_policy.add_rule("allow", "run_shell", "echo hai")
        approval_policy.remember_session("write_file", {"path": str(self.work / "a.txt")}, self.cid)
        with mock.patch.object(tools_local, "_execute_approved", side_effect=AssertionError("tidak boleh jalan")):
            async with self.turn_open() as (run, mcp):
                for name, args in (("run_shell", {"command": "echo hai", "cwd": str(self.work)}), ("write_file", {"path": str(self.work / "x.txt"), "content": "x"}),
                                   ("memory_save", {"content": "pemilik suka teh"})):
                    with self.subTest(name):
                        pending = self.call_later(mcp, name, args)
                        self.press(await self.next_card(), "deny")
                        failed, result = await pending
                        self.assertEqual((failed, result["error"]), (True, "denied_by_user"))
        self.assertFalse((self.work / "x.txt").exists())

    async def test_a_saved_memory_keeps_the_scope_of_its_conversation(self) -> None:
        async with self.turn_open() as (run, mcp):
            pending = self.call_later(mcp, "memory_save", {"content": "rapat tim setiap Jumat"})
            self.press(await self.next_card())
            failed, result = await pending
        self.assertFalse(failed, result)
        sources = [row["source_conversation_id"] for row in db.rows("SELECT source_conversation_id FROM agent_memories")]
        self.assertEqual(sources, [self.cid])

    async def approve_memory(self, mcp: ClientSession, content: str) -> dict:
        pending = self.call_later(mcp, "memory_save", {"content": content})
        self.press(await self.next_card())
        failed, result = await pending
        self.assertFalse(failed, result)
        return result

    def saved_memories(self) -> list:
        return [row["content"] for row in db.rows("SELECT content FROM agent_memories")]

    async def test_a_memory_cut_off_on_the_card_still_waits_in_the_queue(self) -> None:
        content = "rapat " * 80
        async with self.turn_open() as (run, mcp):
            result = await self.approve_memory(mcp, content)
        self.assertEqual(result["status"], "pending_owner_approval")
        self.assertEqual(self.saved_memories(), [])

    async def test_the_approval_does_not_carry_over_to_a_call_without_a_card(self) -> None:
        async with self.turn_open() as (run, mcp):
            await self.approve_memory(mcp, "teh tanpa gula")
            grant = sessions._entries[self.cid].grant
            later, _ = await grant.run(lambda: asyncio.to_thread(tools_memory.dispatch_memory_tool_call, "memory_save", {"content": "kopi hitam"}))
        self.assertEqual(later["status"], "pending_owner_approval")
        self.assertEqual(self.saved_memories(), ["teh tanpa gula"])

    def test_the_approval_covers_one_call_with_the_shown_arguments_only(self) -> None:
        def save(content: str) -> dict:
            return tools_memory.dispatch_memory_tool_call("memory_save", {"content": content})[0]

        token = run_context.set_current(run_context.RunContext(conversation_id=self.cid, task_id="t-izin"))
        try:
            run_context.mark_tainted("web")  # chat biasa sesudah membaca web: B1 tetap antre
            self.assertEqual(save("fakta satu")["status"], "pending_owner_approval")
            with tools_memory.owner_saw({"content": "fakta dua"}):
                self.assertEqual(save("fakta lain")["status"], "pending_owner_approval")
                self.assertNotIn("status", save("fakta dua"))
                self.assertEqual(save("fakta dua")["status"], "pending_owner_approval")
        finally:
            run_context._current.reset(token)
        self.assertEqual(self.saved_memories(), ["fakta dua"])

    async def test_an_approved_tool_without_its_own_card_runs_once(self) -> None:
        ran = []
        async with self.turn_open() as (run, mcp):
            with mock.patch.object(helpers, "_dispatch_any_tool_call", lambda name, args: (ran.append((name, args)) or {"ok": True}, None)):
                pending = self.call_later(mcp, "memory_save", {"content": "teh"})
                self.press(await self.next_card())
                self.assertEqual(await pending, (False, {"ok": True}))
        self.assertEqual(ran, [("memory_save", {"content": "teh"})])

    async def test_a_session_answer_that_was_not_offered_denies(self) -> None:
        async with self.turn_open() as (run, mcp):
            pending = self.call_later(mcp, "write_file", {"path": str(self.work / "x.txt"), "content": "x"})
            self.press(await self.next_card(), approval_card.SESSION_ID)
            self.assertEqual((await pending)[1]["error"], "denied_by_user")
        self.assertFalse((self.work / "x.txt").exists())

    async def test_an_unanswered_card_is_a_no(self) -> None:
        async with self.turn_open() as (run, mcp):
            with mock.patch("approval_policy.timeout_seconds", return_value=0.3):
                failed, result = await call(mcp, "write_file", {"path": str(self.work / "x.txt"), "content": "x"})
            self.assertEqual((failed, result["error"]), (True, "approval_timeout"))
            self.assertIsNone(live_cards.waiting(self.cid))
        self.assertFalse((self.work / "x.txt").exists())

    async def test_two_calls_get_one_card_at_a_time(self) -> None:
        async with self.turn_open() as (run, mcp):
            both = [self.call_later(mcp, "write_file", {"path": str(self.work / f"{n}.txt"), "content": n}) for n in ("1", "2")]
            for _ in both:
                card = await self.next_card()
                self.assertEqual(len(live_cards._cards), 1)
                self.press(card)
            for failed, result in await asyncio.gather(*both):
                self.assertFalse(failed, result)

    async def test_a_read_that_needs_its_own_card_waits_for_it(self) -> None:
        (self.work / ".env").write_text("RAHASIA=isi-sangat-rahasia", encoding="utf-8")
        async with self.turn_open() as (run, mcp):
            pending = self.call_later(mcp, "read_file", {"path": str(self.work / ".env")})
            self.press(await self.next_card(), "deny")
            failed, result = await pending
        self.assertEqual((failed, result["error"]), (True, "denied_by_user"))

    async def test_waiting_for_the_owner_does_not_use_the_turn_time(self) -> None:
        with mock.patch.object(sessions, "limits", dataclasses.replace(sessions.limits, turn_seconds=5.0)):
            async with self.turn_open() as (run, mcp):
                pending = self.call_later(mcp, "write_file", {"path": str(self.work / "x.txt"), "content": "x"})
                card = await self.next_card()
                await asyncio.sleep(6.0)
                self.assertFalse(run.finished)
                self.press(card)
                self.assertFalse((await pending)[0])

    async def test_a_turn_without_cards_still_times_out(self) -> None:
        with mock.patch.object(sessions, "limits", dataclasses.replace(sessions.limits, turn_seconds=1.0)):
            async with self.turn_open() as (run, mcp):
                await asyncio.wait_for(asyncio.shield(run.task), 10)

    async def test_plan_switched_on_while_the_card_is_open_still_blocks(self) -> None:
        for name, args in (("write_file", {"path": str(self.work / "x.txt"), "content": "x"}), ("memory_save", {"content": "teh"})):
            with self.subTest(name):
                work_mode.set_mode(self.cid, "manual", channel="desktop")
                async with self.turn_open() as (run, mcp):
                    pending = self.call_later(mcp, name, args)
                    card = await self.next_card()
                    work_mode.set_mode(self.cid, "plan", channel="desktop")
                    self.press(card)
                    failed, result = await pending
                    self.assertEqual((failed, result["error"]), (True, "plan_mode_blocked"))
        self.assertFalse((self.work / "x.txt").exists())

    async def test_stop_reaches_a_tool_that_is_already_running(self) -> None:
        entered, stopped = threading.Event(), []

        def shell(args):
            event = run_context.current().cancel_event  # yang dibaca executor untuk mematikan proses
            entered.set()
            stopped.append(event.wait(15))
            return {"ok": True}

        with mock.patch.object(tools_local, "_do_shell", shell):
            async with self.turn_open() as (run, mcp):
                pending = self.call_later(mcp, "run_shell", {"command": "echo hai", "cwd": str(self.work)})
                self.press(await self.next_card())
                self.assertTrue(await asyncio.to_thread(entered.wait, 10))
                manager.stop(run.id)
                await asyncio.wait({pending}, timeout=10)
                async with asyncio.timeout(10):
                    while not stopped:
                        await asyncio.sleep(0.05)
        self.assertEqual(stopped, [True])

    async def test_hard_stop_closes_the_card_and_nothing_runs(self) -> None:
        target = self.work / "x.txt"
        async with self.turn_open() as (run, mcp):
            pending = self.call_later(mcp, "write_file", {"path": str(target), "content": "x"})
            card = await self.next_card()
            manager.stop(run.id)
            sessions.stop_full_access()
            await asyncio.wait({pending}, timeout=10)
            self.assertIsNone(live_cards.get(card.id))
        self.assertFalse(target.exists())


class ChannelCardTests(CardCase):
    """Telegram dan WhatsApp: hanya kartu yang tampil utuh yang bisa disetujui."""

    async def press_from(self, channel: str, ident: str, card, choice: str = "approve"):
        return await channels.layer.answer_approval(channels.Principal(channel, ident), card.id,
                                                    [{"question": "Approval", "selected": [choice]}], protocol="1")

    async def test_a_card_that_shows_everything_can_be_approved_from_the_chat(self) -> None:
        async with self.turn_open(channels.CHANNEL_TELEGRAM, "42") as (run, mcp):
            pending = self.call_later(mcp, "run_shell", {"command": "echo hai", "cwd": str(self.work)})
            card = await self.next_card()
            self.assertFalse(card.questions[0].get("channel_deny_only"))
            await self.press_from(channels.CHANNEL_TELEGRAM, "42", card)
            self.assertFalse((await pending)[0])

    async def test_hidden_content_can_only_be_denied_from_the_chat(self) -> None:
        (self.work / "x.txt").write_text("lama\n", encoding="utf-8")  # isi panjang di bawah terpangkas di kartu
        for name, args in (("write_file", {"path": str(self.work / "x.txt"), "content": "baris panjang\n" * 5000, "overwrite": True}), ("memory_save", {"content": "x"})):
            with self.subTest(name):
                async with self.turn_open(channels.CHANNEL_WHATSAPP, "62") as (run, mcp):
                    pending = self.call_later(mcp, name, args)
                    card = await self.next_card()
                    self.assertTrue(card.questions[0].get("channel_deny_only"), card.questions)
                    with self.assertRaises(HTTPException):
                        await self.press_from(channels.CHANNEL_WHATSAPP, "62", card)
                    await self.press_from(channels.CHANNEL_WHATSAPP, "62", card, "deny")
                    self.assertEqual((await pending)[1]["error"], "denied_by_user")
                self.assertEqual((self.work / "x.txt").read_text(encoding="utf-8"), "lama\n")


class ClaudeOptionsTests(unittest.TestCase):
    def test_no_other_mcp_server_can_reach_the_session(self) -> None:
        for endpoint, token, servers in ((None, None, []), ("http://127.0.0.1:5/mcp/ab", "t", ["works"])):
            options = claude.build_options(SessionSpec(mode="manual", read_only=False, cwd=None, model=None, mcp_endpoint=endpoint, mcp_token=token))
            self.assertIs(options["strict_mcp_config"], True)  # konfigurasi MCP proyek, pengguna, dan plugin diabaikan CLI
            self.assertEqual(list(options.get("mcp_servers", {})), servers)
        for foreign in ("mcp__srv__write_file", "mcp__plugin_p_works__write_file", "mcp__works2__write_file"):
            translator = claude.Translator(["Read"])
            with self.subTest(foreign), self.assertRaises(EngineProtocolError):
                translator.feed(claude.from_stream_json({"type": "system", "subtype": "init", "tools": ["Read", foreign]}))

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
