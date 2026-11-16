"""14b.B1: kanal asal percakapan (migrasi 0063), pengisian saat dibuat, filter daftar, judul dengan cadangan."""

import json
import shutil
import sqlite3
import tempfile
import unittest
from pathlib import Path
from typing import Optional
from unittest import mock

import channels
import conversations
import run_context
from chat_pipeline import helpers
from store import chat_data, db, migrate


def in_channel(channel: str, route: Optional[str] = None):
    return run_context.set_current(run_context.RunContext(channel=channel, task_id="t1", route=route))


def database_before_0063(tmp: str) -> sqlite3.Connection:
    before = Path(tmp) / "m"
    before.mkdir()
    for path in migrate.MIGRATIONS_DIR.glob("*.sql"):
        if path.name < "0063":
            shutil.copy(path, before / path.name)
    conn = sqlite3.connect(Path(tmp) / "db.sqlite", isolation_level=None)
    conn.execute("PRAGMA foreign_keys = ON")
    migrate.migrate(conn, before)
    return conn


class MigrationBackfillTests(unittest.TestCase):
    def test_backfills_from_first_task_then_from_channel_maps(self):
        with tempfile.TemporaryDirectory() as tmp:
            conn = database_before_0063(tmp)
            for cid in ("c-tg-task", "c-wh-task", "c-tg-map", "c-wa-map", "c-em-map", "c-desktop", "c-mixed", "c-empty"):
                conn.execute("INSERT INTO conversations (id, title) VALUES (?, ?)", (cid, cid))
            for tid, cid, channel, at in (
                ("t1", "c-tg-task", "telegram", "2026-10-01T10:00:00"),
                ("t2", "c-wh-task", "webhook", "2026-10-01T10:00:00"),
                ("t3", "c-mixed", "desktop", "2026-10-01T10:00:00"),  # giliran pertama desktop
                ("t4", "c-mixed", "telegram", "2026-10-02T10:00:00"),  # dilanjutkan dari Telegram: tetap desktop
                ("t5", "c-desktop", "desktop", "2026-10-01T10:00:00"),
            ):
                conn.execute("INSERT INTO agent_tasks (id, kind, conversation_id, channel, created_at) VALUES (?, 'chat', ?, ?, ?)", (tid, cid, channel, at))
            for key, value in (
                ("telegram_conversations", json.dumps({"1": "c-tg-map", "2": "c-tg-task"})),
                ("whatsapp_conversations", json.dumps({"6281": "c-wa-map"})),
                ("email_conversations", json.dumps({"a@b.c": "c-em-map"})),
            ):
                conn.execute("INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, '2026-10-01T00:00:00')", (key, value))
            try:
                migrate.migrate(conn)
                got = dict(conn.execute("SELECT id, origin_channel FROM conversations"))
            finally:
                conn.close()
        self.assertEqual(
            got,
            {"c-tg-task": "telegram", "c-wh-task": "webhook", "c-tg-map": "telegram", "c-wa-map": "whatsapp", "c-em-map": "email",
             "c-desktop": "desktop", "c-mixed": "desktop", "c-empty": "desktop"},
        )

    def test_map_values_that_are_not_objects_do_not_break_the_migration(self):
        with tempfile.TemporaryDirectory() as tmp:
            conn = database_before_0063(tmp)
            conn.execute("INSERT INTO conversations (id) VALUES ('c1')")
            for key, value in (("telegram_conversations", json.dumps(42)), ("whatsapp_conversations", json.dumps(["x"])), ("email_conversations", json.dumps("c1"))):
                conn.execute("INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, '2026-10-01T00:00:00')", (key, value))
            try:
                migrate.migrate(conn)
                self.assertEqual(conn.execute("SELECT origin_channel FROM conversations").fetchone()[0], "desktop")
            finally:
                conn.close()


