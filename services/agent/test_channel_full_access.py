"""31d.2: awalan ``[Full access]`` di pesan Telegram/WhatsApp mengikuti mode yang benar-benar berlaku untuk run itu."""

import unittest
from types import SimpleNamespace

import telegram_gateway as tg
import work_mode
from store import db
from store import remote as store
from test_telegram_gateway import OWNER, frame, message
import test_telegram_progress as ttp
import test_whatsapp_progress as twp

PREFIX = "[Full access]"
QUESTION = {"type": "ask_user_question", "pending_id": "p1", "questions": [{"question": "Allow?", "options": [{"label": "Yes"}, {"label": "No"}]}]}


def conversation(mode="full_access", origin="desktop"):
    return db.insert("conversations", {"origin_channel": origin, "work_mode": mode})["id"]


def fake_run(conversation_id, turn="full_access"):
    return SimpleNamespace(id="run-1", conversation_id=conversation_id, outcome={work_mode.TURN_MODE_KEY: turn})


class TelegramLayer(ttp.YieldingLayer):
    turn = "full_access"

    async def receive_message(self, principal, text, *, conversation_id=None, **_):
        return fake_run(conversation_id, self.turn)


class TelegramPrefixTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        ttp.GatewayProgressTests.setUp(self)
        self.layer = TelegramLayer()
        self.gateway = tg.TelegramGateway(self.client, channel_layer=self.layer, clock=self.time.clock)
        self.gateway.sleep = self.time.sleep

    async def run_in(self, frames, *, mode="full_access", origin="desktop", turn="full_access"):
        store.set_chat_conversation(OWNER, conversation(mode, origin))
        self.layer.frames, self.layer.turn = frames, turn
        await self.gateway.handle_update(message(OWNER, "kerjakan"))
        return [p["text"] for n, p in self.client.calls if n in ("sendMessage", "editMessageText")]

    async def test_bubble_and_answer_are_prefixed_without_the_auto_note(self):
        texts = await self.run_in([ttp.tool("1", "running"), frame(type="status", stage="auto_run"), frame(type="token", text="Done it."), frame(type="done")])
        self.assertGreater(len(texts), 1)
        self.assertTrue(all(t.startswith(PREFIX) for t in texts), texts)
        self.assertNotIn("Auto mode", texts[-1])

    async def test_question_and_failed_status_are_prefixed(self):
        self.assertTrue((await self.run_in(["data: " + __import__("json").dumps(QUESTION) + "\n\n"]))[-1].startswith(PREFIX))
        self.assertTrue((await self.run_in([frame(type="task_status", status="failed", message="It broke.")]))[-1].startswith(PREFIX))

    async def test_no_prefix_when_full_access_does_not_apply(self):
        frames = [frame(type="status", stage="auto_run"), frame(type="token", text="Hi.")]
        for kwargs in ({"mode": "auto"}, {"turn": "manual"}, {"origin": "email"}, {"origin": "webhook"}):
            with self.subTest(**kwargs):
                text = (await self.run_in(frames, **kwargs))[-1]
                self.assertNotIn(PREFIX, text)
                self.assertIn("Auto mode", text)


class WhatsAppPrefixTests(twp.ProgressCase):
    def run_in(self, frames, *, origin="desktop", turn="full_access"):
        cid = conversation(origin=origin)

        async def receive(layer, principal, text, **kwargs):
            return fake_run(cid, turn)

        original, twp.PacedLayer.receive_message = twp.PacedLayer.receive_message, receive
        self.addCleanup(setattr, twp.PacedLayer, "receive_message", original)
        sidecar = self.run_turn(frames, level="summary")
        return [p["text"] for p in sidecar.cmds("send") + sidecar.cmds("edit")]

    def test_bubble_answer_and_question_are_prefixed(self):
        call = {"type": "tool_activity", "id": "t1", "summary": "Run", "status": "running"}
        texts = self.run_in([call, {"type": "token", "text": "Done."}])
        self.assertGreater(len(texts), 1)
        self.assertTrue(all(t.startswith(PREFIX) for t in texts), texts)
        self.assertTrue(all(t.startswith(PREFIX) for t in self.run_in([QUESTION])))

    def test_other_peoples_work_is_never_prefixed(self):
        texts = self.run_in([{"type": "token", "text": "Done."}], origin="email")
        self.assertEqual(texts, ["Done."])


if __name__ == "__main__":
    unittest.main()
