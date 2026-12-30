"""36.12c2: pemadatan basis data. SEMUA basis data di sini buatan tes, di folder sementara."""

from __future__ import annotations

import os
import signal
import sqlite3
import subprocess
import sys
import tempfile
import threading
import unittest
from pathlib import Path
from unittest import mock

from fastapi.testclient import TestClient

import agent_memory
import file_removal
import main
import remote_access
import storage_compact
import storage_scan
from store import audit, db

FTS_TABLES = ("messages_fts", "agent_memories_fts")
ROWID_TABLES = ("messages", "agent_memories")


def vector(seed: int) -> bytes:
    import sqlite_vec

    return sqlite_vec.serialize_float32([float(seed)] + [0.0] * (agent_memory.EMBED_DIMENSIONS - 1))


class CompactCase(unittest.TestCase):
    def setUp(self) -> None:
        holder = tempfile.TemporaryDirectory(prefix="compact-test-", ignore_cleanup_errors=True)
        self.addCleanup(holder.cleanup)
        self.data = Path(holder.name)
        env = mock.patch.dict(os.environ, {"WORKS_DATA_DIR": str(self.data), "WORKS_DB_PATH": str(self.data / "works.db")})
        env.start()
        self.addCleanup(env.stop)
        db.reset()
        self.addCleanup(db.close)
        self.recycled: list[Path] = []

        def recycle(path, anchor):  # Recycle Bin palsu
            self.assertIn(self.data.resolve(), Path(path).resolve().parents)
            self.recycled.append(Path(path))
            os.unlink(path)

        self.patch(file_removal, "recycle", recycle)
        storage_compact.reset()
        self.addCleanup(storage_compact.reset)

    def patch(self, target, name, value):
        patcher = mock.patch.object(target, name, value)
        patcher.start()
        self.addCleanup(patcher.stop)

    # --- alat ---

    def seed(self, rows: int = 400, size: int = 2000) -> None:
        """Data dengan lubang (baris dihapus) agar ada halaman kosong dan rowid tidak rapat."""
        db.execute("INSERT INTO conversations (id, title, created_at) VALUES ('c1', 'percakapan', ?)", (db.now_iso(),))
        with db.transaction():
            for index in range(rows):
                db.insert("messages", {"conversation_id": "c1", "role": "user", "content": f"kata{index} " + "x" * size})
        vectors = db.vec_available()
        if vectors:
            db.execute(f"CREATE VIRTUAL TABLE IF NOT EXISTS agent_memory_vec USING vec0(embedding float[{agent_memory.EMBED_DIMENSIONS}])")
        for index in range(30):
            row = db.insert("agent_memories", {"content": f"ingatan{index}", "content_hash": f"h{index}"})
            if vectors:
                rowid = db.scalar("SELECT rowid FROM agent_memories WHERE id = ?", (row["id"],))
                db.execute("INSERT INTO agent_memory_vec (rowid, embedding) VALUES (?, ?)", (rowid, vector(index)))
        db.execute("DELETE FROM messages WHERE rowid % 2 = 1 AND rowid < ?", (rows - 5,))
        if vectors:
            db.execute("DELETE FROM agent_memory_vec WHERE rowid IN (SELECT rowid FROM agent_memories WHERE content_hash IN ('h0', 'h1', 'h7'))")
        db.execute("DELETE FROM agent_memories WHERE content_hash IN ('h0', 'h1', 'h7')")

    def snapshot(self) -> dict:
        out = {f"{table}.rows": [tuple(r) for r in db.connection().execute(f"SELECT rowid, * FROM {table} ORDER BY rowid")] for table in ROWID_TABLES}
        out["conversations"] = db.rows("SELECT * FROM conversations ORDER BY id")
        out["fts"] = db.rows("SELECT m.id FROM messages_fts f JOIN messages m ON m.rowid = f.rowid WHERE messages_fts MATCH 'kata399'")
        if db.vec_available():
            out["vec"] = [(r["rowid"], r["distance"]) for r in db.rows("SELECT rowid, distance FROM agent_memory_vec WHERE embedding MATCH ? AND k = 5 ORDER BY distance", (vector(12),))]
        out["schema"] = [tuple(r) for r in db.connection().execute("SELECT type, name, sql FROM sqlite_master ORDER BY name")]
        out["pragmas"] = [db.scalar(f"PRAGMA {name}") for name in ("user_version", "journal_mode", "page_size", "auto_vacuum")]
        return out

    def assert_sound(self) -> None:
        self.assertEqual(db.scalar("PRAGMA integrity_check"), "ok")
        for table in FTS_TABLES:  # rank=1: cocokkan indeks dengan tabel isinya
            db.execute(f"INSERT INTO {table} ({table}, rank) VALUES ('integrity-check', 1)")

    def backups(self) -> list[str]:
        folder = self.data / "backups"
        return sorted(p.name for p in folder.iterdir()) if folder.is_dir() else []

    def run_compaction(self) -> dict:
        storage_compact.start()
        self.assertTrue(storage_compact.wait(60))
        return storage_compact.view()