class GatewayBackfill0075Tests(unittest.TestCase):
    def test_refills_desktop_rows_from_tasks_and_maps_only(self):
        with tempfile.TemporaryDirectory() as tmp:
            conn = database_before_0063(tmp)
            migrate.migrate(conn)  # sampai terbaru; 0075 sudah jalan pada DB kosong, jadi data salah diisi sesudahnya
            for cid in ("c-tg-task", "c-wa-map", "c-tg-map", "c-em-map", "c-desktop"):
                conn.execute("INSERT INTO conversations (id, title) VALUES (?, ?)", (cid, cid))
            conn.execute("INSERT INTO agent_tasks (id, kind, conversation_id, channel, created_at) VALUES ('t1', 'chat', 'c-tg-task', 'telegram', '2026-11-01T10:00:00')")
            conn.execute("INSERT INTO agent_tasks (id, kind, conversation_id, channel, created_at) VALUES ('t2', 'chat', 'c-desktop', 'desktop', '2026-11-01T10:00:00')")
            for key, value in (
                ("telegram_conversations", json.dumps({"1": "c-tg-map"})),
                ("whatsapp_conversations", json.dumps({"6281": "c-wa-map"})),
                ("email_conversations", json.dumps({"a@b.c": "c-em-map"})),
            ):
                conn.execute("INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, '2026-11-01T00:00:00')", (key, value))
            sql = (migrate.MIGRATIONS_DIR / "0075_origin_channel_gateway_backfill.sql").read_text(encoding="utf-8")
            try:
                conn.executescript(sql)
                got = dict(conn.execute("SELECT id, origin_channel FROM conversations"))
            finally:
                conn.close()
        self.assertEqual(got, {"c-tg-task": "telegram", "c-wa-map": "whatsapp", "c-tg-map": "telegram", "c-em-map": "email", "c-desktop": "desktop"})


class GatewayCreationTests(unittest.IsolatedAsyncioTestCase):
    """Percakapan baru lewat ``ChannelLayer.receive_message`` (jalur nyata gateway) harus memakai kanal prinsipalnya."""

    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)

    async def test_new_conversation_from_each_gateway_channel(self):
        layer = channels.ChannelLayer(mock.Mock())
        for channel in (channels.CHANNEL_TELEGRAM, channels.CHANNEL_WHATSAPP, channels.CHANNEL_EMAIL, channels.CHANNEL_WEB_REMOTE):
            with self.subTest(channel=channel), mock.patch.object(channels.ChannelLayer, "start_chat", new=mock.AsyncMock()) as start:
                await layer.receive_message(channels.Principal(channel, "x"), "halo")
                created = start.call_args.args[1]["conversation"]["id"]
                self.assertEqual(db.scalar("SELECT origin_channel FROM conversations WHERE id = ?", (created,)), channel)
        self.assertEqual(run_context.current().channel, "desktop")  # konteks pemanggil tidak bocor


class CreationTests(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)

    def test_channel_list_matches_the_channel_layer(self):
        self.assertEqual(set(run_context.ORIGIN_CHANNELS), set(channels.KNOWN_CHANNELS))

    def test_new_conversation_takes_the_running_channel(self):
        for channel in channels.KNOWN_CHANNELS:
            token = in_channel(channel)
            try:
                created = conversations.get_or_create_conversation(None)
            finally:
                run_context._current.reset(token)
            self.assertEqual(db.scalar("SELECT origin_channel FROM conversations WHERE id = ?", (created["id"],)), channel)

    def test_outside_a_run_and_explicit_creation(self):
        self.assertEqual(conversations.get_or_create_conversation(None)["origin_channel"], "desktop")
        self.assertEqual(chat_data.create_conversation()["origin_channel"], "desktop")
        self.assertEqual(chat_data.create_conversation("telegram")["origin_channel"], "telegram")


