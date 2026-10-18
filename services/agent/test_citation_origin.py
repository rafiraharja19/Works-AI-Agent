"""Phase 284 M4 (AUD-010): URL sitasi dianggap dikenal hanya bila origin sama dan path berhubungan per segmen."""

import unittest

from citation_policy import validate_citations

SOURCES = {1: {"url": "https://kampus.example/info/jadwal", "title": "Jadwal", "content": "UTS 20 Oktober"}}


def fabricated(answer: str, sources=None) -> list[str]:
    return validate_citations(answer, sources or SOURCES).fabricated_urls


class CitationOriginTests(unittest.TestCase):
    def test_same_url_and_related_paths_are_known(self) -> None:
        for url in (
            "https://kampus.example/info/jadwal",
            "https://kampus.example/info/jadwal/",
            "https://kampus.example/info/jadwal/uts",
            "https://kampus.example/info",
            "https://KAMPUS.example/info/jadwal#bagian",
            "https://kampus.example:443/info/jadwal?tahun=2026",
        ):
            with self.subTest(url=url):
                self.assertEqual(fabricated(f"Lihat {url} [1]."), [])

    def test_lookalike_hosts_and_tricks_are_fabricated(self) -> None:
        for url in (
            "https://kampus.example.evil.test/info/jadwal",
            "https://kampus.examplex/info/jadwal",
            "https://user@kampus.example/info/jadwal",
            "http://kampus.example/info/jadwal",
            "https://kampus.example:8443/info/jadwal",
            "https://kampus.example/info/jadwalpalsu",
            "https://kampus.example/lain",
        ):
            with self.subTest(url=url):
                self.assertEqual(fabricated(f"Lihat {url} [1]."), [url])

    def test_idn_host_matches_its_punycode_form(self) -> None:
        sources = {1: {"url": "https://xn--bcher-kva.example/a", "title": "t", "content": "c"}}
        self.assertEqual(fabricated("Lihat https://bücher.example/a/b [1].", sources), [])


if __name__ == "__main__":
    unittest.main()
