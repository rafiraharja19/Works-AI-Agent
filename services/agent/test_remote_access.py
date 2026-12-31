"""Fase 10: akses jarak jauh. Pairing, token perangkat, dan gerbang yang menjadi satu-satunya jalan masuk dari luar mesin."""

import asyncio
import json
import os
import socket
import tempfile
import time
import unittest
from pathlib import Path
from unittest import mock

import httpx
from starlette.testclient import TestClient

import remote_access
import remote_server
from channels import CHANNEL_WEB_REMOTE, DESKTOP, principal_for
from remote_access import RemoteGateway, is_allowed
from store import db
from store import remote as store

HOST = "laptop.tailnet-abc.ts.net"
SESSION_TOKEN = "session-token-internal-0123456789"


async def echo_app(scope, receive, send):
    """Aplikasi utama palsu: memantulkan apa yang diterimanya setelah gerbang menulis ulang identitas."""
    if scope["type"] != "http":
        return
    headers = {name.decode(): value.decode() for name, value in scope["headers"]}
    body = json.dumps({"headers": headers, "channel": scope.get("works_channel"), "device": scope.get("works_device"), "path": scope["path"]}).encode()
    await send({"type": "http.response.start", "status": 200, "headers": [(b"content-type", b"application/json")]})
    await send({"type": "http.response.body", "body": body})


