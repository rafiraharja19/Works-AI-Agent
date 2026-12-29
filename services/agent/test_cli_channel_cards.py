"""Fase 37.3 sesi 2b-2: kartu izin mesin CLI lewat Telegram dan WhatsApp (mesin tiruan, klien kanal tiruan, tanpa jaringan)."""

from __future__ import annotations

import asyncio
import os
import unittest
from unittest import mock

from fastapi import HTTPException

import approval_card
import channels
import folder_gate
import run_manager
import telegram_gateway as tg
import whatsapp_gateway as wg
from cli_engine import live_cards, permissions as cli_permissions
from routers import admin
from store import chat_data, db, remote
import secret_store
from store import whatsapp as wa_store
from conversations import set_engine
from test_cli_cards import LOCAL, Case, cards, drain, manager, text
from test_telegram_gateway import FakeClient, OWNER, STRANGER, callback, message
from test_whatsapp import OWNER as WA_OWNER, FakeSidecar, dm

TG = channels.CHANNEL_TELEGRAM
WA = channels.CHANNEL_WHATSAPP


def answers(choice: str) -> list[dict]:
    return [{"question": "Approval", "selected": [choice]}]


def outside_call(*_):
    args = {"tool": "read_file", "args": {"path": r"C:\else\a.txt"}, "paths": [r"C:\else\a.txt"], "grant_dir": r"C:\else", "access": "read"}
    return cli_permissions._Call("outside_access", args, r"Read outside your allowed folders: C:\else\a.txt", "This path is not in an allowed folder:\nC:\\else\\a.txt")


class ChannelCase(Case):
    def setUp(self) -> None:
        super().setUp()
        shell = mock.patch.dict(os.environ, {"WORKS_TELEGRAM_EXEC": "1", "AI_CONVERSATION_TREE": "on"})  # runner tes mematikan pohon; produksi menyalakannya
        shell.start()
        self.addCleanup(shell.stop)

    async def chat(self, message: str = "ask:say before|echo 1", channel: str = TG, ident: str = "42", cid: str | None = None):
        run = await channels.layer.receive_message(channels.Principal(channel, ident), message, conversation_id=cid or self.cid)
        return run, await drain(manager.subscribe(run.id))

    async def card(self, message: str = "ask:say before|echo 1", channel: str = TG, ident: str = "42", cid: str | None = None):
        run, frames = await self.chat(message, channel, ident, cid)
        self.assertEqual(frames[-1]["type"], "ask_user_question", frames)
        return run, frames[-1]

    async def say(self, pending_id: str, choice: str = approval_card.APPROVE_ID, channel: str = TG, ident: str = "42"):
        return await channels.layer.answer_approval(channels.Principal(channel, ident), pending_id, answers(choice), protocol="1")

    async def no(self, pending_id: str, status: int, choice: str = approval_card.APPROVE_ID, channel: str = TG, ident: str = "42") -> str:
        with self.assertRaises(HTTPException) as caught:
            await self.say(pending_id, choice, channel, ident)
        self.assertEqual(caught.exception.status_code, status, caught.exception.detail)
        return str(caught.exception.detail)

    async def rest(self, run) -> str:
        return text(await drain(channels.layer.subscribe(run.id, run.answered_seq)))


