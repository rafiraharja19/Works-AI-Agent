"""15.8-a Works sebagai server MCP read-only: mati bawaan, token khusus, hanya baca, tidak membocorkan rahasia."""

import asyncio
import json
import socket
import unittest
from unittest import mock

import httpx2
from fastapi import HTTPException

import mcp_serve
from routers import mcp_serve as router
from store import db

SECRET_TOKEN = "sk-test-0123456789abcdef"


def free_port() -> int:
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        return probe.getsockname()[1]


class ServeCase(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)


class TokenTests(ServeCase):
    def test_off_by_default_and_the_token_is_only_stored_as_a_hash(self):
        self.assertEqual(mcp_serve.get_settings(), {"enabled": False, "token_set": False, "token_last4": None})
        token = mcp_serve.rotate_token()
        self.assertTrue(token.startswith("wmcp_"))
        self.assertNotIn(token, json.dumps(db.rows("SELECT * FROM app_settings")))
        self.assertTrue(mcp_serve.verify(token))
        self.assertFalse(mcp_serve.verify(token + "x"))
        self.assertFalse(mcp_serve.verify(""))

    def test_last4_follows_rotate_and_clear_and_legacy_tokens_have_none(self):
        token = mcp_serve.rotate_token()
        self.assertEqual(mcp_serve.get_settings()["token_last4"], token[-4:])
        self.assertNotIn(token, json.dumps(db.rows("SELECT * FROM app_settings")))
        mcp_serve.clear_token()
        self.assertIsNone(mcp_serve.get_settings()["token_last4"])
        mcp_serve.rotate_token()
        data = mcp_serve._read()
        data.pop("token_last4")  # token lama sebelum 11.1o
        mcp_serve._write(data)
        self.assertTrue(mcp_serve.get_settings()["token_set"])
        self.assertIsNone(mcp_serve.get_settings()["token_last4"])

    def test_rotating_invalidates_the_old_token_and_clearing_removes_access(self):
        first = mcp_serve.rotate_token()
        second = mcp_serve.rotate_token()
        self.assertFalse(mcp_serve.verify(first))
        self.assertTrue(mcp_serve.verify(second))
        mcp_serve.clear_token()
        self.assertFalse(mcp_serve.verify(second))

    def test_the_main_session_token_is_not_accepted(self):
        with mock.patch.dict("os.environ", {"WORKS_API_TOKEN": "sesi-utama"}):
            mcp_serve.rotate_token()
            self.assertFalse(mcp_serve.verify("sesi-utama"))

    def test_no_token_means_nothing_verifies(self):
        self.assertFalse(mcp_serve.verify("apa-saja"))


class ToolTests(ServeCase):
    def test_only_read_tools_are_exposed(self):
        self.assertEqual(sorted(mcp_serve.TOOL_NAMES), ["get_conversation", "list_conversations", "list_memories", "search_conversations", "search_memory"])
        for name in mcp_serve.TOOL_NAMES:
            self.assertTrue(name.startswith(("search_", "list_", "get_")))

    def test_conversation_text_is_redacted_and_clipped(self):
        db.execute("INSERT INTO conversations (id, title, created_at, updated_at) VALUES ('c1', 'Judul', '2026-10-26', '2026-10-26')")
        db.execute("INSERT INTO messages (id, conversation_id, role, content, created_at) VALUES ('m1', 'c1', 'user', ?, '2026-10-26T01:00:00')", (f"kunci saya {SECRET_TOKEN} " + "x" * 5000,))
        result = mcp_serve.get_conversation("c1")
        text = json.dumps(result)
        self.assertNotIn(SECRET_TOKEN, text)
        self.assertLessEqual(len(result["messages"][0]["text"]), 1200)
        self.assertEqual(mcp_serve.get_conversation("tidak-ada"), {"error": "not_found"})

    def test_list_conversations_and_limits(self):
        for index in range(30):
            db.execute("INSERT INTO conversations (id, title, created_at, updated_at) VALUES (?, ?, '2026-10-26', ?)", (f"c{index}", f"T{index}", f"2026-10-26T01:{index:02d}"))
        self.assertEqual(len(mcp_serve.list_conversations(500)), mcp_serve.MAX_RESULTS)
        self.assertEqual(len(mcp_serve.list_conversations(3)), 3)

    def test_a_failing_tool_returns_an_error_object_not_an_exception(self):
        wrapped = mcp_serve._wrap(lambda: (_ for _ in ()).throw(RuntimeError("rahasia internal")))
        self.assertEqual(json.loads(wrapped()), {"error": "RuntimeError"})


