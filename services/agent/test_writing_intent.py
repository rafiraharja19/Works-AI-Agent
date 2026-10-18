"""Tes intent writing Phase 232 dengan teks korpus asli, tanpa model atau jaringan."""

import json
import os
import unittest
from pathlib import Path
from unittest import mock

from response_planner import build_response_plan
from router import classify_message
from schemas import FileContext, RouteResult


CASES = {
    case["id"]: case
    for case in (
        json.loads(line)
        for line in (Path(__file__).parent / "evaluation" / "style_cases.jsonl")
        .read_text(encoding="utf-8").splitlines()
        if line.strip()
    )
}
WRITING_CASES = (
    "ST-POL07-001", "ST-POL07-002", "ST-POL07-004", "ST-POL07-005", "ST-POL07-006",
    "ST-POL07-007", "ST-POL07-008", "ST-POL08-003", "ST-POL09-004", "ST-POL09-007",
    "ST-POL13-007", "ST-POL16-004", "ST-POL16-008",
)
VERSION_CASES = frozenset(("ST-POL07-005", "ST-POL07-006", "ST-POL09-004", "ST-POL16-004"))
LEGACY_SECTIONS = ("direct_answer", "material_explanation", "worked_example", "common_mistakes", "next_step")
WRITING_CHECK = (
    "This is a writing task: put the requested text itself first, ready to copy, with each version clearly labelled "
    "when several are asked. Outside the text, add at most one short sentence (for example when to use which version); "
    "no explanations, worked examples, common mistakes, tips, or next steps around it. If the user is upset, "
    "one short acknowledging sentence before the text is fine."
)
OFF_VALUES = ("0", "false", "no", "off", " FALSE ", " OFF ")


def _plan(message: str, prefers_brief: bool = False):
    return build_response_plan(message, classify_message(message, prefers_brief=prefers_brief))


