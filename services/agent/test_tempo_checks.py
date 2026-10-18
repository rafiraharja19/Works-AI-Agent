"""Tes tempo dan kebingungan Phase 225 / RULE-012/013/014, tanpa jaringan.

Jalankan dari Backend/ai: GEMINI_API_KEY=x python -m unittest test_tempo_checks
"""

import json
import os
import unittest
from dataclasses import asdict, replace
from pathlib import Path
from unittest import mock

from response_planner import (
    _CONFUSION_CHECK,
    _TEMPO_CHECK,
    _is_confusion,
    _is_staged_request,
    build_response_plan,
)
from router import classify_message
from schemas import ResponsePlan


def _plan(message: str) -> ResponsePlan:
    return build_response_plan(message, classify_message(message))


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
TEMPO_CASES = (
    ("ST-POL23-001", 3),
    ("ST-POL23-003", 2),
    ("ST-POL23-004", 2),
    ("ST-POL23-005", 1),
    ("ST-POL23-005", 2),
    ("ST-POL23-006", 2),
    ("ST-POL23-007", 3),
    ("ST-POL23-008", 1),
    ("ST-POL23-008", 2),
    ("ST-POL23-008", 3),
)
CONFUSION_CASES = (
    ("ST-POL02-008", 1),
    ("ST-POL14-006", 2),
    ("ST-POL16-005", 1),
    ("ST-POL23-001", 2),
    ("ST-POL23-001", 3),
    ("ST-POL23-002", 2),
    ("ST-POL23-002", 3),
    ("ST-POL23-008", 2),
)
NO_CHECKS = (
    "Apa itu inflasi?",
    "Jelaskan langkah menyusun argumen esai.",
    "Saya tidak paham kenapa kode ini error:\n```python\nprint(x)\n```",
    "Apa tugas saya besok?",
    "Lanjutkan",
)
LEGACY_FIRST_STAGE_SECTIONS = (
    "direct_answer", "material_explanation", "worked_example", "common_mistakes", "next_step",
)