class CompactTests(CompactCase):
    def test_compaction_keeps_every_row_index_and_setting(self):
        self.seed()
        before = self.snapshot()
        self.assertGreater(storage_compact.view()["reclaimable_bytes"], 100_000)
        view = self.run_compaction()
        self.assertEqual((view["state"], view["message"]), ("done", None), view)
        self.assertGreater(view["freed_bytes"], 100_000)
        self.assertEqual(view["reclaimable_bytes"], 0)
        self.assertTrue(view["finished_at"])
        self.assertEqual(self.snapshot(), before)
        self.assert_sound()
        rows = audit.recent(tool="storage_compact")
        self.assertEqual(len(rows), 1, rows)

    def test_the_backup_is_healthy_holds_the_data_and_no_secrets(self):
        self.seed(50)
        db.execute("INSERT INTO secrets (name, ciphertext, last4, created_at, updated_at) VALUES ('k', 'cipher', 'abcd', 'n', 'n')")
        self.run_compaction()
        (name,) = self.backups()
        self.assertRegex(name, r"^works-\d{8}-\d{6}-before-compact\.db$")
        from routers.backups import list_backups
        from store import retention

        self.assertEqual([item["name"] for item in list_backups()], [name])
        self.assertTrue(retention.BACKUP_NAME.match(name))
        copy = sqlite3.connect(db.readonly_uri(self.data / "backups" / name), uri=True)
        try:
            self.assertEqual(copy.execute("SELECT count(*) FROM messages").fetchone()[0], db.scalar("SELECT count(*) FROM messages"))
            self.assertEqual(copy.execute("SELECT count(*) FROM secrets").fetchone()[0], 0)
        finally:
            copy.close()
        self.assertEqual(db.scalar("SELECT ciphertext FROM secrets"), "cipher")

    def test_only_the_older_compaction_backup_is_replaced(self):
        folder = self.data / "backups"
        folder.mkdir()
        keep = ["works-20260101-000000.db", "works-20260101-000000.zip", "works-20260101-000000-pre-migrate-v3.db"]
        old = "works-20260101-000000-before-compact.db"
        partial = "works-20260102-000000-before-compact.db.partial"  # sisa proses yang mati
        for name in [*keep, old, partial]:
            (folder / name).write_bytes(b"x")
        self.seed(50)
        self.assertEqual(self.run_compaction()["state"], "done")
        new = [name for name in self.backups() if name not in keep]
        self.assertEqual(len(new), 1, self.backups())
        self.assertNotIn(new[0], (old, partial))
        self.assertEqual([p.name for p in self.recycled], [old])
        self.assertTrue(all(name in self.backups() for name in keep))

    def assert_refused(self, code: str) -> None:
        with self.assertRaises(storage_compact.Rejected) as caught:
            storage_compact.start()
        self.assertEqual((caught.exception.status, caught.exception.code), (409, code))
        self.assertEqual(self.backups(), [])
        self.assertEqual(storage_compact.view()["state"], "idle")

    def test_running_work_is_refused(self):
        db.execute("INSERT INTO background_runs (id, kind, title, instruction, created_at) VALUES ('b', 'bg', 't', 'i', ?)", (db.now_iso(),))
        self.assert_refused("work_running")
        db.execute("DELETE FROM background_runs")
        with mock.patch.dict(storage_compact.run_manager.runs, {"r": mock.Mock(finished=False)}):
            self.assert_refused("work_running")

    def test_too_little_disk_space_is_refused(self):
        self.seed(20)
        with mock.patch.object(storage_compact.shutil, "disk_usage", return_value=mock.Mock(free=1024)):
            self.assert_refused("not_enough_space")

    def test_a_scan_or_cleanup_in_progress_is_refused(self):
        alive = mock.Mock(is_alive=lambda: True)
        with mock.patch.object(storage_scan, "_thread", alive):
            self.assert_refused("compact_busy")
        with mock.patch.object(storage_compact.storage_clean, "_thread", alive):
            self.assert_refused("compact_busy")

    def test_work_that_starts_before_the_compaction_stops_it(self):
        self.seed(50)
        with mock.patch.object(storage_compact, "_work_running", side_effect=[False, True]):
            view = self.run_compaction()
        self.assertEqual(view["state"], "error", view)
        self.assertIn("running", view["message"])
        self.assertEqual(self.backups(), [])

    def test_a_backup_that_fails_its_check_leaves_the_database_alone(self):
        self.seed()
        before = self.snapshot()
        size = os.path.getsize(self.data / "works.db")
        with mock.patch.object(storage_compact, "_verify_backup", side_effect=storage_compact.Failed("The backup did not pass its check.")):
            view = self.run_compaction()
        self.assertEqual((view["state"], view["freed_bytes"]), ("error", None), view)
        self.assertIn("Nothing was changed", view["message"])
        self.assertEqual(self.backups(), [])
        self.assertEqual(self.snapshot(), before)
        self.assertGreaterEqual(os.path.getsize(self.data / "works.db"), size)

    def test_a_vacuum_that_fails_keeps_the_database_and_the_verified_backup(self):
        self.seed()
        before = self.snapshot()
        with mock.patch.object(storage_compact, "_vacuum", side_effect=sqlite3.OperationalError("database or disk is full")):
            view = self.run_compaction()
        self.assertEqual(view["state"], "error", view)
        self.assertIn("Nothing was changed", view["message"])
        self.assertNotIn("disk is full", view["message"])  # galat mentah tidak ditampilkan
        self.assertEqual(len(self.backups()), 1)
        self.assertEqual(self.snapshot(), before)
        self.assert_sound()


