"""Tes anggaran pencarian per permintaan dan petunjuk hasil buruk."""

import unittest
from datetime import datetime

from tools_web_search import WebSearchSession, assess_results


def result(title, snippet, url="https://example.com/x"):
    return {"title": title, "snippet": snippet, "url": url, "domain": "example.com"}


class AssessResultsTests(unittest.TestCase):
    def test_empty_results_are_flagged(self):
        self.assertIsNotNone(assess_results("X Corp FTC petition", {"results": []}))

    def test_off_topic_results_are_flagged(self):
        resp = {"results": [result("Cara menggunakan kembali iPod", "iPod lama untuk musik")]}
        self.assertIn("tidak relevan", assess_results("X Corp FTC petition reopen", resp))

    def test_relevant_results_pass(self):
        resp = {"results": [result("X Corp FTC petition", "X Corp filed a petition with the FTC to reopen the order")]}
        self.assertIsNone(assess_results("X Corp FTC petition reopen", resp))

    def test_outdated_for_recency_query(self):
        resp = {"results": [result("BI-Rate", "BI Rate 5,25% RDG 16 Juli 2025")]}
        hint = assess_results("BI-Rate terbaru", resp, now=datetime(2026, 9, 25))
        self.assertIn("2025", hint)

    def test_missing_acronym_anchor_is_flagged(self):
        resp = {"results": [result("Petisi trademark Twitter", "petisi X Corp merek dagang Twitter di USPTO")]}
        self.assertIn("tidak relevan", assess_results("petisi X Corp kepada FTC", resp))

    def test_single_stray_fresh_year_does_not_hide_outdated_results(self):
        resp = {"results": [result("BI-Rate", "BI Rate 5,25% Juli 2025"), result("BI-Rate 2024", "BI Rate naik 2024"),
                            result("Rate", "BI Rate promo 1 Oktober 2026"), result("BI Rate", "BI Rate 2023")]}
        self.assertIn("usang", assess_results("BI-Rate terbaru", resp, now=datetime(2026, 9, 25)) or "")

    def test_current_year_is_not_outdated(self):
        resp = {"results": [result("BI-Rate", "BI Rate 5,75% RDG 18 Juni 2026")]}
        self.assertIsNone(assess_results("BI-Rate terbaru", resp, now=datetime(2026, 9, 25)))

    def test_no_recency_word_no_outdated_hint(self):
        resp = {"results": [result("Sejarah BI-Rate", "BI Rate pada 2019")]}
        self.assertIsNone(assess_results("sejarah BI-Rate", resp, now=datetime(2026, 9, 25)))


