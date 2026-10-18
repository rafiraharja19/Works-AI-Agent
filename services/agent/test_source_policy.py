"""Tes kebijakan sumber bertingkat (Phase 7): official, secondary, stale, conflicting, single-source, kosong.

Jalankan: python -m unittest test_source_policy (dari Backend/ai)
"""

import unittest
from datetime import date

from source_policy import (
    DISCLOSURE_CONFLICT_RE,
    DISCLOSURE_SINGLE_SOURCE_RE,
    DISCLOSURE_STALE_RE,
    LEVEL_PRIMARY_CREDIBLE,
    LEVEL_PRIMARY_INDEPENDENT,
    LEVEL_SINGLE_PRIMARY,
    TIER_CREDIBLE,
    TIER_OFFICIAL,
    TIER_OTHER,
    annotate_results,
    assess_sources,
    classify_source_tier,
    newest_date,
    parse_dates,
    required_level,
)

TODAY = date(2026, 9, 25)


def result(url, title="", snippet=""):
    return {"title": title, "url": url, "domain": url.split("/")[2], "snippet": snippet}


class TierTests(unittest.TestCase):
    def test_tiers(self):
        self.assertEqual(classify_source_tier("https://www.bi.go.id/id/x"), TIER_OFFICIAL)
        self.assertEqual(classify_source_tier("https://www.ftc.gov/news"), TIER_OFFICIAL)
        self.assertEqual(classify_source_tier("https://ai.google.dev/gemini-api/docs/pricing"), TIER_OFFICIAL)
        self.assertEqual(classify_source_tier("https://kompas.com/a"), TIER_CREDIBLE)
        self.assertEqual(classify_source_tier("https://ui.ac.id/x"), TIER_CREDIBLE)
        self.assertEqual(classify_source_tier("https://randomblog.example.net/p"), TIER_OTHER)

    def test_requested_domain_counts_as_primary(self):
        self.assertEqual(classify_source_tier("https://nodejs.org/en/about/releases", ["nodejs.org"]), TIER_OFFICIAL)
        self.assertEqual(classify_source_tier("https://nodejs.org/en/about/releases"), TIER_OTHER)


class DateTests(unittest.TestCase):
    def test_parse_formats(self):
        self.assertEqual(newest_date("Rapat 21 Juli 2026 dan 2026-08-19"), date(2026, 8, 19))
        self.assertEqual(newest_date("Published July 21, 2026"), date(2026, 7, 21))
        self.assertEqual(newest_date("dirilis 05/03/2025"), date(2025, 3, 5))
        self.assertEqual(newest_date("Data Juli 2026"), date(2026, 7, 1))
        self.assertEqual(parse_dates("tidak ada tanggal, angka 12345"), [])

    def test_invalid_dates_are_ignored(self):
        self.assertEqual(parse_dates("31/02/2026 dan 2026-13-40"), [])


class RequiredLevelTests(unittest.TestCase):
    def test_levels(self):
        self.assertEqual(required_level("siapa CEO Tokopedia", "low"), LEVEL_SINGLE_PRIMARY)
        self.assertEqual(required_level("berapa harga tiket ke Bali", "low"), LEVEL_PRIMARY_CREDIBLE)
        self.assertEqual(required_level("aturan visa Jepang", "high"), LEVEL_PRIMARY_INDEPENDENT)


