"""Tes deterministik Fase 35.1: migrasi 0086_bots_teams.sql, store/bot_teams.py, dan store/bots.py."""

from __future__ import annotations

import os
import shutil
import sqlite3
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import test_migration_upgrade
from store import bot_teams, bots, db, migrate


class Migration0086BotsTeamsTests(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.addCleanup(self.tmp.cleanup)
        self.addCleanup(db.close)

    def test_upgrade_from_v1_preserves_updated_at_and_backfills_default_team(self) -> None:
        path = Path(self.tmp.name) / "v1.db"
        test_migration_upgrade.build_v1_database(path, conversations=3, messages_per_conversation=4)
        raw = sqlite3.connect(str(path))
        try:
            before_updated = dict(raw.execute("SELECT id, updated_at FROM conversations ORDER BY id").fetchall())
        finally:
            raw.close()

        db.reset(str(path))
        conn = db.connection()
        self.assertEqual(migrate.current_version(conn), migrate.latest_version())
        self.assertGreaterEqual(migrate.current_version(conn), 86)
        self.assertEqual(conn.execute("PRAGMA integrity_check").fetchone()[0], "ok")
        self.assertEqual(conn.execute("PRAGMA foreign_key_check").fetchall(), [])

        after_rows = db.rows("SELECT id, updated_at, team_id, bot_id FROM conversations ORDER BY id")
        self.assertEqual(len(after_rows), 3)
        for row in after_rows:
            self.assertEqual(row["updated_at"], before_updated[row["id"]])
            self.assertEqual(row["team_id"], "umum")
            self.assertIsNone(row["bot_id"])

        # O-35-2: bot_items dan bot_item_queue tidak dibuat di 35.1.
        tables = {r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        self.assertNotIn("bot_items", tables)
        self.assertNotIn("bot_item_queue", tables)
        for required in ("bot_teams", "bot_team_docs", "bots", "bot_docs", "bot_doc_revisions", "bot_proposals"):
            self.assertIn(required, tables)

    def test_upgrade_from_0084_backfills_all_existing_tables_and_keeps_seed_idempotent(self) -> None:
        root = Path(self.tmp.name)
        subset = root / "migrations-sampai-0084"
        subset.mkdir()
        for number, mig_path in migrate.migration_files():
            if number <= 84:
                shutil.copy(mig_path, subset / mig_path.name)

        path = root / "v84.db"
        conn = sqlite3.connect(str(path), isolation_level=None)
        conn.execute("PRAGMA foreign_keys = ON")
        self.assertEqual(migrate.migrate(conn, subset), 84)
        conn.execute(
            "INSERT INTO conversations (id, title, updated_at) VALUES ('c-old', 'Old chat', '2026-01-01T00:00:00.000000+00:00')"
        )
        conn.execute(
            "INSERT INTO scheduled_jobs (id, name, instruction, schedule_kind, schedule_spec) "
            "VALUES ('j-old', 'Daily', 'Ping', 'interval', '{\"minutes\":60}')"
        )
        conn.execute(
            "INSERT INTO webhooks (id, name, instruction, token_hash, created_at, updated_at) "
            "VALUES ('w-old', 'Hook', 'Run', 'hash1', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z')"
        )
        conn.execute(
            "INSERT INTO workflows (id, name, steps, created_at, updated_at) "
            "VALUES ('wf-old', 'Flow', '[]', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z')"
        )
        conn.execute(
            "INSERT INTO workflow_runs (id, workflow_id, name, steps, created_at, updated_at) "
            "VALUES ('wfr-old', 'wf-old', 'Flow', '[]', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z')"
        )
        conn.execute(
            "INSERT INTO usage_calls (created_at, day, engine, cost_usd) "
            "VALUES ('2026-01-01T00:00:00Z', '2026-01-01', 'works', 0.01)"
        )
        conn.execute(
            "INSERT INTO notifications (event, channel, title, body) VALUES ('completed', 'history', 'Done', 'ok')"
        )
        conn.close()

        db.reset(str(path))
        conv = db.row("SELECT updated_at, team_id, bot_id FROM conversations WHERE id = 'c-old'")
        self.assertEqual(conv, {"updated_at": "2026-01-01T00:00:00.000000+00:00", "team_id": "umum", "bot_id": None})
        self.assertEqual(db.row("SELECT team_id, bot_id FROM scheduled_jobs WHERE id = 'j-old'"), {"team_id": "umum", "bot_id": None})
        self.assertEqual(db.row("SELECT team_id, bot_id FROM webhooks WHERE id = 'w-old'"), {"team_id": "umum", "bot_id": None})
        self.assertEqual(db.row("SELECT team_id, bot_id FROM workflows WHERE id = 'wf-old'"), {"team_id": "umum", "bot_id": None})
        self.assertEqual(db.row("SELECT team_id, bot_id FROM workflow_runs WHERE id = 'wfr-old'"), {"team_id": "umum", "bot_id": None})
        self.assertEqual(db.row("SELECT team_id, bot_id FROM usage_calls LIMIT 1"), {"team_id": None, "bot_id": None})
        self.assertEqual(db.row("SELECT team_id, bot_id FROM notifications LIMIT 1"), {"team_id": None, "bot_id": None})

        # Re-open DB (idempotensi seed)
        db.close()
        db.reset(str(path))
        self.assertEqual(db.scalar("SELECT count(*) FROM bot_teams WHERE id = 'umum'"), 1)
        self.assertEqual(db.scalar("SELECT count(*) FROM bots WHERE id = 'boss-umum'"), 1)


class BotsAndTeamsStoreTests(unittest.TestCase):
    def setUp(self) -> None:
        db.reset(":memory:")
        self.addCleanup(db.close)

    def test_default_seed_umum_and_boss_general(self) -> None:
        default_team = bot_teams.get_default_team()
        self.assertEqual(default_team["id"], "umum")
        self.assertEqual(default_team["slug"], "umum")
        self.assertEqual(default_team["name"], "General")
        self.assertIs(default_team["is_default"], True)
        self.assertIs(default_team["pinned"], True)
        self.assertEqual(default_team["sidebar_order"], 0)
        self.assertEqual(default_team["default_work_mode"], "manual")
        self.assertIs(default_team["archived"], False)
        self.assertEqual(default_team["allowed_tools"], [])
        self.assertEqual(default_team["channel_routes"], {})

        notes = bot_teams.get_team_notes("umum")
        self.assertIsNotNone(notes)
        self.assertEqual(notes["content"], "")
        self.assertEqual(notes["version"], 1)

        boss = bots.get_team_boss("umum")
        self.assertIsNotNone(boss)
        self.assertEqual(boss["id"], "boss-umum")
        self.assertEqual(boss["slug"], "boss")
        self.assertEqual(boss["name"], "Boss General")
        self.assertIs(boss["is_boss"], True)
        self.assertIs(boss["inherit_global"], False)
        self.assertEqual(boss["stale_after_hours"], 72)

        soul = bots.get_bot_doc("boss-umum", "soul")
        memory = bots.get_bot_doc("boss-umum", "memory")
        self.assertTrue(soul["content"])
        self.assertEqual(memory["content"], "")
        self.assertEqual(len(bots.list_bot_doc_revisions("boss-umum", "soul")), 1)
        self.assertEqual(len(bots.list_bot_doc_revisions("boss-umum", "memory")), 1)

    def test_create_team_atomically_creates_boss_notes_and_enforces_single_boss(self) -> None:
        team = bot_teams.create_team(
            "engineering",
            "Engineering",
            description="Backend & Infra",
            allowed_tools=["read_file", "list_dir"],
            max_usd_per_month=25.0,
        )
        self.assertEqual(team["slug"], "engineering")
        self.assertEqual(team["name"], "Engineering")
        self.assertIs(team["is_default"], False)
        self.assertEqual(team["allowed_tools"], ["read_file", "list_dir"])
        self.assertEqual(team["max_usd_per_month"], 25.0)

        notes = bot_teams.get_team_notes(team["id"])
        self.assertEqual(notes["content"], "")
        self.assertEqual(notes["version"], 1)

        boss = bots.get_team_boss(team["id"])
        self.assertIsNotNone(boss)
        self.assertEqual(boss["slug"], "boss")
        self.assertEqual(boss["name"], "Boss Engineering")
        self.assertIs(boss["is_boss"], True)
        self.assertIs(boss["inherit_global"], False)
        self.assertIn("Boss Engineering", bots.get_bot_doc(boss["id"], "soul")["content"])
        self.assertEqual(bots.get_bot_doc(boss["id"], "memory")["content"], "")

        # Menolak Boss aktif kedua lewat API store
        with self.assertRaisesRegex(ValueError, "boss_already_exists"):
            bots.create_bot(team["id"], "boss-2", "Second Boss", is_boss=True)

        # Menolak Boss aktif kedua lewat raw SQL (indeks unik parsial bots_one_boss_per_team_uniq)
        with self.assertRaises(sqlite3.IntegrityError):
            db.execute(
                "INSERT INTO bots (id, team_id, slug, name, is_boss, archived, inherit_global) "
                "VALUES ('raw-boss-2', ?, 'boss-raw', 'Raw Boss', 1, 0, 0)",
                (team["id"],),
            )

    def test_team_protections_and_notes_versioning(self) -> None:
        # Tidak boleh hapus, arsip, atau ubah is_default pada Tim 'umum'
        with self.assertRaisesRegex(ValueError, "default_team_protected"):
            bot_teams.archive_team("umum")
        with self.assertRaisesRegex(ValueError, "default_team_protected"):
            bot_teams.delete_team("umum")
        with self.assertRaisesRegex(ValueError, "is_default_immutable"):
            bot_teams.update_team("umum", is_default=False)
        with self.assertRaisesRegex(ValueError, "default_team_protected"):
            bot_teams.update_team("umum", archived=True)
        # Trigger SQLite juga melindungi raw SQL
        with self.assertRaises(sqlite3.IntegrityError):
            db.execute("DELETE FROM bot_teams WHERE id = 'umum'")
        with self.assertRaises(sqlite3.IntegrityError):
            db.execute("UPDATE bot_teams SET archived = 1 WHERE id = 'umum'")

        # Pemilik tetap boleh mengganti nama Tim bawaan (O-35-5)
        renamed = bot_teams.update_team("umum", name="Umum")
        self.assertEqual(renamed["name"], "Umum")

        # Tim non-default dengan bot anggota aktif tidak boleh diarsipkan/dihapus
        team = bot_teams.create_team("ops", "Ops")
        worker = bots.create_bot(team["id"], "triage", "Triage Bot")
        with self.assertRaisesRegex(ValueError, "team_has_active_bots"):
            bot_teams.archive_team(team["id"])
        with self.assertRaisesRegex(ValueError, "team_has_active_bots"):
            bot_teams.delete_team(team["id"])

        # Setelah bot anggota diarsipkan, tim boleh diarsipkan lalu dihapus
        bots.archive_bot(worker["id"])
        archived_team = bot_teams.archive_team(team["id"])
        self.assertIs(archived_team["archived"], True)
        self.assertNotIn(team["id"], [t["id"] for t in bot_teams.list_teams(include_archived=False)])
        self.assertIn(team["id"], [t["id"] for t in bot_teams.list_teams(include_archived=True)])

        # Boss tim yang sudah diarsipkan boleh diarsipkan/dihapus; lalu hapus tim berhasil
        boss = bots.get_team_boss(team["id"])
        self.assertIsNotNone(boss)
        self.assertIs(bots.archive_bot(boss["id"])["archived"], True)
        self.assertTrue(bot_teams.delete_team(team["id"]))
        self.assertIsNone(bot_teams.get_team(team["id"]))

        # Catatan tim berversi & batas 32768 karakter
        n1 = bot_teams.set_team_notes("umum", "Catatan pertama")
        self.assertEqual((n1["content"], n1["version"]), ("Catatan pertama", 2))
        n2 = bot_teams.set_team_notes("umum", "Catatan kedua")
        self.assertEqual((n2["content"], n2["version"]), ("Catatan kedua", 3))
        with self.assertRaisesRegex(ValueError, "team_notes_too_long"):
            bot_teams.set_team_notes("umum", "x" * 32769)

    def test_boss_protections_move_and_duplicate_without_memory(self) -> None:
        team_a = bot_teams.create_team("alpha", "Alpha")
        team_b = bot_teams.create_team("beta", "Beta")
        boss_a = bots.get_team_boss(team_a["id"])
        self.assertIsNotNone(boss_a)

        # Larangan arsip, hapus, pindah Boss pada tim aktif
        with self.assertRaisesRegex(ValueError, "boss_cannot_be_deleted"):
            bots.archive_bot(boss_a["id"])
        with self.assertRaisesRegex(ValueError, "boss_cannot_be_deleted"):
            bots.delete_bot(boss_a["id"])
        with self.assertRaisesRegex(ValueError, "boss_cannot_move"):
            bots.move_bot(boss_a["id"], team_b["id"])

        # Duplikasi Boss menghasilkan anggota biasa (is_boss=0), menyalin soul saja, bukan memory
        bots.set_bot_doc(boss_a["id"], "soul", "Custom Boss Soul", source="owner", summary="edit")
        bots.set_bot_doc(boss_a["id"], "memory", "Private Boss Memory", source="bot_chat", summary="learned")
        cloned = bots.duplicate_bot(boss_a["id"], team_b["id"], "helper-from-boss", "Helper From Boss")
        self.assertEqual(cloned["team_id"], team_b["id"])
        self.assertIs(cloned["is_boss"], False)
        self.assertIs(cloned["inherit_global"], False)
        self.assertEqual(bots.get_bot_doc(cloned["id"], "soul")["content"], "Custom Boss Soul")
        self.assertEqual(bots.get_bot_doc(cloned["id"], "memory")["content"], "")

        # Pindah bot anggota biasa antar tim & cek bentrok slug
        moved = bots.move_bot(cloned["id"], team_a["id"])
        self.assertEqual(moved["team_id"], team_a["id"])
        bots.create_bot(team_b["id"], "helper-from-boss", "Collision")
        with self.assertRaisesRegex(ValueError, "bot_slug_exists"):
            bots.move_bot(cloned["id"], team_b["id"])

    def test_bot_overrides_reset_and_immutable_fields(self) -> None:
        bot = bots.create_bot(
            "umum",
            "analyst",
            "Analyst",
            work_mode_override="plan",
            allowed_tools_override=["read_file"],
            max_usd_per_month_override=10.5,
        )
        self.assertEqual(bot["work_mode_override"], "plan")
        self.assertEqual(bot["allowed_tools_override"], ["read_file"])
        self.assertEqual(bot["max_usd_per_month_override"], 10.5)

        # Reset override ke inherited (None -> NULL)
        reset_bot = bots.update_bot(
            bot["id"],
            work_mode_override=None,
            allowed_tools_override=None,
            max_usd_per_month_override=None,
        )
        self.assertIsNone(reset_bot["work_mode_override"])
        self.assertIsNone(reset_bot["allowed_tools_override"])
        self.assertIsNone(reset_bot["max_usd_per_month_override"])

        # Tolak ubah is_boss & inherit_global
        with self.assertRaisesRegex(ValueError, "is_boss_immutable"):
            bots.update_bot(bot["id"], is_boss=True)
        with self.assertRaisesRegex(ValueError, "inherit_global_immutable"):
            bots.update_bot(bot["id"], inherit_global=True)

    def test_sqlite_constraints_and_input_validation(self) -> None:
        # 1. inherit_global=1 ditolak di Python & SQLite
        with self.assertRaisesRegex(ValueError, "inherit_global_forbidden"):
            bots.create_bot("umum", "bad-global", "Bad", inherit_global=True)
        with self.assertRaises(sqlite3.IntegrityError):
            db.execute(
                "INSERT INTO bots (id, team_id, slug, name, inherit_global) "
                "VALUES ('raw-ig', 'umum', 'raw-ig', 'Raw', 1)"
            )

        # 2. avatar_kind='animation' tanpa avatar_poster_ref ditolak di Python & SQLite (team & bot)
        with self.assertRaisesRegex(ValueError, "animation_requires_poster"):
            bot_teams.create_team("anim-fail", "Anim Fail", avatar_kind="animation", avatar_ref="clip.webm")
        with self.assertRaisesRegex(ValueError, "animation_requires_poster"):
            bots.create_bot("umum", "anim-fail", "Anim Fail", avatar_kind="animation", avatar_ref="clip.webm")
        with self.assertRaises(sqlite3.IntegrityError):
            db.execute(
                "INSERT INTO bot_teams (id, slug, name, avatar_kind, avatar_ref) "
                "VALUES ('raw-anim', 'raw-anim', 'Raw Anim', 'animation', 'clip.webm')"
            )
        with self.assertRaises(sqlite3.IntegrityError):
            db.execute(
                "INSERT INTO bots (id, team_id, slug, name, avatar_kind, avatar_ref) "
                "VALUES ('raw-bot-anim', 'umum', 'raw-bot-anim', 'Raw Bot', 'animation', 'clip.webm')"
            )
        # Valid bila avatar_poster_ref diisi
        ok_bot = bots.create_bot(
            "umum",
            "anim-ok",
            "Anim OK",
            avatar_kind="animation",
            avatar_ref="clip-1.webm",
            avatar_poster_ref="clip-1-poster.webp",
            avatar_mime="video/webm",
            avatar_meta={"width": 512, "height": 512, "duration_ms": 3000},
        )
        self.assertEqual(ok_bot["avatar_poster_ref"], "clip-1-poster.webp")
        # Tidak boleh menghapus poster saat avatar_kind masih animation
        with self.assertRaisesRegex(ValueError, "animation_requires_poster"):
            bots.update_bot(ok_bot["id"], avatar_poster_ref=None)

        # 3. JSON invalid ditolak di Python & SQLite
        with self.assertRaisesRegex(ValueError, "invalid_allowed_tools"):
            bot_teams.create_team("bad-json", "Bad JSON", allowed_tools="not-a-list")  # type: ignore[arg-type]
        with self.assertRaises(sqlite3.IntegrityError):
            db.execute(
                "INSERT INTO bot_teams (id, slug, name, allowed_tools) "
                "VALUES ('raw-json', 'raw-json', 'Raw JSON', '{not-json')"
            )
        with self.assertRaises(sqlite3.IntegrityError):
            db.execute(
                "INSERT INTO bot_teams (id, slug, name, allowed_tools) "
                "VALUES ('raw-obj', 'raw-obj', 'Raw Obj', '{\"a\":1}')"
            )
        with self.assertRaises(sqlite3.IntegrityError):
            db.execute(
                "INSERT INTO bots (id, team_id, slug, name, allowed_tools_override) "
                "VALUES ('raw-bot-json', 'umum', 'raw-bot-json', 'Raw Bot', '{\"not\":\"array\"}')"
            )

        # 4. Slug tidak sah ditolak di Python & SQLite
        for bad_slug in ("", "-lead", "Upper", "has_underscore", "has space", "a" * 33, "../evil"):
            with self.assertRaisesRegex(ValueError, "invalid_slug"):
                bot_teams.create_team(bad_slug, "Bad")
            with self.assertRaisesRegex(ValueError, "invalid_slug"):
                bots.create_bot("umum", bad_slug, "Bad")
        with self.assertRaises(sqlite3.IntegrityError):
            db.execute("INSERT INTO bots (id, team_id, slug, name) VALUES ('s1', 'umum', 'Bad_Slug', 'Bad')")

    def test_bot_docs_revisions_and_proposals(self) -> None:
        bot = bots.create_bot("umum", "writer", "Writer", soul="Initial soul")
        d2 = bots.set_bot_doc(bot["id"], "soul", "Updated soul", source="owner", summary="refined tone")
        d3 = bots.set_bot_doc(bot["id"], "soul", "Restored soul", source="undo", summary="revert v2")
        self.assertEqual((d2["version"], d3["version"]), (2, 3))

        revs = bots.list_bot_doc_revisions(bot["id"], "soul")
        self.assertEqual([(r["version"], r["source"], r["summary"]) for r in revs], [
            (3, "undo", "revert v2"),
            (2, "owner", "refined tone"),
            (1, "owner", "initial"),
        ])

        with self.assertRaisesRegex(ValueError, "bot_doc_too_long"):
            bots.set_bot_doc(bot["id"], "memory", "a" * 65537)
        with self.assertRaisesRegex(ValueError, "invalid_doc_source"):
            bots.set_bot_doc(bot["id"], "memory", "hi", source="unknown")

        # Proposals
        prop = bots.create_bot_proposal(
            "config_diff",
            "umum",
            {"work_mode_override": "auto", "allowed_tools_override": ["read_file"]},
            target_bot_id=bot["id"],
            proposer_bot_id="boss-umum",
        )
        self.assertEqual(prop["status"], "pending")
        self.assertIsNone(prop["decided_at"])
        self.assertEqual(prop["payload"]["work_mode_override"], "auto")

        # TB-10: full_access ditolak dalam proposal
        with self.assertRaisesRegex(ValueError, "full_access_forbidden_in_proposal"):
            bots.create_bot_proposal("new_bot", "umum", {"name": "Danger", "work_mode_override": "full_access"})

        pending = bots.list_bot_proposals(team_id="umum", status="pending")
        self.assertEqual([p["id"] for p in pending], [prop["id"]])

        decided = bots.decide_bot_proposal(prop["id"], "approved")
        self.assertEqual(decided["status"], "approved")
        self.assertIsNotNone(decided["decided_at"])
        with self.assertRaisesRegex(ValueError, "proposal_already_decided"):
            bots.decide_bot_proposal(prop["id"], "declined")

    def test_avatar_dir_and_path_traversal_rejection(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            with mock.patch.dict(os.environ, {"WORKS_DATA_DIR": tmp}):
                expected = Path(tmp) / "bot-avatars"
                self.assertEqual(bots.avatar_dir(), expected)
                resolved = bots.resolve_avatar_path("avatar-01.webp")
                self.assertEqual(resolved, (expected / "avatar-01.webp").resolve())

                for evil in (
                    "",
                    ".",
                    "..",
                    "../secret.db",
                    "..\\secret.db",
                    "sub/file.webp",
                    "sub\\file.webp",
                    "C:file.webp",
                    "a..b.webp",
                    "file.webp.",
                    "bad\x00.webp",
                    " leading.webp",
                ):
                    with self.assertRaises(ValueError, msg=f"Harus menolak: {evil!r}"):
                        bots.validate_avatar_filename(evil)
                    with self.assertRaises(ValueError, msg=f"Harus menolak: {evil!r}"):
                        bots.resolve_avatar_path(evil)

                with self.assertRaisesRegex(ValueError, "invalid_avatar_ref"):
                    bots.create_bot("umum", "evil-av", "Evil", avatar_kind="image", avatar_ref="../works.db")


if __name__ == "__main__":
    unittest.main()
