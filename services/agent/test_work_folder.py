"""3.1 (K9, K10): folder kerja per percakapan — migrasi 0070, get/set, validasi, dan API."""

import os
import sqlite3
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from fastapi.testclient import TestClient

import main
from store import audit, chat_data, db, migrate


class WorkFolderCase(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name).resolve()
        self.work = self.root / "Kerja"
        self.work.mkdir()
        self.cid = db.insert("conversations", {})["id"]

    def test_default_none_then_first_readwrite_folder(self):
        self.assertIsNone(chat_data.get_work_folder(self.cid))
        other = self.root / "ro"
        other.mkdir()
        audit.add_folder(str(other), "read")
        self.assertIsNone(chat_data.get_work_folder(self.cid))
        audit.add_folder(str(self.work), "readwrite")
        self.assertEqual(chat_data.get_work_folder(self.cid), audit.normalize(str(self.work)))

    def test_set_valid_keeps_original_case_and_audits(self):
        saved = chat_data.set_work_folder(self.cid, str(self.work))
        self.assertEqual(saved, str(self.work))
        self.assertEqual(chat_data.get_work_folder(self.cid), str(self.work))
        self.assertEqual(audit.recent(1, tool="work_folder")[0]["conversation_id"], self.cid)

    def test_rejections(self):
        bad = {
            "empty": "  ",
            "nul": str(self.work) + "\x00",
            "relative": "kerja/sub",
            "unc": "\\\\server\\share\\x",
            "missing": str(self.root / "tidak-ada"),
        }
        for name, path in bad.items():
            with self.subTest(name), self.assertRaises(chat_data.WorkFolderError):
                chat_data.set_work_folder(self.cid, path)
        self.assertIsNone(db.row("SELECT work_folder FROM conversations WHERE id = ?", (self.cid,))["work_folder"])

    def test_network_drive_rejected(self):
        with mock.patch.object(chat_data, "_drive_type", return_value=4), self.assertRaises(chat_data.WorkFolderError):
            chat_data.set_work_folder(self.cid, str(self.work))

    def test_forbidden_path_rejected(self):
        with self.assertRaises(chat_data.WorkFolderError):
            chat_data.set_work_folder(self.cid, str(db.data_dir()))
        forbidden = self.root / "terlarang"
        forbidden.mkdir()
        link = self.root / "tautan"
        try:
            os.symlink(forbidden, link, target_is_directory=True)
        except (OSError, NotImplementedError):  # Windows tanpa hak symlink: pakai junction
            import subprocess

            subprocess.run(["cmd", "/c", "mklink", "/J", str(link), str(forbidden)], check=True, capture_output=True)
        import permissions

        with mock.patch.object(permissions, "forbidden_prefixes", return_value=[audit.normalize(str(forbidden))]):
            with self.assertRaises(chat_data.WorkFolderError):
                chat_data.set_work_folder(self.cid, str(link))

    def test_unknown_conversation(self):
        self.assertIsNone(chat_data.set_work_folder("nope", str(self.work)))


class WorkFolderApiCase(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.work = Path(self.tmp.name).resolve() / "Kerja"
        self.work.mkdir()
        self.cid = db.insert("conversations", {})["id"]
        self.client = TestClient(main.app)

    def test_get_put(self):
        url = f"/api/conversations/{self.cid}/work-folder"
        self.assertEqual(self.client.get(url).json(), {"work_folder": None, "is_default": True})
        res = self.client.put(url, json={"path": str(self.work)})
        self.assertEqual(res.status_code, 200, res.text)
        self.assertEqual(self.client.get(url).json(), {"work_folder": str(self.work), "is_default": False})
        bad = self.client.put(url, json={"path": "relatif"})
        self.assertEqual(bad.status_code, 400)
        self.assertEqual(self.client.get("/api/conversations/nope/work-folder").status_code, 404)
        self.assertEqual(self.client.put("/api/conversations/nope/work-folder", json={"path": str(self.work)}).status_code, 404)


class MigrationTest(unittest.TestCase):
    def test_0070_adds_column_on_0069_copy(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "works.db"
            conn = sqlite3.connect(str(path), isolation_level=None)
            files = [(n, f) for n, f in migrate.migration_files() if n <= 69]
            staging = Path(tmp) / "m"
            staging.mkdir()
            for _, f in files:
                (staging / Path(f).name).write_bytes(Path(f).read_bytes())
            migrate.migrate(conn, staging)
            self.assertEqual(migrate.current_version(conn), 69)
            conn.execute("INSERT INTO conversations (id, title) VALUES ('c1', 'x')")
            migrate.migrate(conn, Path(migrate.__file__).parent / "migrations")
            self.assertEqual(migrate.current_version(conn), migrate.latest_version())
            self.assertIsNone(conn.execute("SELECT work_folder FROM conversations WHERE id = 'c1'").fetchone()[0])
            conn.close()


if __name__ == "__main__":
    unittest.main()
