"""T16-9/10/12: aturan Key reference di pesan galat, alasan aman untuk kegagalan penyedia, fallback model pada 413/404."""

import unittest

from providers.errors import ProviderError, model_unfit, user_reason, with_reason
import provider_admin


class FailureReasonTests(unittest.TestCase):
    def test_413_and_404_make_the_model_unfit_but_other_errors_do_not(self):
        self.assertTrue(model_unfit(ProviderError("Request too large for model", status=413)))
        self.assertTrue(model_unfit(ProviderError("model_not_found", status=404)))
        self.assertFalse(model_unfit(ProviderError("bad request", status=400)))
        self.assertFalse(model_unfit(ProviderError("rate limit", status=429)))

    def test_reason_is_short_and_never_includes_raw_provider_text(self):
        error = ProviderError("Request too large ... TPM Limit 8000 org_secret_123", status=413)
        message = with_reason("Sorry, something went wrong.", error)
        self.assertIn("token limit", message)
        self.assertNotIn("org_secret_123", message)
        self.assertEqual(with_reason("Sorry.", RuntimeError("boom")), "Sorry.")
        self.assertEqual(user_reason(ProviderError("bad request org_secret_123", status=400)), "the provider rejected the request parameters")

    def test_key_reference_error_states_the_format_rules(self):
        with self.assertRaises(provider_admin.AdminError) as ctx:
            provider_admin.put_provider("p1", kind="openai_compat", name="P", base_url="https://api.example.com/v1", api_key_ref="Secret:Bad Name", enabled=True, daily_request_limit=None)
        self.assertIn("UPPERCASE", str(ctx.exception))
        self.assertIn("lowercase", str(ctx.exception))


if __name__ == "__main__":
    unittest.main()
