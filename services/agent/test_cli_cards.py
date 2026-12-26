"""Fase 37.3 sesi 2b-1: kartu izin hidup untuk mesin CLI (pipeline chat penuh, mesin tiruan, tanpa model)."""

from __future__ import annotations

import asyncio
import dataclasses
import json
import os
import tempfile
import unittest
from contextlib import aclosing
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from fastapi import HTTPException

import main  # noqa: F401 - mendaftarkan modul yang ditambal `patch_main`
import approval_card
import approval_policy
import approval_rule_card
import automation_pause
import bot_policy
import channels
import offline_stubs
import permissions
import remote_access
import run_context
import run_manager
import tools_local
import work_mode
from chat_pipeline import engine_turn
from cli_engine import live_cards
from cli_engine.registry import registry
from cli_engine.session_manager import sessions
from cli_engine.testing.contract import alive, set_enabled
from cli_engine.testing.fake_engine import FakeEngine
from conversations import set_engine
from routers import approvals as approvals_router
from routers import chat_resume, conversations as conversations_router
from schemas import AskUserQuestionResponseRequest
from store import audit, bot_teams, bots, chat_data, db
from test_support_patching import patch_main
from test_cli_permissions import isolate_instructions

manager = run_manager.manager
REMOTE = SimpleNamespace(scope={"works_channel": channels.CHANNEL_WEB_REMOTE, "works_device": "hp"})
LOCAL = SimpleNamespace(scope={})


def payloads(chunks: list[str]) -> list[dict]:
    out = []
    for chunk in chunks:
        for line in chunk.splitlines():
            if line.startswith("data:"):
                out.append(json.loads(line[5:]))
    return out


async def drain(stream) -> list[dict]:
    async with asyncio.timeout(10):
        async with aclosing(stream):
            return payloads([chunk async for chunk in stream])


def text(frames: list[dict]) -> str:
    return "".join(f.get("text", "") for f in frames if f.get("type") in ("token", "segment_delta"))


def cards(frames: list[dict]) -> list[dict]:
    return [f for f in frames if f.get("type") == "ask_user_question"]


class Case(unittest.IsolatedAsyncioTestCase):
    def setUp(self) -> None:
        db.reset(":memory:")
        self.addCleanup(db.close)
        tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.addCleanup(tmp.cleanup)
        offline_stubs.block(self, "generate", "embed")
        for patcher in (
            mock.patch.object(db, "data_dir", return_value=Path(tmp.name).resolve()),
            mock.patch.dict(registry._engines, clear=True),
            mock.patch.dict(os.environ, {"AI_CANARY_MODE": "all"}),
            patch_main("schedule_summary_refresh", lambda *a, **k: None),
            patch_main("_maybe_generate_title", lambda **k: None),
        ):
            patcher.start()
            self.addCleanup(patcher.stop)
        registry.register(FakeEngine())
        set_enabled("fake", True)
        isolate_instructions(self, Path(tmp.name).resolve())
        approval_policy.clear_session()
        permissions.clear_session_grants()
        self.addCleanup(approval_policy.clear_session)
        self.cid = self.conversation()

    def conversation(self) -> str:
        cid = chat_data.create_conversation()["id"]
        set_engine(cid, "fake", None)
        return cid

    async def asyncTearDown(self) -> None:
        await manager.shutdown()
        await sessions.stop_all()
        manager.runs.clear()

    async def start(self, message: str, cid: str | None = None, channel: str = "desktop"):
        principal = channels.Principal(channel)
        run = await channels.layer.receive_message(principal, message, conversation_id=cid or self.cid)
        return run, await drain(manager.subscribe(run.id))

    async def carded(self, message: str = "ask:say before|echo 1", cid: str | None = None, channel: str = "desktop"):
        run, frames = await self.start(message, cid, channel)
        self.assertEqual(frames[-1]["type"], "ask_user_question", frames)
        self.assertFalse(run.finished)
        return run, frames[-1]

    async def answer(self, pending_id: str, choice: str = approval_card.APPROVE_ID, request=LOCAL):
        body = AskUserQuestionResponseRequest(pending_id=pending_id, answers=[{"question": "Approval", "selected": [choice]}])
        response = await chat_resume.chat_ask_user_response(request, body, "2")
        return response.headers["x-task-id"], response.body_iterator

    async def answered(self, pending_id: str, choice: str = approval_card.APPROVE_ID, request=LOCAL) -> list[dict]:
        _, stream = await self.answer(pending_id, choice, request)
        return await drain(stream)

    async def done(self, run) -> None:
        await asyncio.wait_for(asyncio.shield(run.task), 10)

    async def refused(self, pending_id: str, status: int) -> None:
        with self.assertRaises(HTTPException) as caught:
            await self.answer(pending_id)
        self.assertEqual(caught.exception.status_code, status, caught.exception.detail)

    async def assert_no_card_anywhere(self, run) -> None:
        self.assertEqual(cards(await drain(manager.subscribe(run.id))), [])
        await manager._flush(run)
        self.assertNotIn("ask_user_question", "".join(r["frame"] for r in db.rows("SELECT frame FROM agent_events WHERE task_id = ?", (run.id,))))


