"""34.18a: keputusan akses pratinjau berkas. Rute hanya menjawab boleh/tidak; tidak pernah mengembalikan isi berkas."""

import asyncio
import os
import shutil
import tempfile
import unittest
from pathlib import Path

_TEMP = tempfile.mkdtemp(prefix="works-preview-")
os.environ["WORKS_DATA_DIR"] = str(Path(_TEMP) / "data")

import remote_access  # noqa: E402
from routers import admin  # noqa: E402
from store import audit, chat_data, db  # noqa: E402

SECRET = "isi-rahasia-yang-tidak-boleh-keluar"


def tearDownModule():
    shutil.rmtree(_TEMP, ignore_errors=True)


def ask(path, conversation_id=None) -> dict:
    return asyncio.run(admin.file_access(admin.FileAccessRequest(path=str(path), conversation_id=conversation_id)))


class FileAccessTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        base = Path(os.path.realpath(_TEMP))
        cls.allowed, cls.work, cls.outside = base / "allowed", base / "work", base / "outside"
        for folder in (cls.allowed, cls.work, cls.outside):
            folder.mkdir(exist_ok=True)
            (folder / "note.txt").write_text(SECRET, encoding="utf-8")
            (folder / ".env").write_text(SECRET, encoding="utf-8")
        audit.add_folder(str(cls.allowed), "read")
        cls.conversation = chat_data.create_conversation()["id"]
        chat_data.set_work_folder(cls.conversation, str(cls.work))

    def test_file_in_allowed_folder_is_inside(self):
        self.assertEqual(ask(self.allowed / "note.txt"), {"inside": True, "forbidden": False, "canonical": True, "network": False})

    def test_work_folder_counts_only_for_its_conversation(self):
        self.assertTrue(ask(self.work / "note.txt", self.conversation)["inside"])
        self.assertFalse(ask(self.work / "note.txt")["inside"])
        self.assertFalse(ask(self.work / "note.txt", "tidak-ada")["inside"])

    def test_outside_is_not_inside(self):
        self.assertEqual(ask(self.outside / "note.txt", self.conversation)["inside"], False)

    def test_secret_file_is_forbidden_even_inside_allowed_folder(self):
        for folder in (self.allowed, self.work, self.outside):
            self.assertTrue(ask(folder / ".env", self.conversation)["forbidden"], folder)
        self.assertTrue(ask(self.allowed / ".ENV", self.conversation)["forbidden"])

    def test_works_data_is_forbidden(self):
        self.assertTrue(ask(Path(db.data_dir()) / "works.db")["forbidden"])

    def test_dot_dot_leaving_the_folder_is_not_inside_and_not_canonical(self):
        answer = ask(f"{self.allowed}{os.sep}..{os.sep}outside{os.sep}note.txt")
        self.assertEqual((answer["inside"], answer["canonical"]), (False, False))

    @unittest.skipUnless(os.name == "nt", "huruf besar-kecil hanya sama di Windows")
    def test_case_does_not_matter_on_windows(self):
        self.assertTrue(ask(str(self.allowed / "note.txt").upper())["inside"])

    def test_answer_never_carries_file_content(self):
        self.assertNotIn(SECRET, str(ask(self.allowed / "note.txt")))

    def test_the_route_is_not_reachable_from_a_remote_device(self):
        self.assertFalse(remote_access.is_allowed("POST", "/api/permissions/file-access"))


if __name__ == "__main__":
    unittest.main()
