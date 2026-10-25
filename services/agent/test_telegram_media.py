"""Telegram 15.6-a: pesan suara, audio, foto, dan dokumen masuk sebagai lampiran; batas ukuran; ID tak dikenal tidak pernah memicu unduhan."""

import asyncio
import unittest
from types import SimpleNamespace

import httpx

import telegram_gateway as tg
import upload_limits
from channels import CHANNEL_TELEGRAM
from store import audit, db
from store import remote as store
from test_telegram_gateway import FakeClient, FakeLayer, OWNER, STRANGER, TOKEN, frame


class MediaClient(FakeClient):
    def __init__(self):
        super().__init__()
        self.files: dict[str, dict] = {}  # file_id -> {"path", "size", "data"}
        self.downloads: list[tuple[str, int]] = []
        self.download_error: Exception | None = None

    async def call(self, method, **params):
        if method == "getFile":
            self.calls.append((method, params))
            entry = self.files.get(params["file_id"])
            if entry is None:
                raise tg.TelegramError("Bad Request: wrong file_id")
            return {"file_id": params["file_id"], "file_path": entry["path"], "file_size": entry.get("size", len(entry["data"]))}
        return await super().call(method, **params)

    async def download(self, file_path, max_bytes):
        self.downloads.append((file_path, max_bytes))
        if self.download_error:
            raise self.download_error
        for entry in self.files.values():
            if entry["path"] == file_path:
                if len(entry["data"]) > max_bytes:
                    raise tg.TelegramError("too_large")
                return entry["data"]
        raise tg.TelegramError("download_404")


class MediaLayer(FakeLayer):
    async def receive_message(self, principal, text, *, conversation_id=None, protocol=None, files=(), **_):
        data = [(upload.filename, upload.content_type, upload.file.read()) for upload in files]
        self.received.append({"principal": principal, "text": text, "conversation_id": conversation_id, "protocol": protocol, "files": data})
        return SimpleNamespace(id=f"run-{len(self.received)}", conversation_id=conversation_id or "conv-1")


def media_message(sender, **fields):
    return {"update_id": 1, "message": {"from": {"id": sender}, "chat": {"id": sender, "type": "private"}, **fields}}