class AnswerTests(Case):
    async def test_allow_once_continues_the_same_run_and_keeps_earlier_text(self) -> None:
        run, card = await self.carded()
        self.assertEqual(card["conversation_id"], self.cid)
        self.assertEqual([o["id"] for o in card["questions"][0]["options"]], ["approve", "approve_session", "deny"])
        self.assertEqual(db.rows("SELECT id FROM pending_tool_calls"), [])
        task_id, stream = await self.answer(card["pending_id"])
        frames = await drain(stream)
        self.assertEqual(task_id, run.id)
        self.assertEqual(cards(frames), [])
        self.assertIn("before", text(frames))  # diputar ulang dari awal: desktop memulai akumulator kosong
        self.assertIn("allow", text(frames))
        self.assertEqual(frames[-1]["type"], "response_done")
        await self.done(run)
        await self.assert_no_card_anywhere(run)
        await self.carded("ask:echo 1")  # sekali saja: giliran berikut tetap berkartu

    async def test_allow_for_this_chat_stays_in_this_conversation(self) -> None:
        run, card = await self.carded("ask:echo 1")
        self.assertIn("allow", text(await self.answered(card["pending_id"], approval_card.SESSION_ID)))
        await self.done(run)
        _, frames = await self.start("ask:echo 1")
        self.assertEqual(cards(frames), [])
        self.assertIn("allow", text(frames))
        await self.carded("ask:echo 1", cid=self.conversation())

    async def test_the_chat_grant_holds_until_the_cli_uses_an_outside_tool_by_itself(self) -> None:
        run, card = await self.carded("ask:say x|echo 1|echo 1")  # teks mesin dulu: taint ``cli_engine`` sudah terpasang
        await self.answered(card["pending_id"], approval_card.SESSION_ID)
        await self.done(run)  # perintah kedua jalan tanpa kartu
        run, _ = await self.start("ask:say x|echo 1")
        await self.done(run)
        await self.carded("ask:say x|tool WebFetch|echo 1")  # hanya ``tool_started``: CLI mengizinkannya sendiri

    async def test_deny(self) -> None:
        run, card = await self.carded("ask:echo 1")
        self.assertIn("deny", text(await self.answered(card["pending_id"], approval_card.DENY_ID)))
        self.assertIn("denied", [r["decision"] for r in audit.recent(20)])

    async def test_two_cards_in_a_row(self) -> None:
        run, first = await self.carded("ask:echo 1|echo 2")
        frames = await self.answered(first["pending_id"])
        second = frames[-1]
        self.assertEqual((second["type"], len(cards(frames))), ("ask_user_question", 1), frames)
        self.assertNotEqual(second["pending_id"], first["pending_id"])
        await self.refused(first["pending_id"], 409)
        frames = await self.answered(second["pending_id"], approval_card.DENY_ID)
        self.assertEqual((cards(frames), frames[-1]["type"]), ([], "response_done"))
        self.assertIn("allow deny", text(frames))

    async def test_double_and_concurrent_answers_have_one_winner(self) -> None:
        run, card = await self.carded("ask:echo 1")
        results = await asyncio.gather(
            self.answer(card["pending_id"]), self.answer(card["pending_id"], approval_card.DENY_ID), return_exceptions=True
        )
        won = [r for r in results if isinstance(r, tuple)]
        lost = [r for r in results if isinstance(r, HTTPException)]
        self.assertEqual((len(won), len(lost)), (1, 1), results)
        self.assertEqual(lost[0].status_code, 409)
        await drain(won[0][1])
        await self.refused(card["pending_id"], 409)

    async def test_a_card_only_answers_its_own_conversation(self) -> None:
        first, first_card = await self.carded("ask:echo 1")
        other, other_card = await self.carded("ask:echo 2", cid=self.conversation())
        task_id, stream = await self.answer(first_card["pending_id"])
        self.assertEqual(task_id, first.id)
        await drain(stream)
        self.assertFalse(other.finished)
        self.assertIsNotNone(live_cards.get(other_card["pending_id"]))
        self.assertEqual(cards(await drain(manager.subscribe(other.id)))[0]["pending_id"], other_card["pending_id"])

    async def test_option_not_offered_denies_and_stops(self) -> None:
        run, card = await self.carded("ask:echo 1")
        frames = await self.answered(card["pending_id"], "always_allow")
        await self.done(run)
        self.assertNotIn("allow ", text(frames))
        self.assertEqual([f["code"] for f in frames if f["type"] in ("error", "response_error")], ["permission_handler_error"], frames)


