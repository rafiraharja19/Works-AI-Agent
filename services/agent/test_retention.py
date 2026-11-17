"""Fase 12.3: retensi data otomatis. Tabel log tidak tumbuh tanpa batas; data pengguna dan baris yang masih berjalan tidak disentuh."""

import os
import sqlite3
import tempfile
import time
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest import mock

from fastapi.testclient import TestClient

import main
from store import db, retention
from supervisor import registry, tool_store

NOW = datetime(2026, 10, 22, 12, 0, tzinfo=timezone.utc)


def ago(days: float) -> str:
    return (NOW - timedelta(days=days)).strftime("%Y-%m-%dT%H:%M:%S.%f+00:00")


class RetentionCase(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        patcher = mock.patch.dict(os.environ, {"WORKS_DATA_DIR": str(self.root)})
        patcher.start()
        self.addCleanup(patcher.stop)
        db.reset(str(self.root / "works.db"))
        self.addCleanup(db.close)


class SettingsTests(RetentionCase):
    def test_defaults_update_and_validation(self):
        self.assertEqual(retention.get_settings(), {"log_days": 90, "audit_days": 365, "backups_keep": 10, "tool_versions_keep": 2})
        self.assertEqual(retention.update_settings({"log_days": 45})["log_days"], 45)
        self.assertEqual(retention.get_settings()["backups_keep"], 10)  # yang tidak diubah tetap
        for bad in ({"log_days": 1}, {"backups_keep": 0}, {"log_days": True}, {"log_days": "30"}, {"tidak_ada": 1}):
            with self.subTest(bad), self.assertRaises(ValueError):
                retention.update_settings(bad)


class TablePruneTests(RetentionCase):
    def test_old_rows_go_and_recent_or_running_rows_stay(self):
        settings = retention.get_settings()
        db.execute("INSERT INTO notifications (created_at, event, channel, title) VALUES (?, 'completed', 'history', 'lama')", (ago(100),))
        db.execute("INSERT INTO notifications (created_at, event, channel, title) VALUES (?, 'completed', 'history', 'baru')", (ago(5),))
        db.execute("INSERT INTO judge_usage (created_at, kind, ok) VALUES (?, 'judge', 1)", (ago(100),))
        db.execute("INSERT INTO judge_usage (created_at, kind, ok) VALUES (?, 'judge', 1)", (ago(0.5),))  # kuota harian membacanya: harus tetap
        db.execute("INSERT INTO subagent_runs (id, instruction, status, created_at) VALUES ('s-old', 'x', 'completed', ?)", (ago(100),))
        db.execute("INSERT INTO subagent_runs (id, instruction, status, created_at) VALUES ('s-run', 'x', 'running', ?)", (ago(100),))
        db.execute("INSERT INTO subagent_runs (id, instruction, status, created_at) VALUES ('s-new', 'x', 'completed', ?)", (ago(1),))
        removed = retention.prune_tables(settings, NOW)
        self.assertEqual((removed["notifications"], removed["judge_usage"], removed["subagent_runs"]), (1, 1, 1))
        self.assertEqual(sorted(r["title"] for r in db.rows("SELECT title FROM notifications")), ["baru"])
        self.assertEqual(sorted(r["id"] for r in db.rows("SELECT id FROM subagent_runs")), ["s-new", "s-run"])
        self.assertEqual(db.scalar("SELECT count(*) FROM judge_usage"), 1)

    def test_provider_usage_by_day(self):
        db.execute("INSERT INTO provider_usage (provider_id, day, requests) VALUES ('gemini', '2026-06-01', 3)")
        db.execute("INSERT INTO provider_usage (provider_id, day, requests) VALUES ('gemini', '2026-10-21', 3)")
        self.assertEqual(retention.prune_tables(retention.get_settings(), NOW)["provider_usage"], 1)
        self.assertEqual([r["day"] for r in db.rows("SELECT day FROM provider_usage")], ["2026-10-21"])

    def test_skill_requests_only_when_finished_and_their_folder_goes_too(self):
        folder = self.root / "skill-requests" / "1" / "ringkas"
        folder.mkdir(parents=True)
        (folder / "SKILL.md").write_text("x")
        db.execute("INSERT INTO skill_requests (id, name, kind, status, folder, created_at, updated_at) VALUES (1, 'a', 'create', 'selesai', ?, ?, ?)", (str(folder), ago(100), ago(100)))
        db.execute("INSERT INTO skill_requests (id, name, kind, status, created_at, updated_at) VALUES (2, 'b', 'create', 'menunggu_persetujuan', ?, ?)", (ago(100), ago(100)))
        db.execute("INSERT INTO skill_requests (id, name, kind, status, created_at, updated_at) VALUES (3, 'c', 'create', 'ditolak', ?, ?)", (ago(1), ago(1)))
        removed = retention.prune_tables(retention.get_settings(), NOW)
        self.assertEqual(removed["skill_requests"], 1)
        self.assertEqual(sorted(r["id"] for r in db.rows("SELECT id FROM skill_requests")), [2, 3])  # yang menunggu persetujuan tidak disentuh
        self.assertFalse(folder.parent.exists())

    def test_audit_log_is_pruned_by_age_only_and_stays_append_only_afterwards(self):
        db.execute("INSERT INTO audit_log (created_at, tool, tier, decision) VALUES (?, 'lama', 'read', 'allowed')", (ago(400),))
        db.execute("INSERT INTO audit_log (created_at, tool, tier, decision) VALUES (?, 'baru', 'read', 'allowed')", (ago(10),))
        self.assertEqual(retention.prune_tables(retention.get_settings(), NOW)["audit_log"], 1)
        self.assertEqual([r["tool"] for r in db.rows("SELECT tool FROM audit_log")], ["baru"])
        with self.assertRaises(sqlite3.DatabaseError):  # pemicu hanya-tambah terpasang kembali
            db.execute("DELETE FROM audit_log")
        with self.assertRaises(sqlite3.DatabaseError):
            db.execute("UPDATE audit_log SET tool = 'x'")


class FilePruneTests(RetentionCase):
    def test_only_the_newest_backups_are_kept_and_other_files_are_untouched(self):
        folder = self.root / "backups"
        folder.mkdir()
        names = [f"works-20261020-0{n}0000.zip" for n in range(1, 6)] + ["works-20261020-010000-before-restore.zip", "works-20261001-000000-pre-migrate-v16.db"]
        for index, name in enumerate(names):
            path = folder / name
            path.write_bytes(b"x")
            os.utime(path, (1_700_000_000 + index * 100, 1_700_000_000 + index * 100))
        (folder / "catatan-saya.txt").write_text("jangan dihapus")
        removed = retention.prune_backups({**retention.get_settings(), "backups_keep": 3})
        self.assertEqual(removed, 3)  # 6 zip -> simpan 3 (AB-11-03: antrean per jenis); satu .db tetap
        left = sorted(p.name for p in folder.iterdir())
        self.assertIn("catatan-saya.txt", left)
        self.assertEqual(len([n for n in left if n.startswith("works-")]), 4)
        self.assertIn(names[-1], left)  # .db pra-migrasi tidak ikut tergusur oleh bundel zip yang lebih baru
        self.assertEqual(len([n for n in left if n.endswith(".zip")]), 3)

    def test_stale_temp_folders_with_works_prefixes_only(self):
        base = self.root / "tmp"
        base.mkdir()
        old, new, other = base / "works-fixed-abc", base / "works-bundle-new", base / "bukan-milik-works"
        for path in (old, new, other):
            path.mkdir()
        os.utime(old, (1_000_000, 1_000_000))
        os.utime(other, (1_000_000, 1_000_000))
        self.assertEqual(retention.prune_temp(now=time.time(), temp_dir=base), 1)
        self.assertFalse(old.exists())
        self.assertTrue(new.exists() and other.exists())


class ToolVersionGcTests(RetentionCase):
    def make_versions(self, statuses):
        for number, status in enumerate(statuses, start=1):
            registry.propose("catat", "tool", f"{number:064x}")
            db.execute("UPDATE registry_versions SET status = ? WHERE name = 'catat' AND version = ?", (status, number))
            for folder in (self.root / "tools" / "catat" / f"v{number}", self.root / "tool-deps" / "catat" / f"v{number}"):
                folder.mkdir(parents=True)
                (folder / "x").write_text("x")

    def test_keeps_active_and_the_newest_inactive_versions(self):
        self.make_versions(["ditarik", "ditarik", "ditarik", "ditarik", "aktif"])
        removed = tool_store.gc_versions(2)
        self.assertEqual(removed, {"tools": 2, "deps": 2})
        left = sorted(p.name for p in (self.root / "tools" / "catat").iterdir())
        self.assertEqual(left, ["v3", "v4", "v5"])  # aktif + 2 tidak aktif terbaru
        self.assertEqual(sorted(p.name for p in (self.root / "tool-deps" / "catat").iterdir()), ["v3", "v4", "v5"])

    def test_keep_zero_still_never_removes_the_active_version_and_unknown_folders_stay(self):
        self.make_versions(["ditarik", "aktif"])
        (self.root / "tools" / "tidak-terdaftar" / "v1").mkdir(parents=True)
        tool_store.gc_versions(0)
        self.assertEqual(sorted(p.name for p in (self.root / "tools" / "catat").iterdir()), ["v2"])
        self.assertTrue((self.root / "tools" / "tidak-terdaftar" / "v1").exists())


class RunAllAndApiTests(RetentionCase):
    def test_one_failing_step_does_not_stop_the_others(self):
        with mock.patch.object(retention, "prune_backups", side_effect=RuntimeError("boom")):
            report = retention.run_all(lambda keep: {"tools": 0, "deps": 0})
        self.assertEqual(report["backups"], {"error": "RuntimeError"})
        self.assertIn("tables", report)
        self.assertEqual(report["tool_versions"], {"tools": 0, "deps": 0})

    def test_endpoints(self):
        client = TestClient(main.app)
        self.assertEqual(client.get("/api/settings/retention").json()["log_days"], 90)
        self.assertEqual(client.put("/api/settings/retention", json={"log_days": 45}).json()["log_days"], 45)
        self.assertEqual(client.put("/api/settings/retention", json={"log_days": 1}).status_code, 422)
        self.assertEqual(client.put("/api/settings/retention", json={"nope": 1}).status_code, 422)
        report = client.post("/api/maintenance/prune").json()
        self.assertEqual(report["settings"]["log_days"], 45)
        self.assertIn("tables", report)
        tools = [r["tool"] for r in db.rows("SELECT tool FROM audit_log")]
        self.assertIn("settings:retention", tools)
        self.assertIn("maintenance:prune", tools)


if __name__ == "__main__":
    unittest.main()
