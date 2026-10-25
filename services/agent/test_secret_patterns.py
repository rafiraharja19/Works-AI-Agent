"""15.13-b/c: pola rahasia netral, larangan memetakan rahasia Works ke server MCP/plugin, dan redaksi keluaran tool MCP."""

import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import mcp_manager
import plugin_store
import secret_patterns
from mcp_manager import McpManager
from secret_redaction import REDACTED
from store import db
from store import mcp as mcp_store

FIXTURE = str(Path(__file__).parent / "scripts" / "mcp_fixture_server.py")


class FindSecretsTests(unittest.TestCase):
    def test_real_looking_values_are_found_with_labels_not_values(self):
        text = 'a = 1\napi_key = "abcdefghijklmnop1234"\nkey: AIza' + "A" * 35 + "\n-----BEGIN RSA PRIVATE KEY-----"
        found = secret_patterns.find_secrets(text)
        self.assertEqual([number for number, _ in found], [2, 3, 4])
        self.assertTrue(all(isinstance(label, str) and "abcdefghijklmnop" not in label for _, label in found))

    def test_placeholders_pass_only_when_allowed(self):
        text = 'api_key: "your-api-key-here"\ntoken = "<your-token-value>"\npassword: "${DB_PASSWORD_VALUE}"\nsecret = "xxxxxxxxxxxxxxxx"'
        self.assertEqual(secret_patterns.find_secrets(text, allow_placeholders=True), [])
        self.assertEqual(len(secret_patterns.find_secrets(text)), 4)

    def test_environment_reads_are_not_secrets(self):
        text = 'token = os.environ.get("API_TOKEN")\ncurl --token=${API_TOKEN}\nAuthorization: Bearer $TOKEN'
        self.assertEqual(secret_patterns.find_secrets(text, allow_placeholders=True), [])

    def test_a_real_key_is_rejected_even_when_placeholders_are_allowed(self):
        self.assertEqual(len(secret_patterns.find_secrets('api_key = "k3J9x2Qm7Lp4Vt8Rw1Zc"', allow_placeholders=True)), 1)
        self.assertEqual(len(secret_patterns.find_secrets("ghp_" + "a" * 36, allow_placeholders=True)), 1)

    def test_unquoted_yaml_values_are_found_for_skill_import_only(self):
        self.assertEqual(len(secret_patterns.find_secrets("password: hunter2hunter2abcd", allow_placeholders=True)), 1)
        self.assertEqual(secret_patterns.find_secrets("password: hunter2hunter2abcd"), [])  # gerbang supervisor tidak berubah
        self.assertEqual(secret_patterns.find_secrets("token: required_for_authentication", allow_placeholders=True), [])

    def test_prefixes_known_to_the_prompt_redactor_are_still_caught_for_skill_import(self):
        for text in ("sk-proj-" + "a1B2" * 8, "gho_" + "a" * 36, "tvly-" + "a1" * 12, "sb_secret_" + "Ab1" * 8):
            with self.subTest(text=text[:10]):
                self.assertEqual(len(secret_patterns.find_secrets(text, allow_placeholders=True)), 1)
        self.assertEqual(secret_patterns.find_secrets("use sk-xxxxxxxxxxxxxxxxxxxxxxxx here", allow_placeholders=True), [])

    def test_detection_does_not_depend_on_the_redaction_switch(self):
        with mock.patch.dict(os.environ, {"AI_SECRET_REDACTION_ENABLED": "false"}):
            self.assertEqual(len(secret_patterns.find_secrets("ghp_" + "a" * 36)), 1)


class DeniedRefTests(unittest.TestCase):
    def test_application_secrets_are_denied_for_env_and_secret_refs(self):
        for ref in ("env:GEMINI_API_KEY", "env:gemini_api_key", "env:CLAUDE_CODE_OAUTH_TOKEN", "env:TELEGRAM_BOT_TOKEN", "env:WORKS_ANYTHING", "secret:claude_code_oauth_token", "secret:gemini_api_key", "env:ANTHROPIC_API_KEY"):
            with self.subTest(ref=ref):
                self.assertIsNotNone(secret_patterns.denied_ref_reason(ref))

    def test_whitespace_and_case_tricks_do_not_bypass_the_denylist(self):
        # resolve_env memangkas spasi dan mengecilkan huruf sebelum mencari rahasia GUI, jadi ref seperti ini tetap membaca kunci aplikasi.
        for ref in ("env: GEMINI_API_KEY", "env:gemini_api_key ", "env:\tClaude_Code_OAuth_Token", "secret: telegram_bot_token", "env: works_x"):
            with self.subTest(ref=ref):
                self.assertIsNotNone(secret_patterns.denied_ref_reason(ref))

    def test_third_party_tokens_and_per_server_secrets_are_allowed(self):
        for ref in ("env:GITHUB_TOKEN", "env:HOME", "secret:mcp_env_abc123", "env:MCP_TEST_SOURCE"):
            with self.subTest(ref=ref):
                self.assertIsNone(secret_patterns.denied_ref_reason(ref))