class ListTests(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)

    def make(self, channel: str, with_message: bool = True) -> str:
        token = in_channel(channel)
        try:
            cid = conversations.get_or_create_conversation(None)["id"]
        finally:
            run_context._current.reset(token)
        if with_message:
            conversations.insert_message(cid, "user", "halo")
        return cid

    def test_filter_by_channel_and_empty_rows_hidden(self):
        desktop, telegram = self.make("desktop"), self.make("telegram")
        self.make("telegram", with_message=False)
        everything = {row["id"] for row in chat_data.list_conversations()["conversations"]}
        self.assertEqual(everything, {desktop, telegram})
        rows = chat_data.list_conversations(channel="telegram")["conversations"]
        self.assertEqual([(row["id"], row["origin_channel"]) for row in rows], [(telegram, "telegram")])
        self.assertEqual(db.scalar("SELECT COUNT(*) FROM conversations"), 3)  # baris kosong tidak dihapus


class TitleTests(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)

    def conversation(self, channel: str = "desktop") -> str:
        token = in_channel(channel)
        try:
            return conversations.get_or_create_conversation(None)["id"]
        finally:
            run_context._current.reset(token)

    def run_title(self, cid, user, generated, route=None, channel="desktop"):
        token = in_channel(channel, route)
        patch = mock.patch.object(helpers, "generate", side_effect=generated) if isinstance(generated, Exception) else mock.patch.object(helpers, "generate", return_value=generated)
        try:
            with patch:
                helpers._maybe_generate_title(cid, user, "jawaban")
        finally:
            run_context._current.reset(token)
        return db.scalar("SELECT title FROM conversations WHERE id = ?", (cid,))

    def test_model_title_is_used_and_cleaned(self):
        self.assertEqual(self.run_title(self.conversation(), "halo", '"Rencana liburan ke Bali."\nCatatan'), "Rencana liburan ke Bali")

    def test_failure_falls_back_to_the_first_six_words_on_desktop(self):
        title = self.run_title(self.conversation(), "tolong buatkan ringkasan laporan keuangan bulan ini secepatnya", RuntimeError("down"))
        self.assertEqual(title, "tolong buatkan ringkasan laporan keuangan bulan")

    def test_apology_empty_and_long_outputs_are_rejected(self):
        for bad in ("Maaf, saya tidak bisa membuat judul", "Sorry, I can't help with that", "   ", "x" * 200):
            self.assertEqual(self.run_title(self.conversation(), "pesan asli kamu", bad), "pesan asli kamu", bad)

    def test_remote_channels_get_channel_sender_and_date(self):
        title = self.run_title(self.conversation("telegram"), "hai", RuntimeError("down"), route="12345", channel="telegram")
        self.assertRegex(title, r"^Telegram · 12345 · \d{4}-\d{2}-\d{2}$")
        title = self.run_title(self.conversation("scheduler"), "hai", "", channel="scheduler")
        self.assertRegex(title, r"^Scheduled · \d{4}-\d{2}-\d{2}$")

    def test_title_is_not_overwritten_after_a_manual_rename(self):
        cid = self.conversation()
        db.execute("UPDATE conversations SET title = 'Nama saya' WHERE id = ?", (cid,))
        self.assertEqual(self.run_title(cid, "halo", "Judul model"), "Nama saya")

    def test_prompt_follows_the_user_language_and_roles_pick_the_models(self):
        with mock.patch("provider_router.models_for_role", return_value=["m-ringan", "m-cadangan"]), mock.patch.object(helpers, "generate", return_value="Judul") as gen:
            helpers._generate_title_text("halo", "hai")
        kwargs = gen.call_args.kwargs
        self.assertEqual((kwargs["model"], kwargs["fallback_models"]), ("m-ringan", ["m-cadangan"]))
        self.assertIn("same language as the user's message", kwargs["contents"][0]["text"])
        with mock.patch("provider_router.models_for_role", side_effect=RuntimeError("db")):
            self.assertEqual(helpers.title_models(), [helpers.TITLE_DEFAULT_MODEL])


if __name__ == "__main__":
    unittest.main()
