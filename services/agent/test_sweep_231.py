"""Tes regresi currentness dan intent Phase 231, tanpa model atau jaringan.

Jalankan dari Backend/ai: GEMINI_API_KEY=x python -m unittest test_sweep_231
"""

import json
import os
import unittest
from pathlib import Path
from unittest import mock

from currentness import CURRENT_REQUIRED, STABLE, Currentness, classify_currentness
from response_planner import _response_intent, build_response_plan
from router import classify_message


EVALUATION_DIR = Path(__file__).parent / "evaluation"
CASES = {
    case["id"]: case
    for case in (
        json.loads(line)
        for line in (EVALUATION_DIR / "style_cases.jsonl").read_text(encoding="utf-8").splitlines()
        if line.strip()
    )
}
STABLE_TURNS = (
    ("ST-POL05-001", 1),
    ("ST-POL05-002", 1),
    ("ST-POL07-002", 2),
    ("ST-POL07-004", 1),
    ("ST-POL07-004", 2),
    ("ST-POL08-003", 1),
    ("ST-POL08-008", 1),
    ("ST-POL10-008", 1),
    ("ST-POL15-004", 2),
    ("ST-POL15-005", 3),
    ("ST-POL18-005", 1),
    ("ST-POL20-007", 1),
    ("ST-POL21-005", 1),
    ("ST-POL22-002", 1),
    ("ST-POL23-007", 3),
    ("ST-POL23-008", 3),
    ("ST-POL15-007", 2),
)
DISCOURSE_TURNS = frozenset((
    ("ST-POL07-004", 2), ("ST-POL15-004", 2), ("ST-POL15-005", 3),
    ("ST-POL23-007", 3), ("ST-POL23-008", 3), ("ST-POL15-007", 2),
))
# Snapshot label sebelum perubahan: 22 giliran current_required, sisanya STABLE.
LEGACY_CURRENT_TURNS = frozenset((*STABLE_TURNS,
    ("ST-POL03-002", 1), ("ST-POL05-003", 1), ("ST-POL12-008", 1),
    ("ST-POL17-003", 1), ("ST-POL17-004", 1),
))
OFF_VALUES = ("0", "false", "no", "off", " FALSE ", " OFF ")
PRICE_EVENT = "Kenapa toko menaikkan harga beras?"
CURRENT_MESSAGES = (
    CASES["ST-POL17-003"]["turns"][0],
    CASES["ST-POL17-004"]["turns"][0],
    "Berapa harga tiket KRL sekarang?",
    "Jadwal libur nasional 2027 kapan?",
    "Aturan visa pelajar Jepang terbaru",
    "Berapa kurs dolar hari ini?",
    "Sekarang siapa presiden Prancis?",
    "Tulis email ke dosen tentang harga emas hari ini",
    "Buat caption berita terbaru OJK",
)
LINEAR_PROGRAM = "Selesaikan program linear berikut: maksimumkan 3x + 2y dengan kendala x + y <= 4"
LINEAR_EXPLANATION = "Jelaskan pemrograman linear untuk mata kuliah riset operasi"
PYTHON_PROGRAM = "Tulis program Python untuk menghitung rata-rata"
ARITHMETIC = "Hitung 15% dari 240"
ERROR_MESSAGE = CASES["ST-POL06-002"]["turns"][0]


def _message(case_id: str, turn: int) -> str:
    return CASES[case_id]["turns"][turn - 1]


def _intent(message: str) -> str:
    return _response_intent(message, classify_message(message), False)


def _plan(message: str):
    return build_response_plan(message, classify_message(message))


