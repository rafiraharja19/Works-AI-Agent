"""Tes: snippet untuk model lebih panjang, tetapi sumber untuk UI/penyimpanan tetap 400 karakter (tanpa API).

Jalankan: python Backend/ai/test_web_search_snippet.py
"""

import os
import unittest
from unittest import mock

import web_search


def fake_response(length: int) -> dict:
    return {"results": [{"url": "https://www.example.com/a", "title": "T", "content": "x" * length}]}


class SnippetLimitTests(unittest.TestCase):
    def test_default_limit_is_1500_for_model(self):
        with mock.patch.dict(os.environ, {}, clear=False), mock.patch.object(web_search, "_tavily_request", return_value=fake_response(3000)):
            os.environ.pop("AI_WEB_SNIPPET_MAX_CHARS", None)
            out = web_search.tavily_search("q")
        self.assertEqual(len(out["results"][0]["snippet"]), 1500)

    def test_shorter_content_is_not_padded(self):
        with mock.patch.object(web_search, "_tavily_request", return_value=fake_response(120)):
            self.assertEqual(len(web_search.tavily_search("q")["results"][0]["snippet"]), 120)

    def test_env_override_is_clamped(self):
        for raw, expected in (("100", 200), ("99999", 4000), ("abc", 1500), ("800", 800)):
            with mock.patch.dict(os.environ, {"AI_WEB_SNIPPET_MAX_CHARS": raw}):
                self.assertEqual(web_search.web_snippet_max_chars(), expected, raw)

    def test_ui_trim_keeps_old_400_and_does_not_mutate_input(self):
        original = [{"url": "u", "snippet": "y" * 1500}, {"url": "v"}]
        trimmed = web_search.trim_sources_for_ui(original)
        self.assertEqual(len(trimmed[0]["snippet"]), 400)
        self.assertEqual(len(original[0]["snippet"]), 1500)
        self.assertEqual(trimmed[1], {"url": "v"})
        self.assertEqual(web_search.trim_sources_for_ui(None), [])


class SanitizeDomainsTests(unittest.TestCase):
    def test_accepts_hostnames_and_urls_and_limits_to_three(self):
        from web_search import sanitize_domains

        got = sanitize_domains(["BI.go.id", "https://www.ftc.gov/news", "ojk.go.id", "bps.go.id"])
        self.assertEqual(got, ["bi.go.id", "ftc.gov", "ojk.go.id"])

    def test_rejects_junk(self):
        from web_search import sanitize_domains

        self.assertEqual(sanitize_domains(["", "localhost", "a b.com", 5, None, "x"]), [])
        self.assertEqual(sanitize_domains("bi.go.id"), [])
        self.assertEqual(sanitize_domains(None), [])


if __name__ == "__main__":
    unittest.main()
