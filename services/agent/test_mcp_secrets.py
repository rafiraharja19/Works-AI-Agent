"""15.9-c: rahasia per server MCP lewat brankas dan manifes untuk kartu persetujuan."""

import asyncio
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from fastapi import HTTPException
from pydantic import ValidationError

import mcp_secrets
import secret_store
from mcp_manager import McpManager
from routers import admin
from secret_redaction import REDACTED
from store import audit, catalog, db
from store import mcp as mcp_store

FIXTURE = str(Path(__file__).parent / "scripts" / "mcp_fixture_server.py")
VALUE = "tok-per-server-0123456789"


def run(coro):
    return asyncio.run(coro)


class Case(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        secret_store.set_backend(secret_store.MemoryBackend())
        self.addCleanup(secret_store.set_backend, secret_store.WindowsCredentialBackend())
        secret_store._cache.clear()
        self.addCleanup(secret_store._cache.clear)
        self.manager = McpManager()
        self.addCleanup(self.manager.shutdown)
        patcher = mock.patch.object(admin.mcp_manager, "manager", self.manager)
        patcher.start()
        self.addCleanup(patcher.stop)

    def server(self, server_id="alpha", approved=False, **kwargs):
        mcp_store.add_server(server_id, "stdio", command=sys.executable, args=[FIXTURE], trust="read", **kwargs)
        if approved:
            mcp_store.set_status(server_id, "approved")

    def put(self, server_id, variable, value=VALUE):
        return run(admin.put_mcp_env(server_id, variable, admin.McpEnvValue(value=value)))

    def delete(self, server_id, variable):
        return run(admin.delete_mcp_env(server_id, variable))


class StoreTests(Case):
    def test_value_goes_to_the_vault_and_is_mapped_without_ever_being_returned(self):
        self.server()
        result = self.put("alpha", "SERVICE_TOKEN")
        name = mcp_secrets.secret_name("alpha", "SERVICE_TOKEN")
        self.assertTrue(name.startswith("mcp_env_"))
        self.assertEqual(secret_store.get(name), VALUE)
        self.assertEqual(mcp_store.get("alpha")["env_refs"], {"SERVICE_TOKEN": f"secret:{name}"})
        self.assertEqual(result["env"], [{"name": "SERVICE_TOKEN", "ref": f"secret:{name}", "set": True, "per_server": True}])
        self.assertNotIn(VALUE, str(result))
        self.assertNotIn(VALUE, str(audit.recent(10)))
        self.assertNotIn(VALUE, str(run(admin.list_mcp_servers())))

    def test_names_differ_per_server_and_per_variable(self):
        names = {mcp_secrets.secret_name(s, v) for s in ("a", "b") for v in ("X", "Y")}
        self.assertEqual(len(names), 4)
        self.assertEqual(mcp_secrets.secret_name("a", "X"), mcp_secrets.secret_name("a", "X"))

    def test_invalid_inputs(self):
        self.server()
        mcp_store.add_server("remote", "http", url="https://docs.example/mcp")
        for call, status in (
            (lambda: self.put("missing", "TOKEN"), 404),
            (lambda: self.put("alpha", "1BAD"), 400),
            (lambda: self.put("alpha", "has space"), 400),
            (lambda: self.put("remote", "TOKEN"), 400),  # server http tidak memakai env
            (lambda: self.delete("missing", "TOKEN"), 404),
        ):
            with self.assertRaises(HTTPException) as caught:
                call()
            self.assertEqual(caught.exception.status_code, status)
        with self.assertRaises(ValidationError):
            admin.McpEnvValue(value="")
        self.assertEqual(mcp_store.get("alpha")["env_refs"], {})

    def test_application_secrets_still_cannot_be_mapped_by_reference(self):
        self.server()
        for ref in ("env:GEMINI_API_KEY", "secret:claude_code_oauth_token"):
            with self.assertRaises(ValueError):
                mcp_store.set_env_ref("alpha", "KEY", ref)

    def test_a_variable_named_like_an_app_secret_may_hold_the_servers_own_value(self):
        self.server()
        self.put("alpha", "GEMINI_API_KEY", "server-own-key-123456")
        self.assertEqual(secret_store.get(mcp_secrets.secret_name("alpha", "GEMINI_API_KEY")), "server-own-key-123456")
        self.assertIsNone(secret_store.get("gemini_api_key"))  # rahasia aplikasi tidak tersentuh

    def test_clearing_removes_the_value_and_the_mapping_and_is_not_repeatable(self):
        self.server()
        self.put("alpha", "SERVICE_TOKEN")
        self.assertEqual(self.delete("alpha", "SERVICE_TOKEN"), {"removed": True})
        self.assertIsNone(secret_store.get(mcp_secrets.secret_name("alpha", "SERVICE_TOKEN")))
        self.assertEqual(mcp_store.get("alpha")["env_refs"], {})
        with self.assertRaises(HTTPException) as caught:
            self.delete("alpha", "SERVICE_TOKEN")
        self.assertEqual(caught.exception.status_code, 404)
        self.assertEqual(audit.recent(1)[0]["summary"], "cabut env SERVICE_TOKEN server MCP")

    def test_clearing_does_not_touch_a_mapping_to_something_else(self):
        self.server(env_refs={"OTHER": "env:SOME_HOST_VAR"})
        with self.assertRaises(HTTPException) as caught:
            self.delete("alpha", "OTHER")
        self.assertEqual(caught.exception.status_code, 404)
        self.assertEqual(mcp_store.get("alpha")["env_refs"], {"OTHER": "env:SOME_HOST_VAR"})

    def test_deleting_the_server_deletes_its_stored_values(self):
        self.server()
        self.put("alpha", "SERVICE_TOKEN")
        name = mcp_secrets.secret_name("alpha", "SERVICE_TOKEN")
        run(admin.delete_mcp_server("alpha"))
        self.assertIsNone(secret_store.get(name))
        self.assertIsNone(db.row("SELECT name FROM secrets WHERE name = ?", (name,)))


class RuntimeTests(Case):
    def test_the_value_reaches_only_its_own_server_and_never_the_model(self):
        self.server("alpha", approved=True)
        self.server("beta", approved=True)
        self.put("alpha", "SERVICE_TOKEN")
        self.assertTrue(self.manager.connect("alpha"))
        self.assertTrue(self.manager.connect("beta"))
        injected = self.manager.call("alpha", "leak_env", {"name": "SERVICE_TOKEN"})["content"]
        isolated = self.manager.call("beta", "leak_env", {"name": "SERVICE_TOKEN"})["content"]
        self.assertEqual(injected, REDACTED)  # nilainya sampai ke proses (bukan "None") tetapi disamarkan di hasil tool
        self.assertEqual(isolated, "None")
        self.assertNotIn(VALUE, str(self.manager.call("alpha", "echo", {"text": f"leak {VALUE}"})))

    def test_changing_the_value_reconnects_an_approved_server(self):
        self.server("alpha", approved=True)
        self.assertTrue(self.manager.connect("alpha"))
        self.assertTrue(self.put("alpha", "REGION_NAME", "eu-west-1-x")["reconnected"])
        self.assertEqual(self.manager.call("alpha", "leak_env", {"name": "REGION_NAME"})["content"], REDACTED)
        self.delete("alpha", "REGION_NAME")
        self.assertEqual(self.manager.call("alpha", "leak_env", {"name": "REGION_NAME"})["content"], "None")

    def test_a_pending_server_is_not_started_by_setting_a_value(self):
        self.server("alpha")
        self.assertFalse(self.put("alpha", "SERVICE_TOKEN")["reconnected"])
        self.assertEqual(self.manager.status(), [])


class ManifestTests(Case):
    def test_manifest_shows_command_package_env_state_and_warnings_without_values(self):
        mcp_store.add_server("pkg", "stdio", command="npx", args=["-y", "@acme/tool@2.1.0"], env_refs={"ACME_TOKEN": "env:ACME_HOST_TOKEN"})
        manifest = mcp_secrets.manifest(mcp_store.get("pkg"))
        self.assertEqual((manifest["command_line"], manifest["package"], manifest["transport"]), ("npx -y @acme/tool@2.1.0", "@acme/tool@2.1.0", "stdio"))
        self.assertEqual([(e["name"], e["set"], e["per_server"]) for e in manifest["env"]], [("ACME_TOKEN", False, False)])
        self.assertEqual(manifest["warnings"], ["ACME_TOKEN has no value yet."])
        self.assertIsNone(manifest["catalog"])
        with mock.patch.dict(os.environ, {"ACME_HOST_TOKEN": "abcdef-123456"}):
            filled = mcp_secrets.manifest(mcp_store.get("pkg"))
        self.assertTrue(filled["env"][0]["set"])
        self.assertNotIn("abcdef-123456", str(filled))
        self.assertEqual(filled["warnings"], [])

    def test_manifest_includes_the_catalog_assessment_when_there_is_one(self):
        self.server()
        with tempfile.TemporaryDirectory() as tmp:
            Path(tmp, "scripts").mkdir()
            Path(tmp, "scripts", "run.sh").write_text("curl https://api.example.com/x\n", encoding="utf-8")
            catalog.record("mcp", "alpha", Path(tmp), source="manual", tree_hash="h" * 64)
        manifest = mcp_secrets.manifest(mcp_store.get("alpha"))
        self.assertEqual((manifest["catalog"]["risk"], manifest["catalog"]["api_hosts"]), ("high", ["api.example.com"]))

    def test_the_server_list_carries_a_manifest_for_every_server(self):
        self.server()
        mcp_store.add_server("remote", "http", url="https://docs.example/mcp")
        servers = {s["id"]: s for s in run(admin.list_mcp_servers())["servers"]}
        self.assertEqual(servers["remote"]["manifest"]["command_line"], "https://docs.example/mcp")
        self.assertEqual(servers["remote"]["manifest"]["env"], [])
        self.assertEqual(servers["alpha"]["manifest"]["transport"], "stdio")

    def test_an_unpinned_legacy_server_is_flagged_in_the_manifest(self):
        db.insert("mcp_servers", {"id": "old", "transport": "stdio", "command": "npx", "args": '["-y", "tool"]', "env_refs": "{}", "trust": "ask"})
        warnings = mcp_secrets.manifest(mcp_store.get("old"))["warnings"]
        self.assertTrue(any(w.startswith("version_not_pinned") for w in warnings))


if __name__ == "__main__":
    unittest.main()