class LifecycleTests(Case):
    async def test_expiry_denies_and_removes_the_card(self) -> None:
        with mock.patch.object(approval_policy, "timeout_seconds", return_value=0.3):
            run, frames = await self.start("ask:echo 1")
            card = cards(frames)[0]
            await self.done(run)
        await self.assert_no_card_anywhere(run)
        self.assertIn("deny", text(await drain(manager.subscribe(run.id))))
        await self.refused(card["pending_id"], 409)

    async def test_stop_while_the_card_is_open(self) -> None:
        run, card = await self.carded("ask:echo 1")
        self.assertTrue(manager.stop(run.id))
        await self.done(run)
        await asyncio.sleep(0.05)
        self.assertEqual(run.status, "cancelled")
        self.assertIsNone(live_cards.get(card["pending_id"]))
        await self.assert_no_card_anywhere(run)
        await self.refused(card["pending_id"], 409)

    async def test_hard_stop_while_the_card_is_open(self) -> None:
        run, card = await self.carded("ask:echo 1")
        manager.stop_full_access()  # giliran Manual: tidak bisa bertindak tanpa kartu, jadi kartunya tetap terbuka (K-14)
        await asyncio.sleep(0)
        self.assertFalse(run.finished)
        self.assertIsNotNone(live_cards.get(card["pending_id"]))
        # Satu-satunya jalan kartu terbuka di run Full access: giliran mulai Full access, turun mode, kartu muncul, naik lagi.
        run.context.outcome[work_mode.TURN_MODE_KEY] = "full_access"
        work_mode.set_mode(self.cid, "full_access")
        manager.stop_full_access()
        await asyncio.sleep(0)
        await self.done(run)
        self.assertEqual(run.status, "cancelled")
        await self.refused(card["pending_id"], 409)

    async def test_delete_denies_and_stops(self) -> None:
        run, card = await self.carded("ask:echo 1")
        self.assertEqual(await conversations_router.cancel_pending_tool_call(card["pending_id"]), {"deleted": True})
        await self.done(run)
        self.assertEqual(run.status, "cancelled")
        await self.refused(card["pending_id"], 409)

    async def test_restart_leaves_no_usable_card(self) -> None:
        run, card = await self.carded("ask:echo 1")
        await manager._flush(run)
        manager.runs.pop(run.id)  # proses baru: tidak ada tugas maupun kartu di memori
        cards_before = dict(live_cards._cards)
        live_cards._cards.clear()
        try:
            frames = await drain(manager.subscribe(run.id))
            self.assertEqual(cards(frames), [], frames)
            self.assertEqual(frames[-1]["status"], "interrupted")
            await self.refused(card["pending_id"], 404)
        finally:
            manager.runs[run.id] = run
            live_cards._cards.update(cards_before)

    async def test_reconnect_while_the_card_is_open(self) -> None:
        run, card = await self.carded()
        async with aclosing(manager.subscribe(run.id)) as stream:
            await stream.__anext__()  # klien putus sesudah frame pertama
        again = await drain(manager.subscribe(run.id, 1))
        self.assertEqual(again[-1]["pending_id"], card["pending_id"])
        seq = live_cards.get(card["pending_id"]).card_seq
        self.assertEqual(await drain(manager.subscribe(run.id, seq)), [])
        self.assertFalse(run.finished)


