"""Tes sinyal format kode per giliran Phase 201 (tanpa API)."""

import os
import unittest
from unittest import mock

from prompt_builder import build_prompt
from response_planner import (
    _CODE_FORMAT_COMPLETION_CHECK,
    _code_format_check,
    build_response_plan,
)
from schemas import ContextResult, RouteResult


def plan(message: str):
    route = RouteResult(intent="general", complexity="LOW", needs_tasKU_data=False, model="m")
    return build_response_plan(message, route)


def code_check(message: str) -> str:
    return next((check for check in plan(message).completion_checks if check.startswith("Code format:")), "")


class CodeFormatPlannerTests(unittest.TestCase):
    def test_attempt_3_audit_false_positives_return_none(self):
        for message in (
            "bagaimana cara upload file ke Google Drive?",
            "cara mengerjakan proyek kelompok biar cepat selesai",
            "tunjukkan cara kompres file PDF",
            "buatkan rencana proyek akhir semester",
            "cara konfigurasi wifi kampus",
            "tampilkan struktur folder untuk skripsi saya",
            "cara instal aplikasi Zoom di laptop",
            "apa itu API?",
            "jelaskan cara kerja cache",
        ):
            with self.subTest(message=message):
                self.assertIsNone(_code_format_check(message, "general"))

    def test_attempt_3_audit_technical_requests_are_code_turns(self):
        messages = (
            "beri saya perintah untuk instal pandas",
            "buatkan proyek Flask dengan 3 file",
            "buatkan Dockerfile untuk app Node",
            "isi file .env untuk kunci API",
            "refaktor fungsi ini:\n```python\ndef f(x):\n    return x + 1\n```",
            "tuliskan fungsi Python membalik string",
            "struktur folder proyek React",
        )
        for message in messages:
            with self.subTest(message=message):
                self.assertIn(_CODE_FORMAT_COMPLETION_CHECK, _code_format_check(message, "general"))

    def test_attempt_3_flask_multi_file_request_gets_title_instruction(self):
        check = _code_format_check("buatkan proyek Flask dengan 3 file", "general")

        self.assertIn("Put each file's path in the fence info string", check)
        self.assertIn('title="app.py"', check)

    def test_attempt_3_pasted_refactor_gets_diff_instruction(self):
        message = "refaktor fungsi ini:\n```python\ndef f(x):\n    return x + 1\n```"
        check = _code_format_check(message, "general")

        self.assertIn("Show the change as a diff block", check)
        self.assertIn("before/after pair", check)

    def test_code_requests_get_format_contract(self):
        for message in (
            "Tuliskan fungsi Python untuk membalik string",
            "Berikan perintah instal npm dan Express",
            "Buat konfigurasi .env untuk kunci API",
            "Bagaimana membuat Dockerfile?",
            "Tunjukkan docker-compose.yml untuk dua layanan",
            "Buat struktur folder aplikasi React",
            "Tampilkan proyek Flask 3 file",
        ):
            with self.subTest(message=message):
                self.assertIn(_CODE_FORMAT_COMPLETION_CHECK, code_check(message))

    @mock.patch.dict(os.environ, {"AI_DEPTH_POLICY": "legacy"})
    def test_contract_applies_at_every_detail_profile(self):
        for prefix, expected in (("Singkat, ", "brief"), ("", "standard"), ("Secara detail, ", "detailed")):
            message = prefix + "tulis fungsi Python untuk membalik string"
            with self.subTest(expected=expected):
                self.assertEqual(plan(message).detail_profile, expected)
                self.assertTrue(code_check(message))

    def test_multi_file_requests_get_title_instruction(self):
        for message in (
            "Buat proyek Flask 3 file",
            "Buat beberapa file konfigurasi Vite",
            "Buat tiga file konfigurasi Vite",
            "Buat struktur proyek Python",
            "Buat file src/reader.py dan src/writer.py",
        ):
            with self.subTest(message=message):
                self.assertIn("Put each file's path in the fence info string", code_check(message))
                self.assertIn('title="app.py"', code_check(message))

    def test_single_file_does_not_add_multi_file_instruction(self):
        self.assertNotIn("Put each file's path", code_check("Buat file settings.ini"))

    def test_adjacency_within_four_words_is_technical(self):
        check = _code_format_check(
            "Beri perintah yang aman untuk jalankan tugas",
            "general",
        )

        self.assertIn(_CODE_FORMAT_COMPLETION_CHECK, check)

    def test_adjacency_over_four_words_is_not_technical(self):
        message = "Beri perintah yang aman dan mudah dipahami oleh semua orang untuk jalankan tugas"

        self.assertIsNone(_code_format_check(message, "general"))

    def test_repeated_single_path_does_not_add_multi_file_instruction(self):
        check = _code_format_check(
            "Buat file src/app.py lalu perbarui src/app.py",
            "general",
        )

        self.assertIn(_CODE_FORMAT_COMPLETION_CHECK, check)
        self.assertNotIn("Put each file's path", check)

    def test_project_word_alone_does_not_add_title_on_code_intent(self):
        for message in ("proyek", "project"):
            with self.subTest(message=message):
                check = _code_format_check(message, "code")
                self.assertIn(_CODE_FORMAT_COMPLETION_CHECK, check)
                self.assertNotIn("Put each file's path", check)

    def test_txt_path_is_not_a_technical_object(self):
        self.assertIsNone(_code_format_check("Buat file catatan.txt", "general"))

    def test_two_distinct_code_paths_add_title_instruction(self):
        check = _code_format_check(
            "Buat file src/app.py dan src/utils.py",
            "general",
        )

        self.assertIn("Put each file's path in the fence info string", check)

    def test_pasted_code_changes_get_diff_instruction(self):
        for request in ("Refaktor ringan kode ini", "Ubah kode ini", "Perbaiki bug ini"):
            message = request + ":\n```python\ndef label():\n    return 'old'\n```"
            with self.subTest(request=request):
                self.assertIn("Show the change as a diff block", code_check(message))
                self.assertIn("before/after pair", code_check(message))

    def test_raw_code_changes_get_diff_instruction(self):
        self.assertIn("Show the change as a diff block", code_check("Perbaiki fungsi ini:\ndef f(x):\n    return x + 1"))

    def test_new_code_has_no_change_instruction(self):
        self.assertNotIn("Show the change", code_check("Tuliskan fungsi Python untuk membalik string"))

    def test_conceptual_and_casual_requests_have_no_code_check(self):
        for message in (
            "Apa itu API?", "Jelaskan manfaat cache", "Halo, apa kabar?",
            "Jelaskan konsep konfigurasi aplikasi", "Apa itu Dockerfile?",
        ):
            with self.subTest(message=message):
                self.assertEqual(code_check(message), "")

    def test_payload_words_do_not_trigger_conditional_instructions(self):
        message = 'Jelaskan kode ini:\n```python\n# refaktor proyek a.py b.py\nprint("ok")\n```'
        check = _code_format_check(message, "code")
        self.assertTrue(check)
        self.assertNotIn("Put each file's path", check)
        self.assertNotIn("Show the change", check)

    def test_contract_reaches_system_prompt(self):
        route = RouteResult(intent="general", complexity="LOW", needs_tasKU_data=False, model="m")
        result = build_prompt("Buat proyek Flask 3 file", route, ContextResult(recent_history=[]))
        self.assertIn(_CODE_FORMAT_COMPLETION_CHECK, result.system_instruction)
        self.assertIn("Put each file's path in the fence info string", result.system_instruction)


if __name__ == "__main__":
    unittest.main()
