"""Fase 21.1 (AB-12-03): rahasia internal Works tidak bisa dipetakan ke server pihak ketiga lewat `env:`/`secret:`."""

import unittest

import secret_patterns


class DenylistTests(unittest.TestCase):
    def test_internal_secret_names_are_denied(self):
        for ref in ("env:FILE_URI_SIGNING_SECRET", "env: file_uri_signing_secret", "env:API_TOKEN", "env:WORKS_LIVE_TOKEN", "env:GEMINI_API_KEY"):
            with self.subTest(ref):
                self.assertIsNotNone(secret_patterns.denied_ref_reason(ref))

    def test_ordinary_third_party_names_stay_allowed(self):
        for ref in ("env:GITHUB_TOKEN", "env:NOTION_API_KEY", "plain-text"):
            with self.subTest(ref):
                self.assertIsNone(secret_patterns.denied_ref_reason(ref))


if __name__ == "__main__":
    unittest.main()