class FullAccessHardStopTests(Case):
    """Sesi 3: Hard Stop mematikan giliran CLI Full access beserta proses anaknya, di fase mana pun."""

    def setUp(self) -> None:
        super().setUp()
        work_mode.set_mode(self.cid, "full_access")

    async def until(self, ready) -> None:
        async with asyncio.timeout(10):
            while not ready():
                await asyncio.sleep(0.05)

    async def pause(self, run) -> None:
        await asyncio.to_thread(automation_pause.set_paused, True, channel="desktop")
        await self.done(run)
        self.assertEqual(run.status, "cancelled")

    async def test_hard_stop_kills_the_engine_child(self) -> None:
        run = await channels.layer.receive_message(channels.Principal("desktop"), "spawn", conversation_id=self.cid)
        seen: list[str] = []

        async def watch() -> None:
            async with aclosing(manager.subscribe(run.id)) as stream:
                async for chunk in stream:
                    seen.append(chunk)

        watcher = asyncio.create_task(watch())
        await self.until(lambda: text(payloads(seen)).strip().isdigit())
        child = int(text(payloads(seen)))
        self.assertTrue(alive(child))
        await self.pause(run)
        await self.until(lambda: not alive(child))
        await asyncio.wait_for(watcher, 10)

    async def test_hard_stop_while_a_full_access_card_is_open(self) -> None:
        run, card = await self.carded("ask:use mcp__works__marker")
        await self.pause(run)
        self.assertIsNone(live_cards.get(card["pending_id"]))
        await self.refused(card["pending_id"], 409)

    async def test_hard_stop_while_the_cli_is_still_starting(self) -> None:
        folder = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.addCleanup(folder.cleanup)
        pids = Path(folder.name) / "pids.txt"
        script = Path(folder.name) / "slow_cli.py"
        script.write_text(  # menjawab ``--version``, tetapi tidak pernah membalas ``initialize``
            "import os, subprocess, sys, time\n"
            "if '--version' in sys.argv:\n    print('1.0.0')\n    raise SystemExit\n"
            "child = subprocess.Popen([sys.executable, '-c', 'import time; time.sleep(60)'], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL)\n"
            f"open({str(pids)!r}, 'w').write(f'{{os.getpid()}} {{child.pid}}')\n"
            "time.sleep(60)\n",
            encoding="utf-8")
        registry._engines.clear()
        registry.register(FakeEngine(binary=script))
        run = await channels.layer.receive_message(channels.Principal("desktop"), "halo", conversation_id=self.cid)
        await self.until(lambda: pids.is_file() and len(pids.read_text().split()) == 2)
        process, child = map(int, pids.read_text().split())
        self.assertTrue(alive(process) and alive(child))
        await self.pause(run)
        await self.until(lambda: not alive(process) and not alive(child))


