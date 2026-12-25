"""B0: database Fase 1a (skema v1) harus naik ke versi terbaru tanpa kehilangan data."""

import sqlite3
import tempfile
import unittest
from pathlib import Path

from store import db, migrate

TABLES_V1 = (
    "conversations",
    "messages",
    "pending_tool_calls",
    "pending_tool_call_receipts",
    "chat_files",
    "account_preferences",
    "message_explain_notes",
    "side_chats",
    "action_decisions",
    "research_jobs",
    "personal_reminders",
)


def build_v1_database(path: Path, conversations: int = 3, messages_per_conversation: int = 4) -> None:
    """Database persis seperti keluaran Fase 1a: hanya schema.sql (versi 1) lalu data pemilik."""
    with tempfile.TemporaryDirectory() as empty:
        conn = sqlite3.connect(str(path), isolation_level=None)
        conn.execute("PRAGMA foreign_keys = ON")
        assert migrate.migrate(conn, Path(empty)) == 1  # tanpa berkas migrasi: hanya baseline
        for c in range(conversations):
            cid = f"conv-{c}"
            conn.execute("INSERT INTO conversations (id, title, pinned) VALUES (?, ?, ?)", (cid, f"Judul {c}", c % 2))
            parent = None
            for m in range(messages_per_conversation):
                mid = f"{cid}-msg-{m}"
                role = "user" if m % 2 == 0 else "assistant"
                conn.execute(
                    "INSERT INTO messages (id, conversation_id, parent_id, role, content, artifacts, model) VALUES (?, ?, ?, ?, ?, ?, ?)",
                    (mid, cid, parent, role, f"Isi {mid} — ünïcode ✓", '[{"type": "note"}]' if m == 1 else None, "gemini-3.1-flash-lite"),
                )
                parent = mid
            conn.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (parent, cid))
        conn.execute("INSERT INTO account_preferences (preference_key, preference_value) VALUES ('tone', '\"ringkas\"')")
        conn.close()


def v1_columns(conn: sqlite3.Connection) -> dict[str, list[str]]:
    return {table: [row[1] for row in conn.execute(f"PRAGMA table_info({table})")] for table in TABLES_V1}


def snapshot(conn: sqlite3.Connection, columns: dict[str, list[str]] | None = None) -> dict[str, list[tuple]]:
    """Isi tabel v1. `columns` membatasi ke kolom yang ada di v1 (migrasi baru boleh menambah kolom tanpa mengubah baris lama)."""
    return {
        table: [tuple(row) for row in conn.execute(f"SELECT {', '.join(columns[table]) if columns else '*'} FROM {table} ORDER BY 1, 2")]
        for table in TABLES_V1
    }


class UpgradeFromPhase1aTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.path = Path(self.tmp.name) / "works.db"
        build_v1_database(self.path)
        raw = sqlite3.connect(str(self.path))
        self.columns = v1_columns(raw)
        self.before = snapshot(raw)
        self.assertEqual(raw.execute("PRAGMA user_version").fetchone()[0], 1)
        raw.close()
        self.addCleanup(db.close)

    def test_old_database_is_upgraded_in_place_without_losing_rows(self):
        db.reset(str(self.path))
        conn = db.connection()
        self.assertEqual(migrate.current_version(conn), migrate.latest_version())
        self.assertEqual(snapshot(conn, self.columns), self.before)
        self.assertEqual(db.scalar("SELECT count(*) FROM conversations"), 3)
        self.assertEqual(db.scalar("SELECT count(*) FROM messages"), 12)

    def test_integrity_and_foreign_keys_are_clean_after_upgrade(self):
        db.reset(str(self.path))
        conn = db.connection()
        self.assertEqual(conn.execute("PRAGMA integrity_check").fetchone()[0], "ok")
        self.assertEqual(conn.execute("PRAGMA foreign_key_check").fetchall(), [])

    def test_every_migration_is_recorded_exactly_once(self):
        db.reset(str(self.path))
        numbers = [row[0] for row in db.connection().execute("SELECT version FROM schema_migrations ORDER BY version")]
        self.assertEqual(numbers, [1] + [n for n, _ in migrate.migration_files()])

    def test_upgraded_database_is_usable_by_new_features(self):
        db.reset(str(self.path))
        self.assertEqual(db.scalar("SELECT count(*) FROM audit_log"), 0)
        self.assertEqual(db.scalar("SELECT count(*) FROM agent_tasks"), 0)
        self.assertEqual(db.scalar("SELECT count(*) FROM messages_fts WHERE messages_fts MATCH 'ünïcode'"), 12)  # indeks dibangun dari data lama

    def test_second_start_changes_nothing(self):
        db.reset(str(self.path))
        after_first = snapshot(db.connection())
        db.close()
        db.reset(str(self.path))
        self.assertEqual(snapshot(db.connection()), after_first)
        self.assertEqual(db.scalar("SELECT count(*) FROM schema_migrations"), 1 + len(migrate.migration_files()))

    def test_no_migration_drops_user_data(self):
        for _, path in migrate.migration_files():
            text = path.read_text(encoding="utf-8").upper()
            for table in TABLES_V1:
                self.assertNotIn(f"DROP TABLE {table.upper()}", text, f"{path.name} menghapus tabel {table}")
                self.assertNotIn(f"DELETE FROM {table.upper()}", text, f"{path.name} menghapus isi {table}")


