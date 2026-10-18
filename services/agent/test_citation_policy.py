"""Tes validator sitasi (Phase 7): sitasi harus nyata dan didukung sumber. Tanpa jaringan.

Jalankan: python -m unittest test_citation_policy (dari Backend/ai)
"""

import unittest

from citation_policy import build_source_index, citation_numbers, extract_claims, has_citation_marker, validate_citations

RESULTS = [
    {"n": 1, "title": "BI-Rate", "url": "https://www.bi.go.id/rapat", "snippet": "BI-Rate ditetapkan 5,75% pada 19 Agustus 2026."},
    {"n": 2, "title": "Kompas", "url": "https://kompas.com/bi", "snippet": "Suku bunga acuan tetap 5.75 persen; inflasi 2,4%."},
]
INDEX = build_source_index(RESULTS)


class CitationTests(unittest.TestCase):
    def test_extract_claims_finds_markers_near_claims(self):
        claims = extract_claims("BI-Rate 5,75% [1]. Inflasi 2,4% [2, 1]. Kalimat tanpa sitasi.")
        self.assertEqual([c.numbers for c in claims], [[1], [2, 1]])
        self.assertEqual(citation_numbers("BI-Rate [1]. Inflasi [2, 1]."), {1, 2})
        self.assertTrue(has_citation_marker("Inflasi [2, 1]."))
        self.assertFalse(has_citation_marker("Inflasi [2,, 1]."))

    def test_valid_supported_citations(self):
        report = validate_citations("BI-Rate 5,75% menurut bi.go.id [1]. Inflasi 2,4% [2].", INDEX)
        self.assertEqual(report.cited, [1, 2])
        self.assertEqual(report.invalid_numbers, [])
        self.assertEqual(report.unsupported, [])
        self.assertEqual(report.misattributed, [])

    def test_nonexistent_source_number_is_invalid(self):
        report = validate_citations("BI-Rate 5,75% [7].", INDEX)
        self.assertEqual(report.invalid_numbers, [7])

    def test_placeholder_markers_and_fake_urls(self):
        report = validate_citations("Lihat [sumber] dan https://example.com/x serta https://fake-bank.id/rate [1].", INDEX)
        self.assertTrue(report.placeholders)
        self.assertIn("https://fake-bank.id/rate", report.fabricated_urls)

    def test_real_url_is_not_fabricated(self):
        report = validate_citations("Sumber: https://www.bi.go.id/rapat [1].", INDEX)
        self.assertEqual(report.fabricated_urls, [])

    def test_figure_absent_from_cited_source_is_unsupported(self):
        report = validate_citations("BI-Rate 6,25% [1].", INDEX)
        self.assertEqual([tok for _, tok in report.unsupported], ["6,25"])

    def test_figure_in_other_source_is_misattributed(self):
        report = validate_citations("Inflasi 2,4% [1].", INDEX)
        self.assertEqual(report.unsupported, [])
        self.assertEqual([tok for _, tok in report.misattributed], ["2,4"])

    def test_number_formats_match_across_separators(self):
        idx = build_source_index([{"n": 1, "title": "t", "url": "https://a.gov/x", "snippet": "biaya Rp 1.500.000 per tahun"}])
        self.assertEqual(validate_citations("Biayanya Rp1500000 per tahun [1].", idx).unsupported, [])

    def test_page_extract_counts_as_source_text(self):
        idx = build_source_index([{"n": 1, "title": "t", "url": "https://a.gov/x", "snippet": ""}])
        extracts = {"https://a.gov/x": "Keputusan berlaku sejak 21 Juli 2026."}
        self.assertEqual(validate_citations("Berlaku sejak 21 Juli 2026 [1].", idx, extracts).unsupported, [])

    def test_list_numbering_is_not_a_figure(self):
        self.assertEqual(validate_citations("1. Ringkasan singkat [1].", INDEX).unsupported, [])

    def test_url_path_digits_are_not_treated_as_factual_claims(self):
        url = "https://www.postgresql.org/about/news/postgresql-17-released-2936"
        index = build_source_index([{"n": 3, "title": "PostgreSQL 17 Released", "url": url, "snippet": "Announcement"}])
        report = validate_citations(f"Sumber resmi: {url} [3].", index)
        self.assertEqual(report.unsupported, [])
        self.assertEqual(report.fabricated_urls, [])

    def test_ignoring_url_digits_does_not_open_a_loophole(self):
        # Audit 2026-10-13: fa8fd78 membuang angka dalam URL dari pemeriksaan klaim. Pastikan hanya itu yang longgar.
        url = "https://www.postgresql.org/about/news/postgresql-17-released-2936"
        index = build_source_index([{"n": 3, "title": "PostgreSQL 17 Released", "url": url, "snippet": "Announcement"}])
        # Angka yang sama di PROSA (bukan URL) tetap harus didukung sumber, dengan atau tanpa URL pada kalimat itu.
        self.assertEqual(validate_citations("Biaya mencapai 2936 juta rupiah [3].", index).unsupported, [(3, "2936")])
        self.assertEqual(validate_citations(f"Biaya 2936 juta, lihat {url} [3].", index).unsupported, [(3, "2936")])
        # URL karangan tetap tertangkap walau slug-nya berangka, baik di host yang sama maupun host lain.
        fake_same_host = "https://www.postgresql.org/about/news/postgresql-17-released-9999"
        fake_other_host = "https://evil.example/x-2936"
        self.assertEqual(validate_citations(f"Lihat {fake_same_host} [3].", index).fabricated_urls, [fake_same_host])
        self.assertEqual(validate_citations(f"Lihat {fake_other_host} [3].", index).fabricated_urls, [fake_other_host])


if __name__ == "__main__":
    unittest.main()
