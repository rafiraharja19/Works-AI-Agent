"""Tes representasi Phase 228 / RULE-015/016/017, tanpa jaringan.

Jalankan dari Backend/ai: GEMINI_API_KEY=x python -m unittest test_representation_checks
"""

import json
import os
import unittest
from dataclasses import asdict, replace
from pathlib import Path
from unittest import mock

from response_planner import (
    _ANALOGY_BOUNDARY_CHECK,
    _CONNECTED_CONCEPTS_CHECK,
    _MULTI_REPRESENTATION_CHECK,
    build_response_plan,
)
from router import classify_message
from schemas import ResponsePlan


FLAG = "AI_PLANNER_REPRESENTATION_CHECKS"
ANALOGY_CHECK = _ANALOGY_BOUNDARY_CHECK
MULTI_CHECK = _MULTI_REPRESENTATION_CHECK
CONNECTED_CHECK = _CONNECTED_CONCEPTS_CHECK
NEW_CHECKS = frozenset((ANALOGY_CHECK, MULTI_CHECK, CONNECTED_CHECK))
CASES = {
    (case["id"], turn_number): message
    for case in (
        json.loads(line)
        for line in Path(__file__).with_name("evaluation").joinpath("style_cases.jsonl")
        .read_text(encoding="utf-8").splitlines()
        if line.strip()
    )
    for turn_number, message in enumerate(case["turns"], start=1)
}
ANALOGY_CASES = ("ST-POL02-001", "ST-POL02-003", "ST-POL24-001", "ST-POL24-002")
MULTI_CASES = tuple(f"ST-POL24-{number:03}" for number in range(3, 9)) + ("ST-POL06-008",)
CONNECTED_CASES = ("ST-POL20-003", "ST-POL20-005", "ST-POL24-006", "ST-POL24-007")
NO_ANALOGY = (
    "Berapa 7 dikali 8?",
    "Ibu kota Jepang apa?",
    "Tulis fungsi Python untuk menghitung rata-rata",
    "Jelaskan fotosintesis maksimal 50 kata",
)
NO_MULTI = (CASES[("ST-POL24-001", 1)], "Buatkan tabel jadwal belajar")
NO_CONNECTED = ("Apa itu inflasi?", "Hubungi dosen lewat email, bagaimana caranya?")


def _plan(message: str) -> ResponsePlan:
    return build_response_plan(message, classify_message(message))