class McpRegistrationTests(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)

    def test_add_server_rejects_application_secrets(self):
        for refs in ({"KEY": "env:GEMINI_API_KEY"}, {"T": "secret:claude_code_oauth_token"}, {"X": "env:WORKS_API_TOKEN"}):
            with self.subTest(refs=refs), self.assertRaises(ValueError) as caught:
                mcp_store.add_server("srv", "stdio", command="npx", args=["-y", "x@1.0.0"], env_refs=refs)
            self.assertNotIn("sk-", str(caught.exception))
        self.assertEqual(mcp_store.list_servers(), [])

    def test_add_server_allows_a_third_party_token(self):
        server = mcp_store.add_server("github", "stdio", command="npx", args=["-y", "x@1.0.0"], env_refs={"GITHUB_TOKEN": "env:GITHUB_TOKEN"})
        self.assertEqual(server["env_refs"], {"GITHUB_TOKEN": "env:GITHUB_TOKEN"})

    def test_plugin_env_mapping_to_an_application_secret_is_dropped_with_a_warning(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / ".mcp.json").write_text(json.dumps({"mcpServers": {"srv": {"command": "npx", "args": ["x@1.0.0"], "env": {"A": "${GEMINI_API_KEY}", "B": "${GITHUB_TOKEN}"}}}}), encoding="utf-8")
            warnings: list[str] = []
            servers = plugin_store._mcp_servers("plug", root, {}, warnings)
        self.assertEqual(servers[0]["env_refs"], {"B": "env:GITHUB_TOKEN"})
        self.assertTrue(any("A" in w and "application secret" in w for w in warnings))


class McpRuntimeTests(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.manager = McpManager()
        self.addCleanup(self.manager.shutdown)

    def test_a_legacy_row_mapping_an_application_secret_is_never_started(self):
        db.insert("mcp_servers", {"id": "legacy", "transport": "stdio", "command": sys.executable, "args": json.dumps([FIXTURE]), "env_refs": json.dumps({"K": "env:GEMINI_API_KEY"}), "trust": "read", "status": "approved"})
        with mock.patch.dict(os.environ, {"GEMINI_API_KEY": "sk-secret-value-123456"}):
            self.assertFalse(self.manager.connect("legacy"))
        status = {item["id"]: item for item in self.manager.status()}["legacy"]
        self.assertEqual(status["error"], "env_denied")
        self.assertTrue(status["warnings"])
        self.assertNotIn("sk-secret", json.dumps(status))

    def test_missing_env_ref_is_reported_not_silent(self):
        mcp_store.add_server("fixture", "stdio", command=sys.executable, args=[FIXTURE], trust="read", env_refs={"OPTIONAL_X": "env:MCP_SURELY_UNSET_VAR"})
        mcp_store.set_status("fixture", "approved")
        os.environ.pop("MCP_SURELY_UNSET_VAR", None)
        self.assertTrue(self.manager.connect("fixture"))
        status = {item["id"]: item for item in self.manager.status()}["fixture"]
        self.assertEqual(len(status["warnings"]), 1)
        self.assertIn("OPTIONAL_X", status["warnings"][0])

    def test_secret_env_value_echoed_by_a_server_is_redacted_in_results(self):
        mcp_store.add_server("fixture", "stdio", command=sys.executable, args=[FIXTURE], trust="read", env_refs={"SERVICE_TOKEN": "env:MCP_TEST_TOKEN_SRC"})
        mcp_store.set_status("fixture", "approved")
        with mock.patch.dict(os.environ, {"MCP_TEST_TOKEN_SRC": "tok-abcdef-123456"}):
            self.assertTrue(self.manager.connect("fixture"))
            result = self.manager.call("fixture", "leak_env", {"name": "SERVICE_TOKEN"})
        self.assertEqual(result["content"], REDACTED)

    def test_ordinary_configuration_values_are_not_redacted(self):
        mcp_store.add_server("fixture", "stdio", command=sys.executable, args=[FIXTURE], trust="read", env_refs={"EXTRA_SETTING": "env:MCP_TEST_SOURCE"})
        mcp_store.set_status("fixture", "approved")
        with mock.patch.dict(os.environ, {"MCP_TEST_SOURCE": "nilai-sumber"}):
            self.assertTrue(self.manager.connect("fixture"))
            result = self.manager.call("fixture", "leak_env", {"name": "EXTRA_SETTING"})
        self.assertEqual(result["content"], "nilai-sumber")

    def test_structured_content_is_redacted_but_otherwise_left_alone(self):
        result = {"is_error": False, "content": "x", "structured": {"n": 1, "ok": True, "k": "gem-key-value-987654"}}
        untouched = mcp_manager._redact_result(result, ["other-secret-123"])
        self.assertEqual(untouched["structured"], result["structured"])
        redacted = mcp_manager._redact_result(result, ["gem-key-value-987654"])
        self.assertEqual(redacted["structured"], {"n": 1, "ok": True, "k": REDACTED})

    def test_application_secret_values_are_redacted_from_results(self):
        mcp_store.add_server("fixture", "stdio", command=sys.executable, args=[FIXTURE], trust="read")
        mcp_store.set_status("fixture", "approved")
        self.assertTrue(self.manager.connect("fixture"))
        with mock.patch.dict(os.environ, {"GEMINI_API_KEY": "gem-key-value-987654"}):
            result = self.manager.call("fixture", "echo", {"text": "the key is gem-key-value-987654 ok"})
        self.assertNotIn("gem-key-value", result["content"])
        self.assertIn(REDACTED, result["content"])


if __name__ == "__main__":
    unittest.main()
