"""Fase 21.1 (AB-09-01): Authentication-Results diurai per properti; potongan di dalam nilai lain tidak dihitung."""

import unittest

import email_gateway as eg

SENDER = "owner@gmail.com"


def msg(*values: str) -> dict:
    headers = [{"name": "Authentication-Results", "value": value} for value in values]
    headers.append({"name": "From", "value": f"Owner <{SENDER}>"})
    return {"payload": {"headers": headers}}


REAL_OK = "mx.google.com; dkim=pass header.i=@gmail.com header.s=2023 header.b=abc; spf=pass (google.com: domain of owner@gmail.com designates 1.2.3.4 as permitted sender) smtp.mailfrom=owner@gmail.com; dmarc=pass (p=NONE sp=QUARANTINE dis=NONE) header.from=gmail.com"
REAL_FAIL = "mx.google.com; dkim=fail header.i=@gmail.com; spf=fail smtp.mailfrom=attacker@evil.com; dmarc=fail (p=NONE) header.from=gmail.com"
FORGED_ENVELOPE = "mx.google.com; dkim=neutral; spf=fail smtp.mailfrom=dkim=pass.dmarc=pass@evil.com; dmarc=fail (p=NONE) header.from=gmail.com"
FORGED_SEPARATE = "mx.google.com; dkim=neutral; spf=fail smtp.mailfrom=x@evil.com; dmarc=neutral header.from=gmail.com dkim=pass dmarc=pass"


class AuthenticatedTests(unittest.TestCase):
    def test_genuine_gmail_header_passes(self):
        self.assertTrue(eg.authenticated(msg(REAL_OK), SENDER))

    def test_failing_header_is_rejected(self):
        self.assertFalse(eg.authenticated(msg(REAL_FAIL), SENDER))

    def test_pass_text_hidden_inside_another_value_is_rejected(self):
        self.assertFalse(eg.authenticated(msg(FORGED_ENVELOPE), SENDER))
        self.assertFalse(eg.authenticated(msg(FORGED_SEPARATE), SENDER))

    def test_comment_text_cannot_supply_a_pass(self):
        header = "mx.google.com; dkim=neutral (dkim=pass); dmarc=fail (dmarc=pass) header.from=gmail.com"
        self.assertFalse(eg.authenticated(msg(header), SENDER))

    def test_only_the_top_header_counts(self):
        self.assertFalse(eg.authenticated(msg(REAL_FAIL, REAL_OK), SENDER))
        self.assertTrue(eg.authenticated(msg(REAL_OK, REAL_FAIL), SENDER))

    def test_header_from_must_match_sender_domain(self):
        self.assertFalse(eg.authenticated(msg(REAL_OK.replace("header.from=gmail.com", "header.from=evil.com")), SENDER))

    def test_untrusted_authserv_is_rejected(self):
        self.assertFalse(eg.authenticated(msg(REAL_OK.replace("mx.google.com", "mx.evil.com")), SENDER))

    def test_repeated_method_is_ambiguous(self):
        self.assertFalse(eg.authenticated(msg(REAL_OK + "; dkim=fail"), SENDER))


if __name__ == "__main__":
    unittest.main()
