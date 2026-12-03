"""Tool send_message (15.6-c): hanya ke rute percakapan yang sedang berjalan; berkas lewat kartu; tujuan lain ditolak."""

import asyncio
import shutil
import tempfile
import threading
import unittest
from pathlib import Path
from unittest import mock

import capabilities
import run_context
import subagents
import telegram_gateway as tg
import tools_local
import tools_send
import upload_limits
from channels import Principal
from store import audit, db
from store import remote as store
from test_telegram_gateway import OWNER, STRANGER
from test_telegram_voice import WAV, VoiceClient


class SendCase(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        tools_send.reset_counters()
        store.update_settings({"telegram_allowed_ids": [OWNER]})
        self.work = Path(tempfile.mkdtemp(prefix="works-send-"))
        self.addCleanup(lambda: shutil.rmtree(self.work, ignore_errors=True))
        audit.add_folder(str(self.work), "readwrite")
        self.outside = Path(tempfile.mkdtemp(prefix="works-send-out-"))
        self.addCleanup(lambda: shutil.rmtree(self.outside, ignore_errors=True))
        # gateway Telegram palsu yang berjalan di loop sendiri (seperti aplikasi: tool memanggil dari thread pekerja)
        self.client = VoiceClient()
        self.gateway = tg.TelegramGateway(self.client)
        self.loop = asyncio.new_event_loop()
        self.thread = threading.Thread(target=self.loop.run_forever, daemon=True)
        self.thread.start()
        self.addCleanup(lambda: (self.loop.call_soon_threadsafe(self.loop.stop), self.thread.join(2)))
        self.service = tg.TelegramService()
        self.service.gateway, self.service.loop = self.gateway, self.loop
        patcher = mock.patch.object(tg, "ACTIVE_SERVICE", self.service)
        patcher.start()
        self.addCleanup(patcher.stop)
        speech = mock.patch("gemini_client.generate_speech", return_value=WAV)
        self.speech = speech.start()
        self.addCleanup(speech.stop)
        opus = mock.patch.object(tg, "to_opus", return_value=None)
        opus.start()
        self.addCleanup(opus.stop)

    def call(self, args, *, channel="telegram", route=str(OWNER), subagent=False, task="t1"):
        token = run_context.set_current(run_context.RunContext(channel=channel, task_id=task, conversation_id="c1", route=route, subagent=subagent))
        try:
            return tools_send.dispatch_send_tool_call("send_message", args)[0]
        finally:
            run_context._current.reset(token)

    def write(self, name, data=b"isi berkas"):
        path = self.work / name
        path.write_bytes(data)
        return str(path)

    def approve(self, response, approved=True, *, channel="desktop", route="local"):
        token = run_context.set_current(run_context.RunContext(channel=channel, task_id="t1", conversation_id="c1", route=route))
        try:
            return tools_local.run_approval(response["__approval__"], approved)
        finally:
            run_context._current.reset(token)


class RouteLockTests(SendCase):
    def test_text_goes_to_the_telegram_chat_that_started_the_conversation(self):  # C11-06
        result = self.call({"text": "Kemajuan: 3 dari 5 berkas selesai."})
        self.assertEqual((result["ok"], result["delivered_to"], result["sent"]), (True, "telegram", ["text"]))
        self.assertEqual([(c["chat_id"], c["text"]) for c in self.client.sent()], [(OWNER, "Kemajuan: 3 dari 5 berkas selesai.")])

    def test_any_destination_argument_is_refused_and_nothing_is_sent(self):  # C11-06
        for extra in ({"chat_id": STRANGER}, {"to": "12345"}, {"channel": "telegram"}, {"conversation_id": "c9"}, {"destination": "x"}, {"recipient": "x"}, {"chat": 5}):
            result = self.call({"text": "halo", **extra})
            self.assertEqual(result["error"], "destination_not_allowed", extra)
        self.assertEqual(self.client.sent(), [])
        self.assertEqual(audit.recent(1, "send_message")[0]["decision"], "blocked")

    def test_the_tool_declaration_has_no_destination_parameter(self):  # C11-06
        properties = tools_send.SEND_MESSAGE.parameters["properties"]
        self.assertEqual(set(properties), {"text", "file_path", "speech"})

    def test_the_destination_comes_from_the_run_not_from_the_model(self):  # C11-06
        store.update_settings({"telegram_allowed_ids": [OWNER, STRANGER]})
        self.call({"text": "untuk A"}, route=str(OWNER))
        self.call({"text": "untuk B"}, route=str(STRANGER))
        self.assertEqual([c["chat_id"] for c in self.client.sent()], [OWNER, STRANGER])

    def test_a_chat_that_is_no_longer_allowed_gets_nothing(self):  # C11-06
        store.update_settings({"telegram_allowed_ids": []})
        self.assertEqual(self.call({"text": "halo"})["error"], "route_unavailable")
        self.assertEqual(self.call({"text": "halo"}, route="bukan-angka")["error"], "route_unavailable")
        self.assertEqual(self.call({"text": "halo"}, route=None)["error"], "route_unavailable")
        self.assertEqual(self.client.sent(), [])

    def test_subagents_cannot_use_it(self):  # C11-06
        self.assertEqual(self.call({"text": "halo"}, subagent=True)["error"], "not_available")
        self.assertNotIn("send_message", subagents.selectable_tool_names())
        self.assertNotIn("send_message", subagents._declaration_index())
        self.assertEqual(self.client.sent(), [])

    def test_the_main_agent_gets_the_tool_and_incognito_does_not(self):  # C11-06
        names = [d.name for tool in capabilities.gather("halo", True).tools() for d in tool.function_declarations]
        self.assertIn("send_message", names)
        self.assertEqual(capabilities.gather("halo", False).tools(), [])

    def test_a_telegram_run_started_by_the_gateway_carries_its_chat_as_the_route(self):  # C11-06
        from run_manager import RunManager

        seen = {}

        async def stream():
            seen["context"] = run_context.current()
            yield "data: {}\n\n"

        async def scenario():
            manager = RunManager()
            run = await manager.start("chat", stream(), persistent=False, channel="telegram", route=str(OWNER))
            await run.task

        asyncio.run(scenario())
        self.assertEqual((seen["context"].channel, seen["context"].route), ("telegram", str(OWNER)))
        self.assertEqual(Principal("telegram", str(OWNER)).id, str(OWNER))


class ChannelLayerRouteTests(unittest.TestCase):
    def test_the_channel_layer_passes_the_principal_id_as_the_route(self):  # C11-06
        from channels import ChannelLayer

        seen = {}

        class FakeManager:
            async def start(self, kind, stream, **kwargs):
                seen[kind] = kwargs
                return object()

        async def empty(**_):
            return
            yield

        async def scenario():
            layer = ChannelLayer(FakeManager())
            with mock.patch("chat_pipeline.stream_response._stream_chat_response", new=empty):
                await layer.start_chat(Principal("telegram", "4242"), {"conversation": {"id": "c1"}})
            with mock.patch("chat_pipeline.resume_response._stream_ask_user_response", new=empty):
                await layer.start_resume(Principal("telegram", "4242"), {"conversation_id": "c1"}, [], 2)

        asyncio.run(scenario())
        self.assertEqual((seen["chat"]["route"], seen["chat"]["channel"]), ("4242", "telegram"))
        self.assertEqual(seen["resume"]["route"], "4242")


class ValidationTests(SendCase):
    def test_arguments_are_validated(self):  # C11-06
        for args in ({}, {"text": "  "}, {"text": 5}, {"text": "x" * (tools_send.MAX_TEXT_CHARS + 1)}, {"speech": "y" * (tools_send.MAX_SPEECH_CHARS + 1)}):
            self.assertEqual(self.call(args)["error"], "invalid_arguments", args)

    def test_secrets_in_the_text_are_redacted(self):  # C11-06
        self.call({"text": "Kunci sk-ant-api03-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"})
        self.assertNotIn("AAAAAAAAAAAAAAAAAAAA", self.client.sent()[0]["text"])

    def test_at_most_five_messages_per_task(self):  # C11-06
        for index in range(tools_send.MAX_PER_TASK):
            self.assertTrue(self.call({"text": f"pesan {index}"})["ok"])
        self.assertEqual(self.call({"text": "keenam"})["error"], "limit_reached")
        self.assertTrue(self.call({"text": "tugas lain"}, task="t2")["ok"])

    def test_a_stopped_telegram_service_is_reported(self):  # C11-06
        self.service.gateway = None
        self.assertEqual(self.call({"text": "halo"})["error"], "telegram_not_running")


class SpeechTests(SendCase):
    def test_speech_is_sent_as_audio_to_the_same_chat(self):  # C11-06
        result = self.call({"speech": "Tugas selesai, hasilnya sudah di folder laporan."})
        self.assertTrue(result["ok"])
        upload = self.client.uploads[0]
        self.assertEqual((upload["method"], upload["chat_id"], upload["data"]), ("sendDocument", OWNER, WAV))

    def test_speech_and_text_together_send_both(self):  # C11-06
        result = self.call({"text": "Ringkasan tertulis.", "speech": "Ringkasan lisan."})
        self.assertEqual(result["sent"], ["text", "audio file"])


class FileTests(SendCase):
    def test_a_file_needs_an_approval_card_naming_the_file_and_nothing_is_sent_before(self):  # C11-06
        path = self.write("laporan.pdf", b"%PDF-1.4 isi")
        response = self.call({"file_path": path})
        approval = response["__approval__"]
        self.assertEqual((approval["tool"], approval["tier"]), ("send_message", "network"))
        self.assertIn("laporan.pdf", approval["summary"])
        self.assertIn("leaves this computer", approval["preview"])
        self.assertEqual((self.client.sent(), self.client.uploads), ([], []))

    def test_approving_sends_the_file_to_the_locked_route_even_if_answered_elsewhere(self):  # C11-06
        path = self.write("laporan.pdf", b"%PDF-1.4 isi")
        response = self.call({"file_path": path, "text": "Ini laporannya."})
        result = self.approve(response, channel="desktop", route="local")  # dijawab dari desktop
        self.assertTrue(result["ok"])
        upload = self.client.uploads[0]
        self.assertEqual((upload["method"], upload["filename"], upload["content_type"], upload["data"], upload["chat_id"]), ("sendDocument", "laporan.pdf", "application/pdf", b"%PDF-1.4 isi", OWNER))
        self.assertEqual(self.client.sent()[0]["text"], "Ini laporannya.")

    def test_images_are_sent_as_photos(self):  # C11-06
        response = self.call({"file_path": self.write("grafik.png", b"\x89PNG....")})
        self.approve(response)
        self.assertEqual(self.client.uploads[0]["method"], "sendPhoto")

    def test_denying_sends_nothing(self):  # C11-06
        response = self.call({"file_path": self.write("a.txt")})
        self.assertEqual(self.approve(response, approved=False)["error"], "denied_by_user")
        self.assertEqual(self.client.uploads, [])

    def test_the_card_never_offers_session_permission(self):  # C11-06
        first = self.call({"file_path": self.write("a.txt")})
        token = run_context.set_current(run_context.RunContext(channel="telegram", task_id="t1", conversation_id="c1", route=str(OWNER)))
        try:
            tools_local.run_approval(first["__approval__"], True, remember_for_session=True)
        finally:
            run_context._current.reset(token)
        self.assertIn("__approval__", self.call({"file_path": self.write("b.txt")}))

    def test_files_outside_the_allowed_folders_are_refused_before_a_card(self):  # C11-06
        (self.outside / "luar.txt").write_text("rahasia")
        result = self.call({"file_path": str(self.outside / "luar.txt")})
        self.assertEqual(result["error"], "permission_denied")
        self.assertEqual(audit.recent(1, "send_message")[0]["decision"], "blocked")

    def test_secret_files_directories_missing_empty_and_large_files_are_refused(self):  # C11-06
        for name in (".env", "server.pem", "credentials.json", "id_rsa"):
            self.assertEqual(self.call({"file_path": self.write(name)})["error"], "secret_file", name)
        self.assertEqual(self.call({"file_path": str(self.work)})["error"], "not_a_file")
        self.assertEqual(self.call({"file_path": str(self.work / "tidak-ada.txt")})["error"], "not_a_file")
        self.assertEqual(self.call({"file_path": self.write("kosong.txt", b"")})["error"], "file_size")
        big = self.work / "besar.bin"
        with open(big, "wb") as handle:
            handle.truncate(upload_limits.MAX_UPLOAD_FILE_BYTES + 1)
        self.assertEqual(self.call({"file_path": str(big)})["error"], "file_size")

    def test_a_file_changed_into_a_secret_name_or_removed_before_approval_is_not_sent(self):  # C11-06
        path = self.write("laporan.txt")
        response = self.call({"file_path": path})
        Path(path).unlink()
        self.assertEqual(self.approve(response)["error"], "not_a_file")
        self.assertEqual(self.client.uploads, [])

    def test_a_forged_approval_with_another_route_is_still_checked_against_the_allowlist(self):  # C11-06
        path = self.write("a.txt")
        approval = self.call({"file_path": path})["__approval__"]
        approval["args"]["route"] = str(STRANGER)  # ID tidak ada di daftar putih
        approval["args_sha"] = tools_local._args_sha(approval["tool"], approval["args"])  # sidik 26.1 ikut dipalsukan: daftar putih tetap memeriksa
        token = run_context.set_current(run_context.RunContext(channel="desktop", task_id="t1", conversation_id="c1"))
        try:
            result = tools_local.run_approval(approval, True)
        finally:
            run_context._current.reset(token)
        self.assertEqual(result["error"], "route_unavailable")
        self.assertEqual(self.client.uploads, [])

    def test_the_audit_names_the_file_but_not_its_content(self):  # C11-06
        self.approve(self.call({"file_path": self.write("laporan.txt", b"ISI-RAHASIA-LAPORAN")}))
        text = str(audit.recent(5, "send_message"))
        self.assertIn("laporan.txt", text)
        self.assertNotIn("ISI-RAHASIA-LAPORAN", text)


class OtherChannelsTests(SendCase):
    def test_in_the_app_text_becomes_a_notification_on_history_and_desktop(self):  # C11-06
        result = self.call({"text": "Setengah jalan."}, channel="desktop", route="local")
        self.assertEqual(result["delivered_to"], "app notification")
        rows = db.rows("SELECT channel, event, title, body FROM notifications ORDER BY id")
        self.assertEqual([(r["channel"], r["body"]) for r in rows], [("history", "Setengah jalan."), ("desktop", "Setengah jalan.")])
        self.assertEqual(self.client.sent(), [])  # tidak menyentuh Telegram

    def test_files_and_audio_are_only_for_telegram(self):  # C11-06
        for args in ({"file_path": self.write("a.txt")}, {"speech": "halo"}):
            for channel in ("desktop", "web-remote", "scheduler", "webhook"):
                self.assertEqual(self.call(args, channel=channel, route="x")["error"], "not_supported_here", (channel, args))
        self.assertEqual(self.client.uploads, [])


if __name__ == "__main__":
    unittest.main()
