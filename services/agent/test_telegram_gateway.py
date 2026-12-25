"""Fase 10: kanal Telegram. Daftar putih ID, pairing, jawaban, tombol persetujuan, dan tidak ada kebocoran token."""

import asyncio
import json
import unittest
from types import SimpleNamespace

import httpx

import secret_store
import telegram_gateway as tg
from channels import CHANNEL_TELEGRAM
from store import db
from store import remote as store

OWNER = 1111
STRANGER = 9999
TOKEN = "123456:SECRET-bot-token-value"


class FakeClient:
    def __init__(self):
        self.calls: list[tuple[str, dict]] = []
        self.updates: list[dict] = []

    async def call(self, method, **params):
        self.calls.append((method, params))
        await asyncio.sleep(0)  # seperti long-poll asli: melepas event loop, jika tidak run_forever berputar tanpa henti
        if method == "getUpdates":
            updates, self.updates = self.updates, []
            return updates
        return {"ok": True}

    async def close(self):
        pass

    def sent(self, method="sendMessage"):
        return [params for name, params in self.calls if name == method]

    def texts(self):
        return [params["text"] for params in self.sent()]


class FakeLayer:
    def __init__(self):
        self.received: list[dict] = []
        self.answers: list[dict] = []
        self.stopped: list[str] = []
        self.frames: list[str] = []
        self.pending = None
        self.gate: asyncio.Event | None = None

    async def receive_message(self, principal, text, *, conversation_id=None, protocol=None, **_):
        self.received.append({"principal": principal, "text": text, "conversation_id": conversation_id, "protocol": protocol})
        return SimpleNamespace(id=f"run-{len(self.received)}", conversation_id=conversation_id or "conv-1")

    def subscribe(self, run_id, after=0):
        frames, gate = list(self.frames), self.gate

        async def stream():
            if gate is not None:
                await gate.wait()
            for frame in frames:
                yield frame

        return stream()

    def stop(self, run_id):
        self.stopped.append(run_id)
        return True

    async def pending_approval(self, conversation_id):
        return self.pending

    async def answer_approval(self, principal, pending_id, answers, protocol=None):
        self.answers.append({"principal": principal, "pending_id": pending_id, "answers": answers})
        return SimpleNamespace(id="run-answer", conversation_id="conv-1")


def frame(**payload):
    return f"data: {json.dumps(payload)}\n\n"


def message(sender, text, chat_type="private", chat_id=None):
    return {"update_id": 1, "message": {"from": {"id": sender}, "chat": {"id": chat_id if chat_id is not None else sender, "type": chat_type}, "text": text}}


def callback(sender, data, message_id=5):
    return {"update_id": 2, "callback_query": {"id": "cb1", "from": {"id": sender}, "data": data, "message": {"message_id": message_id, "chat": {"id": sender}}}}


