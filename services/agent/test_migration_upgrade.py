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


def snapshot(conn: sqlite3.Connection) -> dict[str, list[tuple]]:
    return {table: [tuple(row) for row in conn.execute(f"SELECT * FROM {table} ORDER BY 1, 2")] for table in TABLES_V1}


class UpgradeFromPhase1aTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.path = Path(self.tmp.name) / "works.db"
        build_v1_database(self.path)
        raw = sqlite3.connect(str(self.path))
        self.before = snapshot(raw)
        self.assertEqual(raw.execute("PRAGMA user_version").fetchone()[0], 1)
        raw.close()
        self.addCleanup(db.close)

    def test_old_database_is_upgraded_in_place_without_losing_rows(self):
        db.reset(str(self.path))
        conn = db.connection()
        self.assertEqual(migrate.current_version(conn), migrate.latest_version())
        self.assertEqual(snapshot(conn), self.before)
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
