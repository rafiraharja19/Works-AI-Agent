"""Telegram 15.6-b: balasan suara opsional (mati bawaan); teks selalu terkirim lebih dulu dan kegagalan suara tidak pernah menghilangkannya."""

import asyncio
import subprocess
import unittest
from types import SimpleNamespace
from unittest import mock

import httpx
from fastapi.testclient import TestClient

import main
import telegram_gateway as tg
from store import audit, db
from store import remote as store
from test_telegram_gateway import OWNER, TOKEN, frame
from test_telegram_media import MediaClient, MediaLayer, media_message

WAV = b"RIFF....WAVEfmt fake-audio"
OPUS = b"OggS-fake-opus"


class VoiceClient(MediaClient):
    def __init__(self):
        super().__init__()
        self.uploads: list[dict] = []
        self.upload_error: Exception | None = None

    async def upload(self, method, field, filename, data, content_type, **params):
        if self.upload_error:
            raise self.upload_error
        self.uploads.append({"method": method, "field": field, "filename": filename, "data": data, "content_type": content_type, **params})
        self.calls.append((method, params))
        return {"ok": True}


def text_update(sender, text):
    return {"update_id": 1, "message": {"from": {"id": sender}, "chat": {"id": sender, "type": "private"}, "text": text}}


class VoiceCase(unittest.TestCase):
    ANSWER = "Rapat besok pukul sembilan pagi di ruang utama."

    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        store.limiter.reset()
        store.update_settings({"telegram_allowed_ids": [OWNER]})
        self.client, self.layer = VoiceClient(), MediaLayer()
        self.set_answer(self.ANSWER)
        self.gateway = tg.TelegramGateway(self.client, channel_layer=self.layer)
        self.speech = mock.patch("gemini_client.generate_speech", return_value=WAV)
        self.speech_mock = self.speech.start()
        self.addCleanup(self.speech.stop)
        self.opus = mock.patch.object(tg, "to_opus", return_value=None)
        self.opus_mock = self.opus.start()
        self.addCleanup(self.opus.stop)

    def set_answer(self, text):
        self.layer.frames = [frame(type="token", text=text), frame(type="done", message=text)]

    def mode(self, value):
        store.update_settings({"telegram_voice_replies": value})

    def send(self, update):
        async def scenario():
            await self.gateway.handle_update(update)
            await self.gateway.shutdown()

        asyncio.run(scenario())

    def voice_update(self):
        self.client.files["v1"] = {"path": "voice/v1.oga", "data": b"OggS-in"}
        return media_message(OWNER, voice={"file_id": "v1", "file_size": 7})


class SettingTests(VoiceCase):
    def test_it_is_off_by_default_and_nothing_is_spoken(self):  # C11-05
        self.assertEqual(store.get_settings()["telegram_voice_replies"], "off")
        self.send(text_update(OWNER, "kapan rapat?"))
        self.assertEqual((self.client.uploads, self.speech_mock.call_count), ([], 0))
        self.assertEqual(self.client.texts(), [self.ANSWER])

    def test_only_known_modes_are_accepted(self):  # C11-05
        for bad in ("on", "", None, True, "ALWAYS"):
            with self.assertRaises(ValueError, msg=bad):
                store.update_settings({"telegram_voice_replies": bad})
        for good in ("off", "voice_notes", "always"):
            self.assertEqual(store.update_settings({"telegram_voice_replies": good})["telegram_voice_replies"], good)


