"""Fase 21.3 (AB-03-01, AB-03-02): gerbang kualitas bekerja untuk pengguna berbahasa Inggris; matriks ID/EN dan templat mengikuti bahasa jawaban."""

import unittest

import quality_gate as qg
from source_policy import DISCLOSURE_CONFLICT_RE, DISCLOSURE_SINGLE_SOURCE_RE, DISCLOSURE_STALE_RE

# (regex, kalimat yang HARUS cocok, kalimat yang TIDAK boleh cocok)
MATRIX = [
    (qg._UNVERIFIED_RE, [
        "Tidak dapat diverifikasi saat ini.", "Belum terverifikasi.",
        "I could not verify the current price.", "This has not been verified.", "The figure may have changed.",
        "It might be outdated.", "The page did not show a date.", "A search issue prevented access.",
    ], ["The visa fee is 100 dollars.", "Saya senang membantu."]),
    (qg._CHANGE_CAVEAT_RE, [
        "Aturan ini dapat berubah sewaktu-waktu.", "Harga bisa berubah.",
        "Rules may change at any time.", "This is subject to change.", "The data could be out of date.", "It is no longer current.",
    ], ["The visa fee is 100 dollars.", "Terima kasih."]),
    (qg._FRESHNESS_RE, [
        "Periksa sumber resmi.", "Per 2026 harga belum terkini.",
        "Please check the official website.", "Prices are subject to change.", "I could not verify this.", "It is not listed.",
    ], ["The sky is blue.", "Langit berwarna biru."]),
    (qg._UNCERTAINTY_RE, [
        "Konsultasikan dengan dokter.", "Hubungi layanan darurat.", "Pastikan ke sumber resmi.",
        "Consult a doctor before taking it.", "Contact your local emergency number.", "This is not medical advice.",
        "Double-check with the embassy.", "Seek medical attention right away.",
    ], ["The sky is blue.", "Langit berwarna biru."]),
    (DISCLOSURE_SINGLE_SOURCE_RE, [
        "Ini hanya satu sumber.", "Belum terkonfirmasi oleh sumber resmi.",
        "This is only one source.", "It is unconfirmed.", "This has not been confirmed by an official source.", "No independent confirmation was found.",
    ], ["The sky is blue.", "Langit berwarna biru."]),
    (DISCLOSURE_STALE_RE, [
        "Per 3 Maret 2026, mungkin sudah berubah.", "Data ini mungkin usang.",
        "As of March 2026 this may be outdated.", "The newest visible date is 2022.", "It may no longer be current.",
    ], ["The sky is blue.", "Langit berwarna biru."]),
    (DISCLOSURE_CONFLICT_RE, [
        "Sumber saling berbeda.", "The sources disagree.", "The figures are inconsistent.", "Sources conflict on this.",
    ], ["The sky is blue.", "Langit berwarna biru."]),
]


class MatrixTests(unittest.TestCase):
    def test_every_regex_recognises_both_languages_and_stays_quiet_on_plain_text(self):
        for pattern, positives, negatives in MATRIX:
            for text in positives:
                with self.subTest(regex=pattern.pattern[:40], text=text):
                    self.assertIsNotNone(pattern.search(text))
            for text in negatives:
                with self.subTest(regex=pattern.pattern[:40], negative=text):
                    self.assertIsNone(pattern.search(text))


class LanguageDetectionTests(unittest.TestCase):
    def test_detection(self):
        self.assertTrue(qg.answer_is_english("You can check the official site, but it may change and you should verify it."))
        self.assertFalse(qg.answer_is_english("Anda dapat memeriksa situs resmi, tetapi bisa berubah dan perlu diverifikasi."))
        self.assertFalse(qg.answer_is_english(""))
        self.assertFalse(qg.answer_is_english("OK"))  # terlalu pendek: bawaan lama (Indonesia)


class TemplateTests(unittest.TestCase):
    def failures(self, *codes):
        return [qg.CheckResult(code, qg.SEVERITY_HARD, False, "") for code in codes]

    def test_blocked_text_follows_the_answer_language(self):
        english = qg.blocked_text("the calculation is inconsistent", "high_risk", None, english=True)
        self.assertIn("I can't give a definite answer", english)
        self.assertNotIn("Saya belum", english)
        self.assertIn("Saya belum dapat", qg.blocked_text("x", "high_risk", None))

    def test_notes_in_english_satisfy_the_same_checks_they_are_meant_to_fix(self):
        ev = qg.ToolEvidence(web_assessment={"official": 0})
        note = qg.disclosure_notes(self.failures("single_source_disclosure", "stale_disclosure", "freshness_warning"), ev, english=True)
        self.assertIn("> Note:", note)
        self.assertNotIn("Catatan", note)
        self.assertTrue(DISCLOSURE_SINGLE_SOURCE_RE.search(note))
        self.assertTrue(DISCLOSURE_STALE_RE.search(note))
        self.assertTrue(qg._FRESHNESS_RE.search(note))
        self.assertTrue(qg._UNVERIFIED_RE.search(note) and qg._CHANGE_CAVEAT_RE.search(note))

    def test_indonesian_notes_unchanged(self):
        ev = qg.ToolEvidence(web_assessment={"official": 0})
        note = qg.disclosure_notes(self.failures("freshness_warning"), ev)
        self.assertIn("Catatan", note)

    def test_reasons_follow_language(self):
        failures = self.failures("calculation")
        self.assertIn("inconsistent", qg._reasons(failures, english=True))
        self.assertIn("tidak konsisten", qg._reasons(failures))

    def test_finalize_blocks_an_english_answer_with_an_english_message(self):
        gate = qg.GateDecision(qg.GATE_BUFFERED)
        checks = [qg.CheckResult("calculation", qg.SEVERITY_HARD, False, "")]
        verification = qg.Verification(qg.STATUS_NOT_VERIFIED) if hasattr(qg, "Verification") else None
        text, report = qg.finalize(gate, "You can pay the fee online and the total is 120 dollars for this case.", checks, verification, repaired=False, risk="high", task_class="high_risk")
        self.assertEqual(report.outcome, qg.OUTCOME_BLOCKED)
        self.assertIn("I can't give a definite answer", text)
        text_id, _ = qg.finalize(gate, "Anda dapat membayar biaya secara daring dan totalnya adalah 120 dolar untuk kasus ini.", checks, verification, repaired=False, risk="high", task_class="high_risk")
        self.assertIn("Saya belum dapat", text_id)


if __name__ == "__main__":
    unittest.main()