class TempoChecksTests(unittest.TestCase):
    def setUp(self) -> None:
        flag = mock.patch.dict(os.environ, {"AI_PLANNER_TEMPO_CHECKS": "true"})
        flag.start()
        self.addCleanup(flag.stop)

    def test_tempo_positive_style_turns(self) -> None:
        for key in TEMPO_CASES:
            with self.subTest(case_id=key[0], turn=key[1]):
                self.assertIn(_TEMPO_CHECK, _plan(CASES[key]).completion_checks)

    def test_confusion_positive_style_turns(self) -> None:
        for key in CONFUSION_CASES:
            with self.subTest(case_id=key[0], turn=key[1]):
                self.assertIn(_CONFUSION_CHECK, _plan(CASES[key]).completion_checks)

    def test_negative_messages(self) -> None:
        for message in NO_CHECKS:
            with self.subTest(message=message):
                checks = _plan(message).completion_checks
                self.assertNotIn(_TEMPO_CHECK, checks)
                self.assertNotIn(_CONFUSION_CHECK, checks)
        self.assertEqual(_plan(NO_CHECKS[2]).response_intent, "code")
        self.assertEqual(_plan(NO_CHECKS[3]).response_intent, "works_data")

    def test_both_checks_can_appear_together(self) -> None:
        for key in (("ST-POL23-001", 3), ("ST-POL23-008", 2)):
            with self.subTest(case_id=key[0], turn=key[1]):
                checks = _plan(CASES[key]).completion_checks
                self.assertIn(_TEMPO_CHECK, checks)
                self.assertIn(_CONFUSION_CHECK, checks)

    def test_first_turn_tempo_removes_only_common_mistakes(self) -> None:
        plan = _plan(CASES[("ST-POL23-005", 1)])
        self.assertIn(_TEMPO_CHECK, plan.completion_checks)
        self.assertNotIn("common_mistakes", plan.optional_sections)
        self.assertEqual(
            plan.optional_sections,
            tuple(section for section in LEGACY_FIRST_STAGE_SECTIONS if section != "common_mistakes"),
        )

    def test_confusion_alone_keeps_all_optional_sections(self) -> None:
        message = CASES[("ST-POL23-002", 2)]
        enabled = _plan(message)
        with mock.patch.dict(os.environ, {"AI_PLANNER_TEMPO_CHECKS": "off"}):
            disabled = _plan(message)
        self.assertIn(_CONFUSION_CHECK, enabled.completion_checks)
        self.assertNotIn(_TEMPO_CHECK, enabled.completion_checks)
        self.assertEqual(enabled.optional_sections, disabled.optional_sections)

    def test_enabled_by_default(self) -> None:
        with mock.patch.dict(os.environ):
            os.environ.pop("AI_PLANNER_TEMPO_CHECKS", None)
            checks = _plan(CASES[("ST-POL23-008", 2)]).completion_checks
        self.assertIn(_TEMPO_CHECK, checks)
        self.assertIn(_CONFUSION_CHECK, checks)

    def test_all_off_values_restore_legacy_plan(self) -> None:
        keys = tuple(dict.fromkeys((*TEMPO_CASES, *CONFUSION_CASES)))
        messages = [CASES[key] for key in keys] + list(NO_CHECKS)
        enabled_plans = [asdict(_plan(message)) for message in messages]
        with mock.patch.dict(os.environ, {"AI_PLANNER_TEMPO_CHECKS": "0"}):
            legacy_plans = [asdict(_plan(message)) for message in messages]
            self.assertEqual(
                _plan(CASES[("ST-POL23-005", 1)]).optional_sections,
                LEGACY_FIRST_STAGE_SECTIONS,
            )

        for message, enabled, legacy in zip(messages, enabled_plans, legacy_plans):
            with self.subTest(message=message, comparison="enabled"):
                expected = dict(legacy)
                expected["completion_checks"] = tuple(
                    check for check in enabled["completion_checks"]
                    if check not in {_TEMPO_CHECK, _CONFUSION_CHECK}
                )
                self.assertEqual(expected["completion_checks"], legacy["completion_checks"])
                if _TEMPO_CHECK in enabled["completion_checks"]:
                    expected["optional_sections"] = tuple(
                        section for section in legacy["optional_sections"] if section != "common_mistakes"
                    )
                normalized = dict(enabled)
                normalized["completion_checks"] = expected["completion_checks"]
                self.assertEqual(normalized, expected)

        for value in ("0", "false", "no", "off", " 0 ", " FaLsE ", " NO ", " OFF "):
            with mock.patch.dict(os.environ, {"AI_PLANNER_TEMPO_CHECKS": value}):
                for message, expected in zip(messages, legacy_plans):
                    with self.subTest(value=value, message=message):
                        plan = _plan(message)
                        self.assertNotIn(_TEMPO_CHECK, plan.completion_checks)
                        self.assertNotIn(_CONFUSION_CHECK, plan.completion_checks)
                        self.assertEqual(asdict(plan), expected)

    def test_code_works_and_casual_intents_skip_both_checks(self) -> None:
        message = CASES[("ST-POL23-008", 2)]
        for intent, expected in (("TASK_QUERY", "works_data"), ("CASUAL_CHAT", "casual")):
            with self.subTest(intent=intent):
                route = replace(classify_message(message), intent=intent)
                plan = build_response_plan(message, route)
                self.assertEqual(plan.response_intent, expected)
                self.assertNotIn(_TEMPO_CHECK, plan.completion_checks)
                self.assertNotIn(_CONFUSION_CHECK, plan.completion_checks)
        code_plan = _plan("Saya masih bingung. Satu konsep dulu untuk kode ini.\n```python\nprint(x)\n```")
        self.assertEqual(code_plan.response_intent, "code")
        self.assertNotIn(_TEMPO_CHECK, code_plan.completion_checks)
        self.assertNotIn(_CONFUSION_CHECK, code_plan.completion_checks)

    def test_code_payload_cannot_trigger_checks_on_explanation_intent(self) -> None:
        for payload in (
            "```python\ntext = 'Masih bingung; satu tahap dulu'\n```",
            "const text = 'Masih bingung; satu tahap dulu';",
        ):
            with self.subTest(payload=payload):
                plan = _plan("Jelaskan inflasi.\n" + payload)
                self.assertEqual(plan.response_intent, "explanation")
                self.assertNotIn(_TEMPO_CHECK, plan.completion_checks)
                self.assertNotIn(_CONFUSION_CHECK, plan.completion_checks)

    def test_prose_signals_survive_code_payload(self) -> None:
        for payload in ("```python\nprint(1 + 1)\n```", "const total = 1 + 1;"):
            with self.subTest(payload=payload):
                plan = _plan("Jelaskan inflasi. Saya masih bingung, satu konsep dulu.\n" + payload)
                self.assertEqual(plan.response_intent, "explanation")
                self.assertIn(_TEMPO_CHECK, plan.completion_checks)
                self.assertIn(_CONFUSION_CHECK, plan.completion_checks)

    def test_staged_request_cue_variations_ignore_case(self) -> None:
        messages = (
            "Satu tahap per giliran.", "Satu bagian dulu.", "Satu langkah saja.",
            "Satu konsep setiap giliran.", "Satu topik tiap giliran.", "Satu bab sekali jalan.",
            "Jangan lanjut dulu.", "Belum bahas lagi rumus dulu.",
            "Jangan tambahkan satu dua tiga empat dulu.", "Belum siap masuk ke pembuktian.",
            "Berhenti di langkah satu.", "Contoh saja dulu.",
            "Fokus pada penyebut dulu.", "Fokus ke arti gradien dulu.", "Fokus di aset dulu.",
            "Lanjut tahap berikutnya.", "Lanjutkan ke bagian berikutnya.",
            "Lanjutkan langkah berikutnya.", "Lanjut ke rumus.", "Baru sekarang masuk ke rumusnya.",
        )
        for message in messages:
            with self.subTest(message=message):
                self.assertTrue(_is_staged_request(message))
                self.assertTrue(_is_staged_request(message.upper()))
        for message in ("Lanjutkan", "Jelaskan langkah menyusun argumen esai.", "Satu tahap lengkap."):
            with self.subTest(message=message):
                self.assertFalse(_is_staged_request(message))

    def test_confusion_cue_variations_ignore_case(self) -> None:
        messages = (
            "Masih bingung.", "Masih belum paham.", "Masih belum mengerti.",
            "Masih belum menangkap.", "Masih belum jelas.", "Masih abstrak.",
            "Masih tertukar.", "Masih ragu.", "Belum paham.", "Belum mengerti.",
            "Belum menangkap.", "Belum nangkep.", "Ngeblank.", "Masih ngeblank.",
            "Tidak paham.", "Nggak ngerti.", "Gak mengerti.", "Ga paham.", "Kurang ngerti.",
            "Pakai cara lain.", "Terlalu banyak istilah.", "Terlalu abstrak.",
            "Still confused.", "Don't get it.", "Dont get it.",
        )
        for message in messages:
            with self.subTest(message=message):
                self.assertTrue(_is_confusion(message))
                self.assertTrue(_is_confusion(message.upper()))
        for message in ("Saya sudah paham.", "Satu tahap dulu.", "Lanjutkan"):
            with self.subTest(message=message):
                self.assertFalse(_is_confusion(message))


if __name__ == "__main__":
    unittest.main()
