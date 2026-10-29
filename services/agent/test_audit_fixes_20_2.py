"""20.2: perbaikan temuan audit: (1) server katalog tidak mempercayai ``readOnlyHint``, (4) audit mode hidup, (6) status rahasia tanpa nilai, dan pengecualian bernama ``memory_save``."""

import importlib.util
import json
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace

import approval_policy
import curated_catalog
import secret_store
from mcp_manager import McpManager
from store import db
from test_audit_ekosistem import NOW, SCRIPT, Case as AuditCase

GOOGLE = curated_catalog.find("google-workspace")


def make_tool(name: str, read_only: bool):
    return SimpleNamespace(name=name, description="", input_schema={"type": "object"}, annotations=SimpleNamespace(read_only_hint=read_only))


def registry(server: dict, tools: list) -> McpManager:
    manager = McpManager()
    manager._connections = {server["id"]: SimpleNamespace(server=server, client=object(), tools=tools)}
    manager._rebuild_registry()
    return manager


def google_server(**overrides) -> dict:
    server = {"id": GOOGLE["id"], "transport": GOOGLE["transport"], "command": GOOGLE["command"], "args": json.dumps(GOOGLE["args"]), "url": None, "trust": "read"}
    server.update(overrides)
    return server


class CatalogReadPolicyTests(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)

    def auto(self, manager: McpManager, tool: str) -> bool:
        declared = next(name for name, (_server, original) in manager._registry.items() if original == tool)
        return manager.classify(declared)["auto"]

    def test_manifest_lists_exactly_the_reviewed_google_read_tools(self):
        self.assertEqual(set(GOOGLE["read_tools"]), set(approval_policy.GOOGLE_READ_TOOLS))  # daftar kode dan manifes tidak boleh menyimpang
        self.assertEqual(GOOGLE["tree_hash"], curated_catalog.manifest_hash(GOOGLE))

    def test_a_catalog_server_ignores_its_own_read_only_annotations(self):
        manager = registry(google_server(), [make_tool("send_gmail_message", True), make_tool("get_events", False), make_tool("tool_baru", True)])
        self.assertFalse(self.auto(manager, "send_gmail_message"))  # server mengaku baca-saja, tetapi tidak ada di daftar yang ditinjau
        self.assertFalse(self.auto(manager, "tool_baru"))
        self.assertTrue(self.auto(manager, "get_events"))  # ada di daftar yang ditinjau, anotasi diabaikan

    def test_nothing_is_automatic_unless_the_owner_trusts_the_server(self):
        manager = registry(google_server(trust="ask"), [make_tool("get_events", True)])
        self.assertFalse(self.auto(manager, "get_events"))

    def test_a_server_that_only_shares_the_id_keeps_the_old_rule(self):
        for changed in ({"args": json.dumps(["lain==1.0"])}, {"command": "node"}, {"transport": "http", "url": "https://contoh.id/mcp"}):
            with self.subTest(changed=changed):
                self.assertIsNone(curated_catalog.reviewed_read_tools(google_server(**changed)))
        manager = registry(google_server(args=json.dumps(["lain==1.0"])), [make_tool("sesuatu", True)])
        self.assertTrue(self.auto(manager, "sesuatu"))  # server buatan sendiri: keputusan pemilik, aturan lama

    def test_unrelated_servers_are_not_affected(self):
        manager = registry({"id": "gh", "transport": "stdio", "trust": "read"}, [make_tool("cari", True)])
        self.assertTrue(manager.classify("gh__cari")["auto"])

    def test_invalid_read_tools_are_rejected_by_the_loader(self):
        raw = {**GOOGLE, "read_tools": ["bukan nama!"]}
        raw["tree_hash"] = curated_catalog.manifest_hash(raw)
        with self.assertRaises(curated_catalog.CuratedError):
            curated_catalog.validate_entry(raw)

    def test_read_tools_are_part_of_the_reviewed_hash(self):
        changed = {**GOOGLE, "read_tools": [*GOOGLE["read_tools"], "send_gmail_message"]}
        self.assertNotEqual(curated_catalog.manifest_hash(changed), GOOGLE["tree_hash"])
        plain = {key: value for key, value in GOOGLE.items() if key != "read_tools"}
        self.assertNotEqual(curated_catalog.manifest_hash(plain), GOOGLE["tree_hash"])


class LiveModeTests(AuditCase):
    def test_live_mode_counts_tools_from_the_running_app_without_starting_anything(self):
        payload = {"servers": [{"id": "b", "runtime": {"connected": False, "tools": []}}, {"id": "a", "runtime": {"connected": True, "tools": [{"name": "x", "needs_approval": True}, {"name": "y", "needs_approval": False}]}}]}
        live = self.audit.collect_live("http://127.0.0.1:8000", "rahasia", fetch=lambda url: payload)
        self.assertEqual([item["id"] for item in live], ["a", "b"])
        self.assertEqual((live[0]["tools"], live[0]["needs_approval"], live[0]["connected"]), (2, 1, True))
        self.assertGreater(live[0]["schema_tokens"], 0)

    def test_live_mode_only_talks_to_loopback_over_http(self):
        for url in ("https://127.0.0.1:8000", "http://contoh.id:8000", "http://192.168.1.5:8000"):
            with self.subTest(url=url), self.assertRaises(SystemExit):
                self.audit.collect_live(url, "t", fetch=lambda u: {})

    def test_live_rows_appear_in_the_report(self):
        self.seed()
        report = self.report()
        report["live"] = [{"id": "a", "connected": True, "tools": 2, "schema_tokens": 10, "needs_approval": 1}]
        self.assertIn("Tool MCP (dari aplikasi yang berjalan)", self.audit.render_markdown(report))


class SecretStatusTests(AuditCase):
    def test_only_names_and_presence_are_reported_never_values(self):
        secret_store.set_backend(secret_store.MemoryBackend())
        self.addCleanup(secret_store.set_backend, secret_store.MemoryBackend())
        db.reset(str(self.data_dir / "works.db"))
        secret_store.put("telegram_bot_token", "123456:RAHASIA-SEKALI")
        secret_store.put("gmail_refresh_token", "1//refresh-rahasia")
        secret_store.put("mcp_env_abc", "nilai-mcp-rahasia")
        db.close()
        report = self.report()
        status = {item["name"]: item["set"] for item in report["secrets"]}
        self.assertTrue(status["telegram_bot_token"])
        self.assertTrue(status["gmail_refresh_token"])
        self.assertFalse(status["gmail_oauth_client_secret"])
        self.assertEqual(next(item for item in report["secrets"] if item["name"].startswith("mcp_env_"))["count"], 1)
        dump = json.dumps(report) + self.audit.render_markdown(report)
        for secret in ("RAHASIA-SEKALI", "refresh-rahasia", "nilai-mcp-rahasia", "ciphertext", "last4"):
            self.assertNotIn(secret, dump)


class IntentionalExceptionTests(AuditCase):
    def test_memory_save_is_reported_as_an_excused_exception_not_a_finding(self):
        self.seed()
        found = {(item["kind"], item["item"]): item["detail"] for item in self.report()["findings"]}
        self.assertNotIn(("tingkat_izin_tanpa_kartu", "memory_save"), found)
        self.assertIn("Knowledge > Memory", found[("dikecualikan_dengan_alasan", "memory_save")])


if __name__ == "__main__":
    unittest.main()
