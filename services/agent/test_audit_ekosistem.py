"""20.1 (C19-01..06): skrip audit ekosistem: hanya baca, deterministik, dan temuannya benar."""

import hashlib
import importlib.util
import json
import sqlite3
import tempfile
import unittest
from datetime import date
from pathlib import Path

import tool_registry
from store import db

SCRIPT = Path(__file__).resolve().parent / "scripts" / "manual" / "audit_ekosistem.py"
NOW = date(2026, 10, 30)


def load_script():
    spec = importlib.util.spec_from_file_location("audit_ekosistem", SCRIPT)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class Case(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.data_dir = Path(self.tmp.name)
        db.reset(str(self.data_dir / "works.db"))
        self.addCleanup(db.close)  # dijalankan sebelum folder sementara dihapus (Windows mengunci berkas terbuka)
        self.audit = load_script()

    def seed(self):
        db.execute(
            "INSERT INTO agent_skills (name, description, content_hash, source, use_count, success_count, fail_count, created_at) VALUES "
            "('ringkas', 'Meringkas dokumen panjang menjadi poin utama. Gunakan saat pengguna meminta ringkasan.', 'h1', 'folder', 5, 5, 0, '2026-08-01T00:00:00.000000+00:00'),"
            "('ringkas-lain', 'Meringkas dokumen panjang menjadi poin utama. Gunakan saat pengguna meminta ringkasan.', 'h2', 'git', 0, 0, 0, '2026-08-01T00:00:00.000000+00:00'),"
            "('pendek', 'Halo', 'h3', 'folder', 1, 0, 3, '2026-10-29T00:00:00.000000+00:00')"
        )
        db.execute("UPDATE agent_skills SET tampered = 1 WHERE name = 'pendek'")
        db.execute("UPDATE agent_skills SET enabled = 0 WHERE name = 'ringkas-lain'")
        db.execute("INSERT INTO mcp_servers (id, transport, command, args, status) VALUES ('tanpa-pakai', 'stdio', 'uvx', '[\"paket==1.0.0\"]', 'approved')")
        db.execute("INSERT INTO mcp_servers (id, transport, url, status) VALUES ('menunggu', 'http', 'https://contoh.id/mcp', 'pending')")
        db.execute("INSERT INTO plugins (name, version, source, content_hash, approved_at) VALUES ('p1', '1.0.0', 'folder', 'x', '2026-10-01T00:00:00')")
        db.execute("INSERT INTO audit_log (tool, tier, decision, summary, created_at) VALUES ('write_file', 'write', 'executed', 'x', '2026-10-20T00:00:00')")
        db.close()

    def report(self):
        connection = self.audit.connect_readonly(self.data_dir)
        try:
            return self.audit.build_report(connection, self.data_dir, NOW)
        finally:
            connection.close()


class ReadOnlyTests(Case):
    def test_the_database_file_is_never_modified(self):
        self.seed()
        path = self.data_dir / "works.db"
        before = hashlib.sha256(path.read_bytes()).hexdigest()
        self.report()
        self.assertEqual(hashlib.sha256(path.read_bytes()).hexdigest(), before)

    def test_writes_through_the_audit_connection_are_refused(self):
        self.seed()
        connection = self.audit.connect_readonly(self.data_dir)
        with self.assertRaises(sqlite3.OperationalError):
            connection.execute("DELETE FROM agent_skills")
        connection.close()

    def test_a_missing_database_stops_instead_of_creating_one(self):
        with self.assertRaises(SystemExit):
            self.audit.connect_readonly(self.data_dir / "tidak-ada")
        self.assertFalse((self.data_dir / "tidak-ada" / "works.db").exists())

    def test_the_output_is_repeatable(self):
        self.seed()
        first = json.dumps(self.report(), sort_keys=True)
        second = json.dumps(self.report(), sort_keys=True)
        self.assertEqual(first, second)
        self.assertEqual(self.audit.render_markdown(self.report()), self.audit.render_markdown(self.report()))


class MatrixTests(Case):
    def test_every_builtin_tool_has_exactly_one_row(self):
        self.seed()
        names = [t["name"] for t in self.report()["tools"]]
        self.assertEqual(sorted(names), sorted(t.name for t in tool_registry.TOOLS.values() if t.role != tool_registry.INTERNAL))
        self.assertEqual(len(names), len(set(names)))

    def test_matrix_rows_have_no_missing_values(self):
        self.seed()
        report = self.report()
        for tool in report["tools"]:
            self.assertTrue(all(tool[key] is not None for key in ("name", "role", "card", "uses_90d")), tool)
        for key in ("skills", "mcp", "plugins"):
            for row in report[key]:
                self.assertTrue(all(value is not None for name, value in row.items() if name != "success_rate"), row)

    def test_audit_usage_is_counted_for_used_tools(self):
        self.seed()
        tools = {t["name"]: t for t in self.report()["tools"]}
        self.assertEqual(tools["write_file"]["uses_90d"], 1)
        self.assertEqual(tools["write_file"]["last_used"][:10], "2026-10-20")


class FindingTests(Case):
    def kinds(self):
        return {(f["kind"], f["item"]) for f in self.report()["findings"]}

    def test_skill_findings(self):
        self.seed()
        kinds = self.kinds()
        self.assertIn(("deskripsi_lemah", "pendek"), kinds)
        self.assertIn(("rusak", "pendek"), kinds)
        self.assertIn(("nonaktif", "ringkas-lain"), kinds)
        self.assertIn(("tidak_pernah_dipakai", "ringkas-lain"), kinds)
        self.assertIn(("tumpang_tindih", "ringkas <> ringkas-lain"), kinds)
        self.assertNotIn(("deskripsi_lemah", "ringkas"), kinds)  # punya kata pemicu dan cukup panjang

    def test_mcp_findings(self):
        self.seed()
        kinds = self.kinds()
        self.assertIn(("tidak_pernah_dipakai", "mcp:tanpa-pakai"), kinds)
        self.assertIn(("belum_aktif", "mcp:menunggu"), kinds)
        self.assertEqual({m["tools"] for m in self.report()["mcp"]}, {"perlu uji hidup"})

    def test_tier_without_card_is_reported_for_review(self):
        self.seed()
        self.assertIn(("dikecualikan_dengan_alasan", "memory_save"), self.kinds())  # pengecualian bernama (20.2), bukan temuan
        self.assertNotIn(("tingkat_izin_tanpa_kartu", "memory_save"), self.kinds())
        self.assertNotIn(("tingkat_izin_tanpa_kartu", "write_file"), self.kinds())

    def test_unused_side_effect_tools_are_listed_but_read_tools_are_not(self):
        self.seed()
        kinds = self.kinds()
        self.assertIn(("tidak_pernah_dipakai", "coding_agent"), kinds)
        self.assertNotIn(("tidak_pernah_dipakai", "read_file"), kinds)
        self.assertNotIn(("tidak_pernah_dipakai", "write_file"), kinds)

    def test_curated_manifest_is_reported_with_its_state(self):
        self.seed()
        curated = {c["id"]: c for c in self.report()["curated"]}
        self.assertIn("google-workspace", curated)
        self.assertEqual(curated["google-workspace"]["state"], "belum dipasang")


if __name__ == "__main__":
    unittest.main()
