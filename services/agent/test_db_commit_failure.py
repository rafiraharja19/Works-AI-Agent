"""Fase 21.2 (AB-11-06, D2-19): COMMIT yang gagal tidak menjebak koneksi; salinan backup yang gagal dibersihkan rahasianya dihapus."""

import sqlite3
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from store import db, maintenance


class Wrapper:
    """Menerus-kan ke koneksi asli, tetapi COMMIT pertama gagal."""

    def __init__(self, conn):
        self._conn = conn
        self.failed = False

    def execute(self, sql, *args):
        if sql == "COMMIT" and not self.failed:
            self.failed = True
            raise sqlite3.OperationalError("disk I/O error")
        return self._conn.execute(sql, *args)

    def __getattr__(self, name):
        return getattr(self._conn, name)


class CommitFailureTests(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)

    def test_failed_commit_rolls_back_and_the_connection_stays_usable(self):
        real = db.connection()
        wrapper = Wrapper(real)
        with mock.patch.object(db, "connection", return_value=wrapper):
            with self.assertRaises(sqlite3.OperationalError):
                with db.transaction():
                    db.execute("INSERT INTO conversations (id, title) VALUES ('c-gagal', 'x')")
        self.assertFalse(real.in_transaction)
        with db.transaction():  # tanpa perbaikan: "cannot start a transaction within a transaction"
            db.execute("INSERT INTO conversations (id, title) VALUES ('c-ok', 'y')")
        self.assertEqual([r["id"] for r in db.rows("SELECT id FROM conversations")], ["c-ok"])


class StripSecretsTests(unittest.TestCase):
    def make(self, tmp, with_table=True):
        path = Path(tmp) / "b.db"
        conn = sqlite3.connect(path)
        conn.execute("CREATE TABLE secrets (name TEXT, ciphertext TEXT)" if with_table else "CREATE TABLE lain (x TEXT)")
        if with_table:
            conn.execute("INSERT INTO secrets VALUES ('k', 'rahasia')")
        conn.commit()
        conn.close()
        return path

    def test_secrets_are_removed(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = self.make(tmp)
            maintenance._strip_secrets(path)
            conn = sqlite3.connect(path)
            self.assertEqual(conn.execute("SELECT count(*) FROM secrets").fetchone()[0], 0)
            conn.close()

    def test_missing_table_is_fine_but_other_errors_delete_the_copy(self):
        with tempfile.TemporaryDirectory() as tmp:
            maintenance._strip_secrets(self.make(tmp, with_table=False))  # tidak melempar
        with tempfile.TemporaryDirectory() as tmp:
            path = self.make(tmp)
            real_connect = sqlite3.connect

            class Locked:
                def __init__(self, conn):
                    self._conn = conn
                    self.isolation_level = None

                def execute(self, sql, *args):
                    if sql.startswith("DELETE"):
                        raise sqlite3.OperationalError("database is locked")
                    return self._conn.execute(sql, *args)

                def close(self):
                    self._conn.close()

            with mock.patch.object(sqlite3, "connect", lambda *a, **k: Locked(real_connect(*a, **k))):
                with self.assertRaises(sqlite3.OperationalError):
                    maintenance._strip_secrets(path)
            self.assertFalse(path.exists())  # salinan yang masih memuat rahasia tidak dibiarkan


if __name__ == "__main__":
    unittest.main()