class CurrentnessSweepTests(unittest.TestCase):
    def setUp(self) -> None:
        flags = mock.patch.dict(os.environ, {"AI_CURRENTNESS_V2": "true"})
        flags.start()
        self.addCleanup(flags.stop)

    def test_false_positive_corpus_turns_are_stable(self) -> None:
        for case_id, turn in STABLE_TURNS:
            with self.subTest(case_id=case_id, turn=turn):
                message = _message(case_id, turn)
                self.assertEqual(classify_currentness(message).label, STABLE)
                self.assertFalse(_plan(message).requires_web_search)

    def test_narrated_price_event_is_stable(self) -> None:
        self.assertEqual(classify_currentness(PRICE_EVENT).label, STABLE)

    def test_current_questions_keep_the_search_requirement(self) -> None:
        for message in CURRENT_MESSAGES:
            with self.subTest(message=message):
                self.assertEqual(classify_currentness(message).label, CURRENT_REQUIRED)
                self.assertTrue(_plan(message).requires_web_search)

    def test_full_corpus_has_at_most_six_current_turns(self) -> None:
        current = {
            (case_id, turn)
            for case_id, case in CASES.items()
            for turn, message in enumerate(case["turns"], 1)
            if classify_currentness(message).required
        }
        self.assertLessEqual(len(current), 6, sorted(current))
        self.assertTrue({("ST-POL17-003", 1), ("ST-POL17-004", 1)} <= current)

    def test_currentness_v2_is_enabled_when_flag_is_absent(self) -> None:
        with mock.patch.dict(os.environ):
            os.environ.pop("AI_CURRENTNESS_V2", None)
            self.assertEqual(classify_currentness(_message("ST-POL08-008", 1)).label, STABLE)
            self.assertEqual(classify_currentness(CURRENT_MESSAGES[2]).label, CURRENT_REQUIRED)

    def test_all_preprocessing_steps_ignore_case(self) -> None:
        for case_id, turn in STABLE_TURNS:
            with self.subTest(case_id=case_id, turn=turn):
                self.assertEqual(classify_currentness(_message(case_id, turn).upper()).label, STABLE)
        self.assertEqual(classify_currentness(PRICE_EVENT.upper()).label, STABLE)

    def test_long_quotes_are_removed_in_all_four_quote_styles(self) -> None:
        for opening, closing in (("'", "'"), ('"', '"'), ("“", "”"), ("‘", "’")):
            with self.subTest(opening=opening):
                message = f"Ambil masalah dari teks ini: {opening}aturan peminjaman ruang yang jelas{closing}"
                self.assertEqual(classify_currentness(message).label, STABLE)
                self.assertEqual(classify_currentness(message + "; berapa kurs dolar hari ini?").label,
                                 CURRENT_REQUIRED)

    def test_short_quotes_still_participate_in_legacy_logic(self) -> None:
        self.assertEqual(classify_currentness("Ambil kata 'harga' dari teks.").label, CURRENT_REQUIRED)

    def test_supplied_nominals_remove_price_but_keep_time_signals(self) -> None:
        for nominal in ("Rp14.000", "Rp. 14.000", "14 ribu", "1,5 juta", "14000 rupiah"):
            with self.subTest(nominal=nominal):
                self.assertEqual(classify_currentness(f"Harga jual {nominal}; periksa hitungannya.").label, STABLE)
                self.assertEqual(classify_currentness(f"Harga jual {nominal} hari ini; periksa hitungannya.").label,
                                 CURRENT_REQUIRED)

    def test_off_values_restore_previous_false_positives_and_reasons(self) -> None:
        for value in OFF_VALUES:
            with mock.patch.dict(os.environ, {"AI_CURRENTNESS_V2": value}):
                for case_id, turn in STABLE_TURNS:
                    with self.subTest(value=value, case_id=case_id, turn=turn):
                        reason = "sinyal waktu: sekarang" if (case_id, turn) in DISCOURSE_TURNS else "topik yang berubah"
                        self.assertEqual(classify_currentness(_message(case_id, turn)),
                                         Currentness(CURRENT_REQUIRED, reason))
                self.assertEqual(classify_currentness(PRICE_EVENT),
                                 Currentness(CURRENT_REQUIRED, "topik yang berubah"))

    def test_off_values_restore_labels_for_every_corpus_turn(self) -> None:
        for value in OFF_VALUES:
            with mock.patch.dict(os.environ, {"AI_CURRENTNESS_V2": value}):
                for case_id, case in CASES.items():
                    for turn, message in enumerate(case["turns"], 1):
                        with self.subTest(value=value, case_id=case_id, turn=turn):
                            expected = CURRENT_REQUIRED if (case_id, turn) in LEGACY_CURRENT_TURNS else STABLE
                            self.assertEqual(classify_currentness(message).label, expected)