class ReplyTests(VoiceCase):
    def test_always_mode_sends_the_text_first_then_the_speech_as_a_wav_file_without_ffmpeg(self):  # C11-05
        self.mode("always")
        self.send(text_update(OWNER, "kapan rapat?"))
        self.assertEqual(self.client.texts(), [self.ANSWER])
        upload = self.client.uploads[0]
        self.assertEqual((upload["method"], upload["field"], upload["filename"], upload["content_type"], upload["data"]), ("sendDocument", "document", "reply.wav", "audio/wav", WAV))
        self.assertEqual((upload["chat_id"], upload["caption"]), (OWNER, "🔊"))
        order = [name for name, _ in self.client.calls if name in ("sendMessage", "sendDocument")]
        self.assertEqual(order, ["sendMessage", "sendDocument"])
        self.assertIn(("sendChatAction", {"chat_id": OWNER, "action": "record_voice"}), self.client.calls)

    def test_with_an_opus_encoder_it_is_sent_as_a_real_voice_message(self):  # C11-05
        self.opus_mock.return_value = OPUS
        self.mode("always")
        self.send(text_update(OWNER, "kapan rapat?"))
        upload = self.client.uploads[0]
        self.assertEqual((upload["method"], upload["field"], upload["filename"], upload["content_type"], upload["data"]), ("sendVoice", "voice", "reply.ogg", "audio/ogg", OPUS))
        self.assertNotIn("caption", upload)

    def test_voice_notes_mode_only_answers_voice_notes_with_voice(self):  # C11-05
        self.mode("voice_notes")
        self.send(text_update(OWNER, "kapan rapat?"))
        self.assertEqual(self.client.uploads, [])
        self.send(self.voice_update())
        self.assertEqual(len(self.client.uploads), 1)

    def test_only_the_spoken_text_is_synthesised_not_code_or_links(self):  # C11-05
        self.mode("always")
        self.set_answer("Lihat **ini**: https://contoh.io/x\n```py\nprint(1)\n```\nSelesai dibaca.")
        self.send(text_update(OWNER, "tampilkan"))
        spoken = self.speech_mock.call_args.args[0]
        self.assertNotIn("print(1)", spoken)
        self.assertNotIn("https", spoken)
        self.assertNotIn("**", spoken)
        self.assertIn("Selesai dibaca", spoken)

    def test_the_voice_transcript_line_is_not_read_back(self):  # C11-05
        self.mode("always")
        self.set_answer(chr(0x1F3A4) + " Kapan rapat?" + chr(10) + chr(10) + "Rapat dimulai pukul sembilan pagi.")
        self.send(self.voice_update())
        spoken = self.speech_mock.call_args.args[0]
        self.assertNotIn("Kapan rapat", spoken)
        self.assertIn("pukul sembilan", spoken)

    def test_answer_that_is_only_code_stays_silent_even_after_a_voice_transcript(self):  # C11-05
        self.mode("always")
        self.set_answer(chr(0x1F3A4) + " Tulis fibonacci." + chr(10) + chr(10) + "```py" + chr(10) + "print(1)" + chr(10) + "```")
        self.send(self.voice_update())
        self.assertEqual((self.client.uploads, self.speech_mock.call_count), ([], 0))

    def test_long_short_and_empty_answers_are_not_spoken(self):  # C11-05
        self.mode("always")
        for text in ("x" * (tg.VOICE_MAX_CHARS + 1), "ok", "```py\nprint(1)\n```", ""):
            self.set_answer(text)
            self.send(text_update(OWNER, "tanya"))
        self.assertEqual((self.client.uploads, self.speech_mock.call_count), ([], 0))

    def test_no_voice_for_questions_cancellations_or_failed_tasks(self):  # C11-05
        self.mode("always")
        self.layer.frames = [frame(type="task_status", status="failed", message="The task did not finish.")]
        self.send(text_update(OWNER, "tanya"))
        self.layer.frames = [frame(type="token", text="Boleh menulis berkas ini?"), frame(type="ask_user_question", pending_id="p1", conversation_id="conv-1", questions=[{"question": "Setuju?", "options": [{"label": "Ya"}]}])]
        self.send(text_update(OWNER, "tulis berkas"))
        self.assertEqual((self.client.uploads, self.speech_mock.call_count), ([], 0))


class FailureTests(VoiceCase):
    def setUp(self):
        super().setUp()
        self.mode("always")

    def test_a_tts_failure_keeps_the_text_and_is_audited(self):  # C11-05
        self.speech_mock.side_effect = RuntimeError("kuota habis")
        self.send(text_update(OWNER, "kapan rapat?"))
        self.assertEqual((self.client.texts(), self.client.uploads), ([self.ANSWER], []))
        row = audit.recent(5, "telegram_voice_reply")[0]
        self.assertEqual(row["decision"], "failed")
        self.assertNotIn("kuota habis", str(row))

    def test_an_upload_failure_keeps_the_text_too(self):  # C11-05
        self.client.upload_error = tg.TelegramError("Bad Request")
        self.send(text_update(OWNER, "kapan rapat?"))
        self.assertEqual(self.client.texts(), [self.ANSWER])
        self.assertEqual(audit.recent(5, "telegram_voice_reply")[0]["decision"], "failed")

    def test_a_successful_reply_is_audited_without_content(self):  # C11-05
        self.send(text_update(OWNER, "kapan rapat?"))
        row = audit.recent(5, "telegram_voice_reply")[0]
        self.assertEqual(row["decision"], "allowed")
        self.assertNotIn("Rapat besok", str(row))

    def test_unknown_senders_never_get_speech(self):  # C11-05
        self.send(text_update(9999, "halo"))
        self.assertEqual((self.client.uploads, self.speech_mock.call_count), ([], 0))