class LayerTests(ChannelCase):
    async def test_the_card_is_found_answered_once_and_earlier_text_is_not_repeated(self) -> None:
        for channel in (TG, WA):
            with self.subTest(channel):
                cid = self.conversation()
                run, card = await self.card(channel=channel, cid=cid)
                pending = await channels.layer.pending_approval(cid)
                self.assertEqual(pending["id"], card["pending_id"])
                self.assertIsNone(await channels.layer.pending_approval(self.conversation()))
                resumed = await self.say(card["pending_id"], channel=channel)
                self.assertEqual(resumed.id, run.id)
                after = await self.rest(run)
                self.assertIn("allow", after)
                self.assertNotIn("before", after)
                await self.no(card["pending_id"], 409, channel=channel)
                self.assertIsNone(await channels.layer.pending_approval(cid))

    async def test_only_the_owner_of_that_chat_can_answer(self) -> None:
        run, card = await self.card()
        for channel, ident in ((TG, "43"), (WA, "42"), (channels.CHANNEL_EMAIL, "42"), (channels.CHANNEL_WEBHOOK, "42"), (channels.CHANNEL_SCHEDULER, "42")):
            with self.subTest(channel=channel, ident=ident):
                await self.no(card["pending_id"], 403, channel=channel, ident=ident)
        self.assertIsNotNone(live_cards.get(card["pending_id"]))
        await self.say(card["pending_id"])

    async def test_channels_cannot_answer_a_desktop_card(self) -> None:
        run, card = await self.card("ask:echo 1", channel="desktop", ident="")
        await self.no(card["pending_id"], 403)
        self.assertIsNotNone(live_cards.get(card["pending_id"]))

    async def test_an_expired_card_is_refused(self) -> None:
        with mock.patch("approval_policy.timeout_seconds", return_value=0.3):
            run, card = await self.card("ask:echo 1")
            await self.done(run)
        self.assertIsNone(live_cards.get(card["pending_id"]))
        with self.assertRaises(HTTPException):
            await self.say(card["pending_id"])

    async def test_an_answer_after_the_wait_ended_is_refused(self) -> None:
        run, card = await self.card("ask:echo 1")
        live_cards.get(card["pending_id"]).answers.cancel()  # kedaluwarsa sudah membatalkan tunggu, kartu belum sempat ditutup
        await self.no(card["pending_id"], 409)

    async def test_secret_cards(self) -> None:
        for channel in (channels.CHANNEL_EMAIL, channels.CHANNEL_WEBHOOK, channels.CHANNEL_SCHEDULER):
            with self.subTest(channel):
                _, frames = await self.chat("ask:cat .env", channel=channel, cid=self.conversation())
                self.assertEqual(cards(frames), [])
        for origin in ("email", "webhook"):
            with self.subTest(origin=origin):
                cid = chat_data.create_conversation(origin)["id"]
                set_engine(cid, "fake", None)
                _, frames = await self.chat("ask:cat .env", cid=cid)
                self.assertEqual(cards(frames), [])
        _, card = await self.card("ask:cat .env")
        self.assertEqual([o["id"] for o in card["questions"][0]["options"]], ["approve", "deny"])

    async def test_no_card_when_telegram_shell_is_off(self) -> None:
        os.environ["WORKS_TELEGRAM_EXEC"] = "0"
        for command in ("ask:echo 1", "ask:cat .env"):
            with self.subTest(command):
                _, frames = await self.chat(command, cid=self.conversation())
                self.assertEqual(cards(frames), [])

    async def test_outside_access_needs_the_windows_dialog(self) -> None:
        with mock.patch.object(cli_permissions, "_map", outside_call):
            run, card = await self.card("ask:echo 1")
            self.assertTrue(card["questions"][0]["desktop_only"])
            self.assertIn("desktop_confirmation_required", await self.no(card["pending_id"], 403))
            self.assertIn("desktop_confirmation_required", await self.no(card["pending_id"], 403, approval_card.SESSION_ID))
            with mock.patch.object(folder_gate, "card_confirmed", return_value=False):
                with self.assertRaises(HTTPException) as caught:
                    await self.answer(card["pending_id"])
                self.assertEqual(caught.exception.status_code, 403)
            self.assertIsNotNone(live_cards.get(card["pending_id"]))
            approval, conversation_id = admin._waiting_card(card["pending_id"])  # jalur dialog Windows di desktop
            self.assertEqual((approval["tool"], conversation_id), ("outside_access", self.cid))
            await self.say(card["pending_id"], approval_card.DENY_ID)
            self.assertIn("deny", await self.rest(run))

    async def test_a_card_that_cannot_be_shown_whole_can_only_be_denied(self) -> None:
        for channel, command in ((TG, "echo " + "x" * 5000), (WA, "echo " + "x" * 4000), (WA, "echo ```a")):
            with self.subTest(channel=channel, command=command[:20]):
                cid = self.conversation()
                run, card = await self.card(f"ask:{command}", channel=channel, cid=cid)
                self.assertTrue(card["questions"][0].get("channel_deny_only"))
                await self.no(card["pending_id"], 403, channel=channel)
                await self.say(card["pending_id"], approval_card.DENY_ID, channel=channel)
                await self.done(run)
        _, card = await self.card("ask:echo 1", cid=self.conversation())
        self.assertNotIn("channel_deny_only", card["questions"][0])

    def test_only_exact_visible_text_counts_as_shown_whole(self) -> None:
        def approval(command: str, shown: str, tool: str = "run_shell") -> dict:
            args = {"command": command, "cwd": "C:\\w"}
            return {"tool": tool, "args": args, "question": {"questions": [{"question": f"$ {shown}\n\nFolder: C:\\w"}]}}

        whole = live_cards._shown_whole
        self.assertTrue(whole(approval("echo a\r\nb", "echo a\r\nb"), "telegram"))
        for command in ("echo a\u202eb", "echo a\rb", "echo a\u200bb", "echo [REDACTED]"):
            self.assertFalse(whole(approval(command, command), "telegram"), repr(command))
        self.assertFalse(whole(approval("echo 1 && rm x", "echo 1"), "telegram"))
        self.assertFalse(whole(approval("echo 1", "echo 1", tool="tool_gate"), "telegram"))

    async def test_a_long_command_stays_approvable_on_the_desktop(self) -> None:
        _, card = await self.card("ask:echo " + "x" * 5000, channel="desktop", ident="")
        self.assertNotIn("channel_deny_only", card["questions"][0])
        await self.answered(card["pending_id"], request=LOCAL)