class WritingIntentTests(unittest.TestCase):
    def setUp(self) -> None:
        flags = mock.patch.dict(os.environ, {"AI_PLANNER_WRITING_INTENT": "true"})
        flags.start()
        self.addCleanup(flags.stop)

    def test_corpus_first_turns_produce_copyable_deliverables(self) -> None:
        for case_id in WRITING_CASES:
            with self.subTest(case_id=case_id):
                plan = _plan(CASES[case_id]["turns"][0])
                expected = ("deliverable", "labelled_versions") if case_id in VERSION_CASES else ("deliverable",)
                self.assertEqual(plan.response_intent, "writing")
                self.assertFalse(plan.use_headings)
                self.assertEqual(plan.optional_sections, expected)
                self.assertIn(WRITING_CHECK, plan.completion_checks)
                expected_profile = "brief" if case_id == "ST-POL07-004" else (
                    "detailed" if case_id == "ST-POL07-007" else "standard"
                )
                self.assertEqual(plan.detail_profile, expected_profile)

    def test_non_writing_requests_keep_existing_intents(self) -> None:
        for message, expected in (
            ("Jelaskan cara menulis email formal ke dosen", None),
            ("Tulis fungsi Python untuk menghitung rata-rata", "code"),
            ("Buat file catatan.txt", None),
            ("Buat jadwal belajar 7 hari untuk UTS", None),
            ("Ringkas teks ini: 'Mahasiswa sering kesulitan mencari ruang belajar yang tenang di kampus.'", "summary"),
            ("Terjemahkan kalimat ini ke bahasa Inggris: 'Saya suka belajar.'", "translation"),
            ("Apa itu paragraf deduktif?", None),
        ):
            with self.subTest(message=message):
                plan = _plan(message)
                self.assertNotEqual(plan.response_intent, "writing")
                self.assertNotIn(WRITING_CHECK, plan.completion_checks)
                if expected is not None:
                    self.assertEqual(plan.response_intent, expected)

    def test_translation_and_summary_win_when_writing_patterns_also_match(self) -> None:
        for message, expected in (
            ("Terjemahkan pesan ini dan buat tiga versi bahasa Inggris: 'Saya suka belajar.'", "translation"),
            ("Ringkas teks ini dan buat dua versi pesan: 'Mahasiswa mencari ruang belajar yang tenang.'", "summary"),
        ):
            with self.subTest(message=message):
                plan = _plan(message)
                self.assertEqual(plan.response_intent, expected)
                self.assertNotIn(WRITING_CHECK, plan.completion_checks)

    def test_teaching_requests_are_not_writing(self) -> None:
        for message in (
            "Jelaskan dua versi pesan formal",
            "Bagaimana menulis email formal?",
            "Apa cara membuat pengumuman?",
            "Kenapa menulis kalimat pembuka itu penting?",
            "Mengapa menulis paragraf pembuka itu penting?",
            "Tips menulis email formal",
            "Panduan menyusun notulen",
            "Ajari menulis puisi",
            "Ajarkan membuat caption",
            "Bantu saya memahami cara menulis email formal",
            "Saya ingin tahu cara membuat pengumuman",
            "Tolong uraikan cara menyusun notulen",
        ):
            with self.subTest(message=message):
                self.assertNotEqual(_plan(message).response_intent, "writing")

    def test_code_payload_prevents_writing_intent(self) -> None:
        for payload in ("```python\nx = 1\n```", "const total = 1;"):
            with self.subTest(payload=payload):
                plan = _plan("Tuliskan dua versi pesan apresiasi.\n" + payload)
                self.assertEqual(plan.response_intent, "code")
                self.assertNotIn(WRITING_CHECK, plan.completion_checks)

    def test_file_works_casual_and_concept_rules_keep_priority(self) -> None:
        message = CASES["ST-POL07-001"]["turns"][0]
        for intent, expected in (
            ("FILE_ANALYSIS", "file_analysis"),
            ("REMINDER_QUERY", "works_data"),
            ("TASK_QUERY", "works_data"),
            ("CALENDAR_QUERY", "works_data"),
            ("CASUAL_CHAT", "casual"),
        ):
            with self.subTest(intent=intent):
                route = RouteResult(intent=intent, complexity="LOW", needs_works_data=False, model="m")
                plan = build_response_plan(message, route, FileContext(available=intent == "FILE_ANALYSIS"))
                self.assertEqual(plan.response_intent, expected)
                self.assertNotIn(WRITING_CHECK, plan.completion_checks)
        self.assertEqual(_plan("Apa itu dua versi pesan formal?").response_intent, "explanation")

    def test_writing_detection_is_case_insensitive(self) -> None:
        for case_id in WRITING_CASES:
            with self.subTest(case_id=case_id):
                self.assertEqual(_plan(CASES[case_id]["turns"][0].upper()).response_intent, "writing")

    def test_version_only_and_e_mail_requests_are_writing(self) -> None:
        for message, expected in (
            ("Tuliskan e-mail kepada dosen untuk meminta izin.", ("deliverable",)),
            ("Berikan 4 versi untuk acara kampus.", ("deliverable", "labelled_versions")),
        ):
            with self.subTest(message=message):
                plan = _plan(message)
                self.assertEqual(plan.response_intent, "writing")
                self.assertEqual(plan.optional_sections, expected)
                self.assertFalse(plan.use_headings)

    def test_brief_habit_and_compact_limits_preserve_deliverable_labels(self) -> None:
        for message, prefers_brief in (
            (CASES["ST-POL07-005"]["turns"][0], True),
            ("Buat tiga versi pesan singkat untuk rekan kuliah.", False),
            ("Buat tiga versi pesan untuk rekan kuliah, maksimal 40 kata.", False),
        ):
            with self.subTest(message=message, prefers_brief=prefers_brief):
                plan = _plan(message, prefers_brief=prefers_brief)
                self.assertEqual(plan.response_intent, "writing")
                self.assertEqual(plan.optional_sections, ("deliverable", "labelled_versions"))
                self.assertFalse(plan.use_headings)
                self.assertIn(WRITING_CHECK, plan.completion_checks)

    def test_flag_is_enabled_when_absent(self) -> None:
        with mock.patch.dict(os.environ):
            os.environ.pop("AI_PLANNER_WRITING_INTENT", None)
            for case_id in WRITING_CASES:
                with self.subTest(case_id=case_id):
                    self.assertEqual(_plan(CASES[case_id]["turns"][0]).response_intent, "writing")

    def test_off_values_restore_all_positive_intents_and_sections(self) -> None:
        for value in OFF_VALUES:
            with mock.patch.dict(os.environ, {"AI_PLANNER_WRITING_INTENT": value}):
                for case_id in WRITING_CASES:
                    with self.subTest(value=value, case_id=case_id):
                        plan = _plan(CASES[case_id]["turns"][0])
                        brief = case_id == "ST-POL07-004"
                        self.assertEqual(plan.response_intent, "general")
                        self.assertEqual(plan.optional_sections, ("direct_answer",) if brief else LEGACY_SECTIONS)
                        self.assertEqual(plan.use_headings, not brief)
                        self.assertNotIn(WRITING_CHECK, plan.completion_checks)


_depth_legacy_patch = mock.patch.dict(os.environ, {"AI_DEPTH_POLICY": "legacy"})


def setUpModule():
    # Historical policy assertions remain a rollback contract; rich has its own matrix.
    _depth_legacy_patch.start()


def tearDownModule():
    _depth_legacy_patch.stop()


if __name__ == "__main__":
    unittest.main()