class AuthorityTests(Case):
    async def test_web_remote_answers_under_the_same_rules(self) -> None:
        self.assertTrue(remote_access.needs_approval("POST", "/api/chat/ask-user-response"))
        run, card = await self.carded("ask:echo 1", channel=channels.CHANNEL_WEB_REMOTE)
        self.assertIn("allow", text(await self.answered(card["pending_id"], request=REMOTE)))

    async def test_bot_policy_still_decides_who_may_answer(self) -> None:
        run, card = await self.carded("ask:echo 1")
        refusal = bot_policy.BotPolicyError("bot_approval_forbidden", "Bots cannot approve or decide permission cards.", 403)
        with mock.patch.object(bot_policy, "assert_can_decide_approval", side_effect=refusal):
            await self.refused(card["pending_id"], 403)
            with self.assertRaises(HTTPException):
                await conversations_router.cancel_pending_tool_call(card["pending_id"])
        self.assertIsNotNone(live_cards.get(card["pending_id"]))
        self.assertFalse(run.finished)

    async def test_no_always_allow_rule_for_a_live_card(self) -> None:
        run, card = await self.carded("ask:echo 1")
        for call in (
            approvals_router.preview_card_rule(card["pending_id"]),
            approvals_router.create_card_rule(card["pending_id"], approvals_router.CardRuleBody(pattern="echo 1", scope="everywhere"), LOCAL, "2"),
        ):
            with self.assertRaises(HTTPException) as caught:
                await call
            self.assertEqual(caught.exception.status_code, 404, caught.exception.detail)
        self.assertEqual(db.rows("SELECT id FROM approval_rules"), [])

    async def test_channels_without_an_answer_path_get_no_card(self) -> None:
        for channel in (channels.CHANNEL_EMAIL, channels.CHANNEL_WEBHOOK, channels.CHANNEL_SCHEDULER):
            with self.subTest(channel):
                run, frames = await self.start("ask:echo 1", cid=self.conversation(), channel=channel)
                self.assertEqual(cards(frames), [])
                self.assertTrue(run.finished)

    async def test_ordinary_turn_is_unchanged(self) -> None:
        run, frames = await self.start("halo")
        self.assertEqual((text(frames), frames[-1]["type"], cards(frames)), ("halo", "response_done", []))


class CardRunMatchingTests(Case):
    """Temuan 37.3: kebijakan Bot mengganti konteks giliran (``dataclasses.replace``), jadi run dicocokkan lewat ``outcome`` miliknya."""

    async def asking(self, conversation_id: str, seen: dict, name: str, **kwargs):
        async def stream():
            run_context.set_current(dataclasses.replace(run_context.current(), team_id="t", bot_id="b"))
            approval = tools_local.build_approval("run_shell", {"command": name, "cwd": "."}, name, name)
            seen[name] = await live_cards.ask(approval)
            yield 'data: {"type": "response_done"}\n\n'

        return await manager.start("chat", stream(), conversation_id=conversation_id, **kwargs)

    async def test_each_replaced_context_holds_only_its_own_run(self) -> None:
        seen: dict = {}
        other = self.conversation()
        runs = {
            "main": await self.asking(self.cid, seen, "main"),
            "side": await self.asking(self.cid, seen, "side", side_chat_id="tab-1"),
            "other": await self.asking(other, seen, "other"),
        }
        async with asyncio.timeout(10):
            while len(live_cards._cards) < 3 and not any(run.finished for run in runs.values()):
                await asyncio.sleep(0.01)
        owners = {card.approval["args"]["command"]: card.run for card in live_cards._cards.values()}
        self.assertEqual(owners, runs)
        self.assertEqual(live_cards.waiting(self.cid).run, runs["main"])
        for run in runs.values():
            manager.stop(run.id)

    async def test_a_context_of_no_live_run_fails_closed(self) -> None:
        await self.asking(self.cid, {}, "main")
        token = run_context.set_current(run_context.RunContext(channel="desktop", conversation_id=self.cid))
        self.addCleanup(run_context._current.reset, token)
        with self.assertRaises(RuntimeError):
            await live_cards.ask(tools_local.build_approval("run_shell", {"command": "x", "cwd": "."}, "x", "x"))


class BotCardTests(Case):
    async def test_a_card_opens_and_answers_in_a_bot_conversation(self) -> None:
        tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)  # di luar data Works: folder di bawahnya terlindungi
        self.addCleanup(tmp.cleanup)
        work = Path(tmp.name).resolve()
        audit.add_folder(str(work), "readwrite")
        team = bot_teams.create_team("video", "Video", allowed_folders=[str(work)], allowed_tools=["run_shell"], default_work_mode="manual")
        bot = bots.create_bot(team["id"], "editor", "Editor")
        db.execute("UPDATE conversations SET team_id = ?, bot_id = ?, work_folder = ? WHERE id = ?", (team["id"], bot["id"], str(work), self.cid))
        run, card = await self.carded("ask:echo 1")
        self.assertIn("allow", text(await self.answered(card["pending_id"])))
        await self.done(run)

if __name__ == "__main__":
    unittest.main()
