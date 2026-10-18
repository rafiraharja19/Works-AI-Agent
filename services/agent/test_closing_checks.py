"""Tes penutup dan pemilihan format laporan Phase 227 / RULE-030, tanpa jaringan.

Jalankan dari Backend/ai: GEMINI_API_KEY=x python -m unittest test_closing_checks
"""

import json
import os
import unittest
from pathlib import Path
from unittest import mock

from response_planner import build_response_plan
from router import classify_message
from schemas import ResponsePlan


FLAG = "AI_PLANNER_CLOSING_V2"
NEW_CLOSING_CHECK = (
    "Stop after the answer. Do not end with an offer or a question about further help "
    "(for example 'Apakah Anda ingin saya …?', 'Jika …, saya bisa membantu …', "
    "'Apakah Anda lebih suka … chat atau dokumen?', 'Silakan beri tahu saya …'): "
    "follow-up suggestions are shown as chips under the answer. End on the last substantive point, "
    "a decision rule, or one concrete next step the user can do themselves. Ask a question only "
    "when you cannot answer without the user's input (missing material or value)."
)
OLD_CLOSING_CHECK = (
    "Stop after the answer; no generic closing or engagement question. Ending with the concrete "
    "next step or a decision rule is part of the answer, not a closing line."
)
REPORT_FORMAT_CHECK = "Ask exactly one question about chat versus file/report format, then stop."
REPORT_REQUESTS = (
    "Buatkan laporan praktikum tentang pengukuran suhu ruang.",
    "Tolong susun laporan kegiatan bakti sosial kemarin.",
)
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
CONTEXT_REPORT_CASES = (
    ("ST-POL01-001", 1),
    ("ST-POL05-006", 1),
    ("ST-POL07-001", 1),
    ("ST-POL07-006", 1),
    ("ST-POL08-006", 1),
    ("ST-POL11-004", 1),
    ("ST-POL13-007", 1),
    ("ST-POL14-005", 1),
    ("ST-POL15-005", 1),
    ("ST-POL15-005", 3),
    ("ST-POL22-003", 1),
)


def _plan(message: str) -> ResponsePlan:
    return build_response_plan(message, classify_message(message))


