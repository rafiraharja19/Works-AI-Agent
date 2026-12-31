"""Cadangan yang terputus tidak meninggalkan sisa: proses sungguhan dimatikan di tengah pembuatan cadangan."""

from __future__ import annotations

import os
import signal
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path

import parent_watch
from store import db, maintenance, recovery
from test_update_failure import build_database

AGENT_DIR = Path(__file__).resolve().parent

# Anak berhenti di titik yang diminta, memberi tanda, lalu menunggu dibunuh.
CHILD = """
import os, sys, time
from store import db, maintenance
point, path = sys.argv[1], sys.argv[2]

def stop(*_a, **_k):
    print("SIAP", os.getpid(), flush=True)
    time.sleep(300)

real = maintenance._strip_secrets
def after_strip(target):
    real(target)
    stop()

if point == "before_strip":
    maintenance._strip_secrets = stop
elif point == "after_strip":
    maintenance._strip_secrets = after_strip
elif point == "before_rename":  # berkas sudah lengkap, nama akhir belum dipasang
    real_rename = maintenance.os.rename
    suffix = ".zip" if path == "manual" else ".db"
    maintenance.os.rename = lambda a, b: stop() if str(b).endswith(suffix) else real_rename(a, b)

if path == "migrate":
    db.connection()
elif path == "manual":
    db.connection()
    from routers import backups
    backups.create_backup()
elif path == "compact":
    db.connection()
    import storage_compact
    storage_compact._make_backup(db.data_dir() / "backups")
elif path == "catalog":
    db.connection()
    import auto_approve
    auto_approve._backup()
"""


class KilledBackupTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.folder = self.root / "backups"
        self.path = self.root / "works.db"
        self.addCleanup(db.close)
        db.close()

    def kill_at(self, point: str, how: str) -> None:
        env = {**os.environ, "WORKS_DATA_DIR": str(self.root), "WORKS_DB_PATH": str(self.path), "NO_PROXY": "127.0.0.1,localhost"}
        child = subprocess.Popen([sys.executable, "-c", CHILD, point, how], cwd=AGENT_DIR, env=env, stdout=subprocess.PIPE, text=True)
        try:
            for line in child.stdout:
                if line.startswith("SIAP "):
                    # python.exe milik venv hanya peluncur: yang dibunuh adalah proses Python sebenarnya.
                    pid = int(line.split()[1])
                    os.kill(pid, signal.SIGTERM)  # Windows: TerminateProcess
                    deadline = time.monotonic() + 30
                    while parent_watch.parent_alive(pid):
                        self.assertLess(time.monotonic(), deadline, "child did not die")
                        time.sleep(0.05)
                    break
            else:
                self.fail(f"child ended before the stop point: {point} {how}")
        finally:
            child.kill()
            child.wait()
            child.stdout.close()

    def names(self) -> list[str]:
        return sorted(p.name for p in self.folder.iterdir()) if self.folder.is_dir() else []

    def test_killed_backup_is_never_offered_and_is_swept(self):
        for how in ("migrate", "manual", "compact", "catalog"):
            # bundel: salinan database dibuat di folder sementara, jadi di backups/ hanya ada ZIP yang belum diberi nama
            for point in ("before_rename",) if how == "manual" else ("before_strip", "after_strip", "before_rename"):
                with self.subTest(how=how, point=point):
                    db.close()
                    for name in [self.path.name, *self.names()]:
                        (self.path if name == self.path.name else self.folder / name).unlink(missing_ok=True)
                    build_database(self.path, 84)
                    if how != "migrate":
                        db.reset(str(self.path))
                        db.close()
                        for name in self.names():
                            (self.folder / name).unlink()
                    self.kill_at(point, how)
                    left = self.names()
                    self.assertTrue(left, "expected a leftover from the killed process")
                    self.assertEqual([n for n in left if n.endswith((".db", ".zip"))], [])
                    self.assertEqual(recovery.usable_backups(self.folder), [])
                    maintenance.sweep_backup_partials(self.folder)
                    self.assertEqual(self.names(), [])

    def test_sweep_keeps_live_writers_finished_backups_and_other_names(self):
        self.folder.mkdir()
        done = subprocess.Popen([sys.executable, "-c", ""])
        done.wait()
        dead = done.pid
        swept = [f"works-20260101-000000.db.partial-{dead}-0123abcd", f"works-20260101-000000.db.partial-{dead}-0123abcd-journal",
                 f"works-20260101-000000-2-pre-migrate-v3.db.partial-{dead}-0123abcd", f"works-20260101-000000.zip.partial-{dead}-0123abcd"]
        kept = [f"works-20260101-000000.db.partial-{os.getpid()}-0123abcd", "works-20260101-000000.db", "works-20260101-000000.db-journal",
                f"notes.db.partial-{dead}-0123abcd", f"works-20260101-000000.db.partial-{dead}-0123abcd.bak", "works-20260101-000000.db.partial"]
        for name in [*swept, *kept]:
            (self.folder / name).write_bytes(b"x")
        self.assertEqual(maintenance.sweep_backup_partials(self.folder), len(swept))
        self.assertEqual(self.names(), sorted(kept))

    def test_a_copy_that_fails_the_check_never_gets_the_final_name(self):
        db.reset(str(self.path))
        with self.assertRaises(RuntimeError):
            maintenance.backup_database(self.folder / "works-20260101-000000.db", check=lambda _p: (_ for _ in ()).throw(RuntimeError("bad")))
        self.assertEqual(self.names(), [])


if __name__ == "__main__":
    unittest.main()
