"""Fase 26c.5 (🔒): tautan sign-in OAuth sekali pakai (TTL 10 menit) per kanal (Telegram, WhatsApp, Gmail).

Menguji dengan server OAuth palsu (loopback, tanpa kunci nyata):
* Keadaan ``sign_in`` dari Telegram, WhatsApp, dan Gmail menghasilkan tautan OAuth sekali pakai (TTL 10 menit)
  dengan teks ADR §13.3 dan TIDAK pernah membuka browser di mesin backend.
* Tautan kedaluwarsa (> 10 menit) atau dipakai ulang ditolak (HTTP 400) pada tiap kanal.
* Tautan, parameter ``state``, ``code``, dan token tidak pernah muncul di log, ``audit_log``, atau tabel DB.
* Keadaan lain (``approve``, ``install``, ``missing_env``) di ketiga kanal (serta semua keadaan di ``web-remote``)
  menghasilkan ``connect_needs_desktop`` dan tidak pernah memicu OAuth atau perubahan server.
"""

from __future__ import annotations

import asyncio
import json
import logging
import os
import re
import time
import unittest
from email import message_from_bytes
from email.policy import default as email_policy
from typing import Any
from unittest import mock
from urllib.parse import parse_qs, urlparse

import httpx
from fastapi.testclient import TestClient

import email_gateway as eg
import main
import mcp_manager
import mcp_oauth
import run_context
import secret_store
import telegram_gateway as tg
import tools_connect
import whatsapp_gateway as wg
from store import db, remote
from store import mcp as mcp_store
from store import whatsapp as wa_store
from test_email_gateway import OWN, OWNER as EMAIL_OWNER, FakeGmail, FakeLayer as FakeEmailLayer, make_message
from test_support_oauth_mcp import FakeOAuthMcp
from test_telegram_gateway import OWNER as TG_OWNER, FakeClient as FakeTgClient, FakeLayer as FakeTgLayer, callback as tg_callback, frame as tg_frame, message as tg_message
from test_whatsapp import OWNER as WA_OWNER, FakeLayer as FakeWaLayer, FakeSidecar, dm as wa_dm

SERVER_ID = "remote-docs"
LINK_RE = re.compile(r"https?://\S+")


class _LogCapture(logging.Handler):
    def __init__(self) -> None:
        super().__init__(level=logging.DEBUG)
        self.records: list[str] = []

    def emit(self, record: logging.LogRecord) -> None:
        self.records.append(self.format(record))


def _dump_db() -> str:
    tables = [row["name"] for row in db.rows("SELECT name FROM sqlite_master WHERE type = 'table'")]
    return "\n".join(str(db.rows(f'SELECT * FROM "{table}"')) for table in tables)


class ChannelSignInTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.fake = FakeOAuthMcp().start()

    @classmethod
    def tearDownClass(cls) -> None:
        cls.fake.stop()

    def setUp(self) -> None:
        env = mock.patch.dict(
            os.environ,
            {
                "NO_PROXY": "127.0.0.1,localhost",
                "no_proxy": "127.0.0.1,localhost",
                "HTTP_PROXY": "",
                "HTTPS_PROXY": "",
                "http_proxy": "",
                "https_proxy": "",
                "PORT": "8765",
            },
        )
        env.start()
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
        mgr_patch = mock.patch.object(mcp_manager, "manager", self.manager)
        mgr_patch.start()
        self.addCleanup(mgr_patch.stop)
        mcp_oauth._flows.clear()
        self.addCleanup(mcp_oauth._flows.clear)
        self.addCleanup(mcp_oauth.set_browser_opener, mcp_oauth.open_in_browser)
        mcp_oauth.set_browser_opener(lambda url: self.fail(f"browser backend dibuka untuk kanal: {url}"))

        remote.reset_limiters()
        self.addCleanup(remote.reset_limiters)
        remote.update_settings({"telegram_allowed_ids": [TG_OWNER], "email_allowed_senders": [EMAIL_OWNER]})
        wa_store.update_settings({"whatsapp_allowed_numbers": [WA_OWNER]})

        mcp_store.add_server(SERVER_ID, "http", url=self.fake.url, auth="oauth")
        mcp_store.set_status(SERVER_ID, "approved")
        self.conversation_id = db.insert("conversations", {})["id"]
        self.api = TestClient(main.app, base_url="http://127.0.0.1")

        self.log_capture = _LogCapture()
        root = logging.getLogger()
        old_level = root.level
        root.setLevel(logging.DEBUG)
        root.addHandler(self.log_capture)
        self.addCleanup(root.removeHandler, self.log_capture)
        self.addCleanup(root.setLevel, old_level)

    def _connect_question(self, channel: str, server_id: str = SERVER_ID) -> dict[str, Any]:
        token = run_context.set_current(run_context.RunContext(conversation_id=self.conversation_id, task_id="t-26c5", channel=channel))
        try:
            result, _ = tools_connect.dispatch("request_connection", {"server": server_id, "reason": "Need docs access."})
        finally:
            run_context._current.reset(token)
        self.assertIn("__approval__", result, result)
        return result["__approval__"]["question"]["questions"][0]

    def _dispatch(self, channel: str, server_id: str) -> dict[str, Any]:
        token = run_context.set_current(run_context.RunContext(conversation_id=self.conversation_id, task_id="t-26c5", channel=channel))
        try:
            result, _ = tools_connect.dispatch("request_connection", {"server": server_id, "reason": "Need connector."})
        finally:
            run_context._current.reset(token)
        return result

    def _extract_url(self, text: str) -> tuple[str, str]:
        self.assertIn("Sign in to Remote Docs (one-time, 10 min, open on your PC): ", text)
        match = LINK_RE.search(text)
        self.assertIsNotNone(match, text)
        url = match.group(0)
        state = parse_qs(urlparse(url).query)["state"][0]
        return url, state

    def _assert_not_leaked(self, url: str, state: str, *, code: str = "") -> None:
        logs = "\n".join(self.log_capture.records)
        db_dump = _dump_db()
        for sensitive in (url, state, *(p for p in (code, "access-", "refresh-") if p)):
            self.assertNotIn(sensitive, logs, f"bocor ke log: {sensitive}")
            self.assertNotIn(sensitive, db_dump, f"bocor ke DB/audit: {sensitive}")

    def _complete_oauth_and_assert_single_use(self, url: str) -> str:
        response = httpx.get(url, follow_redirects=False, timeout=10)
        target = urlparse(response.headers["location"])
        params = {k: v[0] for k, v in parse_qs(target.query).items()}
        first = self.api.get(target.path, params=params)
        self.assertEqual(first.status_code, 200, first.text)
        # Pemakaian ulang harus ditolak 400
        second = self.api.get(target.path, params=params)
        self.assertEqual(second.status_code, 400)
        deadline = time.monotonic() + 10.0
        while not self.manager.tools_of(SERVER_ID) and time.monotonic() < deadline:
            time.sleep(0.01)
        self.assertTrue(mcp_oauth.has_tokens(SERVER_ID))
        self.assertTrue(self.manager.tools_of(SERVER_ID))
        return params.get("code", "")

    def _deliver_for_channel(self, channel: str, question: dict[str, Any], *, pending_id: str = "p-connect") -> tuple[str, Any, Any]:
        event = {"type": "ask_user_question", "pending_id": pending_id, "conversation_id": self.conversation_id, "questions": [question]}
        if channel == "telegram":
            client, layer = FakeTgClient(), FakeTgLayer()
            layer.frames = [tg_frame(**event)]
            gateway = tg.TelegramGateway(client, channel_layer=layer)
            asyncio.run(gateway.handle_update(tg_message(TG_OWNER, "hubungkan docs")))
            sent = client.sent()[-1]
            self.assertTrue(sent.get("disable_web_page_preview"))
            return sent["text"], gateway, (client, layer, sent)
        if channel == "whatsapp":
            sidecar, layer = FakeSidecar(), FakeWaLayer([event])
            gateway = wg.WhatsAppGateway(channel_layer=layer)
            gateway.sidecar = sidecar
            asyncio.run(gateway.handle_message(wa_dm("hubungkan docs")))
            text = [item["text"] for item in sidecar.sent if item.get("cmd") == "send"][-1]
            self.assertNotIn(WA_OWNER, gateway.pending)  # tidak mengunci chat dengan menu 2 menit
            return text, gateway, (sidecar, layer)
        if channel == "email":
            gmail, layer = FakeGmail(), FakeEmailLayer([event])
            gateway = eg.EmailGateway(gmail, OWN, channel_layer=layer)
            asyncio.run(gateway.handle_message(make_message(body="hubungkan docs")))
            self.assertEqual(layer.stopped, ["r1"])
            parsed = message_from_bytes(gmail.sent[0][0], policy=email_policy)
            return parsed.get_content(), gateway, (gmail, layer)
        raise AssertionError(channel)

    # --- uji per kanal: tautan, sekali pakai, tidak ada di log/audit ---

    def test_each_channel_sends_one_time_link_accepts_once_and_never_logs_secrets(self) -> None:
        for channel in ("telegram", "whatsapp", "email"):
            with self.subTest(channel=channel):
                self.manager.disconnect(SERVER_ID)
                mcp_oauth.forget(SERVER_ID)
                mcp_oauth.finish(SERVER_ID)
                self.log_capture.records.clear()

                question = self._connect_question(channel)
                text, _, extra = self._deliver_for_channel(channel, question)
                url, state = self._extract_url(text)
                self._assert_not_leaked(url, state)

                if channel == "telegram":
                    sent = extra[2]
                    buttons = sent["reply_markup"]["inline_keyboard"][0]
                    self.assertEqual([b["text"] for b in buttons], ["Done", "Cancel"])
                    self.assertEqual([b["callback_data"] for b in buttons], ["a:p-connect:0", "a:p-connect:1"])

                code = self._complete_oauth_and_assert_single_use(url)
                self._assert_not_leaked(url, state, code=code)

                # Audit mencatat pengiriman tanpa URL atau state
                entries = db.rows("SELECT summary, detail FROM audit_log WHERE tool = ?", (f"{channel}_connect",))
                self.assertTrue(entries)
                self.assertIn(SERVER_ID, entries[-1]["summary"])
                self.assertNotIn(url, json.dumps(entries))
                self.assertNotIn(state, json.dumps(entries))

    # --- uji kedaluwarsa 10 menit per kanal ---

    def test_each_channel_rejects_expired_link_after_ten_minutes(self) -> None:
        for channel in ("telegram", "whatsapp", "email"):
            with self.subTest(channel=channel):
                self.manager.disconnect(SERVER_ID)
                mcp_oauth.forget(SERVER_ID)
                mcp_oauth.finish(SERVER_ID)
                now = [5000.0]
                real_start = mcp_oauth.start_channel_sign_in

                def timed_start(server_id: str) -> str:
                    return real_start(server_id, clock=lambda: now[0])

                question = self._connect_question(channel)
                with mock.patch.object(mcp_oauth, "start_channel_sign_in", side_effect=timed_start):
                    text, _, _ = self._deliver_for_channel(channel, question)
                url, state = self._extract_url(text)
                now[0] += mcp_oauth.FLOW_TIMEOUT_SECONDS + 1.0  # > 10 menit
                expired = self.api.get(mcp_oauth.CALLBACK_PATH, params={"code": "kode-telat", "state": state})
                self.assertEqual(expired.status_code, 400)
                self.assertFalse(mcp_oauth.has_tokens(SERVER_ID))
                self._assert_not_leaked(url, state, code="kode-telat")
                mcp_oauth.finish(SERVER_ID)

    # --- uji keadaan lain menghasilkan connect_needs_desktop ---

    def test_other_states_return_connect_needs_desktop_on_all_channels(self) -> None:
        # approve (pending), missing_env, install (katalog)
        mcp_store.add_server("pending-srv", "stdio", command="npx", args=["-y", "notes-mcp@1.4.1"])
        mcp_store.add_server("keyed-srv", "stdio", command="npx", args=["-y", "notes-mcp@1.4.1"], env_refs={"API_TOKEN": "env:MISSING_26C5_KEY"})
        mcp_store.set_status("keyed-srv", "approved")
        os.environ.pop("MISSING_26C5_KEY", None)

        for channel in ("telegram", "whatsapp", "email"):
            for server_id in ("pending-srv", "keyed-srv", "google-workspace"):
                with self.subTest(channel=channel, server_id=server_id):
                    result = self._dispatch(channel, server_id)
                    self.assertEqual(result["error"], "connect_needs_desktop")
                    self.assertIn("Open Works on your PC to connect", result["message"])

            # Defense in depth: jika gateway menerima event connect non-sign_in, tolak ke PC tanpa memulai OAuth
            for state in ("approve", "install", "missing_env"):
                with self.subTest(channel=channel, defense_state=state):
                    fake_q = {
                        "kind": "connect",
                        "question": f"{state} Notes",
                        "summary": "Notes",
                        "options": [{"id": "connect", "label": "Approve"}, {"id": "cancel", "label": "Cancel"}],
                        "connect": {"server": "pending-srv", "name": "Notes", "host": "notes", "state": state, "missing_env": []},
                    }
                    with mock.patch.object(mcp_oauth, "start_channel_sign_in", side_effect=AssertionError("OAuth tidak boleh dimulai")):
                        text, _, extra = self._deliver_for_channel(channel, fake_q)
                    self.assertIn("Open Works on your PC to connect Notes.", text)
                    if channel == "telegram":
                        self.assertNotIn("reply_markup", extra[2])

        # web-remote tetap menolak semua keadaan termasuk sign_in
        for server_id in (SERVER_ID, "pending-srv", "keyed-srv", "google-workspace"):
            self.assertEqual(self._dispatch("web-remote", server_id)["error"], "connect_needs_desktop")

    # --- uji Telegram resume sesudah sign-in ---

    def test_telegram_done_button_resumes_pending_connect_card(self) -> None:
        question = self._connect_question("telegram")
        text, gateway, (client, layer, _) = self._deliver_for_channel("telegram", question, pending_id="p-tg")
        url, state = self._extract_url(text)
        code = self._complete_oauth_and_assert_single_use(url)

        layer.pending = {"id": "p-tg", "questions": [question]}
        layer.frames = [tg_frame(type="token", text="Terhubung!"), tg_frame(type="done")]
        asyncio.run(gateway.handle_update(tg_callback(TG_OWNER, "a:p-tg:0")))
        self.assertEqual(layer.answers[0]["pending_id"], "p-tg")
        self.assertEqual(layer.answers[0]["answers"][0]["selected"], ["connect"])
        self.assertEqual(client.texts()[-1], "Terhubung!")
        self._assert_not_leaked(url, state, code=code)

    # --- uji edge case: gagal mulai OAuth, URL tak aman / tanpa state, local_callback_url ---

    def test_oauth_start_failure_returns_safe_error_and_audits_without_url_on_each_channel(self) -> None:
        secret_url = "https://auth.example/authorize?state=rahasia-xyz"
        for channel in ("telegram", "whatsapp", "email"):
            with self.subTest(channel=channel):
                self.log_capture.records.clear()
                question = self._connect_question(channel)
                with mock.patch.object(mcp_oauth, "start_channel_sign_in", side_effect=mcp_oauth.OAuthError("Could not start sign-in. Try again.")):
                    text, _, extra = self._deliver_for_channel(channel, question)
                self.assertIn("Could not start sign-in. Try again.", text)
                self.assertNotIn(secret_url, text)
                if channel == "telegram":
                    self.assertNotIn("reply_markup", extra[2])
                entries = db.rows("SELECT decision, summary FROM audit_log WHERE tool = ? AND decision = 'failed'", (f"{channel}_connect",))
                self.assertTrue(entries)
                self.assertIn(SERVER_ID, entries[-1]["summary"])

    def test_redirect_handler_rejects_missing_state_and_control_chars(self) -> None:
        for bad in (
            "https://login.example/authorize?client_id=abc",  # tanpa state
            "https://login.example/authorize?state=ok\r\nX: y",  # karakter kontrol
            "https://login.example/authorize?state=ok extra",  # spasi
            "http://evil.example/authorize?state=ok",  # bukan https / bukan loopback
        ):
            with self.subTest(bad=bad):
                flow = mcp_oauth.Flow(SERVER_ID, open_browser=False)
                with self.assertRaises(mcp_oauth.OAuthError):
                    asyncio.run(mcp_oauth.redirect_handler(flow, bad))
                self.assertIsNone(flow.state)
                self.assertIsNone(flow.authorization_url)
                self.assertTrue(flow.url_ready.is_set())

    def test_local_callback_url_uses_valid_port_env_with_safe_fallback(self) -> None:
        with mock.patch.dict(os.environ, {"PORT": "9123"}):
            self.assertEqual(mcp_oauth.local_callback_url(), "http://127.0.0.1:9123/api/mcp/oauth/callback")
        for bad in ("", "abc", "0", "70000", "-5"):
            with mock.patch.dict(os.environ, {"PORT": bad}):
                self.assertEqual(mcp_oauth.local_callback_url(), "http://127.0.0.1:8000/api/mcp/oauth/callback")


if __name__ == "__main__":
    unittest.main()