class ClosingChecksTests(unittest.TestCase):
    def setUp(self) -> None:
        flag = mock.patch.dict(os.environ, {FLAG: "1"})
        flag.start()
        self.addCleanup(flag.stop)

    def test_default_flag_uses_new_behavior(self) -> None:
        with mock.patch.dict(os.environ):
            os.environ.pop(FLAG, None)
            self.assertEqual(_plan(CASES[("ST-POL01-001", 1)]).output_mode, "chat")
            self.assertEqual(_plan("Jelaskan cara kerja fotosintesis").completion_checks[2], NEW_CLOSING_CHECK)

    def test_report_creation_keeps_format_clarification(self) -> None:
        for message in REPORT_REQUESTS:
            with self.subTest(message=message):
                plan = _plan(message)
                self.assertEqual(plan.output_mode, "clarify_report_format")
                self.assertEqual(plan.ambiguity_strategy, "ask_one_clarifying_question")
                self.assertIn(REPORT_FORMAT_CHECK, plan.completion_checks)

    def test_creation_verbs_optional_article_and_case(self) -> None:
        for verb in ("buat", "buatkan", "bikin", "bikinkan", "susun", "susunkan", "tulis", "tuliskan", "siapkan"):
            for article in ("", "sebuah ", "satu "):
                message = f"Tolong {verb} {article}laporan kegiatan kemarin."
                with self.subTest(verb=verb, article=article):
                    self.assertEqual(_plan(message).output_mode, "clarify_report_format")
        self.assertEqual(_plan("TOLONG SUSUNKAN\nSEBUAH\tLAPORAN kegiatan.").output_mode, "clarify_report_format")

    def test_context_mentions_from_corpus_stay_in_chat(self) -> None:
        for case_turn in CONTEXT_REPORT_CASES:
            with self.subTest(case=case_turn):
                plan = _plan(CASES[case_turn])
                self.assertEqual(plan.output_mode, "chat")
                self.assertNotIn(REPORT_FORMAT_CHECK, plan.completion_checks)
                self.assertNotEqual(plan.ambiguity_strategy, "ask_one_clarifying_question")

    def test_report_regex_requires_whole_words(self) -> None:
        for message in (
            "Saya sudah membuat laporan kegiatan.",
            "Tolong buat pelaporan kegiatan.",
            "Tolong tulis laporanmu lebih jelas.",
            "Buat garis besar laporan praktikum.",
        ):
            with self.subTest(message=message):
                self.assertEqual(_plan(message).output_mode, "chat")

    def test_explicit_word_report_stays_document(self) -> None:
        plan = _plan("Buatkan laporan praktikum dalam file Word")
        self.assertEqual(plan.output_mode, "document")
        self.assertNotIn(REPORT_FORMAT_CHECK, plan.completion_checks)

    def test_ordinary_plan_has_exact_new_third_check(self) -> None:
        plan = _plan("Jelaskan cara kerja fotosintesis")
        self.assertEqual(plan.completion_checks[2], NEW_CLOSING_CHECK)
        self.assertIn(NEW_CLOSING_CHECK, plan.completion_checks)
        self.assertNotIn(OLD_CLOSING_CHECK, plan.completion_checks)

    def test_other_completion_checks_stay_unchanged(self) -> None:
        for message in ("Jelaskan cara kerja fotosintesis", *REPORT_REQUESTS, "Buatkan laporan dalam file Word"):
            with self.subTest(message=message):
                enabled = _plan(message)
                with mock.patch.dict(os.environ, {FLAG: "off"}):
                    disabled = _plan(message)
                self.assertEqual(
                    enabled.completion_checks[:2] + enabled.completion_checks[3:],
                    disabled.completion_checks[:2] + disabled.completion_checks[3:],
                )

    def test_disabled_values_restore_old_modes_and_check(self) -> None:
        for value in ("0", "false", "no", "off", " FALSE ", " Off "):
            with self.subTest(value=value), mock.patch.dict(os.environ, {FLAG: value}):
                for case_turn in CONTEXT_REPORT_CASES:
                    with self.subTest(case=case_turn):
                        plan = _plan(CASES[case_turn])
                        self.assertEqual(plan.output_mode, "clarify_report_format")
                        self.assertEqual(plan.ambiguity_strategy, "ask_one_clarifying_question")
                        self.assertIn(REPORT_FORMAT_CHECK, plan.completion_checks)
                        self.assertEqual(plan.completion_checks[2], OLD_CLOSING_CHECK)
                        self.assertNotIn(NEW_CLOSING_CHECK, plan.completion_checks)
                self.assertEqual(_plan("Jelaskan cara kerja fotosintesis").completion_checks[2], OLD_CLOSING_CHECK)
                self.assertEqual(_plan("Buatkan laporan praktikum dalam file Word").output_mode, "document")

    def test_enabled_values_use_new_behavior(self) -> None:
        for value in ("1", "true", "yes", "on", " TRUE ", " On "):
            with self.subTest(value=value), mock.patch.dict(os.environ, {FLAG: value}):
                self.assertEqual(_plan(CASES[("ST-POL01-001", 1)]).output_mode, "chat")
                self.assertEqual(_plan("Jelaskan cara kerja fotosintesis").completion_checks[2], NEW_CLOSING_CHECK)


_depth_legacy_patch = mock.patch.dict(os.environ, {"AI_DEPTH_POLICY": "legacy"})


def setUpModule():
    # Phase 227 report-format clarification is retained only by the rollback policy.
    _depth_legacy_patch.start()


def tearDownModule():
    _depth_legacy_patch.stop()


if __name__ == "__main__":
    unittest.main()