class SessionTests(unittest.TestCase):
    def make(self, responses, **kwargs):
        calls = []

        def fn(query, include_images=False, include_domains=None, search_depth="basic"):
            calls.append((query, include_domains, search_depth))
            return responses[min(len(calls) - 1, len(responses) - 1)]

        kwargs.setdefault("auto_second", False)
        kwargs.setdefault("auto_extract", False)
        return WebSearchSession(search_fn=fn, **kwargs), calls

    def test_third_call_is_refused(self):
        good = {"results": [result("BI-Rate", "BI-Rate terbaru 2026")]}
        session, calls = self.make([good])
        for _ in range(2):
            resp, _s = session.dispatch("web_search", {"query": "BI-Rate 2026"})
            self.assertNotIn("error", resp)
        resp, _s = session.dispatch("web_search", {"query": "BI-Rate lagi"})
        self.assertIn("Batas pencarian", resp["error"])
        self.assertEqual(resp["results"], [])
        self.assertEqual(len(calls), 2)

    def test_first_call_gets_hint_when_irrelevant(self):
        session, _ = self.make([{"results": [result("Resep nasi goreng", "bumbu")]}])
        resp, _s = session.dispatch("web_search", {"query": "X Corp FTC petition"})
        self.assertIn("note", resp)

    def test_second_call_gets_no_hint_and_domains_use_advanced_depth(self):
        session, calls = self.make([{"results": [result("Resep", "bumbu")]}])
        session.dispatch("web_search", {"query": "X Corp FTC petition"})
        resp, _s = session.dispatch("web_search", {"query": "X Corp FTC petition", "domains": ["ftc.gov", "bad domain"]})
        self.assertNotIn("note", resp)
        self.assertEqual(calls[1], ("X Corp FTC petition", ["ftc.gov"], "advanced"))
        self.assertEqual(calls[0][2], "basic")

    def test_photo_request_forces_include_images_once(self):
        calls = []

        def fn(query, include_images=False, include_domains=None, search_depth="basic"):
            calls.append(include_images)
            return {"results": [result("B-52 photo", "B-52 bomber photo")]}

        session = WebSearchSession(search_fn=fn, user_message="Coba kamu cari fotonya", auto_second=False, auto_extract=False)
        session.dispatch("web_search", {"query": "Boeing B-52 bomber"})
        session.dispatch("web_search", {"query": "Boeing B-52 bomber photo"})
        self.assertEqual(calls, [True, False])

    def test_no_photo_word_keeps_include_images_off(self):
        session, calls = self.make([{"results": [result("BI-Rate", "BI-Rate terbaru 2026")]}], user_message="BI-Rate terbaru?")
        session.dispatch("web_search", {"query": "BI-Rate 2026"})
        self.assertEqual(calls[0][2], "basic")
        self.assertFalse(session._images_requested)

    def test_empty_query_and_unknown_tool(self):
        session, calls = self.make([{"results": []}])
        self.assertIn("error", session.dispatch("web_search", {"query": " "})[0])
        self.assertIn("error", session.dispatch("other", {"query": "x"})[0])
        self.assertEqual(calls, [])

    def test_auto_second_search_merges_and_does_not_use_model_budget(self):
        bad = {"results": [result("Resep nasi goreng", "bumbu", "https://a.com/1")]}
        good = {"results": [result("X Corp FTC petition", "X Corp petition to the FTC", "https://ftc.gov/x")]}
        session, calls = self.make([bad, good], auto_second=True)
        resp, _s = session.dispatch("web_search", {"query": "X Corp FTC petition"})
        self.assertEqual([r["url"] for r in resp["results"]], ["https://ftc.gov/x", "https://a.com/1"])
        self.assertTrue(resp["auto_second_search"])
        self.assertNotIn("note", resp)
        self.assertEqual(calls[1][2], "advanced")
        self.assertEqual(session.calls, 1)

    def test_auto_second_keeps_note_when_still_bad(self):
        bad = {"results": [result("Resep nasi goreng", "bumbu", "https://a.com/1")]}
        session, _ = self.make([bad], auto_second=True)
        resp, _s = session.dispatch("web_search", {"query": "X Corp FTC petition"})
        self.assertIn("note", resp)

    def test_page_extract_for_when_questions_from_official_host_once(self):
        good = {"results": [
            result("Berita", "BI-Rate 2026", "https://detik.com/x"),
            result("Siaran pers BI-Rate 2026", "BI-Rate 2026", "https://www.bi.go.id/rdg"),
        ]}
        extracted = []

        def ext(url, query):
            extracted.append((url, query))
            return "RDG 17-18 Juni 2026 menaikkan BI-Rate"

        session, _ = self.make([good], user_message="Berapa BI-Rate terbaru dan kapan mulai berlaku?", auto_extract=True, extract_fn=ext)
        resp, _s = session.dispatch("web_search", {"query": "BI-Rate 2026"})
        self.assertEqual(resp["page_extract"]["url"], "https://www.bi.go.id/rdg")
        resp2, _s = session.dispatch("web_search", {"query": "BI-Rate 2026 RDG"})
        self.assertNotIn("page_extract", resp2)
        self.assertEqual(len(extracted), 1)

    def test_citation_numbers_continue_across_calls_and_reuse_urls(self):
        r1 = {"results": [result("A", "BI-Rate 2026", "https://a.com/1"), result("B", "BI-Rate 2026", "https://b.com/2")]}
        r2 = {"results": [result("B", "BI-Rate 2026", "https://b.com/2"), result("C", "BI-Rate 2026", "https://c.com/3")]}
        session, _ = self.make([r1, r2])
        first, _s = session.dispatch("web_search", {"query": "BI-Rate 2026"})
        second, _s = session.dispatch("web_search", {"query": "BI-Rate 2026 RDG"})
        self.assertEqual([r["n"] for r in first["results"]], [1, 2])
        self.assertEqual([r["n"] for r in second["results"]], [2, 3])

    def test_no_extract_without_when_or_official_host(self):
        good = {"results": [result("Berita", "BI-Rate 2026", "https://detik.com/x")]}
        session, _ = self.make([good], user_message="kapan mulai berlaku", auto_extract=True, extract_fn=lambda u, q: "x")
        self.assertNotIn("page_extract", session.dispatch("web_search", {"query": "BI-Rate 2026"})[0])
        good2 = {"results": [result("Berita", "BI-Rate 2026", "https://www.bi.go.id/x")]}
        session2, _ = self.make([good2], user_message="siapa CEO", auto_extract=True, extract_fn=lambda u, q: "x")
        self.assertNotIn("page_extract", session2.dispatch("web_search", {"query": "BI-Rate 2026"})[0])


if __name__ == "__main__":
    unittest.main()