class MediaCase(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        store.limiter.reset()
        store.update_settings({"telegram_allowed_ids": [OWNER]})
        self.client, self.layer = MediaClient(), MediaLayer()
        self.layer.frames = [frame(type="token", text="Jawaban."), frame(type="done", message="Jawaban.")]
        self.gateway = tg.TelegramGateway(self.client, channel_layer=self.layer)

    def run_update(self, update):
        async def scenario():
            await self.gateway.handle_update(update)
            await self.gateway.shutdown()

        asyncio.run(scenario())

    def add_file(self, file_id, data=b"DATA", path=None, size=None):
        self.client.files[file_id] = {"path": path or f"voice/{file_id}.oga", "data": data, **({"size": size} if size is not None else {})}


class VoiceTests(MediaCase):
    def test_a_voice_note_becomes_an_audio_attachment_with_a_transcript_instruction(self):  # C13-19
        self.add_file("v1", b"OggS-audio", "voice/file_1.oga")
        self.run_update(media_message(OWNER, voice={"file_id": "v1", "file_size": 10, "duration": 3, "mime_type": "audio/ogg"}))
        received = self.layer.received[0]
        self.assertEqual(received["files"], [("voice-message.ogg", "audio/ogg", b"OggS-audio")])
        self.assertIn("transcript starting with 🎤", received["text"])
        self.assertEqual(received["principal"].channel, CHANNEL_TELEGRAM)
        self.assertIn("Jawaban.", self.client.texts()[-1])

    def test_a_caption_is_kept_next_to_the_instruction(self):  # C13-19
        self.add_file("v1")
        self.run_update(media_message(OWNER, voice={"file_id": "v1"}, caption="ini untuk besok"))
        self.assertIn("Caption: ini untuk besok", self.layer.received[0]["text"])

    def test_an_audio_file_keeps_its_name_and_type(self):  # C13-19
        self.add_file("a1", b"ID3", "music/a.mp3")
        self.run_update(media_message(OWNER, audio={"file_id": "a1", "file_name": "rapat.mp3", "mime_type": "audio/mpeg"}))
        self.assertEqual(self.layer.received[0]["files"][0][:2], ("rapat.mp3", "audio/mpeg"))

    def test_media_limit_is_25_mb_checked_before_downloading(self):  # C13-19
        self.run_update(media_message(OWNER, voice={"file_id": "big", "file_size": upload_limits.MAX_MEDIA_FILE_BYTES + 1}))
        self.assertEqual((self.client.downloads, self.layer.received), ([], []))
        self.assertIn("too large", self.client.texts()[-1])


class PhotoAndDocumentTests(MediaCase):
    def test_the_largest_photo_size_is_used(self):  # C13-19
        self.add_file("small", b"s", "photos/s.jpg")
        self.add_file("large", b"LARGE-JPEG", "photos/l.jpg")
        photo = [{"file_id": "small", "file_size": 1, "width": 90}, {"file_id": "large", "file_size": 10, "width": 1280}]
        self.run_update(media_message(OWNER, photo=photo))
        received = self.layer.received[0]
        self.assertEqual(received["files"], [("photo.jpg", "image/jpeg", b"LARGE-JPEG")])
        self.assertEqual(received["text"], "Look at the attached photo.")

    def test_a_photo_caption_becomes_the_message(self):  # C13-19
        self.add_file("p1")
        self.run_update(media_message(OWNER, photo=[{"file_id": "p1", "file_size": 4}], caption="Apa ini?"))
        self.assertEqual(self.layer.received[0]["text"], "Apa ini?")

    def test_a_document_keeps_a_sanitised_name_and_its_type(self):  # C13-19
        self.add_file("d1", b"%PDF-1.4", "docs/x.pdf")
        self.run_update(media_message(OWNER, document={"file_id": "d1", "file_name": "..\\..\\evil<>.pdf", "mime_type": "application/pdf", "file_size": 8}))
        self.assertEqual(self.layer.received[0]["files"][0][:2], ("evil.pdf", "application/pdf"))
        self.assertEqual(self.layer.received[0]["text"], "I sent the attached file.")

    def test_documents_over_10_mb_are_refused_but_the_same_size_is_fine_for_audio(self):  # C13-19
        size = upload_limits.MAX_UPLOAD_FILE_BYTES + 1
        self.run_update(media_message(OWNER, document={"file_id": "d", "file_size": size}))
        self.assertEqual(self.layer.received, [])
        self.add_file("v", b"x", size=size)
        self.run_update(media_message(OWNER, voice={"file_id": "v", "file_size": size}))
        self.assertEqual(len(self.layer.received), 1)

    def test_the_real_size_is_checked_again_after_getfile_and_while_downloading(self):  # C13-19
        self.add_file("liar", b"x" * 20, size=upload_limits.MAX_UPLOAD_FILE_BYTES + 5)  # file_size di pesan 0, getFile jujur
        self.run_update(media_message(OWNER, document={"file_id": "liar", "file_size": 1}))
        self.assertEqual((self.client.downloads, self.layer.received), ([], []))
        self.add_file("sneaky", b"x" * 50, path="docs/sneaky.bin", size=5)  # mengaku kecil, ternyata besar
        self.client.files["sneaky"]["size"] = 5
        original = upload_limits.MAX_UPLOAD_FILE_BYTES
        upload_limits.MAX_UPLOAD_FILE_BYTES = 20
        try:
            self.run_update(media_message(OWNER, document={"file_id": "sneaky", "file_size": 5}))
        finally:
            upload_limits.MAX_UPLOAD_FILE_BYTES = original
        self.assertEqual(self.layer.received, [])
        self.assertIn("could not download", self.client.texts()[-1])


class SafetyTests(MediaCase):
    def test_an_unknown_id_never_triggers_a_download_or_a_reply(self):  # C13-19
        self.add_file("v1")
        self.run_update(media_message(STRANGER, voice={"file_id": "v1"}))
        self.run_update(media_message(STRANGER, photo=[{"file_id": "v1"}]))
        self.assertEqual((self.client.downloads, self.layer.received, self.client.texts()), ([], [], []))
        self.assertEqual([c for c in self.client.calls if c[0] == "getFile"], [])

    def test_groups_are_ignored_even_for_the_owner(self):  # C13-19
        self.add_file("v1")
        update = media_message(OWNER, voice={"file_id": "v1"})
        update["message"]["chat"] = {"id": -100, "type": "group"}
        self.run_update(update)
        self.assertEqual((self.client.downloads, self.layer.received), ([], []))

    def test_download_failures_are_reported_without_details_and_nothing_starts(self):  # C13-19
        self.add_file("v1")
        self.client.download_error = tg.TelegramError("ConnectError")
        self.run_update(media_message(OWNER, voice={"file_id": "v1"}))
        self.assertEqual(self.layer.received, [])
        self.assertEqual(self.client.texts(), ["I could not download that file from Telegram. Please try again."])

    def test_an_unknown_file_id_is_reported_as_a_download_problem(self):  # C13-19
        self.run_update(media_message(OWNER, voice={"file_id": "nope"}))
        self.assertIn("could not download", self.client.texts()[-1])

    def test_an_empty_file_is_refused(self):  # C13-19
        self.add_file("v1", b"")
        self.run_update(media_message(OWNER, voice={"file_id": "v1"}))
        self.assertEqual((self.layer.received, self.client.texts()), ([], ["That file is empty."]))

    def test_unsupported_types_get_a_hint_and_commands_in_captions_are_not_commands(self):  # C13-19
        self.run_update(media_message(OWNER, sticker={"file_id": "s"}))
        self.assertEqual(self.client.texts(), [tg.UNSUPPORTED_TEXT])
        self.add_file("p1")
        self.run_update(media_message(OWNER, photo=[{"file_id": "p1", "file_size": 4}], caption="/new"))
        self.assertEqual(self.layer.received[0]["text"], "/new")  # diteruskan sebagai teks, bukan perintah bot

    def test_a_second_attachment_while_busy_is_not_downloaded(self):  # C13-19
        self.add_file("v1")
        self.gateway.active[OWNER] = SimpleNamespace(id="run-x")
        self.run_update(media_message(OWNER, voice={"file_id": "v1"}))
        self.assertEqual((self.client.downloads, self.layer.received), ([], []))
        self.assertIn("Still working", self.client.texts()[-1])

    def test_the_download_is_audited_without_content_and_the_token_never_appears(self):  # C13-19
        self.add_file("v1", b"RAHASIA-ISI-SUARA")
        self.run_update(media_message(OWNER, voice={"file_id": "v1"}))
        row = audit.recent(5, "telegram_attachment")[0]
        self.assertEqual((row["decision"], row["channel"]), ("allowed", CHANNEL_TELEGRAM))
        self.assertNotIn("RAHASIA-ISI-SUARA", str(row))
        self.assertNotIn(TOKEN, str(self.client.calls))

    def test_a_rejected_upload_is_explained_without_starting_the_agent(self):  # C13-19
        from fastapi import HTTPException

        async def refuse(principal, text, **_):
            raise HTTPException(status_code=400, detail={"code": "file_unsupported"})

        self.layer.receive_message = refuse
        self.add_file("d1", b"x")
        self.run_update(media_message(OWNER, document={"file_id": "d1", "file_name": "a.exe", "file_size": 1}))
        self.assertIn("can't be used", self.client.texts()[-1])
        self.assertNotIn(OWNER, self.gateway.active)


class RaceAndMimeTests(MediaCase):
    def test_two_attachments_arriving_together_start_only_one_task(self):  # C11-04
        self.add_file("v1", b"satu")
        self.add_file("v2", b"dua")
        gate = asyncio.Event()
        original = self.client.download

        async def slow_download(path, limit):
            await gate.wait()  # unduhan pertama masih berjalan ketika pesan kedua tiba
            return await original(path, limit)

        self.client.download = slow_download

        async def scenario():
            first = asyncio.ensure_future(self.gateway.handle_update(media_message(OWNER, voice={"file_id": "v1"})))
            await asyncio.sleep(0.05)
            await self.gateway.handle_update(media_message(OWNER, voice={"file_id": "v2"}))
            gate.set()
            await first
            await self.gateway.shutdown()

        asyncio.run(scenario())
        self.assertEqual(len(self.layer.received), 1)
        self.assertEqual(self.layer.received[0]["files"][0][2], b"satu")
        self.assertIn("Still working", self.client.texts()[0])
        self.assertEqual(self.gateway._starting, set())

    def test_a_text_message_during_an_attachment_download_is_held_back_too(self):  # C11-04
        self.add_file("v1")
        gate = asyncio.Event()
        original = self.client.download

        async def slow_download(path, limit):
            await gate.wait()
            return await original(path, limit)

        self.client.download = slow_download

        async def scenario():
            first = asyncio.ensure_future(self.gateway.handle_update(media_message(OWNER, voice={"file_id": "v1"})))
            await asyncio.sleep(0.05)
            await self.gateway.handle_update({"update_id": 2, "message": {"from": {"id": OWNER}, "chat": {"id": OWNER, "type": "private"}, "text": "halo"}})
            gate.set()
            await first
            await self.gateway.shutdown()

        asyncio.run(scenario())
        self.assertEqual([r["text"] for r in self.layer.received if "halo" in r["text"]], [])

    def test_the_claim_is_released_after_a_failed_download(self):  # C11-04
        self.client.download_error = tg.TelegramError("ConnectError")
        self.add_file("v1")
        self.run_update(media_message(OWNER, voice={"file_id": "v1"}))
        self.assertEqual(self.gateway._starting, set())
        self.client.download_error = None
        self.run_update(media_message(OWNER, voice={"file_id": "v1"}))
        self.assertEqual(len(self.layer.received), 1)

    def test_odd_mime_types_from_the_sender_are_replaced_by_a_safe_default(self):  # C11-04
        for bad in ("text/plain\r\nX-Evil: 1", "application/pdf; charset=x", "no-slash", "a b/c", "", None, "x/" + "y" * 200):
            item = tg.attachment_of({"document": {"file_id": "d", "mime_type": bad}})
            self.assertEqual(item["mime"], "application/octet-stream", repr(bad))
        self.assertEqual(tg.attachment_of({"document": {"file_id": "d", "mime_type": "Application/PDF"}})["mime"], "application/pdf")
        self.assertEqual(tg.attachment_of({"voice": {"file_id": "v", "mime_type": "bad type"}})["mime"], "audio/ogg")
        self.assertEqual(tg.attachment_of({"audio": {"file_id": "a", "mime_type": "x"}})["mime"], "audio/mpeg")


class AttachmentParsingTests(unittest.TestCase):
    def test_attachment_of_recognises_the_supported_kinds_only(self):  # C13-19
        self.assertEqual(tg.attachment_of({"voice": {"file_id": "a"}})["kind"], "voice")
        self.assertEqual(tg.attachment_of({"audio": {"file_id": "a"}})["kind"], "audio")
        self.assertEqual(tg.attachment_of({"photo": [{"file_id": "a"}]})["kind"], "photo")
        self.assertEqual(tg.attachment_of({"document": {"file_id": "a"}})["kind"], "document")
        for message in ({}, {"text": "hi"}, {"voice": {}}, {"photo": []}, {"photo": "x"}, {"video": {"file_id": "a"}}, {"sticker": {"file_id": "a"}}):
            self.assertIsNone(tg.attachment_of(message), message)

    def test_names_are_reduced_to_a_safe_base_name(self):  # C13-19
        self.assertEqual(tg._clean_name("C:\\Users\\x\\laporan.pdf", "f"), "laporan.pdf")
        self.assertEqual(tg._clean_name("../../etc/passwd", "f"), "passwd")
        self.assertEqual(tg._clean_name("a\x00b\n.txt", "f"), "ab.txt")
        self.assertEqual(tg._clean_name("...", "fallback"), "fallback")
        self.assertEqual(len(tg._clean_name("x" * 300, "f")), 100)


class ClientDownloadTests(unittest.TestCase):
    def client(self, handler):
        return tg.TelegramClient(TOKEN, transport=httpx.MockTransport(handler))

    def test_the_file_is_fetched_from_the_file_endpoint_with_the_token(self):  # C13-19
        seen = []

        def handler(request):
            seen.append(str(request.url))
            return httpx.Response(200, content=b"isi")

        data = asyncio.run(self.client(handler).download("voice/file_1.oga", 1000))
        self.assertEqual(data, b"isi")
        self.assertEqual(seen, [f"https://api.telegram.org/file/bot{TOKEN}/voice/file_1.oga"])

    def test_the_size_limit_is_enforced_while_streaming(self):  # C13-19
        with self.assertRaises(tg.TelegramError) as caught:
            asyncio.run(self.client(lambda r: httpx.Response(200, content=b"x" * 5000)).download("a/b.oga", 100))
        self.assertEqual(str(caught.exception), "too_large")

    def test_bad_paths_and_http_errors_are_refused_without_leaking_the_token(self):  # C13-19
        for path in ("../secret", "a/../b", "/abs", "a b", "", "x" * 300):
            with self.assertRaises(tg.TelegramError, msg=path):
                asyncio.run(self.client(lambda r: httpx.Response(200, content=b"x")).download(path, 100))
        with self.assertRaises(tg.TelegramError) as missing:
            asyncio.run(self.client(lambda r: httpx.Response(404)).download("a/b.oga", 100))
        self.assertEqual(str(missing.exception), "download_404")

        def boom(request):
            raise httpx.ConnectError("gagal " + str(request.url))

        with self.assertRaises(tg.TelegramError) as network:
            asyncio.run(self.client(boom).download("a/b.oga", 100))
        self.assertNotIn(TOKEN, str(network.exception))


if __name__ == "__main__":
    unittest.main()
