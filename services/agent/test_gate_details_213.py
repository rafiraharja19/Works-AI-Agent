"""Fase 21.3 (D3-13, D3-24, D3-26, D3-33): rincian gerbang, kutipan, zona waktu, tipe file."""

import os
import types
import unittest
from datetime import date
from unittest import mock

import chat_file_memory
import prompt_builder
import quality_gate as qg


class StripReferencesTests(unittest.TestCase):
    def test_table(self):
        cases = [
            ("Lihat [dokumen](https://a.example/x) dan [1].", "Lihat dokumen dan."),
            ("```python\nurl = 'https://a.example'\nx = arr[1]\n```", "```python\nurl = 'https://a.example'\nx = arr[1]\n```"),
            ("Gunakan `arr[1]` lalu lihat [2]", "Gunakan `arr[1]` lalu lihat"),
            ("Teks https://b.example/y biasa", "Teks  biasa"),
        ]
        for source, expected in cases:
            with self.subTest(source=source):
                self.assertEqual(qg.strip_unsourced_references(source), expected)


class FutureDateTests(unittest.TestCase):
    PLAN = types.SimpleNamespace(completion_checks=("QUOTE SNAPSHOT",))
    TODAY = date(2026, 10, 31)

    def check(self, answer):
        return qg._quote_no_future_date_check(answer, self.PLAN, self.TODAY)

    def test_table(self):
        cases = [
            ("Kurs per 5 Desember 2026 adalah Rp16.000.", True),  # tanggal kutipan di masa depan = salah
            ("Kurs per 30 Oktober 2026 adalah Rp16.000.", False),
            ("Kontrak jatuh tempo 15 Desember 2026, kurs saat ini Rp16.000.", False),
            ("The contract will expire on 15 December 2026. Rate on 30 October 2026 is 16,000.", False),
            ("Rilis berikutnya dijadwalkan 20 November 2026.", False),
        ]
        for answer, flagged in cases:
            with self.subTest(answer=answer):
                self.assertEqual(bool(self.check(answer)), flagged)


class CitationRangeTests(unittest.TestCase):
    def test_no_floor_of_eight(self):
        ev = qg.ToolEvidence(web_results=3)
        by = {c.code: c for c in qg._citation_check("Fakta ini [5].", ev, "current_web")}
        self.assertIn("citation_range", by)
        self.assertFalse(by["citation_range"].ok)
        ok = {c.code: c for c in qg._citation_check("Fakta ini [2].", ev, "current_web")}
        self.assertTrue(ok["citation_range"].ok)


class DatetimeLineTests(unittest.TestCase):
    def test_default_is_wib(self):
        with mock.patch.dict(os.environ, {}, clear=False):
            os.environ.pop("WORKS_UTC_OFFSET_HOURS", None)
            self.assertIn("WIB, UTC+7", prompt_builder._format_datetime_line())

    def test_configurable_and_invalid_falls_back(self):
        with mock.patch.dict(os.environ, {"WORKS_UTC_OFFSET_HOURS": "9"}):
            self.assertIn("UTC+9", prompt_builder._format_datetime_line())
        with mock.patch.dict(os.environ, {"WORKS_UTC_OFFSET_HOURS": "banana"}):
            self.assertIn("WIB, UTC+7", prompt_builder._format_datetime_line())
        with mock.patch.dict(os.environ, {"WORKS_UTC_OFFSET_HOURS": "99"}):
            self.assertIn("WIB, UTC+7", prompt_builder._format_datetime_line())


class DigestPromptTests(unittest.TestCase):
    def test_not_forced_to_indonesian(self):
        self.assertNotIn("dalam bahasa Indonesia,", chat_file_memory.DIGEST_PROMPT)
        self.assertIn("bahasa yang dipakai file", chat_file_memory.DIGEST_PROMPT)


if __name__ == "__main__":
    unittest.main()