class RequestTests(CompactCase):
    """Lewat aplikasi sungguhan: permintaan lain menunggu, tidak gagal, dan tidak menahan event loop."""

    def test_other_requests_wait_and_succeed(self):
        self.seed(50)
        entered, release = threading.Event(), threading.Event()
        real = storage_compact._vacuum

        def slow(conn):
            entered.set()
            self.assertTrue(release.wait(30))
            real(conn)

        self.patch(storage_compact, "_vacuum", slow)
        done: dict[str, int] = {}
        with TestClient(main.app) as client:
            response = client.post("/api/storage/compact")
            self.assertEqual(response.status_code, 200, response.text)
            self.assertEqual(response.json()["compact"]["state"], "running")
            self.assertTrue(entered.wait(30))
            waiter = threading.Thread(target=lambda: done.__setitem__("conversations", client.get("/api/conversations").status_code))
            writer = threading.Thread(target=lambda: done.__setitem__("write", bool(db.insert("conversations", {"title": "di tengah"}))))
            waiter.start()
            writer.start()
            try:
                self.assertEqual(client.get("/api/storage").json()["compact"]["state"], "running")
                self.assertEqual(client.get("/health").status_code, 200)
                self.assertEqual(client.post("/api/storage/compact").json()["detail"]["code"], "compact_busy")
                waiter.join(1)
                self.assertEqual(done, {}, "permintaan lain harus menunggu")
            finally:
                release.set()
                waiter.join(30)
                writer.join(30)
            self.assertEqual(done, {"conversations": 200, "write": True})
            self.assertTrue(storage_compact.wait(30))
            self.assertEqual(client.get("/api/storage").json()["compact"]["state"], "done")

    def test_it_is_not_available_to_remote_access(self):
        self.assertFalse(any(pattern.match("/api/storage/compact") for _methods, pattern in remote_access.ALLOWED))


CHILD = """
import os, sys, time
import storage_compact
from store import db

conn = db.connection()
steps = []
def stall():
    steps.append(1)
    if len(steps) == 20:
        print(f"vacuuming {os.getpid()}", flush=True)
        time.sleep(60)
    return 0
conn.set_trace_callback(lambda sql: conn.set_progress_handler(stall, 100) if sql == "VACUUM" else None)
storage_compact.start()
storage_compact.wait(90)
print("finished", flush=True)
"""


class KilledTests(CompactCase):
    def test_killing_the_process_during_vacuum_leaves_the_database_whole(self):
        self.seed()
        before = self.snapshot()
        db.close()
        child = subprocess.Popen([sys.executable, "-c", CHILD], cwd=Path(__file__).parent, env=dict(os.environ), stdout=subprocess.PIPE, text=True)
        watchdog = threading.Timer(90, child.kill)
        watchdog.start()
        try:
            word, _, pid = child.stdout.readline().strip().partition(" ")
            self.assertEqual(word, "vacuuming")
            # python.exe venv di Windows hanya peluncur: yang dimatikan interpreter aslinya (anak tes ini sendiri), supaya wait() baru
            # kembali setelah berkas database benar-benar dilepas.
            os.kill(int(pid), signal.SIGTERM)
            child.wait(30)
        finally:
            child.kill()  # hanya proses yang tes ini jalankan sendiri
            child.wait(30)
            child.stdout.close()
            watchdog.cancel()
        db.reset()
        self.assertEqual(self.snapshot(), before)
        self.assert_sound()
        self.assertEqual(len(self.backups()), 1)
        self.assertEqual(self.run_compaction()["state"], "done")
        self.assertEqual(self.snapshot(), before)


if __name__ == "__main__":
    unittest.main()
