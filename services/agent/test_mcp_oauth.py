"""OAuth untuk server MCP jarak jauh (Fase 12, D10): alur masuk penuh terhadap server MCP palsu berproteksi OAuth (loopback).

Server palsu memakai kerangka OAuth dari SDK `mcp` (pendaftaran klien dinamis, PKCE, token + refresh) dan setuju otomatis; "browser"
di test hanya meneruskan hasil pengalihan ke rute callback aplikasi. Tidak ada jaringan di luar 127.0.0.1.
"""

import json
import os
import time
import unittest
from unittest import mock
from urllib.parse import parse_qs, urlparse

import httpx
from fastapi import HTTPException
from fastapi.testclient import TestClient

import mcp_manager
import mcp_oauth
import secret_store
from store import db
from store import mcp as mcp_store
from test_support_oauth_mcp import FakeOAuthMcp

SERVER_ID = "remote-docs"


class McpOAuthTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.fake = FakeOAuthMcp().start()

    @classmethod
    def tearDownClass(cls):
        cls.fake.stop()

    def setUp(self):
        env = mock.patch.dict(os.environ, {"NO_PROXY": "127.0.0.1,localhost", "no_proxy": "127.0.0.1,localhost", "HTTP_PROXY": "", "HTTPS_PROXY": "", "http_proxy": "", "https_proxy": ""})
        env.start()  # run_offline_tests mengarahkan proxy ke port mati; uji loopback tidak boleh lewat proxy
        self.addCleanup(env.stop)
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.backend = secret_store.MemoryBackend()
        secret_store.set_backend(self.backend)
        self.addCleanup(secret_store.set_backend, secret_store.WindowsCredentialBackend())
        secret_store._cache.clear()
        self.addCleanup(secret_store._cache.clear)
        self.manager = mcp_manager.McpManager()
        self.addCleanup(self.manager.shutdown)
        mcp_oauth._flows.clear()
        self.addCleanup(mcp_oauth._flows.clear)
        self.addCleanup(mcp_oauth.set_browser_opener, mcp_oauth.open_in_browser)
        self.opened: list[str] = []
        self.base_calls = self.fake.provider.authorize_calls
        mcp_store.add_server(SERVER_ID, "http", url=self.fake.url, auth="oauth")
        mcp_store.set_status(SERVER_ID, "approved")
        import main

        self.api = TestClient(main.app)
        self.redirect_uri = "http://127.0.0.1:8765" + mcp_oauth.CALLBACK_PATH

    def browser_that_logs_in(self, url: str) -> None:
        """Browser palsu: buka alamat otorisasi (server palsu setuju otomatis), lalu teruskan pengalihan ke rute callback aplikasi."""
        self.opened.append(url)
        response = httpx.get(url, follow_redirects=False, timeout=10)
        target = urlparse(response.headers["location"])
        callback = self.api.get(target.path, params={k: v[0] for k, v in parse_qs(target.query).items()})
        self.assertEqual(callback.status_code, 200, callback.text)

    def sign_in(self) -> bool:
        mcp_oauth.set_browser_opener(self.browser_that_logs_in)
        flow = mcp_oauth.begin(SERVER_ID)
        try:
            return self.manager.connect(SERVER_ID, flow=flow, redirect_uri=self.redirect_uri)
        finally:
            mcp_oauth.finish(SERVER_ID)

    def test_automatic_connect_without_tokens_never_opens_a_browser(self):
        mcp_oauth.set_browser_opener(lambda url: self.fail("browser dibuka tanpa diminta"))
        self.assertFalse(self.manager.connect(SERVER_ID))
        status = {item["id"]: item for item in self.manager.status()}[SERVER_ID]
        self.assertEqual((status["connected"], status["needs_sign_in"]), (False, True))
        self.assertEqual(self.fake.provider.authorize_calls, self.base_calls)  # server bahkan tidak dihubungi

    def test_full_sign_in_then_tools_work_and_tokens_stay_encrypted(self):
        self.assertTrue(self.sign_in())
        self.assertEqual(len(self.opened), 1)
        self.assertTrue(mcp_oauth.safe_authorization_url(self.opened[0]))
        result = self.manager.call(SERVER_ID, "echo", {"message": "halo"})
        self.assertIn("echo: halo", json.dumps(result))
        self.assertTrue(mcp_oauth.has_tokens(SERVER_ID))
        # token tidak bocor lewat API maupun tabel server
        listing = self.api.get("/api/mcp/servers").json()
        text = json.dumps(listing)
        self.assertNotIn("access-", text)
        self.assertNotIn("refresh-", text)
        entry = listing["servers"][0]
        self.assertEqual(entry["oauth"], {"signed_in": True, "waiting": False, "authorization_url": None})
        self.assertNotIn("access-", json.dumps(db.rows("SELECT * FROM mcp_servers")))

    def test_reconnect_after_restart_uses_stored_tokens_without_a_browser(self):
        self.assertTrue(self.sign_in())
        self.manager.disconnect(SERVER_ID)
        mcp_oauth.set_browser_opener(lambda url: self.fail("tidak boleh membuka browser lagi"))
        fresh = mcp_manager.McpManager()
        self.addCleanup(fresh.shutdown)
        self.assertTrue(fresh.connect(SERVER_ID))
        self.assertIn("echo: lagi", json.dumps(fresh.call(SERVER_ID, "echo", {"message": "lagi"})))
        self.assertEqual(self.fake.provider.authorize_calls, self.base_calls + 1)

    def test_expired_access_token_is_refreshed_silently(self):
        self.assertTrue(self.sign_in())
        self.manager.disconnect(SERVER_ID)
        secret_store.put(mcp_oauth._secret_name(SERVER_ID, "expiry"), json.dumps({"at": time.time() - 10}))  # token akses sudah kedaluwarsa
        issued = len(self.fake.provider.access)
        mcp_oauth.set_browser_opener(lambda url: self.fail("refresh tidak boleh membuka browser"))
        fresh = mcp_manager.McpManager()
        self.addCleanup(fresh.shutdown)
        self.assertTrue(fresh.connect(SERVER_ID))
        self.assertEqual(self.fake.provider.authorize_calls, self.base_calls + 1)  # tanpa otorisasi baru
        self.assertGreater(len(self.fake.provider.access), issued)  # token baru terbit lewat refresh

    def test_sign_out_forgets_tokens(self):
        self.assertTrue(self.sign_in())
        response = self.api.delete(f"/api/mcp/servers/{SERVER_ID}/oauth")
        self.assertEqual(response.status_code, 200)
        self.assertFalse(mcp_oauth.has_tokens(SERVER_ID))
        self.assertFalse(self.manager.connect(SERVER_ID))
        self.assertTrue({item["id"]: item for item in self.manager.status()}[SERVER_ID]["needs_sign_in"])

    def test_callback_is_open_but_only_accepts_the_waiting_state(self):
        self.assertEqual(self.api.get(mcp_oauth.CALLBACK_PATH, params={"code": "x", "state": "tebakan"}).status_code, 400)
        self.assertEqual(self.api.get(mcp_oauth.CALLBACK_PATH, params={"code": "x"}).status_code, 400)
        flow = mcp_oauth.begin(SERVER_ID)
        flow.state = "state-asli"
        wrong = self.api.get(mcp_oauth.CALLBACK_PATH, params={"code": "x", "state": "state-lain"})
        self.assertEqual(wrong.status_code, 400)
        self.assertFalse(flow.result.done())  # tebakan salah tidak menyelesaikan alur
        self.assertNotIn("state-lain", wrong.text)  # halaman statis, tidak memantulkan parameter
        right = self.api.get(mcp_oauth.CALLBACK_PATH, params={"code": "kode", "state": "state-asli"})
        self.assertEqual(right.status_code, 200)
        self.assertEqual(flow.result.result(), {"code": "kode", "state": "state-asli"})
        again = self.api.get(mcp_oauth.CALLBACK_PATH, params={"code": "kode2", "state": "state-asli"})
        self.assertEqual(again.status_code, 400)  # sekali pakai

    def test_callback_is_reachable_without_a_session_token_but_nothing_else_is(self):
        import main

        with mock.patch.dict(os.environ, {"WORKS_API_TOKEN": "t" * 32, "WORKS_DISABLE_LOCAL_ACCESS": ""}):
            guarded = TestClient(main.app, base_url="http://127.0.0.1:8000")
            self.assertEqual(guarded.get("/api/mcp/servers").status_code, 401)  # rute lain tetap butuh token
            flow = mcp_oauth.begin(SERVER_ID)
            flow.state = "s1"
            self.assertEqual(guarded.get(mcp_oauth.CALLBACK_PATH, params={"code": "k", "state": "s1"}).status_code, 200)
            self.assertEqual(guarded.get(mcp_oauth.CALLBACK_PATH, params={"code": "k", "state": "s1"}, headers={"Host": "evil.example"}).status_code, 403)  # Host asing tetap ditolak
            self.assertEqual(guarded.get(mcp_oauth.CALLBACK_PATH, params={"code": "k", "state": "s2"}, headers={"Origin": "https://evil.example"}).status_code, 403)

    def test_denied_sign_in_fails_cleanly(self):
        def deny(url: str) -> None:
            state = parse_qs(urlparse(url).query)["state"][0]
            self.api.get(mcp_oauth.CALLBACK_PATH, params={"error": "access_denied", "state": state})

        mcp_oauth.set_browser_opener(deny)
        flow = mcp_oauth.begin(SERVER_ID)
        try:
            self.assertFalse(self.manager.connect(SERVER_ID, flow=flow, redirect_uri=self.redirect_uri))
        finally:
            mcp_oauth.finish(SERVER_ID)
        self.assertFalse(mcp_oauth.has_tokens(SERVER_ID))

    def test_unsafe_authorization_address_is_never_opened(self):
        for bad in ("http://evil.example/authorize?state=1", "https://user:pw@evil.example/a", "file:///C:/x", "javascript:alert(1)"):
            self.assertFalse(mcp_oauth.safe_authorization_url(bad), bad)
        for good in ("https://login.example/authorize?state=1", "http://127.0.0.1:9/authorize"):
            self.assertTrue(mcp_oauth.safe_authorization_url(good), good)

    def test_only_one_sign_in_per_server_at_a_time(self):
        flow = mcp_oauth.begin(SERVER_ID)
        with self.assertRaises(mcp_oauth.OAuthError):
            mcp_oauth.begin(SERVER_ID)
        mcp_oauth.finish(SERVER_ID)
        self.assertIsNotNone(mcp_oauth.begin(SERVER_ID))
        self.assertIsNotNone(flow)

    def test_start_endpoint_validates_the_server(self):
        self.assertEqual(self.api.post("/api/mcp/servers/tidak-ada/oauth/start").status_code, 404)
        mcp_store.add_server("lokal", "http", url="https://plain.example/mcp")
        self.assertEqual(self.api.post("/api/mcp/servers/lokal/oauth/start").json()["detail"]["code"], "mcp_not_oauth")
        mcp_store.add_server("belum", "http", url="https://x.example/mcp", auth="oauth")
        self.assertEqual(self.api.post("/api/mcp/servers/belum/oauth/start").json()["detail"]["code"], "mcp_not_approved")

    def test_oauth_needs_https_and_http_servers_only(self):
        with self.assertRaises(ValueError):
            mcp_store.add_server("jelek", "http", url="http://remote.example/mcp", auth="oauth")
        with self.assertRaises(ValueError):
            mcp_store.add_server("stdio-oauth", "stdio", command="python", auth="oauth")
        with self.assertRaises(ValueError):
            mcp_store.add_server("aneh", "http", url="https://x.example/mcp", auth="basic")

    def test_channel_flow_ttl_is_ten_minutes_single_use_and_never_opens_browser(self):
        self.assertEqual(mcp_oauth.FLOW_TIMEOUT_SECONDS, 600.0)
        now = [1000.0]
        mcp_oauth.set_browser_opener(lambda url: self.fail("kanal tidak boleh membuka browser backend"))
        url = mcp_oauth.start_channel_sign_in(
            SERVER_ID,
            redirect_uri=self.redirect_uri,
            clock=lambda: now[0],
            manager=self.manager,
        )
        self.assertTrue(mcp_oauth.safe_authorization_url(url))
        state = parse_qs(urlparse(url).query)["state"][0]
        # Masih berlaku di menit ke-9,59
        now[0] += 599.0
        self.assertFalse(mcp_oauth.current(SERVER_ID).expired)
        # Lewat 10 menit: callback ditolak 400 dan token tidak tersimpan
        now[0] += 2.0
        self.assertTrue(mcp_oauth.current(SERVER_ID).expired)
        expired_resp = self.api.get(mcp_oauth.CALLBACK_PATH, params={"code": "k", "state": state})
        self.assertEqual(expired_resp.status_code, 400)
        self.assertFalse(mcp_oauth.has_tokens(SERVER_ID))
        mcp_oauth.finish(SERVER_ID)

        # Alur baru: sekali pakai berhasil, pengulangan dengan state sama ditolak 400
        now[0] = 2000.0
        url2 = mcp_oauth.start_channel_sign_in(
            SERVER_ID,
            redirect_uri=self.redirect_uri,
            clock=lambda: now[0],
            manager=self.manager,
        )
        response = httpx.get(url2, follow_redirects=False, timeout=10)
        target = urlparse(response.headers["location"])
        params = {k: v[0] for k, v in parse_qs(target.query).items()}
        first = self.api.get(target.path, params=params)
        self.assertEqual(first.status_code, 200, first.text)
        replay = self.api.get(target.path, params=params)
        self.assertEqual(replay.status_code, 400)
        # Tunggu thread connect menyelesaikan penyimpanan token secara deterministik
        deadline = time.monotonic() + 10.0
        while not mcp_oauth.has_tokens(SERVER_ID) and time.monotonic() < deadline:
            time.sleep(0.01)
        self.assertTrue(mcp_oauth.has_tokens(SERVER_ID))


if __name__ == "__main__":
    unittest.main()
