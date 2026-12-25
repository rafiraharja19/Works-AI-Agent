"""19.9 (C18-11..20, bagian otomatis): kanal WhatsApp: hanya DM dari nomor terdaftar, persetujuan bernomor dengan kode, sidecar sebagai proses anak, komponen terkunci hash, sesi tersegel."""

import asyncio
import hashlib
import io
import json
import sys
import tempfile
import textwrap
import unittest
import zipfile
from pathlib import Path
from unittest import mock

from fastapi import HTTPException

import permissions
import secret_store
import whatsapp_gateway as wg
import whatsapp_install as wi
import work_mode
from channels import CHANNEL_WHATSAPP, Principal
from store import db
from store import whatsapp as wa_store

OWNER = "628123456789"
CHAT = f"{OWNER}@s.whatsapp.net"


def dm(text="halo", *, sender=CHAT, chat=CHAT, **extra):
    return {"type": "message", "id": "m1", "chat": chat, "sender": sender, "sender_alt": "", "is_group": False, "from_me": False, "text": text, **extra}


class FakeSidecar:
    def __init__(self):
        self.sent: list[dict] = []
        self.presence: list[dict] = []  # 14c-7b: indikator mengetik dipisah dari pesan

    async def send(self, payload):
        (self.presence if payload.get("cmd") == "presence" else self.sent).append(payload)


class FakeRun:
    def __init__(self, run_id="r1", conversation_id="conv1"):
        self.id, self.conversation_id = run_id, conversation_id


class FakeLayer:
    def __init__(self, frames):
        self.frames, self.calls, self.stopped, self.answers = frames, [], [], []
        self.pending = {"id": "p1", "questions": [{"question": "Allow?", "options": [{"id": "approve", "label": "Allow once"}, {"id": "deny", "label": "Deny"}]}]}

    async def receive_message(self, principal, text, **kwargs):
        self.calls.append((principal, text, kwargs))
        return FakeRun()

    async def subscribe(self, run_id, after=0):
        frames, self.frames = self.frames, [{"type": "token", "text": "Selesai."}]
        for frame in frames:
            yield "data: " + json.dumps(frame) + "\n\n"

    def stop(self, run_id):
        self.stopped.append(run_id)

    async def pending_approval(self, conversation_id):
        return self.pending

    async def answer_approval(self, principal, pending_id, answers, protocol=None):
        self.answers.append((principal, pending_id, answers))
        return FakeRun("r2")


APPROVAL = {
    "type": "ask_user_question",
    "pending_id": "p1",
    "questions": [{"header": "Approval", "kind": "approval", "question": "Allow the agent to write a file?", "options": [{"id": "approve", "label": "Allow once"}, {"id": "approve_session", "label": "Allow for this chat"}, {"id": "deny", "label": "Deny"}]}],
}