class TelegramTests(ChannelCase):
    def setUp(self) -> None:
        super().setUp()
        remote.update_settings({"telegram_allowed_ids": [OWNER]})
        remote.limiter.reset()
        remote.set_chat_conversation(OWNER, self.cid)
        self.client = FakeClient()
        self.gateway = tg.TelegramGateway(self.client, channel_layer=channels.layer)

    async def ask(self, command: str = "ask:say before|echo 1") -> str:
        await self.gateway.handle_update(message(OWNER, command))
        sent = self.client.sent()[-1]
        self.assertIn("reply_markup", sent, self.client.texts())
        return sent["reply_markup"]["inline_keyboard"][0][0]["callback_data"]

    def buttons(self) -> list[str]:
        return [b["text"] for row in self.client.sent()[-1]["reply_markup"]["inline_keyboard"] for b in row]

    async def test_approve_from_the_chat_without_repeating_text(self) -> None:
        data = await self.ask()
        self.assertIn("$ echo 1", self.client.texts()[-1])
        count = len(self.client.sent())
        await self.gateway.handle_update(callback(STRANGER, data))
        self.assertEqual(len(self.client.sent()), count)
        await self.gateway.handle_update(callback(OWNER, data))
        tail = "".join(self.client.texts()[count:])
        self.assertIn("allow", tail)
        self.assertNotIn("before", tail)
        await self.gateway.handle_update(callback(OWNER, data))
        self.assertEqual(self.client.texts()[-1], "That question is no longer open.")
        self.assertEqual("".join(self.client.texts()).count("allow"), 1)

    async def test_a_card_longer_than_one_message_is_not_cut(self) -> None:
        await self.gateway.handle_update(message(OWNER, "ask:say " + "y" * 3500 + "|echo " + "z" * 200))
        sent = self.client.sent()
        self.assertIn("$ echo " + "z" * 200, sent[-1]["text"])
        self.assertIn("Folder:", sent[-1]["text"])
        self.assertIn("y" * 3500, "".join(self.client.texts()[:-1]).replace("\n", ""))

    async def test_a_command_too_long_to_show_offers_only_deny(self) -> None:
        await self.ask("ask:echo " + "x" * 5000)
        self.assertEqual(self.buttons(), ["Deny"])
        self.assertIn(tg.DESKTOP_APPROVAL, self.client.texts()[-1])

    async def test_full_access_prefix_stays(self) -> None:
        with mock.patch("telegram_gateway.full_access_prefix", return_value="[Full access] "):
            data = await self.ask("ask:cat .env")
            self.assertTrue(self.client.texts()[-1].startswith("[Full access]"))
            await self.gateway.handle_update(callback(OWNER, data))
            self.assertTrue(self.client.texts()[-1].startswith("[Full access]"))


