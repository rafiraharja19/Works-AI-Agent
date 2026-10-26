"""15.7-b brankas: nilai terenkripsi, terikat domain, tidak pernah keluar lewat API, daftar, atau audit."""

import asyncio
import json
import unittest

from fastapi import HTTPException

import secret_store
import vault
from routers import vault as router
from store import audit, db

PASSWORD = "Sup3r-Rahasia-Banget-42"


class VaultCase(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.backend = secret_store.MemoryBackend()
        secret_store.set_backend(self.backend)
        self.addCleanup(secret_store.set_backend, secret_store.MemoryBackend())

    def test_value_is_encrypted_at_rest_and_never_listed(self):
        vault.put("bank", "https://login.contoh.id/masuk", PASSWORD)
        raw = json.dumps(db.rows("SELECT * FROM vault_entries"))
        self.assertNotIn(PASSWORD, raw)
        listing = json.dumps(vault.entries())
        self.assertNotIn(PASSWORD, listing)
        self.assertEqual(vault.entries()[0]["domain"], "login.contoh.id")  # URL dinormalkan ke host
        self.assertNotIn("ciphertext", vault.entries()[0])

    def test_value_is_only_released_on_the_bound_domain(self):
        vault.put("bank", "contoh.id", PASSWORD)
        self.assertEqual(vault.resolve_for("bank", "https://contoh.id/masuk"), PASSWORD)
        self.assertEqual(vault.resolve_for("bank", "https://login.contoh.id/"), PASSWORD)  # subdomain boleh
        for url in ("https://contoh.id.penipu.com/", "https://penipu.com/contoh.id", "https://notcontoh.id/", "http://contoh.id/", "about:blank", "", "https://contoh.com/"):
            with self.subTest(url=url):
                with self.assertRaises(vault.VaultError) as raised:
                    vault.resolve_for("bank", url)
                self.assertEqual(raised.exception.code, "domain_mismatch")
                self.assertNotIn(PASSWORD, str(raised.exception))

    def test_plain_http_is_only_accepted_for_local_hosts(self):
        vault.put("lokal", "127.0.0.1", PASSWORD)
        self.assertEqual(vault.resolve_for("lokal", "http://127.0.0.1:8123/login"), PASSWORD)
        vault.put("lokal2", "contoh.id", PASSWORD)
        with self.assertRaises(vault.VaultError):
            vault.resolve_for("lokal2", "http://contoh.id/login")

    def test_unknown_entry_and_bad_input_are_rejected(self):
        for name, domain, value in (("Bank", "contoh.id", "x"), ("1bank", "contoh.id", "x"), ("a", "*.contoh.id", "x"), ("a", "", "x"), ("a", "contoh.id", ""), ("a", "ba d.id", "x")):
            with self.subTest(name=name, domain=domain):
                with self.assertRaises(vault.VaultError):
                    vault.put(name, domain, value)
        with self.assertRaises(vault.VaultError) as raised:
            vault.resolve_for("tidak-ada", "https://contoh.id/")
        self.assertEqual(raised.exception.code, "not_found")

    def test_update_delete_and_limit(self):
        vault.put("bank", "contoh.id", "satu-satu-satu")
        vault.put("bank", "contoh.id", PASSWORD)  # ganti nilai
        self.assertEqual(vault.resolve_for("bank", "https://contoh.id/"), PASSWORD)
        self.assertTrue(vault.delete("bank"))
        self.assertFalse(vault.delete("bank"))
        for index in range(vault.MAX_ENTRIES):
            vault.put(f"e{index}", "contoh.id", "nilai-nilai")
        with self.assertRaises(vault.VaultError):
            vault.put("terlalu-banyak", "contoh.id", "nilai-nilai")
        vault.put("e0", "contoh.id", "nilai-baru")  # mengganti yang ada tetap boleh

    def test_changed_master_key_makes_the_entry_unreadable_not_leaky(self):
        vault.put("bank", "contoh.id", PASSWORD)
        secret_store.set_backend(secret_store.MemoryBackend())  # kunci berbeda
        with self.assertRaises(vault.VaultError) as raised:
            vault.resolve_for("bank", "https://contoh.id/")
        self.assertEqual(raised.exception.code, "undecryptable")
        self.assertEqual(vault.secret_values(), [])

    def test_secret_values_lists_plaintext_for_redaction(self):
        vault.put("bank", "contoh.id", PASSWORD)
        self.assertEqual(vault.secret_values(), [PASSWORD])

    def test_encoded_forms_of_the_value_are_redacted_too(self):
        value = 'p@ss w0rd"&=/<x>' + chr(92)
        vault.put("bank", "contoh.id", value)
        listed = vault.secret_values()
        self.assertIn(value, listed)
        from urllib.parse import quote, quote_plus
        import json

        for form in (quote(value, safe=""), quote_plus(value), json.dumps(value)[1:-1]):
            self.assertIn(form, listed)

    def test_vault_names_are_not_secret_refs(self):
        vault.put("bank", "contoh.id", PASSWORD)
        self.assertIsNone(secret_store.get("bank"))
        self.assertNotIn("bank", [row["name"] for row in secret_store.status()])


class VaultApiTests(unittest.TestCase):
    setUp = VaultCase.setUp

    def test_put_list_delete_never_return_or_log_the_value(self):
        entry = asyncio.run(router.put_vault("bank", router.VaultPut(domain="contoh.id", value=PASSWORD)))
        self.assertEqual(entry["domain"], "contoh.id")
        listing = asyncio.run(router.list_vault())
        self.assertEqual([item["name"] for item in listing["entries"]], ["bank"])
        everything = json.dumps([entry, listing, db.rows("SELECT * FROM audit_log")], default=str)
        self.assertNotIn(PASSWORD, everything)
        self.assertTrue(any(row["tool"] == "vault_set" for row in db.rows("SELECT tool FROM audit_log")))
        self.assertEqual(asyncio.run(router.delete_vault("bank")), {"removed": True})
        with self.assertRaises(HTTPException) as raised:
            asyncio.run(router.delete_vault("bank"))
        self.assertEqual(raised.exception.status_code, 404)

    def test_bad_input_is_a_400_without_echoing_the_value(self):
        with self.assertRaises(HTTPException) as raised:
            asyncio.run(router.put_vault("Bad Name", router.VaultPut(domain="contoh.id", value=PASSWORD)))
        self.assertEqual(raised.exception.status_code, 400)
        self.assertNotIn(PASSWORD, json.dumps(raised.exception.detail))

    def test_route_is_not_exposed_through_the_secrets_listing(self):
        asyncio.run(router.put_vault("bank", router.VaultPut(domain="contoh.id", value=PASSWORD)))
        self.assertNotIn("bank", [row["name"] for row in secret_store.status()])


if __name__ == "__main__":
    unittest.main()
