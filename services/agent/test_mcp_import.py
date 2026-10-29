"""19.2: impor claude_desktop_config.json / .mcp.json: semua server masuk sebagai pending, nilai env literal dibuang."""

import asyncio
import json
import unittest
from unittest import mock

from fastapi import HTTPException

import mcp_import
import mcp_manager
import remote_access
from routers import admin
from store import audit, db
from store import mcp as mcp_store


def run(coro):
    return asyncio.run(coro)


class ImportTests(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        patcher = mock.patch.object(mcp_manager.manager, "connect", return_value=True)
        self.connect = patcher.start()
        self.addCleanup(patcher.stop)

    def test_servers_are_registered_pending_and_nothing_is_started(self):
        result = mcp_import.import_config(
            {
                "mcpServers": {
                    "Google Workspace": {"command": "uvx", "args": ["workspace-mcp==1.2.3"]},
                    "notion": {"type": "http", "url": "https://mcp.notion.com/mcp"},
                    "fs": {"command": "npx", "args": ["-y", "@modelcontextprotocol/server-filesystem@2025.1.14", "D:/data"]},
                }
            }
        )
        self.assertEqual([item["id"] for item in result["imported"]], ["google-workspace", "notion", "fs"])
        self.assertEqual({item["status"] for item in result["imported"]}, {"pending"})
        self.assertEqual([server["status"] for server in mcp_store.list_servers()], ["pending", "pending", "pending"])
        self.assertEqual({server["trust"] for server in mcp_store.list_servers()}, {"ask"})
        self.connect.assert_not_called()
        self.assertEqual(audit.recent(1, "mcp_import")[0]["decision"], "executed")

    def test_literal_env_values_are_dropped_and_never_returned_only_references_are_kept(self):
        secret = "sk-live-0123456789abcdef"
        result = mcp_import.import_config(
            {"mcpServers": {"api": {"command": "uvx", "args": ["tool==1.0.0"], "env": {"API_TOKEN": secret, "REGION": "${EXAMPLE_REGION}", "GEMINI_API_KEY": "${GEMINI_API_KEY}"}}}}
        )
        server = mcp_store.get("api")
        self.assertEqual(server["env_refs"], {"REGION": "env:EXAMPLE_REGION"})
        self.assertEqual(sorted(result["imported"][0]["dropped_env"]), ["API_TOKEN", "GEMINI_API_KEY"])  # kunci aplikasi tidak boleh dipetakan
        dumped = json.dumps(result) + json.dumps(server) + json.dumps(audit.recent(5))
        self.assertNotIn(secret, dumped)

    def test_unsupported_unpinned_duplicate_and_malformed_entries_are_skipped_with_a_reason(self):
        mcp_store.add_server("taken", "stdio", command="uvx", args=["x==1.0.0"])
        result = mcp_import.import_config(
            {
                "mcpServers": {
                    "legacy": {"type": "sse", "url": "https://example.com/sse"},
                    "weird": {"type": "websocket", "url": "https://example.com/ws"},
                    "floating": {"command": "npx", "args": ["-y", "pkg@latest"]},
                    "unpinned": {"command": "uvx", "args": ["pkg"]},
                    "taken": {"command": "uvx", "args": ["y==1.0.0"]},
                    "!!!": {"command": "uvx", "args": ["z==1.0.0"]},
                    "empty": {},
                    "text": "not an object",
                    "good": {"command": "uvx", "args": ["good==1.0.0"]},
                }
            }
        )
        reasons = {item["name"]: item["code"] for item in result["skipped"]}
        self.assertEqual(
            reasons,
            {"legacy": "sse_not_supported", "weird": "type_not_supported", "floating": "invalid", "unpinned": "invalid", "taken": "exists", "!!!": "name_invalid", "empty": "type_not_supported", "text": "invalid"},
        )
        self.assertEqual([item["id"] for item in result["imported"]], ["good"])
        self.assertIsNone(mcp_store.get("legacy"))

    def test_a_bare_server_map_is_accepted_and_ids_are_made_safe(self):
        result = mcp_import.import_config({"My Server_2": {"command": "uvx", "args": ["a==1.0.0"]}})
        self.assertEqual(result["imported"][0]["id"], "my-server-2")
        self.assertEqual(mcp_import.server_id_for("x" * 80), "x" * 32)
        self.assertEqual(mcp_import.server_id_for("---"), "")

    def test_documents_without_servers_or_with_too_many_are_refused(self):
        for bad in ({}, {"mcpServers": {}}, {"mcpServers": []}, [], "teks", None):
            with self.subTest(repr(bad)), self.assertRaises(mcp_import.McpImportError):
                mcp_import.import_config(bad)
        many = {f"s{number}": {"command": "uvx", "args": ["a==1.0.0"]} for number in range(mcp_import.MAX_SERVERS + 1)}
        with self.assertRaises(mcp_import.McpImportError):
            mcp_import.import_config(many)
        self.assertEqual(mcp_store.list_servers(), [])


class RouteTests(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)

    def test_the_route_imports_and_maps_a_bad_document_to_400(self):
        result = run(admin.import_mcp_config(admin.McpImportRequest(config={"mcpServers": {"a": {"command": "uvx", "args": ["a==1.0.0"]}}})))
        self.assertEqual(result["imported"][0]["status"], "pending")
        with self.assertRaises(HTTPException) as caught:
            run(admin.import_mcp_config(admin.McpImportRequest(config={})))
        self.assertEqual(caught.exception.status_code, 400)

    def test_the_route_is_not_reachable_from_a_remote_device(self):
        self.assertFalse(remote_access.is_allowed("POST", "/api/mcp/import"))


if __name__ == "__main__":
    unittest.main()
