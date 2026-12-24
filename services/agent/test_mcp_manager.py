"""Fase 4: registri dan klien MCP (stdio + Streamable HTTP) dengan server fixture nyata, persetujuan, dan isolasi environment."""

import asyncio
import os
import socket
import sys
import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest import mock

from fastapi import HTTPException

import mcp_manager
import tools_local
import untrusted
from mcp_manager import McpManager
from routers import admin
from store import audit, db
from store import mcp as mcp_store

FIXTURE = str(Path(__file__).parent / "scripts" / "mcp_fixture_server.py")


class McpCase(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.manager = McpManager()
        self.addCleanup(self.manager.shutdown)
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.dir = Path(self.tmp.name).resolve()

    def stdio_server(self, server_id="fixture", trust="ask", approved=True, env_refs=None):
        mcp_store.add_server(server_id, "stdio", command=sys.executable, args=[FIXTURE], trust=trust, env_refs=env_refs)
        if approved:
            mcp_store.set_status(server_id, "approved")


class RegistryTests(McpCase):
    def test_new_server_is_pending_and_validated(self):
        server = mcp_store.add_server("srv-1", "stdio", command="npx", args=["-y", "x@1.0.0"])
        self.assertEqual((server["status"], server["trust"], server["args"], server["env_refs"]), ("pending", "ask", ["-y", "x@1.0.0"], {}))
        for kwargs in (
            dict(server_id="Buruk ID", transport="stdio", command="x"),
            dict(server_id="a", transport="ftp", command="x"),
            dict(server_id="a", transport="stdio"),
            dict(server_id="a", transport="http", url="ftp://x"),
            dict(server_id="a", transport="stdio", command="x", trust="semua"),
            dict(server_id="a", transport="stdio", command="x", env_refs={"TOKEN": "rahasia-langsung"}),
            dict(server_id="a", transport="stdio", command="x", env_refs={"1BAD": "env:X"}),
        ):
            with self.subTest(kwargs=kwargs), self.assertRaises(ValueError):
                mcp_store.add_server(**kwargs)

    def test_status_lifecycle(self):
        mcp_store.add_server("srv", "http", url="http://127.0.0.1:1/mcp")
        self.assertTrue(mcp_store.set_status("srv", "approved"))
        self.assertIsNotNone(mcp_store.get("srv")["approved_at"])
        self.assertEqual([s["id"] for s in mcp_store.list_servers("approved")], ["srv"])
        self.assertTrue(mcp_store.set_status("srv", "denied"))
        self.assertIsNone(mcp_store.get("srv")["approved_at"])
        self.assertFalse(mcp_store.set_status("tidak-ada", "approved"))
        with self.assertRaises(ValueError):
            mcp_store.set_status("srv", "sembarang")
        self.assertTrue(mcp_store.delete("srv"))

    def test_unapproved_server_is_never_started(self):
        self.stdio_server(approved=False)
        self.assertFalse(self.manager.connect("fixture"))
        self.assertEqual(self.manager.tool_names(), set())
        mcp_store.set_status("fixture", "denied")
        self.assertEqual(self.manager.connect_approved(), {})


class StdioServerTests(McpCase):
    def test_tools_are_namespaced_with_schema_and_classified(self):
        self.stdio_server(trust="read")
        self.assertTrue(self.manager.connect("fixture"))
        names = self.manager.tool_names()
        self.assertEqual(names, {"fixture__echo", "fixture__leak_env", "fixture__touch"})
        declaration = {d.name: d for d in self.manager.tool().function_declarations}["fixture__echo"]
        self.assertTrue(declaration.description.startswith("[MCP:fixture]"))
        self.assertIn("text", declaration.json_schema["properties"])
        self.assertTrue(self.manager.classify("fixture__echo")["auto"])  # hanya-baca + server tepercaya
        self.assertFalse(self.manager.classify("fixture__touch")["auto"])  # tanpa readOnlyHint
        self.assertIsNone(self.manager.classify("fixture__tidak_ada"))

    def test_untrusted_server_never_auto_runs_even_read_only_tools(self):
        self.stdio_server(trust="ask")
        self.manager.connect("fixture")
        self.assertFalse(self.manager.classify("fixture__echo")["auto"])

    def test_readonly_tool_from_trusted_server_runs_inline_and_is_marked_untrusted(self):
        self.stdio_server(trust="read")
        self.manager.connect("fixture")
        with mock.patch.object(mcp_manager, "manager", self.manager):
            response, staged = mcp_manager.dispatch_mcp_tool_call("fixture__echo", {"text": "halo MCP"})
        self.assertIsNone(staged)
        self.assertEqual(response["content"], "halo MCP")
        self.assertTrue(untrusted.is_marked(response))
        self.assertEqual(response["source"], "mcp:fixture")
        self.assertEqual((audit.recent(1)[0]["tool"], audit.recent(1)[0]["decision"]), ("mcp_call", "allowed"))

    def test_side_effect_tool_needs_approval_and_runs_only_after(self):
        self.stdio_server(trust="read")
        self.manager.connect("fixture")
        target = self.dir / "dibuat.txt"
        with mock.patch.object(mcp_manager, "manager", self.manager):
            response, _ = mcp_manager.dispatch_mcp_tool_call("fixture__touch", {"path": str(target)})
            approval = response["__approval__"]
            self.assertEqual((approval["tool"], approval["args"]["tool"], approval["tier"]), ("mcp_call", "touch", "exec"))
            self.assertFalse(target.exists())
            denied = tools_local.run_approval(approval, approved=False)
            self.assertEqual(denied["error"], "denied_by_user")
            self.assertFalse(target.exists())
            result = tools_local.run_approval(approval, approved=True)
        self.assertFalse(result["is_error"])
        self.assertTrue(target.exists())
        self.assertTrue(untrusted.is_marked(result))

    def test_server_environment_is_minimal_and_refs_are_injected(self):
        self.stdio_server(trust="read", env_refs={"EXTRA_SETTING": "env:MCP_TEST_SOURCE"})
        with mock.patch.dict(os.environ, {"GEMINI_API_KEY": "rahasia", "WORKS_API_TOKEN": "token", "MCP_TEST_SOURCE": "nilai-sumber"}):
            self.assertTrue(self.manager.connect("fixture"))
        results = {name: self.manager.call("fixture", "leak_env", {"name": name})["content"] for name in ("GEMINI_API_KEY", "WORKS_API_TOKEN", "EXTRA_SETTING")}
        self.assertEqual(results, {"GEMINI_API_KEY": "None", "WORKS_API_TOKEN": "None", "EXTRA_SETTING": "nilai-sumber"})

    def test_revoked_approval_blocks_calls_and_disconnect_removes_tools(self):
        self.stdio_server(trust="read")
        self.manager.connect("fixture")
        self.assertFalse(self.manager.call("fixture", "echo", {"text": "x"})["is_error"])
        mcp_store.set_status("fixture", "disabled")
        self.assertEqual(self.manager.call("fixture", "echo", {"text": "x"})["error"], "server_not_approved")
        self.manager.disconnect("fixture")
        self.assertEqual(self.manager.tool_names(), set())
        self.assertIsNone(self.manager.tool())
        self.assertEqual(mcp_manager.dispatch_mcp_tool_call.__name__, "dispatch_mcp_tool_call")

    def test_broken_server_does_not_break_the_manager(self):
        mcp_store.add_server("rusak", "stdio", command=sys.executable, args=["-c", "import sys; sys.exit(3)"])
        mcp_store.set_status("rusak", "approved")
        self.assertFalse(self.manager.connect("rusak"))
        self.assertEqual(self.manager.tool_names(), set())
        self.assertEqual(self.manager.call("rusak", "x", {})["error"], "server_unavailable")

    def test_server_process_dying_drops_the_tools_and_reconnects(self):  # T16-7
        script = self.dir / "crash_server.py"
        script.write_text(
            "from mcp.server.mcpserver import MCPServer\n"
            "import os\n"
            "server = MCPServer('crash')\n"
            "@server.tool(annotations={'readOnlyHint': True})\n"
            "def ok(text: str) -> str:\n"
            "    return text\n"
            "@server.tool(annotations={'readOnlyHint': True})\n"
            "def crash() -> str:\n"
            "    os._exit(1)\n"
            "if __name__ == '__main__':\n"
            "    server.run()\n",
            encoding="utf-8",
        )
        mcp_store.add_server("crashy", "stdio", command=sys.executable, args=[str(script)], trust="read")
        mcp_store.set_status("crashy", "approved")
        self.assertTrue(self.manager.connect("crashy"))
        self.assertFalse(self.manager.call("crashy", "ok", {"text": "a"}).get("is_error", False))
        first_pid_status = self.manager.status()[0]
        self.assertTrue(first_pid_status["connected"])
        result = self.manager.call("crashy", "crash", {})  # proses server keluar di tengah panggilan
        self.assertEqual(result["error"], "server_connection_lost")
        status = self.manager.status()
        self.assertTrue(status and status[0]["connected"], status)  # tersambung lagi dengan proses baru
        again = self.manager.call("crashy", "ok", {"text": "b"})
        self.assertNotIn("error", again)
        self.assertEqual(again["content"], "b")

    def test_tool_error_from_a_live_server_does_not_trigger_reconnect(self):
        self.stdio_server("fixture", trust="read")
        self.assertTrue(self.manager.connect("fixture"))
        with mock.patch.object(self.manager, "_recover") as recover:
            result = self.manager.call("fixture", "tidak-ada", {})
        self.assertEqual(result["error"], "mcp_call_failed") if "error" in result else self.assertTrue(result.get("is_error"))
        recover.assert_not_called()

    def test_unknown_tool_dispatch_is_an_error_not_a_crash(self):
        with mock.patch.object(mcp_manager, "manager", self.manager):
            response, _ = mcp_manager.dispatch_mcp_tool_call("fixture__x", {})
        self.assertEqual(response["error"], "unknown_tool")


def free_port() -> int:
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


class StreamableHttpTests(McpCase):
    def test_http_server_connects_lists_and_calls(self):
        import uvicorn
        from mcp.server.mcpserver import MCPServer

        server = MCPServer("http-fixture")

        @server.tool(annotations={"readOnlyHint": True})
        def add(a: int, b: int) -> int:
            """Jumlahkan."""
            return a + b

        port = free_port()
        config = uvicorn.Config(server.streamable_http_app(), host="127.0.0.1", port=port, log_level="error")
        uv = uvicorn.Server(config)
        thread = threading.Thread(target=uv.run, daemon=True)
        thread.start()
        self.addCleanup(lambda: (setattr(uv, "should_exit", True), thread.join(5)))
        deadline = time.monotonic() + 10
        while not uv.started and time.monotonic() < deadline:
            time.sleep(0.05)
        self.assertTrue(uv.started, "server HTTP uji tidak naik")
        mcp_store.add_server("webtools", "http", url=f"http://127.0.0.1:{port}/mcp", trust="read")
        mcp_store.set_status("webtools", "approved")
        # run_offline_tests memasang HTTP_PROXY palsu; loopback harus lolos tanpa proxy.
        with mock.patch.dict(os.environ, {"NO_PROXY": "127.0.0.1,localhost", "no_proxy": "127.0.0.1,localhost"}):
            self.assertTrue(self.manager.connect("webtools"))
        self.assertEqual(self.manager.tool_names(), {"webtools__add"})
        self.assertTrue(self.manager.classify("webtools__add")["auto"])
        result = self.manager.call("webtools", "add", {"a": 2, "b": 3})
        self.assertEqual((result["is_error"], result["content"]), (False, "5"))


class AdminRouterTests(McpCase):
    def run_async(self, coro):
        return asyncio.run(coro)

    def test_folder_management_and_audit(self):
        folder = self.run_async(admin.add_folder(admin.FolderRequest(path=str(self.dir), access="readwrite")))
        self.assertEqual(folder["access"], "readwrite")
        self.assertEqual(len(self.run_async(admin.list_folders())["folders"]), 1)
        with self.assertRaises(HTTPException) as bad:
            self.run_async(admin.add_folder(admin.FolderRequest(path=str(self.dir / "tidak-ada"))))
        self.assertEqual(bad.exception.status_code, 400)
        self.assertEqual(self.run_async(admin.remove_folder(str(self.dir))), {"removed": True})
        with self.assertRaises(HTTPException):
            self.run_async(admin.remove_folder(str(self.dir)))
        entries = self.run_async(admin.get_audit(limit=10, tool="allowed_folders"))["entries"]
        self.assertEqual([(e["decision"], e["actor"], e["tier"]) for e in entries], [("denied", "user", "admin"), ("denied", "user", "admin"), ("approved", "user", "admin")])  # folder tidak ada juga tercatat

    def test_server_registration_requires_explicit_approval(self):
        body = admin.McpServerRequest(id="fixture", transport="stdio", command=sys.executable, args=[FIXTURE], trust="read")
        created = self.run_async(admin.add_mcp_server(body))
        self.assertEqual(created["status"], "pending")
        with self.assertRaises(HTTPException) as dup:
            self.run_async(admin.add_mcp_server(body))
        self.assertEqual(dup.exception.status_code, 409)
        with mock.patch.object(admin.mcp_manager, "manager", self.manager):
            listing = self.run_async(admin.list_mcp_servers())["servers"]
            self.assertEqual((listing[0]["status"], listing[0]["runtime"]), ("pending", None))
            self.assertEqual(self.manager.tool_names(), set())  # menambah saja tidak menjalankan
            approved = self.run_async(admin.approve_mcp_server("fixture"))
            self.assertEqual((approved["status"], approved["connected"]), ("approved", True))
            self.assertIn("fixture__echo", self.manager.tool_names())
            self.assertEqual(self.run_async(admin.deny_mcp_server("fixture"))["status"], "denied")
            self.assertEqual(self.manager.tool_names(), set())
            self.assertEqual(self.run_async(admin.delete_mcp_server("fixture")), {"removed": True})
        with self.assertRaises(HTTPException):
            self.run_async(admin.approve_mcp_server("tidak-ada"))
        decisions = [(e["tool"], e["decision"]) for e in reversed(audit.recent(10))]
        self.assertEqual(decisions, [("mcp:fixture", "allowed"), ("mcp:fixture", "approved"), ("mcp:fixture", "denied"), ("mcp:fixture", "denied")])

    def test_invalid_registration_is_a_400(self):
        with self.assertRaises(HTTPException) as bad:
            self.run_async(admin.add_mcp_server(admin.McpServerRequest(id="x", transport="stdio")))
        self.assertEqual(bad.exception.status_code, 400)


if __name__ == "__main__":
    unittest.main()