class GatewayCase(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        store.limiter.reset()
        self.addCleanup(store.limiter.reset)
        store.update_settings({"telegram_allowed_ids": [OWNER]})
        self.client, self.layer = FakeClient(), FakeLayer()
        self.gateway = tg.TelegramGateway(self.client, channel_layer=self.layer)


class AccessTests(GatewayCase):
    async def test_unknown_ids_get_no_reply_and_are_audited_once(self):
        for _ in range(3):
            await self.gateway.handle_update(message(STRANGER, "halo"))
        self.assertEqual(self.client.calls, [])
        self.assertEqual(self.layer.received, [])
        entries = db.rows("SELECT * FROM audit_log WHERE tool = 'telegram_message'")
        self.assertEqual((len(entries), entries[0]["decision"], entries[0]["channel"]), (1, "blocked", "telegram"))

    async def test_unknown_callbacks_are_ignored_silently(self):
        await self.gateway.handle_update(callback(STRANGER, "a:p1:0"))
        self.assertEqual(self.client.calls, [])
        self.assertEqual(self.layer.answers, [])

    async def test_groups_and_forwarded_chat_ids_are_ignored_even_for_the_owner(self):
        await self.gateway.handle_update(message(OWNER, "halo", chat_type="group", chat_id=-100))
        await self.gateway.handle_update(message(OWNER, "halo", chat_id=777))  # chat bukan chat pribadi pengirim
        self.assertEqual((self.client.calls, self.layer.received), ([], []))

    async def test_pairing_adds_the_sender_once_with_a_valid_code(self):
        code = store.create_pairing("telegram")["code"]
        await self.gateway.handle_update(message(STRANGER, f"/pair {code}"))
        self.assertTrue(store.telegram_allowed(STRANGER))
        self.assertIn("Paired", self.client.texts()[0])
        await self.gateway.handle_update(message(5555, f"/pair {code}"))
        self.assertFalse(store.telegram_allowed(5555))  # kode sudah terpakai
        self.assertEqual(len(self.client.texts()), 1)  # kegagalan tidak dibalas

    async def test_wrong_pair_codes_are_silent_and_rate_limited(self):
        for _ in range(5):
            await self.gateway.handle_update(message(STRANGER, "/pair SALAHSALAH"))
        good = store.create_pairing("telegram")["code"]
        await self.gateway.handle_update(message(STRANGER, f"/pair {good}"))
        self.assertFalse(store.telegram_allowed(STRANGER))  # terkunci
        self.assertEqual(self.client.calls, [])

    async def test_device_codes_cannot_pair_telegram(self):
        code = store.create_pairing("device")["code"]
        await self.gateway.handle_update(message(STRANGER, f"/pair {code}"))
        self.assertFalse(store.telegram_allowed(STRANGER))


class ChatTests(GatewayCase):
    async def test_message_runs_on_the_telegram_channel_and_answer_is_sent(self):
        self.layer.frames = [frame(type="token", text="Halo "), frame(type="token", text="dunia"), frame(type="done")]
        await self.gateway.handle_update(message(OWNER, "apa kabar"))
        received = self.layer.received[0]
        self.assertEqual((received["principal"].channel, received["principal"].id, received["protocol"]), (CHANNEL_TELEGRAM, str(OWNER), "1"))
        self.assertEqual(self.client.texts(), ["Halo dunia"])
        self.assertEqual(self.client.sent("sendChatAction")[0]["action"], "typing")
        # percakapan berlanjut pada pesan berikutnya dan terlupakan setelah /new
        await self.gateway.handle_update(message(OWNER, "lanjut"))
        self.assertEqual(self.layer.received[1]["conversation_id"], "conv-1")
        await self.gateway.handle_update(message(OWNER, "/new"))
        await self.gateway.handle_update(message(OWNER, "baru"))
        self.assertIsNone(self.layer.received[2]["conversation_id"])

    async def test_long_answers_are_capped(self):
        self.layer.frames = [frame(type="token", text=("kata " * 4000)), frame(type="done")]
        await self.gateway.handle_update(message(OWNER, "panjang"))
        texts = self.client.texts()
        self.assertLessEqual(len(texts), tg.MAX_MESSAGES_PER_ANSWER)
        self.assertTrue(all(len(text) <= 4096 for text in texts))
        self.assertIn("shortened", texts[-1])

    async def test_failed_tasks_report_the_message_not_an_empty_answer(self):
        self.layer.frames = [frame(type="task_status", status="failed", message="Maaf, terjadi kendala.")]
        await self.gateway.handle_update(message(OWNER, "x"))
        self.assertEqual(self.client.texts(), ["Maaf, terjadi kendala."])

    async def test_artifact_only_answer_is_sent_as_text_not_as_empty_answer(self):
        self.layer.frames = [frame(type="artifacts", artifacts=[{"type": "document", "title": "Laporan", "content": "# Isi laporan"}]), frame(type="done")]
        await self.gateway.handle_update(message(OWNER, "buat laporan"))
        self.assertEqual(self.client.texts(), ["Laporan\n\n# Isi laporan"])

    async def test_error_frame_is_reported_instead_of_an_empty_answer(self):
        self.layer.frames = [frame(type="response_error", message="Image generation is unavailable right now. Please try again in a moment.")]
        await self.gateway.handle_update(message(OWNER, "buatkan gambar kucing"))
        self.assertEqual(self.client.texts(), ["Image generation is unavailable right now. Please try again in a moment."])

    async def test_text_answer_wins_over_artifacts(self):
        self.layer.frames = [frame(type="token", text="Ini jawabannya."), frame(type="artifacts", artifacts=[{"type": "document", "title": "T", "content": "isi"}]), frame(type="done")]
        await self.gateway.handle_update(message(OWNER, "x"))
        self.assertEqual(self.client.texts(), ["Ini jawabannya."])

    async def test_second_message_while_busy_is_refused_and_stop_cancels(self):
        self.layer.gate = asyncio.Event()
        self.layer.frames = [frame(type="token", text="ok"), frame(type="done")]
        first = asyncio.create_task(self.gateway.handle_update(message(OWNER, "satu")))
        await asyncio.sleep(0.05)
        await self.gateway.handle_update(message(OWNER, "dua"))
        self.assertIn("Still working", self.client.texts()[-1])
        self.assertEqual(len(self.layer.received), 1)
        await self.gateway.handle_update(message(OWNER, "/stop"))
        self.assertEqual(self.layer.stopped, ["run-1"])
        self.layer.gate.set()
        await first

    async def test_mode_auto_needs_the_confirmation_button(self):  # Fase 18.9
        import work_mode

        await self.gateway.handle_update(message(OWNER, "/mode auto"))
        conversation = store.get_chat_conversation(OWNER)
        sent = self.client.sent()[-1]
        self.assertIn("Turn on Auto mode", sent["text"])
        self.assertEqual([button["callback_data"] for button in sent["reply_markup"]["inline_keyboard"][0]], ["m:y", "m:n"])
        self.assertEqual(work_mode.get(conversation), "manual")  # belum berubah sebelum tombol ditekan
        await self.gateway.handle_update(callback(OWNER, "m:y"))
        self.assertEqual(work_mode.get(conversation), "auto")
        self.assertEqual(self.client.texts()[-1], "Work mode is now Auto.")
        self.assertEqual(work_mode.last_mode(), "manual")  # tidak menjadi mode terakhir desktop
        entry = db.row("SELECT * FROM audit_log WHERE tool = 'telegram_mode' ORDER BY rowid DESC")
        self.assertEqual((entry["channel"], entry["decision"]), ("telegram", "approved"))
        await self.gateway.handle_update(message(OWNER, "/mode auto"))
        self.assertEqual(self.client.texts()[-1], "Work mode is already Auto.")

    async def test_mode_auto_cancel_stale_and_stranger_taps_change_nothing(self):  # Fase 18.9
        import work_mode

        await self.gateway.handle_update(message(OWNER, "/mode auto"))
        conversation = store.get_chat_conversation(OWNER)
        await self.gateway.handle_update(callback(STRANGER, "m:y"))  # pengirim di luar daftar putih: tidak dijawab
        self.assertEqual(work_mode.get(conversation), "manual")
        await self.gateway.handle_update(callback(OWNER, "m:n"))
        self.assertEqual(work_mode.get(conversation), "manual")
        self.assertEqual(self.client.texts()[-1], "Work mode unchanged.")
        await self.gateway.handle_update(callback(OWNER, "m:y"))  # tombol lama setelah dibatalkan
        self.assertEqual(work_mode.get(conversation), "manual")
        self.assertIn("no longer open", self.client.texts()[-1])
        await self.gateway.handle_update(message(OWNER, "/mode auto"))
        await self.gateway.handle_update(message(OWNER, "/new"))  # percakapan berganti sebelum tombol ditekan
        await self.gateway.handle_update(callback(OWNER, "m:y"))
        self.assertEqual(work_mode.get(conversation), "manual")
        self.assertIn("no longer open", self.client.texts()[-1])

    async def test_a_reply_says_when_actions_ran_automatically(self):  # Fase 18.9
        self.layer.frames = [frame(type="token", text="Selesai"), frame(type="status", stage="auto_run"), frame(type="done")]
        await self.gateway.handle_update(message(OWNER, "rapikan"))
        self.assertEqual(self.client.texts()[-1], "Selesai\n\nRan automatically (Auto mode).")
        self.layer.frames = [frame(type="token", text="Biasa"), frame(type="done")]
        await self.gateway.handle_update(message(OWNER, "halo"))
        self.assertEqual(self.client.texts()[-1], "Biasa")

    async def test_mode_command_shows_and_changes_plan_and_manual(self):  # Fase 18.6
        import work_mode

        await self.gateway.handle_update(message(OWNER, "/mode"))
        await self.gateway.handle_update(message(OWNER, "/mode plan"))
        conversation = store.get_chat_conversation(OWNER)
        self.assertEqual(work_mode.get(conversation), "plan")
        await self.gateway.handle_update(message(OWNER, "/mode"))
        await self.gateway.handle_update(message(OWNER, "/mode auto"))
        await self.gateway.handle_update(message(OWNER, "/mode bebas"))
        self.assertEqual(work_mode.get(conversation), "plan")
        await self.gateway.handle_update(message(OWNER, "/mode manual"))
        self.assertEqual(work_mode.get(conversation), "manual")
        texts = self.client.texts()
        self.assertIn("Work mode: Manual.", texts[0])
        self.assertEqual(texts[1], "Work mode is now Plan.")
        self.assertIn("Work mode: Plan.", texts[2])
        self.assertIn("Turn on Auto mode", texts[3])  # hanya meminta konfirmasi; mode tetap Plan sampai tombol ditekan
        self.assertEqual(texts[4], "Use /mode plan, /mode manual or /mode auto.")
        self.assertEqual(texts[5], "Work mode is now Manual.")
        self.assertEqual(work_mode.last_mode(), "manual")  # mode dari kanal jauh tidak mengubah mode terakhir desktop

    async def test_commands(self):
        await self.gateway.handle_update(message(OWNER, "/start"))
        await self.gateway.handle_update(message(OWNER, "/status"))
        await self.gateway.handle_update(message(OWNER, "/tasks"))
        await self.gateway.handle_update(message(OWNER, "/stop"))
        await self.gateway.handle_update(message(OWNER, "/aneh"))
        texts = self.client.texts()
        self.assertIn("/new", texts[0])
        self.assertEqual(texts[1], "Nothing is running.")
        self.assertEqual(texts[2], "No tasks yet.")
        self.assertEqual(texts[3], "Nothing is running.")
        self.assertIn("Unknown command", texts[4])


class ApprovalTests(GatewayCase):
    QUESTION = {"question": "Write file notes.txt?", "header": "Approve", "multiSelect": False, "options": [{"label": "Allow"}, {"label": "Deny"}]}

    async def test_question_becomes_buttons_and_a_tap_answers_it_on_the_telegram_channel(self):
        self.layer.frames = [frame(type="ask_user_question", pending_id="p1", conversation_id="conv-1", questions=[self.QUESTION])]
        await self.gateway.handle_update(message(OWNER, "tulis file"))
        markup = self.client.sent()[-1]["reply_markup"]["inline_keyboard"]
        self.assertEqual([row[0]["text"] for row in markup], ["Allow", "Deny"])
        self.assertEqual(markup[0][0]["callback_data"], "a:p1:0")
        self.assertLessEqual(len(markup[0][0]["callback_data"].encode()), 64)
        self.layer.pending = {"id": "p1", "questions": [self.QUESTION]}
        self.layer.frames = [frame(type="token", text="Selesai"), frame(type="done")]
        await self.gateway.handle_update(callback(OWNER, "a:p1:0"))
        answer = self.layer.answers[0]
        self.assertEqual((answer["principal"].channel, answer["pending_id"]), (CHANNEL_TELEGRAM, "p1"))
        self.assertEqual(answer["answers"], [{"question": "Write file notes.txt?", "selected": ["Allow"]}])
        self.assertEqual(self.client.texts()[-1], "Selesai")
        self.assertEqual(self.client.sent("editMessageReplyMarkup")[0]["reply_markup"], {"inline_keyboard": []})
        entry = db.row("SELECT * FROM audit_log WHERE tool = 'telegram_approval'")
        self.assertEqual((entry["channel"], entry["decision"]), ("telegram", "approved"))

    async def test_outside_folder_card_can_only_be_denied_from_telegram(self):
        options = [{"id": "approve", "label": "Allow once"}, {"id": "approve_session", "label": "Allow for this chat"}, {"id": "deny", "label": "Deny"}]
        card = {**self.QUESTION, "options": options, "desktop_only": True}
        self.layer.frames = [frame(type="ask_user_question", pending_id="p3", conversation_id="conv-1", questions=[card])]
        await self.gateway.handle_update(message(OWNER, "baca berkas luar"))
        sent = self.client.sent()[-1]
        self.assertIn("Write file notes.txt?", sent["text"])  # notifikasinya tetap terkirim
        self.assertIn("Approve this on your computer.", sent["text"])
        self.assertEqual(sent["reply_markup"]["inline_keyboard"], [[{"text": "Deny", "callback_data": "a:p3:2"}]])
        self.layer.pending = {"id": "p3", "questions": [card]}
        for data in ("a:p3:0", "a:p3:1"):  # tombol setuju yang dipalsukan atau lama
            await self.gateway.handle_update(callback(OWNER, data))
            self.assertEqual(self.client.texts()[-1], "Approve this on your computer.")
        self.assertEqual(self.layer.answers, [])
        self.assertEqual(self.client.sent("editMessageReplyMarkup"), [])
        self.layer.frames = [frame(type="done")]
        await self.gateway.handle_update(callback(OWNER, "a:p3:2"))
        self.assertEqual(self.layer.answers[0]["answers"][0]["selected"], ["deny"])

    async def test_stale_or_mismatched_buttons_do_nothing(self):
        store.set_chat_conversation(OWNER, "conv-1")
        self.layer.pending = {"id": "other", "questions": [self.QUESTION]}
        await self.gateway.handle_update(callback(OWNER, "a:p1:0"))
        await self.gateway.handle_update(callback(OWNER, "a:other:9"))
        await self.gateway.handle_update(callback(OWNER, "rusak"))
        self.assertEqual(self.layer.answers, [])
        self.assertIn("no longer open", self.client.texts()[0])

    async def test_questions_buttons_cannot_express_are_sent_to_the_desktop(self):
        multi = {**self.QUESTION, "multiSelect": True}
        self.layer.frames = [frame(type="ask_user_question", pending_id="p2", conversation_id="conv-1", questions=[multi])]
        await self.gateway.handle_update(message(OWNER, "x"))
        sent = self.client.sent()[-1]
        self.assertNotIn("reply_markup", sent)
        self.assertIn("desktop app", sent["text"])


class ClientTests(unittest.IsolatedAsyncioTestCase):
    async def test_errors_never_contain_the_bot_token(self):
        def boom(request: httpx.Request):
            raise httpx.ConnectError(f"gagal {request.url}")

        client = tg.TelegramClient(TOKEN, transport=httpx.MockTransport(boom))
        with self.assertRaises(tg.TelegramError) as caught:
            await client.call("getMe")
        self.assertNotIn("SECRET", str(caught.exception))
        await client.close()

    async def test_api_errors_are_surfaced_and_calls_hit_the_bot_path(self):
        seen = []

        def handler(request: httpx.Request):
            seen.append(str(request.url))
            return httpx.Response(200, json={"ok": False, "description": "Unauthorized"})

        client = tg.TelegramClient(TOKEN, transport=httpx.MockTransport(handler))
        with self.assertRaisesRegex(tg.TelegramError, "Unauthorized"):
            await client.call("getMe")
        self.assertTrue(seen[0].startswith(f"https://api.telegram.org/bot{TOKEN}/getMe"))
        await client.close()

    async def test_split_text(self):
        self.assertEqual(tg.split_text("pendek"), ["pendek"])
        self.assertEqual(tg.split_text(""), ["(empty answer)"])
        parts = tg.split_text("a" * 20000)
        self.assertEqual(len(parts), tg.MAX_MESSAGES_PER_ANSWER)


class PollingAndServiceTests(GatewayCase):
    async def test_poll_advances_offset_and_dispatches(self):
        self.layer.frames = [frame(type="token", text="hai"), frame(type="done")]
        self.client.updates = [{**message(OWNER, "halo"), "update_id": 41}]
        self.assertEqual(await self.gateway.poll_once(), 1)
        await asyncio.gather(*self.gateway._tasks)
        self.assertEqual(self.gateway.offset, 42)
        self.assertEqual(self.client.texts(), ["hai"])

    async def test_run_forever_yields_to_event_loop(self):
        stop = asyncio.Event()
        task = asyncio.ensure_future(self.gateway.run_forever(stop))
        await asyncio.sleep(0.05)  # tidak kembali bila polling menahan event loop
        stop.set()
        await asyncio.wait_for(task, timeout=5)
        self.assertTrue(self.client.sent("getUpdates"))

    async def test_service_follows_settings_and_token(self):
        backend = secret_store.MemoryBackend()
        secret_store.set_backend(backend)
        self.addCleanup(secret_store.set_backend, secret_store.WindowsCredentialBackend())
        created = []

        def factory(token):
            created.append(token)
            return FakeClient()

        service = tg.TelegramService(client_factory=factory)
        self.assertFalse((await service.apply())["running"])
        store.update_settings({"telegram_enabled": True})
        status = await service.apply()
        self.assertFalse(status["running"])
        self.assertIn("token", status["error"])  # aktif tapi belum ada token
        secret_store.put("telegram_bot_token", TOKEN)
        self.assertTrue((await service.apply())["running"])
        self.assertEqual(created, [TOKEN])
        store.update_settings({"telegram_enabled": False})
        self.assertFalse((await service.apply())["running"])
        await service.stop()


if __name__ == "__main__":
    unittest.main()
