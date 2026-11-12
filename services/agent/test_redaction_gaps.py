"""Fase 21.2 (AB-12-01, AB-12-02, E-08): celah redaksi rahasia."""

import time
import unittest

import secret_patterns
import secret_redaction as sr


class RedactionGapTests(unittest.TestCase):
    def test_quoted_json_keys_are_redacted(self):
        for sample in ('{"password": "Sup3rSecret!xyz123"}', "{'api_key': 'abcd1234efgh5678'}", '{"client_secret":"Zx9-aaaaBBBB1111"}'):
            out = sr.redact_secrets(sample)
            self.assertIn(sr.REDACTED, out, sample)
            self.assertNotIn("Sup3rSecret", out)
            self.assertNotIn("abcd1234efgh5678", out)
        self.assertIn('"password"', sr.redact_secrets('{"password": "Sup3rSecret!xyz123"}'))  # nama field tetap terlihat

    def test_authorization_basic_is_redacted(self):
        out = sr.redact_secrets("Authorization: Basic dXNlcjpwYXNzd29yZA==")
        self.assertNotIn("dXNlcjpwYXNzd29yZA", out)
        self.assertIn("Basic", out)
        self.assertEqual(sr.redact_secrets("basic understanding of the topic"), "basic understanding of the topic")

    def test_groq_and_fine_grained_github_keys_are_redacted(self):
        for sample in ("gsk_" + "a" * 40, "github_pat_" + "b" * 40):
            self.assertEqual(sr.redact_secrets(f"key {sample} end"), f"key {sr.REDACTED} end")

    def test_private_key_without_end_is_redacted_to_the_end(self):
        text = "catatan\n-----BEGIN RSA PRIVATE KEY-----\nMIIEowIBAAKCAQEA1234567890\nbaris rahasia lain"
        out = sr.redact_secrets(text)
        self.assertEqual(out, "catatan\n" + sr.REDACTED)

    def test_private_key_with_end_keeps_surrounding_text(self):
        text = "a -----BEGIN PRIVATE KEY-----\nAAA\n-----END PRIVATE KEY----- b"
        self.assertEqual(sr.redact_secrets(text), f"a {sr.REDACTED} b")

    def test_thousands_of_begin_markers_are_linear_time(self):
        text = "-----BEGIN PRIVATE KEY-----\n" * 4000
        start = time.perf_counter()
        sr.redact_secrets(text)
        self.assertLess(time.perf_counter() - start, 0.5)

    def test_gate_patterns_see_quoted_json_secrets(self):
        sample = '{"password": "Sup3rSecret!xyz123"}'
        hits = [name for name, pattern in secret_patterns.SECRET_PATTERNS if pattern.search(sample)]
        self.assertIn("nilai rahasia literal", hits)


if __name__ == "__main__":
    unittest.main()