class RemoteCase(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        store.reset_limiters()
        self.addCleanup(store.reset_limiters)


class StoreTests(RemoteCase):
    def test_pairing_code_is_single_use_and_stored_only_as_hash(self):
        pairing = store.create_pairing("device")
        self.assertNotIn(pairing["code"], str(db.rows("SELECT * FROM pairing_codes")))
        first = store.redeem_device(pairing["code"], "Pixel 9")
        self.assertIsNotNone(first)
        self.assertIsNone(store.redeem_device(pairing["code"], "Maling"))  # kode sama tidak berlaku lagi

    def test_token_is_stored_as_hash_and_verifies(self):
        pairing = store.create_pairing("device")
        device = store.redeem_device(pairing["code"], "  Pixel   9  ")
        self.assertEqual(device["name"], "Pixel 9")
        self.assertNotIn(device["token"], str(db.rows("SELECT * FROM remote_devices")))
        self.assertEqual(store.verify_token(device["token"])["id"], device["id"])
        self.assertIsNone(store.verify_token(device["token"] + "x"))
        self.assertIsNone(store.verify_token(""))
        self.assertIsNone(store.verify_token(None))

    def test_expired_and_wrong_kind_codes_are_rejected(self):
        expired = store.create_pairing("device", ttl_seconds=-1)
        self.assertIsNone(store.redeem_device(expired["code"], "x"))
        telegram = store.create_pairing("telegram")
        self.assertIsNone(store.redeem_device(telegram["code"], "x"))  # kode Telegram tidak bisa memasangkan perangkat
        self.assertTrue(store.consume_code(telegram["code"].lower(), "telegram"))  # huruf besar/kecil tidak dibedakan untuk kode ketik

    def test_guessing_is_locked_out_after_five_failures(self):
        pairing = store.create_pairing("device")
        for _ in range(5):
            self.assertIsNone(store.redeem_device("salah-salah-salah", "x"))
        self.assertTrue(store.source_limiter.locked("local"))
        self.assertIsNone(store.redeem_device(pairing["code"], "x"))  # kode benar pun ditolak selama terkunci

    def test_one_source_locking_itself_does_not_lock_pairing_for_others(self):
        pairing = store.create_pairing("device")
        for _ in range(5):
            self.assertIsNone(store.redeem_device("salah-salah-salah", "x", "100.64.0.9"))
        self.assertTrue(store.source_limiter.locked("100.64.0.9"))
        self.assertIsNone(store.redeem_device(pairing["code"], "x", "100.64.0.9"))
        self.assertIsNotNone(store.redeem_device(pairing["code"], "pemilik", "100.64.0.1"))  # sumber lain tetap bisa memasangkan

    def test_revoked_and_expired_devices_are_rejected(self):
        device = store.redeem_device(store.create_pairing("device")["code"], "a")
        self.assertTrue(store.revoke_device(device["id"]))
        self.assertIsNone(store.verify_token(device["token"]))
        self.assertFalse(store.revoke_device(device["id"]))
        other = store.redeem_device(store.create_pairing("device")["code"], "b")
        db.execute("UPDATE remote_devices SET expires_at = ? WHERE id = ?", (db.now_iso(-5), other["id"]))
        self.assertIsNone(store.verify_token(other["token"]))

    def test_device_limit(self):
        for index in range(store.MAX_DEVICES):
            self.assertIsNotNone(store.redeem_device(store.create_pairing("device")["code"], f"d{index}"))
        self.assertIsNone(store.redeem_device(store.create_pairing("device")["code"], "satu lagi"))

    def test_settings_validation(self):
        with self.assertRaises(ValueError):
            store.update_settings({"remote_enabled": True})  # tanpa nama host
        with self.assertRaises(ValueError):
            store.update_settings({"remote_hostname": "http://evil.com/"})
        with self.assertRaises(ValueError):
            store.update_settings({"telegram_allowed_ids": [True]})
        with self.assertRaises(ValueError):
            store.update_settings({"unknown": 1})
        settings = store.update_settings({"remote_hostname": HOST.upper(), "remote_enabled": True, "telegram_allowed_ids": [5, 3, 5]})
        self.assertEqual((settings["remote_hostname"], settings["remote_enabled"], settings["telegram_allowed_ids"]), (HOST, True, [3, 5]))
        self.assertTrue(store.telegram_allowed(3))
        self.assertFalse(store.telegram_allowed(4))
        self.assertFalse(store.telegram_allowed("3"))


class GatewayCase(RemoteCase):
    def setUp(self):
        super().setUp()
        store.update_settings({"remote_hostname": HOST, "remote_enabled": True})
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        ui = Path(self.tmp.name)
        (ui / "index.html").write_text("<!doctype html><title>ui</title>")
        (ui / "webapp-frame.html").write_text("<!doctype html><title>webapp</title>")
        (ui / "manifest.webmanifest").write_text('{"name":"Works"}')
        (ui / "sw.js").write_text("self.addEventListener('push',()=>{})")
        (ui / "assets").mkdir()
        (ui / "assets" / "app.js").write_text("console.log(1)")
        (Path(self.tmp.name).parent / "secret-outside.txt").write_text("rahasia")
        self.addCleanup(lambda: (Path(self.tmp.name).parent / "secret-outside.txt").unlink(missing_ok=True))
        gateway = RemoteGateway(echo_app, ui_dir=ui, session_token=lambda: SESSION_TOKEN, listen_port=8765)
        self.client = TestClient(gateway, base_url=f"https://{HOST}", raise_server_exceptions=True)
        device = store.redeem_device(store.create_pairing("device")["code"], "Pixel")
        self.device, self.auth = device, {"Authorization": f"Bearer {device['token']}"}


class NetworkChecks(GatewayCase):
    def test_funnel_requests_are_refused(self):
        response = self.client.get("/health", headers={"Tailscale-Funnel-Request": "?1"})
        self.assertEqual((response.status_code, response.json()["detail"]["code"]), (403, "funnel_not_allowed"))

    def test_foreign_host_and_origin_are_refused(self):
        self.assertEqual(self.client.get("/health", headers={"Host": "evil.example.com"}).json()["detail"]["code"], "host_not_allowed")
        self.assertEqual(self.client.get("/health", headers={"Origin": "https://evil.example.com"}).json()["detail"]["code"], "origin_not_allowed")
        self.assertEqual(self.client.get("/health", headers={"Origin": f"https://{HOST}"}).status_code, 200)

    def test_disabled_remote_refuses_everything_in_api(self):
        store.update_settings({"remote_enabled": False})
        self.assertEqual(self.client.get("/api/tasks", headers=self.auth).status_code, 503)
        self.assertEqual(self.client.get("/health").status_code, 503)


class AuthChecks(GatewayCase):
    def test_api_needs_a_valid_device_token(self):
        self.assertEqual(self.client.get("/api/tasks").status_code, 401)
        self.assertEqual(self.client.get("/api/tasks", headers={"Authorization": "Bearer salah-salah-salah-salah"}).status_code, 401)
        self.assertEqual(self.client.get("/api/tasks", headers={"Authorization": f"Bearer {SESSION_TOKEN}"}).status_code, 401)  # token sesi internal bukan token perangkat
        self.assertEqual(self.client.get("/api/tasks", headers=self.auth).status_code, 200)

    def test_revoked_device_is_refused_immediately(self):
        store.revoke_device(self.device["id"])
        self.assertEqual(self.client.get("/api/tasks", headers=self.auth).status_code, 401)

    def test_forwarded_request_gets_internal_identity_not_the_clients(self):
        response = self.client.get(
            "/api/tasks",
            headers={**self.auth, "X-Works-Channel": "desktop", "X-Forwarded-For": "1.2.3.4", "Cookie": "a=b", "Tailscale-User-Login": "x@y"},
        )
        seen = response.json()
        self.assertEqual(seen["headers"]["authorization"], f"Bearer {SESSION_TOKEN}")
        self.assertEqual(seen["headers"]["host"], "127.0.0.1")
        for dropped in ("x-works-channel", "x-forwarded-for", "cookie", "origin", "tailscale-user-login"):
            self.assertNotIn(dropped, seen["headers"])
        self.assertEqual((seen["channel"], seen["device"]), (CHANNEL_WEB_REMOTE, self.device["id"]))

    def test_only_allow_listed_routes_are_forwarded_and_denials_are_audited(self):
        for method, path in [
            ("GET", "/api/secrets"),
            ("POST", "/api/secrets/requests/abc"),  # 31.10 K7a: S3 dicabut
            ("PUT", "/api/secrets/groq_api_key"),
            ("PUT", "/api/settings/budget"),
            ("POST", "/api/remote/pairing"),
            ("GET", "/api/remote"),
            ("DELETE", "/api/remote/devices/x"),
            ("PATCH", "/api/remote/devices/x"),  # 32.1: perangkat tidak bisa mengubah izin (miliknya atau lain)
            ("POST", "/api/permissions/folders"),
            ("POST", "/api/mcp/servers"),
            ("POST", "/api/backups/x/restore"),
            ("DELETE", "/api/conversations"),
            ("POST", "/api/schedule/jobs"),
            ("POST", "/api/skills/install"),
            ("PUT", "/api/providers/p"),
            ("GET", "/api/providers/presets"),
            ("POST", "/api/providers/probe"),
            ("POST", "/api/providers/quick-add"),
            ("GET", "/api/providers/catalog"),
            ("POST", "/api/providers/catalog/refresh"),
            ("PUT", "/api/providers/catalog/settings"),
            ("PUT", "/api/providers/catalog/price-source"),
            ("GET", "/api/audit"),
            ("POST", "/api/audit/desktop-action"),
        ]:
            response = self.client.request(method, path, headers=self.auth)
            self.assertEqual(response.status_code, 403, f"{method} {path}")
            self.assertEqual(response.json()["detail"]["code"], "not_available_remotely")
        entry = db.row("SELECT * FROM audit_log WHERE tool = 'remote_request' ORDER BY id DESC LIMIT 1")
        self.assertEqual((entry["decision"], entry["channel"]), ("blocked", "web-remote"))

    def test_chat_and_task_routes_are_allowed(self):
        for method, path in [
            ("POST", "/api/chat/stream"),
            ("POST", "/api/chat/ask-user-response"),
            ("GET", "/api/conversations"),
            ("GET", "/api/conversations/abc/messages"),
            ("PATCH", "/api/conversations/abc"),
            ("GET", "/api/tasks/abc/events"),
            ("POST", "/api/tasks/abc/stop"),
            ("GET", "/api/notifications/stream"),
            ("GET", "/api/chat-files/abc/content"),
            ("POST", "/api/messages/abc/explain-notes"),
            ("POST", "/api/messages/abc/explain-notes/n1/again"),
        ]:
            self.assertTrue(is_allowed(method, path), f"{method} {path}")
        for method, path in [("DELETE", "/api/conversations/abc"), ("GET", "/api/secrets"), ("POST", "/api/tasks/abc/events"), ("GET", "/api/conversations/abc/../../secrets"), ("DELETE", "/api/messages/abc/explain-notes"), ("POST", "/api/messages/abc/explain-notes/n1/x")]:
            self.assertFalse(is_allowed(method, path), f"{method} {path}")


class DevicePermissionChecks(GatewayCase):
    """32.1: matriks rute x izin. Perangkat view-only membaca dan mengirim pesan, tidak menyetujui."""

    APPROVAL = [("POST", "/api/chat/ask-user-response"), ("POST", "/api/chat/action-response"), ("POST", "/api/tasks/t1/stop")]
    OPEN = [("GET", "/api/tasks"), ("GET", "/api/conversations"), ("POST", "/api/chat/stream"), ("PATCH", "/api/conversations/c1"), ("GET", "/api/notifications/stream")]

    def test_approval_routes_are_all_allow_listed_so_the_gate_is_what_stops_them(self):
        for method, path in self.APPROVAL:
            self.assertTrue(is_allowed(method, path) and remote_access.needs_approval(method, path), f"{method} {path}")
        for method, path in self.OPEN:
            self.assertFalse(remote_access.needs_approval(method, path), f"{method} {path}")
        self.assertFalse(remote_access.needs_approval("GET", "/api/tasks/t1/stop"))

    def test_new_device_defaults_to_can_approve_and_setting_can_flip_it(self):
        self.assertTrue(store.verify_token(self.device["token"])["can_approve"])
        store.update_settings({"new_devices_can_approve": False})
        viewer = store.redeem_device(store.create_pairing("device")["code"], "Tablet")
        self.assertFalse(store.verify_token(viewer["token"])["can_approve"])
        self.assertTrue(store.verify_token(self.device["token"])["can_approve"])  # perangkat lama tidak berubah
        with self.assertRaises(ValueError):
            store.update_settings({"new_devices_can_approve": "no"})

    def test_matrix_route_by_permission(self):
        for allowed in (True, False):
            store.set_can_approve(self.device["id"], allowed)
            for method, path in self.APPROVAL:
                response = self.client.request(method, path, headers=self.auth)
                if allowed:
                    self.assertEqual(response.status_code, 200, f"{method} {path}")
                else:
                    self.assertEqual((response.status_code, response.json()["detail"]["code"]), (403, "device_read_only"), f"{method} {path}")
            for method, path in self.OPEN:
                self.assertEqual(self.client.request(method, path, headers=self.auth).status_code, 200, f"{method} {path} allowed={allowed}")

    def test_read_only_denial_is_audited_and_never_reaches_the_app(self):
        store.set_can_approve(self.device["id"], False)
        response = self.client.post("/api/chat/action-response", headers=self.auth)
        self.assertEqual(response.status_code, 403)
        self.assertNotIn("headers", response.json())
        entry = db.row("SELECT * FROM audit_log WHERE tool = 'remote_request' ORDER BY id DESC LIMIT 1")
        self.assertEqual((entry["decision"], entry["summary"]), ("blocked", "POST /api/chat/action-response"))

    def test_permission_change_takes_effect_on_the_next_request(self):
        self.assertEqual(self.client.post("/api/tasks/t1/stop", headers=self.auth).status_code, 200)
        store.set_can_approve(self.device["id"], False)
        self.assertEqual(self.client.post("/api/tasks/t1/stop", headers=self.auth).status_code, 403)

    def test_device_cannot_change_any_permission(self):
        other = store.redeem_device(store.create_pairing("device")["code"], "Lain")
        store.set_can_approve(self.device["id"], False)
        for target in (self.device["id"], other["id"]):
            response = self.client.patch(f"/api/remote/devices/{target}", headers=self.auth, json={"can_approve": True})
            self.assertEqual((response.status_code, response.json()["detail"]["code"]), (403, "not_available_remotely"))
        self.assertFalse(store.verify_token(self.device["token"])["can_approve"])
        self.assertFalse(remote_access.is_allowed("PATCH", f"/api/remote/devices/{other['id']}"))

    def test_set_can_approve_ignores_revoked_and_unknown(self):
        store.revoke_device(self.device["id"])
        self.assertFalse(store.set_can_approve(self.device["id"], False))
        self.assertFalse(store.set_can_approve("nope", False))


class PairingChecks(GatewayCase):
    def test_pair_endpoint_issues_a_working_token_once(self):
        code = store.create_pairing("device")["code"]
        paired = self.client.post("/api/remote/pair", json={"code": code, "name": "iPhone"})
        self.assertEqual(paired.status_code, 200)
        token = paired.json()["token"]
        self.assertEqual(paired.headers["cache-control"], "no-store")
        self.assertEqual(self.client.get("/api/tasks", headers={"Authorization": f"Bearer {token}"}).status_code, 200)
        self.assertEqual(self.client.post("/api/remote/pair", json={"code": code, "name": "Maling"}).status_code, 401)

    def test_pair_endpoint_locks_out_guessers(self):
        for _ in range(5):
            self.assertEqual(self.client.post("/api/remote/pair", json={"code": "tebakan-tebakan", "name": "x"}).status_code, 401)
        self.assertEqual(self.client.post("/api/remote/pair", json={"code": "tebakan-tebakan", "name": "x"}).status_code, 429)

    def test_a_guessing_source_is_locked_but_another_source_still_pairs(self):
        attacker = {"x-forwarded-for": "100.64.0.9"}
        for _ in range(5):
            self.assertEqual(self.client.post("/api/remote/pair", json={"code": "tebakan-tebakan", "name": "x"}, headers=attacker).status_code, 401)
        self.assertEqual(self.client.post("/api/remote/pair", json={"code": "tebakan-tebakan", "name": "x"}, headers=attacker).status_code, 429)
        owner = {"x-forwarded-for": "100.64.0.1"}
        code = store.create_pairing("device")["code"]
        self.assertEqual(self.client.post("/api/remote/pair", json={"code": code, "name": "HP"}, headers=owner).status_code, 200)

    def test_forged_leading_forwarded_for_entries_do_not_pick_the_source(self):
        # tailscale serve menambahkan alamat peer di AKHIR; entri depan dari klien tidak boleh dipakai sebagai kunci
        for _ in range(5):
            self.client.post("/api/remote/pair", json={"code": "tebakan-tebakan", "name": "x"}, headers={"x-forwarded-for": "1.2.3.4, 100.64.0.9"})
        self.assertEqual(self.client.post("/api/remote/pair", json={"code": "tebakan-tebakan", "name": "x"}, headers={"x-forwarded-for": "5.6.7.8, 100.64.0.9"}).status_code, 429)

    def test_bad_device_tokens_are_counted_per_source_and_the_good_device_is_unaffected(self):
        bad = {"Authorization": "Bearer salah-salah-salah-salah", "x-forwarded-for": "100.64.0.9"}
        for _ in range(10):
            self.assertEqual(self.client.get("/api/tasks", headers=bad).status_code, 401)
        self.assertEqual(self.client.get("/api/tasks", headers=bad).status_code, 429)
        self.assertEqual(self.client.get("/api/tasks", headers={**self.auth, "x-forwarded-for": "100.64.0.1"}).status_code, 200)

    def test_a_device_is_rate_limited_per_minute(self):
        with mock.patch.object(store.request_limiter, "limit", 3):
            codes = [self.client.get("/api/tasks", headers=self.auth).status_code for _ in range(5)]
        self.assertEqual(codes, [200, 200, 200, 429, 429])

    def test_pair_endpoint_rejects_garbage_bodies(self):
        self.assertEqual(self.client.post("/api/remote/pair", content=b"{bukan json").status_code, 400)
        self.assertEqual(self.client.post("/api/remote/pair", content=b"x" * 10_000).status_code, 413)


    def test_pairing_from_a_locked_source_does_not_clear_the_bad_token_count(self):
        # Penyerang dan perangkat sah di balik satu alamat (tunnel): pairing yang sah tidak boleh memberi penyerang jatah baru.
        shared = {"x-forwarded-for": "100.64.0.9"}
        for _ in range(10):
            self.client.get("/api/tasks", headers={**shared, "Authorization": "Bearer salah-salah-salah-salah"})
        code = store.create_pairing("device")["code"]
        paired = self.client.post("/api/remote/pair", json={"code": code, "name": "HP"}, headers=shared)
        self.assertEqual(paired.status_code, 200)
        good = {**shared, "Authorization": f"Bearer {paired.json()['token']}"}
        self.assertEqual(self.client.get("/api/tasks", headers=good).status_code, 429)
        self.assertEqual(self.client.get("/api/tasks", headers={**shared, "Authorization": "Bearer salah-salah-salah-salah"}).status_code, 429)


class StaticChecks(GatewayCase):
    def test_ui_is_served_with_a_strict_csp(self):
        response = self.client.get("/")
        self.assertEqual(response.status_code, 200)
        policy = response.headers["content-security-policy"]
        self.assertIn("script-src 'self' 'wasm-unsafe-eval'", policy)
        self.assertNotIn("'unsafe-eval'", policy)
        self.assertNotIn("https:", policy.split("img-src")[1].split(";")[0])
        self.assertNotIn("jsdelivr", policy)  # E-3: izin CDN Pyodide dibuang di 34.11
        self.assertIn("frame-ancestors 'none'", policy)
        frame = self.client.get("/webapp-frame.html").headers["content-security-policy"]
        self.assertIn("script-src 'unsafe-inline'", frame)  # sama dengan app://works/webapp-frame.html di Electron
        for directive in ("connect-src 'none'", "img-src data: blob:", "form-action 'none'", "frame-ancestors 'self'"):
            self.assertIn(directive, frame)
        self.assertNotIn("'unsafe-eval'", frame)
        self.assertNotIn("'unsafe-inline'", policy.split("script-src")[1].split(";")[0])  # dokumen utama tetap ketat
        self.assertEqual(self.client.get("/assets/app.js").status_code, 200)
        self.assertIn("ui", self.client.get("/chat/unknown").text)  # rute tanpa ekstensi -> index.html

    def test_pwa_files_are_served_through_the_gateway(self):
        policy = self.client.get("/").headers["content-security-policy"]
        self.assertIn("manifest-src 'self'", policy)
        self.assertNotIn("'unsafe-inline'", policy.split("script-src")[1].split(";")[0])
        manifest = self.client.get("/manifest.webmanifest")
        self.assertEqual((manifest.status_code, manifest.headers["content-type"]), (200, "application/manifest+json"))
        worker = self.client.get("/sw.js")
        self.assertEqual(worker.status_code, 200)
        self.assertTrue(worker.headers["content-type"].startswith("text/javascript"))
        self.assertEqual(worker.headers["content-security-policy"], "default-src 'none'")
        self.assertEqual(self.client.get("/api/remote/push-subscription").status_code, 401)  # tanpa token tetap ditolak
        self.assertEqual(self.client.get("/api/remote/push-subscription", headers=self.auth).status_code, 403)  # GET tidak ada di allowlist
        self.assertEqual(self.client.post("/sw.js").status_code, 405)

    def test_path_traversal_and_missing_assets(self):
        for path in ("/../secret-outside.txt", "/..%2fsecret-outside.txt", "/%2e%2e/secret-outside.txt", "/assets/%5c..%5c..%5csecret-outside.txt", "/missing.js"):
            response = self.client.get(path)
            self.assertNotIn("rahasia", response.text, path)
            self.assertEqual(response.status_code, 404, path)

    def test_static_is_read_only(self):
        self.assertEqual(self.client.post("/index.html").status_code, 405)


class ChannelChecks(unittest.TestCase):
    def test_principal_comes_only_from_the_gateway_scope(self):
        class Req:
            def __init__(self, scope):
                self.scope = scope

        self.assertEqual(principal_for(Req({"headers": [(b"x-works-channel", b"web-remote")]})), DESKTOP)
        remote_principal = principal_for(Req({"works_channel": "web-remote", "works_device": "d1"}))
        self.assertEqual((remote_principal.channel, remote_principal.id), ("web-remote", "d1"))


class ListenerChecks(RemoteCase):
    def test_listener_binds_loopback_only_and_follows_the_setting(self):
        with socket.socket() as probe:
            probe.bind(("127.0.0.1", 0))
            port = probe.getsockname()[1]

        async def scenario():
            with mock.patch.dict(os.environ, {"WORKS_REMOTE_PORT": str(port)}):
                listener = remote_server.RemoteListener(echo_app)
            self.assertFalse((await listener.apply())["running"])  # nonaktif -> tidak menyala
            store.update_settings({"remote_hostname": HOST, "remote_enabled": True})
            self.assertTrue((await listener.apply())["running"])
            self.assertEqual(listener.server.config.host, "127.0.0.1")
            async with httpx.AsyncClient(trust_env=False) as client:
                response = await client.get(f"http://127.0.0.1:{port}/api/tasks", headers={"Host": HOST})
                self.assertEqual(response.status_code, 401)  # gerbang aktif dan meminta token perangkat
            store.update_settings({"remote_enabled": False})
            self.assertFalse((await listener.apply())["running"])
            with self.assertRaises(httpx.TransportError):
                async with httpx.AsyncClient(trust_env=False) as client:
                    await client.get(f"http://127.0.0.1:{port}/health", headers={"Host": HOST})

        asyncio.run(scenario())

    def test_busy_port_is_reported_not_raised(self):
        with socket.socket() as busy:
            busy.bind(("127.0.0.1", 0))
            busy.listen()
            port = busy.getsockname()[1]

            async def scenario():
                with mock.patch.dict(os.environ, {"WORKS_REMOTE_PORT": str(port)}):
                    listener = remote_server.RemoteListener(echo_app)
                store.update_settings({"remote_hostname": HOST, "remote_enabled": True})
                status = await listener.apply()
                self.assertFalse(status["running"])
                self.assertTrue(status["error"])
                await listener.stop()

            asyncio.run(scenario())


if __name__ == "__main__":
    unittest.main()
