"""Pengaman data nyata: pelari tes tanpa ``WORKS_DATA_DIR`` tidak boleh memakai ``%APPDATA%\\Works`` (kejadian 2026-10-30: migrasi baru terterap ke DB pengguna)."""

import os
import sys
import unittest
from pathlib import Path
from unittest import mock

from store import db


class DataDirGuardTests(unittest.TestCase):
    def setUp(self):
        self._saved = os.environ.get("WORKS_DATA_DIR")
        self.addCleanup(self._restore)

    def _restore(self):
        if self._saved is None:
            os.environ.pop("WORKS_DATA_DIR", None)
        else:
            os.environ["WORKS_DATA_DIR"] = self._saved

    def test_an_explicit_data_dir_is_always_respected(self):
        with mock.patch.dict(os.environ, {"WORKS_DATA_DIR": "D:/data-uji"}):
            self.assertEqual(db.data_dir(), Path("D:/data-uji"))

    def test_runner_detection_is_narrow(self):
        for argv0, expected in (
            ("python -m unittest", True),  # nilai argv[0] yang sebenarnya pada ``python -m unittest``
            ("C:/Python/Lib/unittest/__main__.py", True),
            ("C:/Python/Lib/site-packages/pytest/__main__.py", True),
            ("D:/repo/test_route_inventory.py", True),
            ("C:/Python/Scripts/pytest.exe", True),
            ("-c", True),
            ("main.py", False),
            ("D:/app/resources/agent/main.py", False),
            ("", False),
        ):
            with self.subTest(argv0=argv0), mock.patch.object(sys, "argv", [argv0]):
                self.assertEqual(db.under_test_runner(), expected)

    def test_a_test_runner_without_data_dir_gets_a_temporary_folder_not_appdata(self):
        os.environ.pop("WORKS_DATA_DIR", None)
        with mock.patch.dict(os.environ, {"APPDATA": "C:/Users/seseorang/AppData/Roaming"}), mock.patch.object(sys, "argv", ["python -m unittest"]):
            chosen = db.data_dir()
            self.assertIn("works-test-data-", str(chosen))
            self.assertNotIn("seseorang", str(chosen))
            self.assertEqual(os.environ["WORKS_DATA_DIR"], str(chosen))  # panggilan berikutnya konsisten
            self.assertEqual(db.data_dir(), chosen)
            self.assertNotIn("seseorang", db.db_path())

    def test_the_real_app_keeps_using_appdata(self):
        os.environ.pop("WORKS_DATA_DIR", None)
        with mock.patch.dict(os.environ, {"APPDATA": "C:/Users/seseorang/AppData/Roaming"}), mock.patch.object(sys, "argv", ["main.py"]):
            self.assertEqual(db.data_dir(), Path("C:/Users/seseorang/AppData/Roaming/Works"))


class RealRunnerTests(unittest.TestCase):
    def test_a_bare_unittest_run_that_imports_main_never_creates_a_database_under_appdata(self):
        """Ujung ke ujung dengan APPDATA palsu: ``python -m unittest`` yang mengimpor ``main`` lalu membuka database, tanpa WORKS_DATA_DIR, tidak menyentuh APPDATA."""
        import subprocess
        import tempfile

        probe = "import unittest\nimport main\nfrom store import db\nclass Probe(unittest.TestCase):\n    def test_open(self):\n        db.connection()\n"
        with tempfile.TemporaryDirectory() as fake_appdata, tempfile.TemporaryDirectory() as probe_dir:
            (Path(probe_dir) / "probe_data_dir.py").write_text(probe, encoding="utf-8")
            env = {key: value for key, value in os.environ.items() if key not in ("WORKS_DATA_DIR", "WORKS_DB_PATH")}
            env["APPDATA"] = fake_appdata
            env["PYTHONPATH"] = str(Path(__file__).parent)
            result = subprocess.run([sys.executable, "-m", "unittest", "probe_data_dir"], cwd=probe_dir, env=env, capture_output=True, text=True, timeout=240)
            self.assertEqual(result.returncode, 0, result.stderr[-800:])
            self.assertFalse((Path(fake_appdata) / "Works").exists(), "folder data nyata dibuat oleh pelari tes")
            self.assertIn("folder sementara", result.stderr)

if __name__ == "__main__":
    unittest.main()