if __name__ == "__main__":
    unittest.main()


class PreMigrationBackupTests(unittest.TestCase):
    """12.0: migrasi tidak pernah mengubah data tanpa jalan kembali."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.path = Path(self.tmp.name) / "works.db"
        self.addCleanup(db.close)

    def backups(self) -> list[Path]:
        return sorted((Path(self.tmp.name) / "backups").glob("works-*-pre-migrate-v*.db"))

    def test_old_database_gets_a_backup_with_the_old_data_before_migrating(self):
        build_v1_database(self.path)
        db.reset(str(self.path))
        found = self.backups()
        self.assertEqual(len(found), 1)
        self.assertTrue(found[0].name.endswith("-pre-migrate-v1.db"))
        copy = sqlite3.connect(str(found[0]))
        try:
            self.assertEqual(copy.execute("PRAGMA user_version").fetchone()[0], 1)  # salinan = keadaan SEBELUM migrasi
            self.assertEqual(copy.execute("SELECT count(*) FROM messages").fetchone()[0], 12)
        finally:
            copy.close()

    def test_backup_does_not_carry_secrets(self):
        build_v1_database(self.path)
        db.reset(str(self.path))
        copy = sqlite3.connect(str(self.backups()[0]))
        try:
            tables = {row[0] for row in copy.execute("SELECT name FROM sqlite_master WHERE type='table'")}
            self.assertNotIn("secrets", tables)  # salinan pra-migrasi v1 belum punya tabel rahasia
        finally:
            copy.close()

    def test_up_to_date_database_and_fresh_database_make_no_backup(self):
        db.reset(str(self.path))  # DB baru: tidak ada yang perlu diselamatkan
        self.assertEqual(self.backups(), [])
        db.reset(str(self.path))  # sudah terbaru: tidak ada migrasi tertunda
        self.assertEqual(self.backups(), [])

    def test_memory_database_never_writes_backups(self):
        db.reset(":memory:")
        self.assertEqual(self.backups(), [])

    def test_failed_backup_leaves_no_empty_file_and_aborts_open(self):
        # insiden 2026-11-17: VACUUM INTO pada DB rusak membuat berkas 0 byte lalu gagal; berkas itu bukan backup.
        build_v1_database(self.path)

        class Damaged:
            def __init__(self, real):
                self.real = real

            def execute(self, sql, params=()):
                if sql.startswith("VACUUM INTO"):
                    Path(params[0]).touch()
                    raise sqlite3.DatabaseError("database disk image is malformed")
                return self.real.execute(sql, params)

        real = sqlite3.connect(str(self.path))
        try:
            with self.assertRaises(sqlite3.DatabaseError):
                db.pre_migration_backup(Damaged(real), self.path)  # type: ignore[arg-type]
        finally:
            real.close()
        self.assertEqual(self.backups(), [])


class UpgradeFromMiddleVersionTests(unittest.TestCase):
    """12.3: bukan hanya dari v1; DB di versi tengah (mis. 0010) naik ke terbaru tanpa kehilangan data dan dengan backup pra-migrasi."""

    def test_v10_database_upgrades_with_data_and_a_matching_backup(self):
        import shutil

        with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
            root = Path(tmp)
            subset = root / "migrations-sampai-0010"
            subset.mkdir()
            for number, path in migrate.migration_files():
                if number <= 10:
                    shutil.copy(path, subset / path.name)
            path = root / "works.db"
            conn = sqlite3.connect(str(path), isolation_level=None)
            conn.execute("PRAGMA foreign_keys = ON")
            self.assertEqual(migrate.migrate(conn, subset), 10)
            conn.execute("INSERT INTO conversations (id, title) VALUES ('c1', 'dari v10')")
            conn.execute("INSERT INTO messages (id, conversation_id, role, content) VALUES ('m1', 'c1', 'user', 'halo')")
            conn.close()
            self.addCleanup(db.close)
            db.reset(str(path))
            self.assertEqual(migrate.current_version(db.connection()), migrate.latest_version())
            self.assertEqual(db.scalar("SELECT title FROM conversations WHERE id = 'c1'"), "dari v10")
            self.assertEqual(db.scalar("SELECT content FROM messages WHERE id = 'm1'"), "halo")
            self.assertEqual(db.connection().execute("PRAGMA integrity_check").fetchone()[0], "ok")
            backups = list((root / "backups").glob("works-*-pre-migrate-v10.db"))
            self.assertEqual(len(backups), 1)
            copy = sqlite3.connect(str(backups[0]))
            try:
                self.assertEqual(copy.execute("PRAGMA user_version").fetchone()[0], 10)
                self.assertEqual(copy.execute("SELECT title FROM conversations").fetchone()[0], "dari v10")
            finally:
                copy.close()


class Migration0092BotScheduleModeTests(unittest.TestCase):
    """35.9 C1: jadwal Bot ``manual`` yang selama ini berjalan ``auto`` ditulis ``auto``; perilakunya tidak berubah."""

    def test_upgrade_from_0091_rewrites_only_bot_jobs_that_ran_auto(self):
        import json
        import shutil

        import job_envelope

        with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
            root = Path(tmp)
            subset = root / "migrations-sampai-0091"
            subset.mkdir()
            for number, path in migrate.migration_files():
                if number <= 91:
                    shutil.copy(path, subset / path.name)
            path = root / "works.db"
            conn = sqlite3.connect(str(path), isolation_level=None)
            self.assertEqual(migrate.migrate(conn, subset), 91)
            envelope = {"read_folders": [], "write_folders": [], "tools": ["write_file"], "shell_patterns": [], "max_actions": 5}
            spec = {"time": "07:00"}

            def signed(mode):
                return job_envelope.content_hash({"instruction": "x", "schedule_kind": "daily", "schedule_spec": spec, "mode": mode}, envelope)

            # nama: (mode Team, override Bot, mode job, mode sesudah migrasi)
            cases = {
                "inherit": ("auto", None, "manual", "auto"),
                "override": ("full_access", "auto", "manual", "auto"),
                "clamped": ("auto", "full_access", "manual", "auto"),
                "stale": ("auto", None, "manual", "auto"),
                "botplan": ("auto", "plan", "manual", "manual"),
                "teammanual": ("manual", "auto", "manual", "manual"),
                "botfull": ("full_access", None, "manual", "manual"),
                "jobplan": ("auto", None, "plan", "plan"),
                "plain": (None, None, "manual", "manual"),
            }
            for name, (team, override, job_mode, _) in cases.items():
                bot_id = None
                if team:
                    bot_id = f"bot-{name}"
                    conn.execute("INSERT INTO bot_teams (id, slug, name, default_work_mode) VALUES (?, ?, ?, ?)", (name, name, name, team))
                    conn.execute("INSERT INTO bots (id, team_id, slug, name, work_mode_override) VALUES (?, ?, 'b', 'B', ?)", (bot_id, name, override))
                signature = job_envelope.GATED + signed("manual") if name == "inherit" else signed("auto") if name == "stale" else None
                conn.execute(
                    "INSERT INTO scheduled_jobs (id, name, instruction, schedule_kind, schedule_spec, mode, team_id, bot_id, envelope, envelope_hash, envelope_approved_at, created_at, updated_at) "
                    "VALUES (?, ?, 'x', 'daily', ?, ?, ?, ?, ?, ?, ?, '2026-12-01T00:00:00Z', '2026-12-01T00:00:00Z')",
                    (name, name, json.dumps(spec), job_mode, name if team else "umum", bot_id, json.dumps(envelope), signature, "2026-12-01T00:00:00Z" if signature else None),
                )
            conn.close()
            self.addCleanup(db.close)

            db.reset(str(path))
            self.assertEqual({r["id"]: r["mode"] for r in db.rows("SELECT id, mode FROM scheduled_jobs")}, {name: case[3] for name, case in cases.items()})
            self.assertTrue(job_envelope.status("inherit")["approved"])  # persetujuan pemilik ikut pindah
            self.assertTrue(db.scalar("SELECT envelope_hash FROM scheduled_jobs WHERE id = 'inherit'").startswith(job_envelope.GATED))
            self.assertFalse(job_envelope.status("stale")["approved"])  # persetujuan yang sedang mati tidak hidup lagi

            def notes():
                return sorted(json.loads(r["detail"])["job_id"] for r in db.rows("SELECT detail FROM audit_log WHERE tool = 'schedule_mode_migration'"))

            self.assertEqual(notes(), ["clamped", "inherit", "override", "stale"])
            db.reset(str(path))
            self.assertEqual(notes(), ["clamped", "inherit", "override", "stale"])


class Migration0079PriceSourceTests(unittest.TestCase):
    """25.4: uji migrasi 0079_usage_call_price_source.sql pada salinan DB versi 0078."""

    def test_upgrade_from_0078_backfills_manual_enforces_check_and_keeps_legacy_record_default(self):
        import shutil
        from store import usage_calls

        with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
            root = Path(tmp)
            subset = root / "migrations-sampai-0078"
            subset.mkdir()
            for number, path in migrate.migration_files():
                if number <= 78:
                    shutil.copy(path, subset / path.name)
            path = root / "works.db"
            conn = sqlite3.connect(str(path), isolation_level=None)
            conn.execute("PRAGMA foreign_keys = ON")
            self.assertEqual(migrate.migrate(conn, subset), 78)
            conn.execute("INSERT INTO usage_calls (created_at, day, engine, cost_usd) VALUES ('2026-11-25T00:00:00Z', '2026-11-25', 'works', 0.05)")
            conn.execute("INSERT INTO usage_calls (created_at, day, engine, cost_usd) VALUES ('2026-11-25T00:01:00Z', '2026-11-25', 'works', NULL)")
            conn.execute("INSERT INTO usage_calls (created_at, day, engine, cost_usd) VALUES ('2026-11-25T00:02:00Z', '2026-11-25', 'claude_code', 0.12)")
            conn.execute("INSERT INTO usage_calls (created_at, day, engine, cost_usd) VALUES ('2026-11-25T00:03:00Z', '2026-11-25', 'codex', NULL)")
            conn.close()
            self.addCleanup(db.close)

            db.reset(str(path))
            cols = [row[1] for row in db.connection().execute("PRAGMA table_info(usage_calls)")]
            self.assertIn("price_source", cols)

            # Tanpa indeks baru pada price_source (skema disetujui 25.3)
            idx_sql = [row[0] or "" for row in db.connection().execute("SELECT sql FROM sqlite_master WHERE type='index' AND tbl_name='usage_calls'")]
            self.assertFalse(any("price_source" in s for s in idx_sql))

            rows = db.rows("SELECT engine, cost_usd, price_source FROM usage_calls ORDER BY id")
            self.assertEqual([(r["engine"], r["cost_usd"], r["price_source"]) for r in rows], [
                ("works", 0.05, "manual"),
                ("works", None, "none"),
                ("claude_code", 0.12, "none"),
                ("codex", None, "none"),
            ])

            # CHECK menolak nilai di luar daftar
            with self.assertRaises(sqlite3.IntegrityError):
                db.execute("INSERT INTO usage_calls (created_at, day, price_source) VALUES ('2026-11-26T00:00:00Z', '2026-11-26', 'bogus')")

            # Pemanggil record() lama tanpa price_source menghasilkan 'none'
            usage_calls.record(day="2026-11-26", provider_id="p", model_id="m", input_tokens=10, output_tokens=5, cached=0, written=0, cost_usd=None)
            latest = db.row("SELECT price_source FROM usage_calls ORDER BY id DESC LIMIT 1")
            self.assertEqual(latest["price_source"], "none")


class Migration0080ApprovalRuleFolderTests(unittest.TestCase):
    """26.2: aturan lama mendapat folder '' (berlaku di mana saja)."""

    def test_upgrade_from_0079_keeps_old_rules_valid_everywhere(self):
        import shutil
        import approval_policy

        with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
            root = Path(tmp)
            subset = root / "migrations-sampai-0079"
            subset.mkdir()
            for number, path in migrate.migration_files():
                if number <= 79:
                    shutil.copy(path, subset / path.name)
            path = root / "works.db"
            conn = sqlite3.connect(str(path), isolation_level=None)
            self.assertEqual(migrate.migrate(conn, subset), 79)
            conn.execute("INSERT INTO approval_rules (action, tool, pattern) VALUES ('allow', 'run_shell', '^npm test$')")
            conn.close()
            self.addCleanup(db.close)

            db.reset(str(path))
            [rule] = approval_policy.list_rules()
            self.assertEqual((rule["pattern"], rule["folder"], rule["enabled"]), ("^npm test$", "", True))
            self.assertTrue(approval_policy.rule_covers(rule, "run_shell", {"command": "npm test", "cwd": str(root)}))


class Migration0081DeviceCanApproveTests(unittest.TestCase):
    """32.1: perangkat berpasangan lama tetap boleh menyetujui (can_approve = 1)."""

    def test_upgrade_from_0080_keeps_old_devices_approving(self):
        import shutil

        from store import remote

        with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
            root = Path(tmp)
            subset = root / "migrations-sampai-0080"
            subset.mkdir()
            for number, path in migrate.migration_files():
                if number <= 80:
                    shutil.copy(path, subset / path.name)
            path = root / "works.db"
            conn = sqlite3.connect(str(path), isolation_level=None)
            self.assertEqual(migrate.migrate(conn, subset), 80)
            conn.execute("INSERT INTO remote_devices (id, name, token_hash, created_at, expires_at) VALUES ('d1', 'HP lama', 'h1', '2026-01-01T00:00:00Z', '2099-01-01T00:00:00Z')")
            conn.close()
            self.addCleanup(db.close)

            db.reset(str(path))
            self.assertEqual([(d["id"], d["can_approve"]) for d in remote.list_devices()], [("d1", True)])
            with self.assertRaises(sqlite3.IntegrityError):
                db.execute("UPDATE remote_devices SET can_approve = 2 WHERE id = 'd1'")


class Migration0082PushSubscriptionsTests(unittest.TestCase):
    """32.2: tabel langganan Web Push; perangkat lama tetap utuh dan satu langganan per perangkat."""

    def test_upgrade_from_0081_adds_table_and_keeps_devices(self):
        import shutil

        from store import remote

        with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
            root = Path(tmp)
            subset = root / "migrations-sampai-0081"
            subset.mkdir()
            for number, path in migrate.migration_files():
                if number <= 81:
                    shutil.copy(path, subset / path.name)
            path = root / "works.db"
            conn = sqlite3.connect(str(path), isolation_level=None)
            self.assertEqual(migrate.migrate(conn, subset), 81)
            conn.execute("INSERT INTO remote_devices (id, name, token_hash, created_at, expires_at) VALUES ('d1', 'HP lama', 'h1', '2026-01-01T00:00:00Z', '2099-01-01T00:00:00Z')")
            conn.close()
            self.addCleanup(db.close)

            db.reset(str(path))
            self.assertEqual([d["id"] for d in remote.list_devices()], ["d1"])
            remote.save_push_subscription("d1", "https://fcm.googleapis.com/x", "p", "a")
            remote.save_push_subscription("d1", "https://fcm.googleapis.com/y", "p", "a")  # menggantikan
            self.assertEqual([r["endpoint"] for r in db.rows("SELECT endpoint FROM push_subscriptions")], ["https://fcm.googleapis.com/y"])
            with self.assertRaises(sqlite3.IntegrityError):
                db.execute("INSERT INTO push_subscriptions (id, device_id, endpoint, p256dh, auth, created_at) VALUES ('s2', 'tidak-ada', 'https://e', 'p', 'a', 't')")


class Migration0085KeyCooldownAndModelHealthTests(unittest.TestCase):
    """31b.1: rebuild provider_key_state mempertahankan baris nonaktif lama, menambah kolom cooldown + CHECK ref, dan membuat model_health."""

    def test_upgrade_from_0084_preserves_disabled_keys_enforces_checks_and_creates_model_health(self):
        import shutil

        with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
            root = Path(tmp)
            subset = root / "migrations-sampai-0084"
            subset.mkdir()
            for number, path in migrate.migration_files():
                if number <= 84:
                    shutil.copy(path, subset / path.name)
            path = root / "works.db"
            conn = sqlite3.connect(str(path), isolation_level=None)
            conn.execute("PRAGMA foreign_keys = ON")
            self.assertEqual(migrate.migrate(conn, subset), 84)
            conn.execute(
                "INSERT INTO provider_key_state (provider_id, ref, disabled_reason, disabled_at) "
                "VALUES ('gemini', 'env:GEMINI_API_KEY', 'http_401', '2026-12-01T00:00:00.000000+00:00')"
            )
            conn.close()
            self.addCleanup(db.close)

            db.reset(str(path))
            cols = [row[1] for row in db.connection().execute("PRAGMA table_info(provider_key_state)")]
            for col in ("cooldown_until", "cooldown_reason", "cooldown_model", "last_error_code", "updated_at"):
                self.assertIn(col, cols)

            # Baris disabled lama utuh setelah rebuild
            old = db.row("SELECT * FROM provider_key_state WHERE provider_id = 'gemini' AND ref = 'env:GEMINI_API_KEY'")
            self.assertEqual((old["disabled_reason"], old["disabled_at"], old["updated_at"]), ("http_401", "2026-12-01T00:00:00.000000+00:00", "2026-12-01T00:00:00.000000+00:00"))

            # Baris cooldown tanpa disabled_reason/disabled_at sah
            db.execute(
                "INSERT INTO provider_key_state (provider_id, ref, cooldown_until, cooldown_reason, cooldown_model, last_error_code) "
                "VALUES ('gemini', 'secret:cadangan', '2099-01-01T00:00:00+00:00', 'rate_limited', 'gemini-3.5-flash', 429)"
            )
            # CHECK menolak ref di luar env:*/secret:*
            with self.assertRaises(sqlite3.IntegrityError):
                db.execute("INSERT INTO provider_key_state (provider_id, ref) VALUES ('gemini', 'AIzaRawKey123456')")

            # Tabel model_health & CHECK
            db.execute("INSERT INTO model_health (model_id, state, consecutive_failures, trip_count) VALUES ('m1', 'open', 3, 1)")
            with self.assertRaises(sqlite3.IntegrityError):
                db.execute("INSERT INTO model_health (model_id, state) VALUES ('m2', 'bogus')")
            with self.assertRaises(sqlite3.IntegrityError):
                db.execute("INSERT INTO model_health (model_id, last_error_kind) VALUES ('m3', 'bogus')")


class DatabaseNewerThanAppTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.path = Path(self.tmp.name) / "works.db"
        build_v1_database(self.path)
        raw = sqlite3.connect(str(self.path))
        raw.execute(f"PRAGMA user_version = {migrate.latest_version() + 50}")
        raw.commit()
        raw.close()
        self.addCleanup(db.close)

    def test_opening_raises_schema_too_new_and_leaves_the_file_untouched(self):
        with self.assertRaises(migrate.SchemaTooNew) as caught:
            db.reset(str(self.path))
        self.assertEqual(caught.exception.found, migrate.latest_version() + 50)
        db.close()
        check = sqlite3.connect(str(self.path))
        try:
            self.assertEqual(check.execute("PRAGMA user_version").fetchone()[0], migrate.latest_version() + 50)
        finally:
            check.close()
        self.assertEqual(list((Path(self.tmp.name) / "backups").glob("*")) if (Path(self.tmp.name) / "backups").exists() else [], [])

    def test_backend_stays_up_in_blocked_mode_and_explains_why(self):
        import os
        from unittest import mock

        from fastapi.testclient import TestClient

        import main

        db.close()
        with mock.patch.dict(os.environ, {"WORKS_DB_PATH": str(self.path)}):
            with TestClient(main.app, base_url="http://127.0.0.1:8000") as client:
                health = client.get("/health")
                self.assertEqual(health.status_code, 200)
                self.assertEqual(health.json()["status"], "blocked")
                self.assertEqual(health.json()["code"], "db_newer")
                other = client.get("/api/conversations")
                self.assertEqual(other.status_code, 503)
                self.assertEqual(other.json()["detail"]["code"], "db_newer")
        main.app.state.db_blocked = None
