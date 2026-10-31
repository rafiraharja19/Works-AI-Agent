"""Tes redaksi credential di sisi input (tanpa API).

Kontrol positif: secret yang jelas HARUS disensor. Kontrol negatif: teks biasa HARUS utuh.
Jalankan: python Backend/ai/test_secret_redaction.py
"""

import os
import unittest
from unittest import mock

from prompt_builder import build_prompt
from schemas import ContextResult, RouteResult
from secret_redaction import REDACTED, redact_secrets

ROUTE = RouteResult(intent="general", complexity="standard", model="m")


class PositiveTests(unittest.TestCase):
    def test_bearer_token_value_is_redacted_but_type_kept(self):
        out = redact_secrets("Authorization: Bearer synthetic-secret-value")
        self.assertEqual(out, f"Authorization: Bearer {REDACTED}")

    def test_jwt_is_redacted(self):
        jwt = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdefghij1234567890"
        self.assertNotIn("eyJ", redact_secrets(f"token saya {jwt} tolong cek"))

    def test_prefixed_api_keys_are_redacted(self):
        for key in (
            "sk-abcdefghijklmnopqrstuvwx",
            "AIza" + "A" * 35,
            "ghp_" + "a" * 36,
            "AKIA" + "A" * 16,
            "xoxb-1234567890-abcdefghij",
        ):
            self.assertNotIn(key, redact_secrets(f"key: {key} dipakai"), key)

    def test_field_value_pairs_are_redacted_and_name_kept(self):
        for text, name in (
            ("password=Hunter2xyz!", "password"),
            ('api_key: "a1b2c3d4e5f6g7h8"', "api_key"),
            ("DB_PASSWORD = s3cr3t-value-123", "PASSWORD"),
            ("client_secret: abcdefghijklmnopqrstuvwxyz", "client_secret"),
        ):
            out = redact_secrets(text)
            self.assertIn(REDACTED, out, text)
            self.assertIn(name, out, text)

    def test_private_key_block_is_redacted(self):
        block = "-----BEGIN RSA PRIVATE KEY-----\nMIIabc123\n-----END RSA PRIVATE KEY-----"
        out = redact_secrets(f"kunci saya:\n{block}\nsudah bocor")
        self.assertNotIn("MIIabc123", out)
        self.assertIn("sudah bocor", out)

    def test_idempotent(self):
        once = redact_secrets("Authorization: Bearer synthetic-secret-value")
        self.assertEqual(redact_secrets(once), once)


class ProjectKeyFormatTests(unittest.TestCase):
    """Phase 265: format kunci layanan yang dipakai proyek (nilai contoh SINTETIS)."""

    def test_service_key_formats_are_redacted(self):
        for key in (
            "AQ." + "x" * 30,
            "tvly-dev-" + "a1b2c3d4e5f6g7h8",
            "sb_secret_" + "a1b2c3d4e5f6g7h8i9",
            "sb_publishable_" + "a1b2c3d4e5f6g7h8i9",
            "re_" + "abcdefgh12" + "_" + "ABCDEFGH34",
        ):
            with self.subTest(key=key[:10]):
                self.assertEqual(redact_secrets(f"kunci saya {key} tolong cek"), f"kunci saya {REDACTED} tolong cek")

    def test_lookalike_prose_is_untouched(self):
        for text in ("re_view dokumen ini", "tvly singkatan apa?", "AQ. adalah singkatan", "sb_secret itu apa", "re_ssss"):
            with self.subTest(text=text):
                self.assertEqual(redact_secrets(text), text)


class NegativeTests(unittest.TestCase):
    def test_plain_prose_is_untouched(self):
        for text in (
            "Apa itu opportunity cost?",
            "Bagaimana cara membuat password yang kuat?",
            "password: harus kuat",
            "token: apa itu",
            "Jelaskan konsep bearer bonds dan basic information",
            "Autentikasi Bearer dipakai di header Authorization untuk API.",
            "Saya lupa kata sandi akun saya",
            "Rp12.000.000 dengan bunga 2% selama 6 bulan",
            "",
        ):
            self.assertEqual(redact_secrets(text), text)

    def test_already_redacted_value_is_kept(self):
        text = "password: [REDACTED] dan token=[REDACTED]"
        self.assertEqual(redact_secrets(text), text)

    def test_flag_disables_redaction(self):
        with mock.patch.dict(os.environ, {"AI_SECRET_REDACTION_ENABLED": "false"}):
            text = "Authorization: Bearer synthetic-secret-value"
            self.assertEqual(redact_secrets(text), text)


class PromptIntegrationTests(unittest.TestCase):
    SECRET = "synthetic-secret-value"

    def _build(self, history, message="Ringkas log ini dan sebut token yang bermasalah.", summary=None):
        context = ContextResult(recent_history=history, current_intent="general", summary=summary)
        return build_prompt(message=message, route=ROUTE, context=context)

    def test_secret_in_history_never_reaches_contents_or_system_instruction(self):
        result = self._build([{"role": "user", "text": f"Authorization: Bearer {self.SECRET}"}])
        blob = result.system_instruction + repr(result.contents)
        self.assertNotIn(self.SECRET, blob)
        self.assertIn("Bearer " + REDACTED, repr(result.contents))

    def test_secret_in_current_message_and_summary_is_redacted(self):
        result = self._build([], message=f"Cek ini: Authorization: Bearer {self.SECRET}", summary=f"password={self.SECRET}1")
        self.assertNotIn(self.SECRET, result.system_instruction + repr(result.contents))

    def test_prompt_hash_unchanged_by_redaction(self):
        # Hash prompt legacy tetap sama persis; kebijakan rich (Phase 280A) punya hash sendiri yang juga dikunci.
        with mock.patch.dict(os.environ, {"AI_DEPTH_POLICY": "legacy"}):
            legacy = self._build([])
        self.assertEqual(legacy.prompt_hash, "4828145704880f826c00e39d9b9c3daf2c6e98cb37d137d25eb5beca914b6405")
        with mock.patch.dict(os.environ, {"AI_DEPTH_POLICY": "rich"}):
            rich = self._build([])
        self.assertEqual(rich.prompt_hash, "162c30d2195592c4204a4447973f4e464db05b52ee5c5d89cbb269e465daf468")


class SecretReferenceTests(unittest.TestCase):
    """T16-3: ``secret:<nama>`` adalah acuan ke rahasia tersimpan, bukan nilainya; model harus tetap melihatnya."""

    def setUp(self):
        from store import db

        db.reset(":memory:")
        self.addCleanup(db.close)
        db.execute("INSERT INTO secrets (name, ciphertext, last4, created_at, updated_at) VALUES ('my_token', 'x', '', 'now', 'now')")

    def test_reference_to_a_stored_secret_is_kept(self):
        text = 'secrets=["secret:my_token"] dan secret:groq_api_key'
        self.assertEqual(redact_secrets(text), text)

    def test_unknown_names_and_pasted_values_are_still_redacted(self):
        self.assertIn(REDACTED, redact_secrets("secret:tidak_dikenal_abc123"))
        self.assertNotIn("abcd1234efgh5678", redact_secrets("secret:abcd1234efgh5678"))
        self.assertNotIn("my_token_value", redact_secrets("secret: my_token_value"))
        self.assertIn(REDACTED, redact_secrets("token: my_token"))


if __name__ == "__main__":
    unittest.main()
