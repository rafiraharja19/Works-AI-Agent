"""Tes aturan heading minimal tiga blok Phase 222 / RULE-035 (tanpa jaringan).

Jalankan dari Backend/ai: GEMINI_API_KEY=x python -m unittest test_heading_granularity
"""

import json
import os
import unittest
from pathlib import Path
from unittest import mock

from response_planner import _HEADING_GRANULARITY_CHECK, build_response_plan
from router import classify_message

CASES = {
    case["id"]: case
    for case in (
        json.loads(line)
        for line in (Path(__file__).parent / "evaluation" / "style_cases.jsonl").read_text(encoding="utf-8").splitlines()
        if line.strip()
    )
}

WITH_HEADINGS = (
    "Jelaskan cara kerja fotosintesis",
    CASES["ST-POL21-005"]["turns"][0],
    "Bagaimana cara membuat presentasi yang menarik untuk tugas kuliah?",
)
WITHOUT_HEADINGS = (
    "Ibu kota Jepang apa?",
    "Berapa 7 dikali 8?",
    "Jelaskan fotosintesis maksimal 50 kata",
    "Halo, apa kabar?",
    "Apa tugas saya besok?",
)


def _plan(message: str):
    return build_response_plan(message, classify_message(message))


class HeadingGranularityTests(unittest.TestCase):
    def test_check_added_when_plan_uses_headings(self):
        for message in WITH_HEADINGS:
            with self.subTest(message=message):
                plan = _plan(message)
                self.assertTrue(plan.use_headings)
                self.assertIn(_HEADING_GRANULARITY_CHECK, plan.completion_checks)

    def test_no_check_without_headings(self):
        for message in WITHOUT_HEADINGS:
            with self.subTest(message=message):
                plan = _plan(message)
                self.assertFalse(plan.use_headings)
                self.assertNotIn(_HEADING_GRANULARITY_CHECK, plan.completion_checks)

    def test_flag_off_removes_check(self):
        with mock.patch.dict(os.environ, {"AI_PLANNER_HEADING_GRANULARITY": "off"}):
            for message in (*WITH_HEADINGS, *WITHOUT_HEADINGS):
                with self.subTest(message=message):
                    self.assertNotIn(_HEADING_GRANULARITY_CHECK, _plan(message).completion_checks)

    def test_check_names_three_block_minimum_and_bold_label(self):
        self.assertIn("at least three blocks", _HEADING_GRANULARITY_CHECK)
        self.assertIn("**Langkah berikutnya:**", _HEADING_GRANULARITY_CHECK)
        self.assertIn("never use a `#` title", _HEADING_GRANULARITY_CHECK)


if __name__ == "__main__":
    unittest.main()