class IntentSweepTests(unittest.TestCase):
    def setUp(self) -> None:
        flags = mock.patch.dict(os.environ, {"AI_CURRENTNESS_V2": "true", "AI_PLANNER_INTENT_FIXES": "true"})
        flags.start()
        self.addCleanup(flags.stop)

    def test_javascript_error_is_code(self) -> None:
        self.assertEqual(_intent(ERROR_MESSAGE), "code")
        self.assertEqual(_plan(ERROR_MESSAGE).response_intent, "code")

    def test_error_name_and_technical_signals_override_calculation(self) -> None:
        for message in (
            "ReferenceError saat memanggil hitung(). Bagaimana membetulkannya?",
            "JavaScript saya gagal pada fungsi hitung(). Bagaimana membetulkannya?",
            "Hitung 15% dari 240 di Python",
        ):
            with self.subTest(message=message):
                self.assertEqual(_intent(message), "code")

    def test_linear_programming_is_not_code(self) -> None:
        for message in (LINEAR_PROGRAM, LINEAR_EXPLANATION,
                        "Selesaikan program linier dengan kendala x + y <= 4",
                        "Bahas linear programming untuk riset operasi"):
            with self.subTest(message=message):
                self.assertNotEqual(_intent(message), "code")

    def test_other_code_signals_survive_linear_programming_exclusion(self) -> None:
        for message in (PYTHON_PROGRAM, "Tulis kode untuk program linear dengan kendala x + y <= 4",
                        "Tulis program Python untuk program linear dengan kendala x + y <= 4",
                        "Buat implementasi program linier dengan kendala x + y <= 4"):
            with self.subTest(message=message):
                self.assertEqual(_intent(message), "code")

    def test_arithmetic_stays_calculation(self) -> None:
        self.assertEqual(_intent(ARITHMETIC), "calculation")

    def test_intent_fixes_are_enabled_when_flag_is_absent(self) -> None:
        with mock.patch.dict(os.environ):
            os.environ.pop("AI_PLANNER_INTENT_FIXES", None)
            self.assertEqual(_intent(ERROR_MESSAGE), "code")
            self.assertNotEqual(_intent(LINEAR_PROGRAM), "code")

    def test_off_values_restore_previous_intents(self) -> None:
        previous = ((ERROR_MESSAGE, "calculation"), (LINEAR_PROGRAM, "code"),
                    (LINEAR_EXPLANATION, "explanation"), (PYTHON_PROGRAM, "code"), (ARITHMETIC, "calculation"))
        for value in OFF_VALUES:
            with mock.patch.dict(os.environ, {"AI_PLANNER_INTENT_FIXES": value}):
                for message, expected in previous:
                    with self.subTest(value=value, message=message):
                        self.assertEqual(_intent(message), expected)

    def test_code_payload_keeps_previous_intent_for_both_flag_states(self) -> None:
        for message, expected in (
            ("Selesaikan program linear berikut:\n```python\nx = 1\n```", "code"),
            ("Hitung 15% dari 240 di Python\n```python\nx = 1\n```", "calculation"),
        ):
            for value in ("true", "off"):
                with self.subTest(message=message, value=value):
                    with mock.patch.dict(os.environ, {"AI_PLANNER_INTENT_FIXES": value}):
                        self.assertEqual(_intent(message), expected)

    def test_both_flags_off_match_phase230_intents_for_every_corpus_turn(self) -> None:
        previous = json.loads((EVALUATION_DIR / "fixtures" / "style-probe-phase230.json").read_text(encoding="utf-8"))
        # Snapshot Phase 230: matikan juga fitur intent sesudahnya (Phase 232 writing) agar perbandingan terisolasi.
        with mock.patch.dict(
            os.environ,
            {"AI_CURRENTNESS_V2": "off", "AI_PLANNER_INTENT_FIXES": "off", "AI_PLANNER_WRITING_INTENT": "off"},
        ):
            self.assertEqual(set(CASES), {case["id"] for case in previous["cases"]})
            for case in previous["cases"]:
                self.assertEqual(CASES[case["id"]]["turns"], [turn["message"] for turn in case["turns"]])
                for turn in case["turns"]:
                    if turn["response_intent"] == "works_data":
                        continue  # intent agenda kelas dihapus bersama rag.py (Fase 1a); tidak ada lagi jalur ke works_data
                    with self.subTest(case_id=case["id"], turn=turn["turn"]):
                        self.assertEqual(_intent(turn["message"]), turn["response_intent"])


if __name__ == "__main__":
    unittest.main()