class RepresentationChecksTests(unittest.TestCase):
    def setUp(self) -> None:
        flag = mock.patch.dict(os.environ, {FLAG: "true"})
        flag.start()
        self.addCleanup(flag.stop)

    def test_analogy_positive_style_cases(self) -> None:
        for case_id in ANALOGY_CASES:
            with self.subTest(case_id=case_id):
                self.assertIn(ANALOGY_CHECK, _plan(CASES[(case_id, 1)]).completion_checks)

    def test_analogy_negative_messages(self) -> None:
        for message in NO_ANALOGY:
            with self.subTest(message=message):
                self.assertNotIn(ANALOGY_CHECK, _plan(message).completion_checks)
        self.assertNotIn("analogy", _plan(NO_ANALOGY[-1]).optional_sections)

    def test_analogy_code_tasku_and_casual_intents_are_excluded(self) -> None:
        message = CASES[("ST-POL24-001", 1)]
        for intent, expected in (("TASK_QUERY", "tasku_data"), ("CASUAL_CHAT", "casual")):
            with self.subTest(intent=intent):
                route = replace(classify_message(message), intent=intent)
                plan = build_response_plan(message, route)
                self.assertEqual(plan.response_intent, expected)
                self.assertNotIn(ANALOGY_CHECK, plan.completion_checks)
        code_plan = _plan("Tulis kode Python dengan analogi penjaga kampus.")
        self.assertEqual(code_plan.response_intent, "code")
        self.assertNotIn(ANALOGY_CHECK, code_plan.completion_checks)

    def test_analogy_request_cues_without_optional_analogy(self) -> None:
        for cue in ("analogi", "analoginya", "ibarat", "perumpamaan"):
            for variant in (cue, cue.upper()):
                message = f"Bandingkan mitosis dan meiosis memakai {variant} penjaga kampus."
                with self.subTest(cue=variant):
                    plan = _plan(message)
                    self.assertNotIn("analogy", plan.optional_sections)
                    self.assertIn(ANALOGY_CHECK, plan.completion_checks)

    def test_multi_representation_positive_style_cases(self) -> None:
        for case_id in MULTI_CASES:
            with self.subTest(case_id=case_id):
                self.assertIn(MULTI_CHECK, _plan(CASES[(case_id, 1)]).completion_checks)

    def test_multi_representation_requires_distinct_requested_types(self) -> None:
        messages = (*NO_MULTI, "Buat diagram, bagan, flowchart dan alur teks.", "Jelaskan inflasi dengan tabel.")
        for message in messages:
            with self.subTest(message=message):
                self.assertNotIn(MULTI_CHECK, _plan(message).completion_checks)

    def test_multi_representation_cue_variations_ignore_case(self) -> None:
        cues = (
            "analogi", "ibarat", "perumpamaan", "diagram", "bagan", "flowchart", "alur teks",
            "pseudocode", "pseudo-code", "pseudokode", "grafik", "kurva", "persamaan umum",
            "rumus", "rumusnya", "contoh langkah", "contoh numerik", "contoh angka",
            "contoh hitung", "contoh kode", "contoh JavaScript",
        )
        for cue in cues:
            with self.subTest(cue=cue):
                self.assertIn(MULTI_CHECK, _plan(f"Jelaskan konsep menggunakan TABEL dan {cue.upper()}.").completion_checks)

    def test_connected_concepts_positive_style_cases(self) -> None:
        for case_id in CONNECTED_CASES:
            with self.subTest(case_id=case_id):
                self.assertIn(CONNECTED_CHECK, _plan(CASES[(case_id, 1)]).completion_checks)

    def test_connected_concepts_negative_messages(self) -> None:
        for message in NO_CONNECTED:
            with self.subTest(message=message):
                self.assertNotIn(CONNECTED_CHECK, _plan(message).completion_checks)

    def test_connected_concepts_cue_variations_ignore_case(self) -> None:
        cues = (
            "hubungkan", "hubungan antarkonsep", "hubungan ketiganya", "hubungan keduanya",
            "hubungan konsep-konsep", "keterkaitan", "benang merah", "menyatukan", "pemersatu",
            "satu kerangka", "mikro ke makro",
        )
        for cue in cues:
            with self.subTest(cue=cue):
                self.assertIn(CONNECTED_CHECK, _plan(f"Jelaskan energi: {cue.upper()}.").completion_checks)

    def test_all_three_checks_coexist_and_preserve_other_checks(self) -> None:
        message = CASES[("ST-POL24-007", 1)]
        enabled = _plan(message)
        self.assertTrue(NEW_CHECKS.issubset(enabled.completion_checks))
        with mock.patch.dict(os.environ, {FLAG: "off"}):
            legacy = _plan(message)
        self.assertEqual(
            tuple(check for check in enabled.completion_checks if check not in NEW_CHECKS),
            legacy.completion_checks,
        )
        # Multi-representasi membuang `common_mistakes`; analogi tetap karena diminta pengguna.
        self.assertEqual(
            enabled.optional_sections,
            tuple(section for section in legacy.optional_sections if section != "common_mistakes"),
        )

    def test_enabled_by_default(self) -> None:
        with mock.patch.dict(os.environ):
            os.environ.pop(FLAG, None)
            self.assertTrue(NEW_CHECKS.issubset(_plan(CASES[("ST-POL24-007", 1)]).completion_checks))

    def test_all_off_values_restore_legacy_plan(self) -> None:
        messages = tuple(dict.fromkeys((*CASES.values(), *NO_ANALOGY, *NO_MULTI, *NO_CONNECTED)))
        with mock.patch.dict(os.environ, {FLAG: "off"}):
            legacy_plans = [asdict(_plan(message)) for message in messages]
        for value in ("0", "false", "no", "off", " 0 ", " FaLsE ", " NO ", " OFF "):
            with mock.patch.dict(os.environ, {FLAG: value}):
                for message, legacy in zip(messages, legacy_plans):
                    with self.subTest(value=value, message=message):
                        plan = _plan(message)
                        self.assertTrue(NEW_CHECKS.isdisjoint(plan.completion_checks))
                        self.assertEqual(asdict(plan), legacy)
        # Tanpa multi-representasi, flag aktif hanya menambah check (bagian opsional tidak berubah).
        for message, legacy in zip(messages, legacy_plans):
            if MULTI_CHECK in _plan(message).completion_checks:
                continue
            with self.subTest(enabled_minus_checks=message):
                enabled = asdict(_plan(message))
                enabled["completion_checks"] = tuple(
                    check for check in enabled["completion_checks"] if check not in NEW_CHECKS
                )
                self.assertEqual(enabled, legacy)

    def test_multi_representation_drops_unrequested_default_sections(self) -> None:
        for case_id, analogy_requested in (("ST-POL24-003", False), ("ST-POL24-005", False), ("ST-POL24-007", True)):
            message = CASES[(case_id, 1)]
            with self.subTest(case_id=case_id):
                enabled = _plan(message)
                with mock.patch.dict(os.environ, {FLAG: "off"}):
                    legacy = _plan(message)
                dropped = {"common_mistakes"} if analogy_requested else {"common_mistakes", "analogy"}
                self.assertEqual(
                    enabled.optional_sections,
                    tuple(section for section in legacy.optional_sections if section not in dropped),
                )
                self.assertNotIn("common_mistakes", enabled.optional_sections)
                if not analogy_requested:
                    self.assertNotIn("analogy", enabled.optional_sections)
                    self.assertNotIn(ANALOGY_CHECK, enabled.completion_checks)

    def test_multi_and_connected_checks_require_closing_before_next_step(self) -> None:
        self.assertIn("before any next-step line", MULTI_CHECK)
        self.assertIn("'Hubungan' is required", MULTI_CHECK)
        self.assertIn("do not add representations the user did not ask for", MULTI_CHECK)
        self.assertIn("Before any next-step line", CONNECTED_CHECK)

    def test_analogy_limit_sentence_must_not_add_claims(self) -> None:
        self.assertIn("ONE concrete, true way the analogy differs", ANALOGY_CHECK)
        self.assertIn("do not restate or redefine the concept", ANALOGY_CHECK)
        self.assertIn("do not add new conditions, rules, thresholds, or claims", ANALOGY_CHECK)

if __name__ == "__main__":
    unittest.main()