class AssessmentTests(unittest.TestCase):
    def assess(self, results, message="siapa CEO Tokopedia", risk="low"):
        return assess_sources(results, message=message, risk=risk, today=TODAY)

    def test_official_source_meets_low_risk_policy(self):
        a = self.assess([result("https://www.tokopedia.com/about", "CEO 2026", "CEO adalah X 21 Juli 2026")], message="siapa CEO Tokopedia")
        self.assertFalse(a.meets_policy)  # tokopedia.com bukan resmi menurut daftar dan bukan kredibel
        a = self.assess([result("https://www.bi.go.id/x", "BI", "Juli 2026")])
        self.assertTrue(a.meets_policy)

    def test_decision_claim_needs_primary_plus_credible(self):
        official_only = self.assess([result("https://www.bi.go.id/x", "harga", "Juli 2026")], message="berapa harga tiket")
        self.assertFalse(official_only.meets_policy)
        self.assertIn("satu sumber", " ".join(official_only.notes))
        both = self.assess(
            [result("https://www.kai.id/x", "t", "2026"), result("https://kompas.com/y", "t", "2026")],
            message="berapa harga tiket",
        )
        self.assertFalse(both.meets_policy)  # kai.id tidak dikenal sebagai resmi
        good = self.assess(
            [result("https://www.bi.go.id/x", "t", "2026"), result("https://kompas.com/y", "t", "2026")],
            message="berapa tarif denda",
        )
        self.assertTrue(good.meets_policy)

    def test_high_risk_needs_independent_source(self):
        single = self.assess([result("https://www.imigrasi.go.id/a", "visa", "Juli 2026")], "aturan visa", "high")
        self.assertFalse(single.meets_policy)
        self.assertIn("satu sumber", " ".join(single.notes))
        double = self.assess(
            [result("https://www.imigrasi.go.id/a", "visa", "Juli 2026"), result("https://kompas.com/b", "visa", "Juli 2026")],
            "aturan visa",
            "high",
        )
        self.assertTrue(double.meets_policy)

    def test_stale_results_are_flagged_only_when_old(self):
        stale = self.assess([result("https://www.bi.go.id/x", "BI-Rate", "keputusan 19 Maret 2023")])
        self.assertTrue(stale.stale)
        self.assertEqual(stale.newest_visible_date, "2023-03-19")
        fresh = self.assess([result("https://www.bi.go.id/x", "BI-Rate", "keputusan 19 Agustus 2026")])
        self.assertFalse(fresh.stale)

    def test_conflicting_percentages_are_flagged(self):
        a = self.assess(
            [result("https://www.bi.go.id/x", "BI-Rate", "5,75%"), result("https://kompas.com/y", "BI Rate", "naik jadi 6%")],
            message="suku bunga acuan",
        )
        self.assertTrue(a.possible_conflict)
        agree = self.assess(
            [result("https://www.bi.go.id/x", "BI-Rate", "5,75%"), result("https://kompas.com/y", "BI Rate", "tetap 5.75 persen")],
            message="suku bunga acuan",
        )
        self.assertFalse(agree.possible_conflict)

    def test_missing_results_never_meet_policy(self):
        a = self.assess([])
        self.assertFalse(a.meets_policy)
        self.assertEqual(a.total, 0)

    def test_annotation_adds_audit_metadata(self):
        [item] = annotate_results([result("https://www.bi.go.id/x", "BI", "21 Juli 2026")])
        self.assertEqual(item["source_tier"], TIER_OFFICIAL)
        self.assertEqual(item["date_hint"], "2026-07-21")
        self.assertTrue(item["retrieved_at"].endswith("Z"))


class DisclosureRegexTests(unittest.TestCase):
    def test_single_source_phrases(self):
        for text in ("Hal ini hanya terkonfirmasi satu sumber.", "Belum ditemukan sumber independen.", "single-source"):
            with self.subTest(text=text):
                self.assertTrue(DISCLOSURE_SINGLE_SOURCE_RE.search(text))
        self.assertFalse(DISCLOSURE_SINGLE_SOURCE_RE.search("BI-Rate 5,75% [1]."))

    def test_stale_and_conflict_phrases(self):
        self.assertTrue(DISCLOSURE_STALE_RE.search("Per 19 Agustus 2026 suku bunga 5,75%."))
        self.assertTrue(DISCLOSURE_STALE_RE.search("Data ini mungkin sudah usang."))
        self.assertTrue(DISCLOSURE_CONFLICT_RE.search("Kedua sumber menyebut angka yang berbeda."))
        self.assertFalse(DISCLOSURE_CONFLICT_RE.search("BI-Rate 5,75%."))


if __name__ == "__main__":
    unittest.main()
