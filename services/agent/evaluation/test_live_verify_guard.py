"""Tes guard `live_verify_real.py` (tanpa jaringan): skrip harus menolak proyek produksi/env tak lengkap."""

import tempfile
import unittest
from pathlib import Path

import live_verify_real as lvr

PROD = "prodref123"


class GuardTests(unittest.TestCase):
    def good(self):
        return {"SUPABASE_URL": "https://branchref.supabase.co", "SUPABASE_SERVICE_ROLE_KEY": "srv", "SUPABASE_ANON_KEY": "anon"}

    def test_accepts_a_distinct_test_project(self):
        self.assertEqual(lvr.validate_target(self.good(), PROD), [])

    def test_refuses_the_production_project(self):
        values = {**self.good(), "SUPABASE_URL": f"https://{PROD}.supabase.co"}
        self.assertTrue(any("PRODUKSI" in p for p in lvr.validate_target(values, PROD)))

    def test_refuses_incomplete_or_swapped_keys(self):
        self.assertTrue(lvr.validate_target({"SUPABASE_URL": "https://x.supabase.co"}, PROD))
        swapped = {**self.good(), "SUPABASE_ANON_KEY": "srv"}
        self.assertTrue(any("identik" in p for p in lvr.validate_target(swapped, PROD)))
        self.assertTrue(any("tidak valid" in p for p in lvr.validate_target({**self.good(), "SUPABASE_URL": "bukan-url"}, PROD)))

    def test_env_file_parsing(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "t.env"
            path.write_text('# komentar\nSUPABASE_URL="https://a.supabase.co"\nSUPABASE_ANON_KEY=k1\n\nBAD LINE\n', encoding="utf-8")
            self.assertEqual(lvr.load_env_file(path), {"SUPABASE_URL": "https://a.supabase.co", "SUPABASE_ANON_KEY": "k1"})

    def test_project_ref(self):
        self.assertEqual(lvr.project_ref("https://abc123.supabase.co"), "abc123")
        self.assertEqual(lvr.project_ref(""), "")

    def test_cli_refuses_production_url_and_dry_run_makes_no_connection(self):
        with tempfile.TemporaryDirectory() as tmp:
            prod_ref = lvr.production_ref()
            bad = Path(tmp) / "prod.env"
            bad.write_text(f"SUPABASE_URL=https://{prod_ref}.supabase.co\nSUPABASE_SERVICE_ROLE_KEY=a\nSUPABASE_ANON_KEY=b\n", encoding="utf-8")
            self.assertEqual(lvr.main_cli(["--env-file", str(bad), "--dry-run"]), 2)
            ok = Path(tmp) / "ok.env"
            ok.write_text("SUPABASE_URL=https://someother.supabase.co\nSUPABASE_SERVICE_ROLE_KEY=a\nSUPABASE_ANON_KEY=b\n", encoding="utf-8")
            self.assertEqual(lvr.main_cli(["--env-file", str(ok), "--dry-run"]), 0)
            self.assertEqual(lvr.main_cli(["--env-file", str(Path(tmp) / "missing.env")]), 2)


if __name__ == "__main__":
    unittest.main()
