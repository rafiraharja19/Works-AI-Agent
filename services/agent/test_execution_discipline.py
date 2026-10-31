"""Fase 21 (kepatuhan perintah): skenario "catatan kuliah di OneDrive" dan padanannya.

Transkrip asli: pengguna meminta audit + rename + rapikan isi folder di luar folder izin, sudah menjawab pilihan (lewati file kosong, hanya .txt, nama
nomor saja), lalu berkata "Iya", "Lakukan", "Jalankan ini untuk saya", "Saya mengizinkan kamu menjalankan skrip ini". Agent justru mengulang rencana,
menyuruh memindahkan folder, menolak dengan alasan kanal, dan melaporkan selesai tanpa tool. Tes ini mengunci tiga hal yang bisa diuji tanpa model:
(1) pesan konfirmasi dikenali dan memicu perintah eksekusi, (2) deskripsi tool dan blok lingkungan tidak lagi menyiratkan folder luar tertutup,
(3) jalur backend untuk folder luar benar-benar berupa kartu di chat (baca, ubah nama, tulis), bukan penolakan.
"""

import unittest
from pathlib import Path

import execution_discipline as ed
import environment_info
import permissions
import tools_local as tl
import test_tools_local as base
from store import app_settings

# (pesan pengguna, harus dikenali sebagai konfirmasi/perintah eksekusi)
CONFIRM_TABLE = [
    ("Iya", True),
    ("iya", True),
    ("Lakukan", True),
    ("Jalankan ini untuk saya", True),
    ("Jalankan pekerjaan ini", True),
    ("Saya mengizinkan kamu menjalankan scrip ini", True),
    ("Saya sudah beri izin untuk kamu bekerja di one drive", True),
    ("Ya, lanjutkan", True),
    ("go ahead", True),
    ("Do it", True),
    ("I have approved it, run it", True),
    # bukan perintah eksekusi
    ("Coba revisi prompt saya ini agar berjalan dengan baik, jangan eksekusi kodenya", False),
    ("Apa rencana kamu sebelum menjalankannya?", False),
    ("Jelaskan dulu apa yang akan dilakukan", False),
    ("1. Dilewati\n2. Hanya .txt\n3. Judul hanya nomor, misalkan 01 dan seterusnya mengikuti umur file", False),
    ("formatnya .txt", False),
    ("Coba kamu cek catatan kuliah saya dan audit isi secara menyeluruh, lalu laporkan temuan kamu kepada saya", False),
    ("", False),
]


class ConfirmationTable(unittest.TestCase):
    def test_cases(self):
        for message, expected in CONFIRM_TABLE:
            with self.subTest(message=message):
                self.assertEqual(ed.is_execution_confirmation(message), expected)

    def test_instruction_always_has_rules_and_adds_directive_only_on_confirmation(self):
        plain = ed.instruction("Tolong cek folder catatan saya")
        self.assertIn("EXECUTION DISCIPLINE", plain)
        self.assertNotIn("THIS TURN", plain)
        confirmed = ed.instruction("Lakukan")
        self.assertIn("EXECUTION DISCIPLINE", confirmed)
        self.assertIn("THIS TURN", confirmed)

    def test_rules_cover_each_failure_seen_in_the_transcript(self):
        text = ed.RULES.lower()
        for needle in (
            "do not hand back a script",       # menyuruh pengguna menjalankan skrip sendiri
            "approval is a card",              # menolak dengan alasan kanal/izin
            "outside the allowed folders is not a blocker",  # menyuruh memindahkan folder
            "do not repeat the plan",          # mengulang rencana
            "unless a tool result in this turn confirms it",  # klaim selesai tanpa tool
            "mention files, scripts, or settings",  # menyebut audit_script.py yang tidak pernah ada
        ):
            with self.subTest(needle=needle):
                self.assertIn(needle, text)


class TextSurfaceTests(unittest.TestCase):
    def test_file_tool_descriptions_invite_calling_for_outside_folders(self):
        for declaration in (tl.LIST_DIR, tl.READ_FILE, tl.SEARCH_FILES, tl.WRITE_FILE, tl.EDIT, tl.RUN_SHELL):
            with self.subTest(tool=declaration.name):
                self.assertIn("kartu di chat", declaration.description)
                self.assertNotIn("di dalam folder yang diizinkan", declaration.description)

    def test_environment_block_does_not_tell_the_model_outside_is_closed(self):
        text = environment_info.block(["C:/Kerja"])
        self.assertIn("BOLEH", text)
        self.assertIn("kartu di chat", text)
        self.assertIn("Jangan menyuruh pengguna memindahkan folder", text)


class NotesFolderScenario(base.LocalToolCase):
    """Folder catatan berada di luar folder izin; semua langkah kerja lewat kartu di chat."""

    def setUp(self):
        super().setUp()
        app_settings.set_outside_access(True)
        self.notes = self.outside / "Catatan"
        self.notes.mkdir()
        for index, name in enumerate(("Catatan 1.txt", "Catatan 2.txt", "Catatan 3.txt"), start=1):
            (self.notes / name).write_text(f"isi {index}", encoding="utf-8")

    def ask(self, name, args):
        return tl.dispatch_local_tool_call(name, args)[0]

    def test_listing_the_folder_is_a_card_not_a_refusal(self):
        response = self.ask("list_dir", {"path": str(self.notes)})
        self.assertIn("__approval__", response)
        self.assertNotIn("error", response)

    def test_one_session_approval_then_reading_every_file_needs_no_more_cards(self):
        card = self.ask("list_dir", {"path": str(self.notes)})["__approval__"]
        listing = tl.run_approval(card, True, remember_for_session=True)
        self.assertEqual(sorted(e["name"] for e in listing["entries"]), ["Catatan 1.txt", "Catatan 2.txt", "Catatan 3.txt"])
        for index, name in enumerate(("Catatan 1.txt", "Catatan 2.txt", "Catatan 3.txt"), start=1):
            with self.subTest(file=name):
                self.assertEqual(self.ask("read_file", {"path": str(self.notes / name)})["content"], f"isi {index}")

    def test_batch_rename_is_a_single_card_and_renames_only_after_approval(self):
        moves = [{"from": str(self.notes / f"Catatan {n}.txt"), "to": str(self.notes / f"0{n}.txt")} for n in (1, 2, 3)]
        response = self.ask("move_files", {"moves": moves})
        card = response["__approval__"]
        self.assertEqual(card["tool"], "move_files")
        self.assertTrue((self.notes / "Catatan 1.txt").exists())  # belum disetujui: belum berubah
        result = tl.run_approval(card, True)
        self.assertNotIn("error", result)
        self.assertEqual(sorted(p.name for p in self.notes.iterdir()), ["01.txt", "02.txt", "03.txt"])

    def test_forbidden_paths_stay_forbidden_even_in_this_flow(self):
        secret = self.notes / ".env"
        secret.write_text("TOKEN=x", encoding="utf-8")
        response = self.ask("read_file", {"path": str(secret)})
        self.assertEqual(response.get("error"), "permission_denied")
        self.assertTrue(permissions.forbidden_reason(str(secret).replace("\\", "/")))

    def test_with_outside_access_off_the_card_path_is_closed(self):
        app_settings.set_outside_access(False)
        self.assertEqual(self.ask("list_dir", {"path": str(self.notes)}).get("error"), "permission_denied")


if __name__ == "__main__":
    unittest.main()