class GateTests(ServeCase):
    def call(self, headers: dict[str, str], peer: str = "127.0.0.1") -> int:
        sent: list[dict] = []

        async def inner(scope, receive, send):
            await send({"type": "http.response.start", "status": 200, "headers": []})
            await send({"type": "http.response.body", "body": b"ok"})

        async def send(message):
            sent.append(message)

        scope = {"type": "http", "method": "POST", "path": "/mcp", "client": (peer, 50000), "headers": [(key.encode(), value.encode()) for key, value in headers.items()]}
        asyncio.run(mcp_serve.Gate(inner)(scope, None, send))
        return sent[0]["status"]

    def test_gate_requires_loopback_no_origin_and_the_dedicated_token(self):
        token = mcp_serve.rotate_token()
        good = {"host": "127.0.0.1:8766", "authorization": f"Bearer {token}"}
        self.assertEqual(self.call(good), 200)
        self.assertEqual(self.call({**good, "host": "evil.example"}), 403)
        self.assertEqual(self.call({**good, "origin": "https://evil.example"}), 403)
        self.assertEqual(self.call({"host": "127.0.0.1:8766"}), 401)
        self.assertEqual(self.call({**good, "authorization": "Bearer salah"}), 401)
        self.assertEqual(self.call({**good, "authorization": f"Basic {token}"}), 401)
        self.assertEqual(self.call(good, peer="192.168.1.5"), 403)


class RouterTests(ServeCase):
    def setUp(self):
        super().setUp()
        self.listener = mcp_serve.McpServeListener()
        self.listener.port = free_port()
        self.request = mock.Mock()
        self.request.app.state.mcp_serve = self.listener

    def test_enabling_without_a_token_is_a_409(self):
        with self.assertRaises(HTTPException) as raised:
            asyncio.run(router.put_mcp_serve(router.McpServeSettings(enabled=True), self.request))
        self.assertEqual(raised.exception.status_code, 409)

    def test_token_is_returned_once_and_never_by_status(self):
        created = asyncio.run(router.create_token(self.request))
        self.assertTrue(created["token"].startswith("wmcp_"))
        status = asyncio.run(router.get_mcp_serve(self.request))
        self.assertNotIn("token", status)
        self.assertNotIn(created["token"], json.dumps(status))
        self.assertEqual(status["token_last4"], created["token"][-4:])
        self.assertTrue(status["token_set"])
        self.assertFalse(status["running"])  # token ada tetapi belum dinyalakan

    def test_audit_never_contains_the_token(self):
        created = asyncio.run(router.create_token(self.request))
        self.assertNotIn(created["token"], json.dumps(db.rows("SELECT * FROM audit_log"), default=str))


class EndToEndTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.token = mcp_serve.rotate_token()
        mcp_serve.set_enabled(True)
        self.listener = mcp_serve.McpServeListener()
        self.listener.port = free_port()
        await self.listener.apply()
        self.addAsyncCleanup(self.listener.stop)

    async def test_a_real_mcp_client_lists_and_calls_read_tools_and_others_are_refused(self):
        self.assertTrue(self.listener.running, self.listener.error)
        db.execute("INSERT INTO conversations (id, title, created_at, updated_at) VALUES ('c1', 'Rapat kampus', '2026-10-26', '2026-10-26')")
        from mcp.client.session import ClientSession
        from mcp.client.streamable_http import streamable_http_client

        url = f"http://127.0.0.1:{self.listener.port}/mcp"
        async with httpx2.AsyncClient(headers={"Authorization": f"Bearer {self.token}"}, trust_env=False) as http:
            async with streamable_http_client(url, http_client=http) as streams:
                async with ClientSession(streams[0], streams[1]) as session:
                    await session.initialize()
                    tools = {tool.name for tool in (await session.list_tools()).tools}
                    self.assertEqual(tools, set(mcp_serve.TOOL_NAMES))
                    result = await session.call_tool("list_conversations", {"limit": 5})
                    self.assertIn("Rapat kampus", result.content[0].text)
        async with httpx2.AsyncClient(trust_env=False) as bare:
            self.assertEqual((await bare.post(url, json={})).status_code, 401)
        async with httpx2.AsyncClient(headers={"Authorization": "Bearer sesi-utama"}, trust_env=False) as wrong:
            self.assertEqual((await wrong.post(url, json={})).status_code, 401)

    async def test_turning_it_off_closes_the_port(self):
        mcp_serve.set_enabled(False)
        await self.listener.apply()
        self.assertFalse(self.listener.running)
        async with httpx2.AsyncClient(trust_env=False) as bare:
            with self.assertRaises(httpx2.TransportError):
                await bare.post(f"http://127.0.0.1:{self.listener.port}/mcp", json={})


if __name__ == "__main__":
    unittest.main()