class WhatsAppTests(ChannelCase):
    def setUp(self) -> None:
        super().setUp()
        secret_store.set_backend(secret_store.MemoryBackend())
        self.addCleanup(secret_store.set_backend, secret_store.MemoryBackend())
        wa_store.update_settings({"whatsapp_allowed_numbers": [WA_OWNER]})
        wa_store.set_conversation(WA_OWNER, self.cid)
        self.now = 1000.0
        self.sidecar = FakeSidecar()

        async def no_sleep(_):
            return None

        self.gateway = wg.WhatsAppGateway(channel_layer=channels.layer, sleep=no_sleep, clock=lambda: self.now)
        self.gateway.sidecar = self.sidecar
        self.gateway.request_timeout = 0.05  # sidecar tiruan tak pernah membalas "sent": jangan tunggu 15 d per gelembung progres

    async def send(self, body: str, **extra) -> None:
        await self.gateway.handle_event(dm(body, **extra))
        await asyncio.gather(*self.gateway._tasks)

    def texts(self) -> list[str]:
        return [payload["text"] for payload in self.sidecar.sent]

    async def test_reply_one_approves_once_without_repeating_text(self) -> None:
        await self.send("ask:say before|echo 1")
        card = self.texts()[-1]
        self.assertIn("```", card)
        self.assertIn("$ echo 1", card)
        self.assertNotIn("Allow for this chat", card)
        count = len(self.texts())
        await self.send("1", is_group=True)
        await self.send("1", from_me=True)
        await self.send("1", sender="628999@s.whatsapp.net", chat="628999@s.whatsapp.net")
        self.assertEqual(len(self.texts()), count)
        await self.send("> 1")  # kutipan bukan jawaban
        self.assertEqual(self.texts()[count:], ["Unrecognized reply. Reply with 1 or 2."])
        self.assertIsNotNone(live_cards.get(self.gateway.pending[WA_OWNER]["pending_id"]))
        count = len(self.texts())
        await self.send("1")
        tail = "".join(self.texts()[count:])
        self.assertIn("allow", tail)
        self.assertNotIn("before", tail)

    async def test_a_long_card_is_not_cut(self) -> None:
        await self.send("ask:say " + "y" * 3300 + "|echo " + "z" * 200)
        self.assertIn("$ echo " + "z" * 200, self.texts()[-1])
        self.assertIn("Reply with the number", self.texts()[-1])

    async def test_agent_text_cannot_break_the_raw_block_around_the_command(self) -> None:
        await self.send("ask:say look ```|echo *a*")
        card = self.texts()[-1]
        self.assertTrue(card.startswith("```\n"), card)
        self.assertIn("$ echo *a*", card)
        self.assertIn("look ```", self.texts()[-2])

    async def test_a_late_reply_denies_the_live_card(self) -> None:
        await self.send("ask:echo 1")
        pending = self.gateway.pending[WA_OWNER]
        self.now += wg.APPROVAL_TTL_SECONDS + 1
        await self.send("1")
        self.assertIsNone(live_cards.get(pending["pending_id"]))


if __name__ == "__main__":
    unittest.main()