class HelperTests(unittest.TestCase):
    def test_speakable(self):  # C11-05
        self.assertEqual(tg.speakable("# Judul\n\n- satu\n- dua"), "Judul - satu - dua")
        self.assertEqual(tg.speakable("[teks](https://x.io) dan ![gambar](a.png)"), "teks dan gambar")
        self.assertEqual(tg.speakable("`kode` biasa"), "kode biasa")

    def test_to_opus_needs_ffmpeg_and_a_valid_result(self):  # C11-05
        with mock.patch("shutil.which", return_value=None):
            self.assertIsNone(tg.to_opus(WAV))
        ok = subprocess.CompletedProcess([], 0, stdout=OPUS, stderr=b"")
        with mock.patch("shutil.which", return_value="ffmpeg"), mock.patch("subprocess.run", return_value=ok) as run:
            self.assertEqual(tg.to_opus(WAV), OPUS)
        self.assertIs(run.call_args.kwargs["shell"], False)
        self.assertEqual(run.call_args.kwargs["input"], WAV)
        for bad in (subprocess.CompletedProcess([], 1, stdout=OPUS, stderr=b""), subprocess.CompletedProcess([], 0, stdout=b"bukan ogg", stderr=b"")):
            with mock.patch("shutil.which", return_value="ffmpeg"), mock.patch("subprocess.run", return_value=bad):
                self.assertIsNone(tg.to_opus(WAV))
        with mock.patch("shutil.which", return_value="ffmpeg"), mock.patch("subprocess.run", side_effect=subprocess.TimeoutExpired("ffmpeg", 20)):
            self.assertIsNone(tg.to_opus(WAV))


class ClientUploadTests(unittest.TestCase):
    def test_upload_posts_multipart_with_the_file_and_parameters(self):  # C11-05
        seen = {}

        def handler(request):
            seen["url"], seen["body"], seen["type"] = str(request.url), request.content, request.headers["content-type"]
            return httpx.Response(200, json={"ok": True, "result": {"message_id": 5}})

        client = tg.TelegramClient(TOKEN, transport=httpx.MockTransport(handler))
        result = asyncio.run(client.upload("sendVoice", "voice", "reply.ogg", OPUS, "audio/ogg", chat_id=1111))
        self.assertEqual(result, {"message_id": 5})
        self.assertTrue(seen["url"].endswith("/sendVoice"))
        self.assertTrue(seen["type"].startswith("multipart/form-data"))
        self.assertIn(OPUS, seen["body"])
        self.assertIn(b'name="chat_id"', seen["body"])
        self.assertIn(b"1111", seen["body"])

    def test_errors_do_not_leak_the_token(self):  # C11-05
        def boom(request):
            raise httpx.ConnectError("gagal " + str(request.url))

        with self.assertRaises(tg.TelegramError) as network:
            asyncio.run(tg.TelegramClient(TOKEN, transport=httpx.MockTransport(boom)).upload("sendVoice", "voice", "a.ogg", b"x", "audio/ogg", chat_id=1))
        self.assertNotIn(TOKEN, str(network.exception))
        refuse = httpx.MockTransport(lambda r: httpx.Response(200, json={"ok": False, "description": "Forbidden: bot was blocked by the user"}))
        with self.assertRaises(tg.TelegramError) as blocked:
            asyncio.run(tg.TelegramClient(TOKEN, transport=refuse).upload("sendVoice", "voice", "a.ogg", b"x", "audio/ogg", chat_id=1))
        self.assertIn("blocked", str(blocked.exception))


class ApiTests(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.client = TestClient(main.app)

    def test_status_and_settings_expose_the_mode(self):  # C11-05
        self.assertEqual(self.client.get("/api/telegram").json()["voice_replies"], "off")
        changed = self.client.put("/api/telegram", json={"telegram_voice_replies": "voice_notes"})
        self.assertEqual(changed.status_code, 200, changed.text)
        self.assertEqual(changed.json()["voice_replies"], "voice_notes")
        self.assertEqual(audit.recent(1, "telegram_admin")[0]["decision"], "approved")

    def test_invalid_modes_are_rejected(self):  # C11-05
        for bad in ("on", "", 5):
            self.assertEqual(self.client.put("/api/telegram", json={"telegram_voice_replies": bad}).status_code, 422, bad)


if __name__ == "__main__":
    unittest.main()