class Case(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        secret_store.set_backend(secret_store.MemoryBackend())
        self.addCleanup(secret_store.set_backend, secret_store.MemoryBackend())
        wa_store.update_settings({"whatsapp_allowed_numbers": [OWNER]})
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        patcher = mock.patch.object(db, "data_dir", return_value=Path(self.tmp.name))
        patcher.start()
        self.addCleanup(patcher.stop)

    def gateway(self, frames=None, clock=None):
        self.layer = FakeLayer(frames if frames is not None else [{"type": "token", "text": "Ringkasannya begini."}])
        self.sidecar = FakeSidecar()

        async def no_sleep(_):
            return None

        gateway = wg.WhatsAppGateway(channel_layer=self.layer, sleep=no_sleep, **({"clock": clock} if clock else {}))
        gateway.sidecar = self.sidecar
        return gateway

    def deliver(self, gateway, event):
        async def go():
            await gateway.handle_event(event)
            await asyncio.gather(*gateway._tasks)

        asyncio.run(go())

    def texts(self):
        return [payload["text"] for payload in self.sidecar.sent]


class StoreTests(Case):
    def test_numbers_are_normalised_and_validated(self):
        self.assertEqual(wa_store.normalize_number("+62 812-3456-789"), "628123456789")
        for bad in ("", "abc", "0812345", "+1", "6" * 20):
            self.assertEqual(wa_store.normalize_number(bad), "", bad)
        self.assertEqual(wa_store.update_settings({"whatsapp_allowed_numbers": ["+62 812-3456-789", "628123456789"]})["whatsapp_allowed_numbers"], [OWNER])
        with self.assertRaises(ValueError):
            wa_store.update_settings({"whatsapp_allowed_numbers": ["nomor"]})

    def test_cannot_be_enabled_before_the_risk_is_acknowledged(self):
        with self.assertRaises(ValueError):
            wa_store.update_settings({"whatsapp_enabled": True})
        self.assertTrue(wa_store.update_settings({"whatsapp_acknowledged": True, "whatsapp_enabled": True})["whatsapp_enabled"])

    def test_off_by_default(self):
        self.assertEqual((wa_store.get_settings()["whatsapp_enabled"], wa_store.get_settings()["whatsapp_acknowledged"]), (False, False))


class MessageRulesTests(Case):
    def test_allowed_dm_gets_an_answer_to_the_same_chat_only(self):
        gateway = self.gateway()
        self.deliver(gateway, dm())
        principal, text, _ = self.layer.calls[0]
        self.assertEqual(principal, Principal(CHANNEL_WHATSAPP, OWNER))
        self.assertEqual(text, "halo")
        self.assertEqual(self.sidecar.sent, [{"cmd": "send", "to": CHAT, "text": "Ringkasannya begini."}])

    def test_groups_own_messages_unknown_numbers_and_non_dm_chats_are_ignored_silently(self):
        gateway = self.gateway()
        for event in (
            dm(is_group=True),
            dm(from_me=True),
            dm(sender="6281999999999@s.whatsapp.net", chat="6281999999999@s.whatsapp.net"),
            dm(chat="120363000000@g.us"),
            dm(sender="", chat=CHAT),
            dm(sender=f"{OWNER}@lid", chat=CHAT),  # LID tanpa nomor alternatif: tidak bisa dipastikan
        ):
            self.deliver(gateway, event)
        self.assertEqual((self.layer.calls, self.sidecar.sent), ([], []))

    def test_lid_sender_is_accepted_only_through_a_verified_phone_alternative(self):
        gateway = self.gateway()
        self.deliver(gateway, dm(sender="9999@lid", sender_alt=CHAT))
        self.assertEqual(len(self.layer.calls), 1)
        self.deliver(self.gateway(), dm(sender="9999@lid", sender_alt="6281999999999@s.whatsapp.net"))
        self.assertEqual(self.layer.calls, [])

    def test_hourly_limit(self):
        gateway = self.gateway()
        for _ in range(wg.HOURLY_LIMIT + 4):
            self.deliver(gateway, dm())
        self.assertEqual(len(self.layer.calls), wg.HOURLY_LIMIT)

    def test_long_answers_are_split_into_a_few_paced_parts(self):
        gateway = self.gateway([{"type": "token", "text": "x" * 20000}])
        self.deliver(gateway, dm())
        self.assertEqual(len(self.sidecar.sent), wg.MAX_PARTS)
        self.assertTrue(all(len(text) <= wg.MAX_MESSAGE_CHARS for text in self.texts()))

    def test_new_and_stop_commands(self):
        gateway = self.gateway()
        wa_store.set_conversation(OWNER, "old")
        self.deliver(gateway, dm("/new"))
        self.assertIsNone(wa_store.get_conversation(OWNER))
        self.assertEqual(self.layer.calls, [])
        self.deliver(gateway, dm("/stop"))
        self.assertIn("Nothing is running.", self.texts())


class ApprovalTests(Case):
    def start_approval(self):
        gateway = self.gateway([{"type": "token", "text": "Saya akan menulis."}, APPROVAL])
        self.deliver(gateway, dm("tulis berkas"))
        pending = gateway.pending[OWNER]
        return gateway, pending

    def test_card_is_numbered_without_a_code_and_never_offers_the_session_option(self):
        gateway, pending = self.start_approval()
        menu = self.texts()[-1]
        self.assertIn("1. Allow once", menu)
        self.assertIn("2. Deny", menu)
        self.assertNotIn("this chat", menu)
        self.assertNotIn("code", menu)
        self.assertIn("2 minutes", menu)
        self.assertEqual(pending["options"], ["Allow once", "Deny"])
        self.assertEqual(pending["answers"], ["approve", "deny"])

    def test_outside_folder_card_can_only_be_denied_from_whatsapp(self):
        card = {**APPROVAL, "questions": [{**APPROVAL["questions"][0], "desktop_only": True}]}
        gateway = self.gateway([card])
        self.deliver(gateway, dm("baca berkas luar"))
        menu = self.texts()[-1]
        self.assertIn("Allow the agent to write a file?", menu)
        self.assertIn("Approve this on your computer.", menu)
        self.assertIn("1. Deny", menu)
        self.assertNotIn("Allow once", menu)
        self.assertEqual(gateway.pending[OWNER]["answers"], ["deny"])
        self.deliver(gateway, dm("2"))
        self.assertEqual(self.layer.answers, [])
        self.deliver(gateway, dm("1"))
        self.assertEqual(self.layer.answers[0][2][0]["selected"], ["deny"])
        entry = db.row("SELECT decision FROM audit_log WHERE tool = 'whatsapp_approval' ORDER BY id DESC LIMIT 1")
        self.assertEqual(entry["decision"], "denied")

    def test_the_number_alone_approves_or_denies(self):
        gateway, pending = self.start_approval()
        self.deliver(gateway, dm("1"))
        self.assertEqual(self.layer.answers[0][2][0]["selected"], ["approve"])
        self.assertEqual(self.layer.answers[0][1], "p1")
        self.assertEqual(self.texts()[-1], "Selesai.")
        self.assertNotIn(OWNER, gateway.pending)
        entry = db.row("SELECT decision, channel FROM audit_log WHERE tool = 'whatsapp_approval' ORDER BY id DESC LIMIT 1")
        self.assertEqual((entry["decision"], entry["channel"]), ("approved", CHANNEL_WHATSAPP))

        gateway, pending = self.start_approval()
        self.deliver(gateway, dm(" 2 "))
        self.assertEqual(self.layer.answers[-1][2][0]["selected"], ["deny"])
        self.assertEqual(self.texts()[-1], "Selesai.")
        self.assertNotIn(OWNER, gateway.pending)
        entry = db.row("SELECT decision, channel FROM audit_log WHERE tool = 'whatsapp_approval' ORDER BY id DESC LIMIT 1")
        self.assertEqual((entry["decision"], entry["channel"]), ("denied", CHANNEL_WHATSAPP))

    def test_unrecognized_reply_keeps_pending_and_allows_followup_number(self):  # 27.2
        for reply in ("ya", "1 K7QX", "setuju!!!", "3", "0", "11"):
            with self.subTest(reply=reply):
                gateway, pending = self.start_approval()
                self.deliver(gateway, dm(reply))
                self.assertEqual(self.layer.answers, [])  # bukan deny diam-diam
                self.assertIs(gateway.pending.get(OWNER), pending)  # kartu tetap terbuka
                self.assertIn("Unrecognized reply", self.texts()[-1])
                self.assertIn("1 or 2", self.texts()[-1])
                # Balasan angka sesudahnya tetap menyetujui kartu dan melanjutkan giliran
                self.deliver(gateway, dm("1"))
                self.assertEqual(self.layer.answers[0][2][0]["selected"], ["approve"])
                self.assertEqual(self.texts()[-1], "Selesai.")
                self.assertNotIn(OWNER, gateway.pending)

    def test_a_stale_card_is_not_answered(self):
        gateway, pending = self.start_approval()
        self.layer.pending = {"id": "p-lain", "questions": []}
        self.deliver(gateway, dm("1"))
        self.assertEqual(self.layer.answers, [])
        self.assertNotIn(OWNER, gateway.pending)
        self.assertIn("That question is no longer open.", self.texts())

    def test_a_number_after_two_minutes_expires_without_silent_deny(self):  # 21.8, 27.2
        now = [100.0]
        gateway = self.gateway([{"type": "token", "text": "Saya akan menulis."}, APPROVAL], clock=lambda: now[0])
        self.deliver(gateway, dm("tulis berkas"))
        self.assertEqual(gateway.pending[OWNER]["expires_at"], 100.0 + wg.APPROVAL_TTL_SECONDS)
        now[0] += wg.APPROVAL_TTL_SECONDS + 1
        self.deliver(gateway, dm("1"))
        self.assertEqual(self.layer.answers, [])  # bukan deny diam-diam ke layer
        self.assertNotIn(OWNER, gateway.pending)
        self.assertIn("expired", self.texts()[-1].lower())
        # Pesan berikutnya diperlakukan sebagai chat biasa karena pending sudah dibersihkan
        self.deliver(gateway, dm("halo lagi"))
        self.assertEqual(self.layer.calls[-1][1], "halo lagi")

    def test_active_turn_skips_pending_without_popping_and_stop_still_works(self):  # 27.2
        gateway, pending = self.start_approval()
        gateway.active[OWNER] = FakeRun("r-busy")
        self.deliver(gateway, dm("1"))
        self.assertEqual(self.layer.answers, [])
        self.assertIs(gateway.pending.get(OWNER), pending)
        # /stop tetap bisa menghentikan tugas yang sedang aktif
        self.deliver(gateway, dm("/stop"))
        self.assertEqual(self.layer.stopped, ["r-busy"])
        # Setelah active selesai, balasan "1" menyetujui kartu yang sama
        gateway.active.pop(OWNER, None)
        self.deliver(gateway, dm("1"))
        self.assertEqual(self.layer.answers[0][2][0]["selected"], ["approve"])
        self.assertNotIn(OWNER, gateway.pending)

    def test_pause_and_new_are_not_blocked_by_an_open_approval_card(self):  # 27 R1
        gateway, pending = self.start_approval()
        self.deliver(gateway, dm("/pause"))
        self.assertIn("paused", self.texts()[-1].lower())
        self.assertIs(gateway.pending.get(OWNER), pending)
        self.assertEqual(self.layer.answers, [])
        self.deliver(gateway, dm("/resume"))

    def test_concurrent_replies_claim_once_and_skip_second(self):  # 27.2
        gateway, pending = self.start_approval()
        entered = asyncio.Event()
        release = asyncio.Event()
        original_answer = self.layer.answer_approval

        async def gated_answer(principal, pending_id, answers, protocol=None):
            entered.set()
            await release.wait()
            return await original_answer(principal, pending_id, answers, protocol=protocol)

        self.layer.answer_approval = gated_answer

        async def go():
            first = asyncio.create_task(gateway.handle_message(dm("1")))
            await entered.wait()
            # Selama klaim pertama berlangsung, balasan kedua dilewati tanpa mengacak pending
            await gateway.handle_message(dm("2"))
            self.assertIs(gateway.pending.get(OWNER), pending)
            release.set()
            await first

        asyncio.run(go())
        self.assertEqual(len(self.layer.answers), 1)
        self.assertEqual(self.layer.answers[0][2][0]["selected"], ["approve"])
        self.assertNotIn(OWNER, gateway.pending)
        self.assertNotIn(OWNER, gateway._starting)

    def test_two_cards_simultaneously_for_two_numbers_and_chained_cards(self):  # 27.2
        second = "628987654321"
        second_chat = f"{second}@s.whatsapp.net"
        wa_store.update_settings({"whatsapp_allowed_numbers": [OWNER, second]})
        approval_2 = {**APPROVAL, "pending_id": "p2"}

        class MultiCardLayer:
            def __init__(self):
                self.calls = []
                self.answers = []
                self.pending_by_conv = {}
                self.run_frames = {}

            async def receive_message(self, principal, text, **kwargs):
                self.calls.append((principal.id, text))
                if principal.id == OWNER:
                    self.pending_by_conv["conv-a"] = {"id": "p1", "questions": APPROVAL["questions"]}
                    self.run_frames["r-a1"] = [{"type": "token", "text": "A1"}, APPROVAL]
                    return FakeRun("r-a1", "conv-a")
                self.pending_by_conv["conv-b"] = {"id": "p2", "questions": approval_2["questions"]}
                self.run_frames["r-b1"] = [{"type": "token", "text": "B1"}, approval_2]
                return FakeRun("r-b1", "conv-b")

            async def subscribe(self, run_id, after=0):
                for frame in self.run_frames.get(run_id, [{"type": "token", "text": "Selesai."}]):
                    yield "data: " + json.dumps(frame) + "\n\n"

            def stop(self, run_id):
                pass

            async def pending_approval(self, conversation_id):
                return self.pending_by_conv.get(conversation_id)

            async def answer_approval(self, principal, pending_id, answers, protocol=None):
                self.answers.append((principal.id, pending_id, answers[0]["selected"]))
                if pending_id == "p1":
                    # Kartu berantai: setelah p1 disetujui, giliran memunculkan kartu p3
                    approval_3 = {**APPROVAL, "pending_id": "p3"}
                    self.pending_by_conv["conv-a"] = {"id": "p3", "questions": approval_3["questions"]}
                    self.run_frames["r-a2"] = [approval_3]
                    return FakeRun("r-a2", "conv-a")
                self.pending_by_conv.pop("conv-a" if principal.id == OWNER else "conv-b", None)
                return FakeRun(f"done-{pending_id}", "conv-a" if principal.id == OWNER else "conv-b")

        layer = MultiCardLayer()
        sidecar = FakeSidecar()

        async def no_sleep(_):
            return None

        gateway = wg.WhatsAppGateway(channel_layer=layer, sleep=no_sleep)
        gateway.sidecar = sidecar
        self.deliver(gateway, dm("aksi A"))
        self.deliver(gateway, dm("aksi B", sender=second_chat, chat=second_chat))
        self.assertEqual((gateway.pending[OWNER]["pending_id"], gateway.pending[second]["pending_id"]), ("p1", "p2"))

        # Balasan tak dikenal dan status active pada OWNER tidak mengganggu kartu SECOND
        self.deliver(gateway, dm("apa ini"))
        self.assertEqual(gateway.pending[OWNER]["pending_id"], "p1")
        gateway.active[OWNER] = FakeRun("r-busy")
        self.deliver(gateway, dm("1", sender=second_chat, chat=second_chat))
        self.assertNotIn(second, gateway.pending)
        self.assertEqual(layer.answers, [(second, "p2", ["approve"])])

        # Setelah OWNER tidak lagi active, setujui p1 -> muncul kartu berantai p3 -> tolak p3
        gateway.active.pop(OWNER, None)
        self.deliver(gateway, dm("1"))
        self.assertEqual(gateway.pending[OWNER]["pending_id"], "p3")
        self.deliver(gateway, dm("2"))
        self.assertNotIn(OWNER, gateway.pending)
        self.assertEqual(layer.answers, [(second, "p2", ["approve"]), (OWNER, "p1", ["approve"]), (OWNER, "p3", ["deny"])])

    def test_answer_failure_keeps_pending_on_transient_error_and_clears_on_404(self):  # 27.2
        gateway, pending = self.start_approval()
        original_answer = self.layer.answer_approval

        async def fail_503(*args, **kwargs):
            raise HTTPException(status_code=503, detail="busy")

        self.layer.answer_approval = fail_503
        self.deliver(gateway, dm("1"))
        self.assertIs(gateway.pending.get(OWNER), pending)  # tetap tersimpan untuk dicoba ulang
        self.assertNotIn(OWNER, gateway._starting)
        self.assertIn("try again", self.texts()[-1].lower())

        # Coba ulang setelah backend pulih -> berhasil
        self.layer.answer_approval = original_answer
        self.deliver(gateway, dm("1"))
        self.assertEqual(self.layer.answers[0][2][0]["selected"], ["approve"])
        self.assertNotIn(OWNER, gateway.pending)

        # Galat 404 membersihkan kartu basi
        gateway, _ = self.start_approval()

        async def fail_404(*args, **kwargs):
            raise HTTPException(status_code=404, detail="gone")

        self.layer.answer_approval = fail_404
        self.deliver(gateway, dm("1"))
        self.assertNotIn(OWNER, gateway.pending)
        self.assertIn("That question is no longer open.", self.texts()[-1])

    def test_unauthenticated_sender_cannot_answer_pending_card(self):  # 27.2 🔒
        gateway, pending = self.start_approval()
        before = len(self.sidecar.sent)
        for event in (
            dm("1", sender="6281999999999@s.whatsapp.net", chat="6281999999999@s.whatsapp.net"),
            dm("1", is_group=True),
            dm("1", from_me=True),
            dm("1", sender=f"{OWNER}@lid", chat=CHAT),
        ):
            self.deliver(gateway, event)
        self.assertEqual(self.layer.answers, [])
        self.assertIs(gateway.pending.get(OWNER), pending)
        self.assertEqual(len(self.sidecar.sent), before)

    def test_a_number_just_inside_the_window_approves(self):
        now = [100.0]
        gateway = self.gateway([{"type": "token", "text": "x"}, APPROVAL], clock=lambda: now[0])
        self.deliver(gateway, dm("tulis berkas"))
        now[0] += wg.APPROVAL_TTL_SECONDS - 1
        self.deliver(gateway, dm("1"))
        self.assertEqual(self.layer.answers[-1][2][0]["selected"], ["approve"])

    def test_a_number_without_a_waiting_card_is_an_ordinary_message(self):
        gateway = self.gateway()
        self.deliver(gateway, dm("1"))
        self.assertEqual(self.layer.answers, [])
        self.assertEqual(self.layer.calls[0][1], "1")

    def test_non_approval_questions_are_left_for_the_desktop(self):
        question = {"type": "ask_user_question", "pending_id": "p2", "questions": [{"header": "Pilih", "question": "Mau yang mana?", "options": [{"label": "A"}, {"label": "B"}]}]}
        gateway = self.gateway([question])
        self.deliver(gateway, dm("pilihkan"))
        self.assertNotIn(OWNER, gateway.pending)
        self.assertIn(wg.DESKTOP_ONLY, self.texts()[-1])


class ChannelPolicyTests(Case):
    def test_remote_channel_without_auto_and_shell_only_through_a_card(self):  # 21.8
        self.assertIn("whatsapp", work_mode.REMOTE_CHANNELS)
        self.assertNotIn("whatsapp", work_mode.AUTO_CHANNELS)
        self.assertEqual(permissions.decide(permissions.TIER_EXEC, "whatsapp").action, permissions.ACTION_ASK)
        self.assertEqual(permissions.decide(permissions.TIER_EXEC, "email").action, permissions.ACTION_DENY)
        db.execute("INSERT INTO conversations (id, title) VALUES ('c1', 't')")
        self.assertEqual(work_mode.apply_channel_policy("c1", "whatsapp", "auto"), "manual")


class InstallTests(Case):
    def test_lock_is_pinned_to_pythonhosted_with_hashes(self):
        document = wi.load_lock()
        self.assertEqual(document["package"], "neonize==0.5.2")
        self.assertTrue(any(w["name"].lower() == "neonize" for w in document["wheels"]))
        for wheel in document["wheels"]:
            self.assertEqual(len(wheel["sha256"]), 64)
            self.assertTrue(wheel["url"].startswith("https://files.pythonhosted.org/"))

    def fake_wheels(self, tamper=None):
        blobs = {}
        for wheel in wi.load_lock()["wheels"]:
            buffer = io.BytesIO()
            with zipfile.ZipFile(buffer, "w") as archive:
                archive.writestr(f"{wheel['name']}/__init__.py", "x = 1\n")
                if tamper == wheel["name"]:
                    archive.writestr("../escape.py", "boom")
            blobs[wheel["url"]] = buffer.getvalue()
        return blobs

    def test_hash_mismatch_installs_nothing(self):
        blobs = self.fake_wheels()
        with mock.patch.object(wi, "supported", return_value=(True, "")), self.assertRaises(wi.InstallError) as caught:
            wi.install(lambda url: blobs[url])
        self.assertEqual(caught.exception.code, "hash_mismatch")
        self.assertFalse(wi.packages_dir().exists())
        self.assertFalse(wi.installed())

    def test_matching_hashes_install_and_unsafe_archives_are_refused(self):
        blobs = self.fake_wheels()
        real = wi.load_lock()
        patched = {**real, "wheels": [{**w, "sha256": hashlib.sha256(blobs[w["url"]]).hexdigest()} for w in real["wheels"]]}
        with mock.patch.object(wi, "supported", return_value=(True, "")), mock.patch.object(wi, "load_lock", return_value=patched):
            self.assertEqual(wi.install(lambda url: blobs[url])["installed"], True)
            self.assertTrue(wi.installed())
            self.assertTrue((wi.packages_dir() / "neonize" / "__init__.py").is_file())
            wi.remove()
            evil = self.fake_wheels(tamper="neonize")
            patched["wheels"] = [{**w, "sha256": hashlib.sha256(evil[w["url"]]).hexdigest()} for w in real["wheels"]]
            with self.assertRaises(wi.InstallError) as caught:
                wi.install(lambda url: evil[url])
            self.assertEqual(caught.exception.code, "unsafe_archive")
            self.assertFalse(wi.installed())

    def test_unsupported_platform_is_refused(self):
        with mock.patch.object(sys, "platform", "linux"), self.assertRaises(wi.InstallError) as caught:
            wi.install(lambda url: b"")
        self.assertEqual(caught.exception.code, "unsupported")


class SessionSealTests(Case):
    def test_seal_encrypts_and_unseal_restores(self):
        folder = wg.session_dir()
        folder.mkdir(parents=True)
        (folder / wg.PLAIN_NAME).write_bytes(b"SQLite format 3\x00rahasia-sesi")
        self.assertTrue(wg.seal_session())
        self.assertFalse((folder / wg.PLAIN_NAME).exists())
        self.assertNotIn(b"rahasia-sesi", (folder / wg.SEALED_NAME).read_bytes())
        wg.unseal_session()
        self.assertEqual((folder / wg.PLAIN_NAME).read_bytes(), b"SQLite format 3\x00rahasia-sesi")

    def test_unclean_files_stay_plain_so_nothing_is_lost(self):
        folder = wg.session_dir()
        folder.mkdir(parents=True)
        (folder / wg.PLAIN_NAME).write_bytes(b"data")
        (folder / (wg.PLAIN_NAME + "-wal")).write_bytes(b"belum dicheckpoint")
        self.assertFalse(wg.seal_session())
        self.assertTrue((folder / wg.PLAIN_NAME).exists())

    def test_wipe_removes_everything(self):
        folder = wg.session_dir()
        folder.mkdir(parents=True)
        (folder / wg.SEALED_NAME).write_text("x")
        (folder / wg.PLAIN_NAME).write_bytes(b"x")
        wg.wipe_session()
        self.assertEqual(list(folder.iterdir()), [])


FAKE_SIDECAR = textwrap.dedent(
    """
    import json, sys
    def emit(p): print(json.dumps(p), flush=True)
    emit({"type": "ready"})
    emit({"type": "qr", "data": "2@abc"})
    for line in sys.stdin:
        c = json.loads(line)
        if c.get("cmd") == "send":
            emit({"type": "message", "id": "e1", "chat": c["to"], "sender": c["to"], "is_group": False, "from_me": False, "text": "echo:" + c["text"]})
        if c.get("cmd") == "stop":
            break
    """
)


class ProcessTests(Case):
    def test_events_flow_both_ways_and_stop_is_clean(self):
        script = Path(self.tmp.name) / "fake.py"
        script.write_text(FAKE_SIDECAR, encoding="utf-8")
        seen: list[dict] = []

        async def on_event(event):
            seen.append(event)

        async def go():
            process = wg.SidecarProcess(on_event, argv=[sys.executable, str(script)])
            await process.start()
            for _ in range(100):
                if len(seen) >= 2:
                    break
                await asyncio.sleep(0.05)
            await process.send({"cmd": "send", "to": CHAT, "text": "ping"})
            for _ in range(100):
                if len(seen) >= 3:
                    break
                await asyncio.sleep(0.05)
            clean = await process.stop()
            return clean, process.alive

        clean, alive = asyncio.run(go())
        self.assertTrue(clean)
        self.assertFalse(alive)
        self.assertEqual([event["type"] for event in seen][:3], ["ready", "qr", "message"])
        self.assertEqual(seen[2]["text"], "echo:ping")

    def test_gateway_status_exposes_the_qr_only_while_waiting_for_it(self):
        gateway = self.gateway()
        self.deliver(gateway, {"type": "qr", "data": "2@abc"})
        self.assertEqual(gateway.status()["qr"], "2@abc")
        self.deliver(gateway, {"type": "connected", "jid": "6281@s.whatsapp.net"})
        self.assertEqual((gateway.status()["state"], gateway.status()["qr"]), ("connected", None))

    def test_logged_out_wipes_the_session(self):
        folder = wg.session_dir()
        folder.mkdir(parents=True)
        (folder / wg.PLAIN_NAME).write_bytes(b"x")
        gateway = self.gateway()
        self.deliver(gateway, {"type": "logged_out"})
        self.assertEqual((gateway.state, list(folder.iterdir())), ("logged_out", []))


class SidecarScriptTests(unittest.TestCase):
    def test_sidecar_compiles_and_reserves_stdout_for_the_protocol(self):
        source = Path(wg.SIDECAR_SCRIPT).read_text(encoding="utf-8")
        compile(source, "sidecar.py", "exec")
        self.assertIn("sys.stdout = sys.stderr", source)
        self.assertNotIn("import neonize", source.split("def main")[0])  # pustaka hanya dimuat di dalam proses anak, setelah main()


if __name__ == "__main__":
    unittest.main()
