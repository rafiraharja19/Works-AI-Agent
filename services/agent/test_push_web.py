"""Fase 32.2: Web Push. Layanan push palsu; tidak ada jaringan nyata."""

import base64
import json
import logging
import os
import unittest
from unittest import mock

from fastapi import FastAPI
from starlette.testclient import TestClient

import push_web
import remote_access
import secret_patterns
import secret_store
from pywebpush import WebPushException
from remote_access import RemoteGateway, is_allowed
from routers.remote import router
from store import db
from store import jobs as job_store
from store import remote as store

HOST = "laptop.tailnet-abc.ts.net"
ENDPOINT = "https://fcm.googleapis.com/fcm/send/abc123-secret-endpoint-token"
ENDPOINT2 = "https://web.push.apple.com/QGsecretendpoint2"


def b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


KEYS = {"p256dh": b64(b"\x04" + bytes(64)), "auth": b64(bytes(16))}


class Immediate:
    """Pengganti ThreadPoolExecutor: jalan di tempat supaya tes deterministik."""

    def submit(self, fn, *args):
        fn(*args)


class PushCase(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        secret_store.set_backend(secret_store.MemoryBackend())
        self.addCleanup(secret_store.set_backend, secret_store.WindowsCredentialBackend())
        store.reset_limiters()
        self.addCleanup(store.reset_limiters)
        store.update_settings({"remote_hostname": HOST, "remote_enabled": True})
        patcher = mock.patch.object(push_web, "_executor", Immediate())
        patcher.start()
        self.addCleanup(patcher.stop)
        app = FastAPI()
        app.include_router(router)
        self.app = app
        self.client = TestClient(RemoteGateway(app, ui_dir=None, session_token=lambda: "session-token-internal-0123456789", listen_port=8765), base_url=f"https://{HOST}")
        self.device = store.redeem_device(store.create_pairing("device")["code"], "Pixel")
        self.auth = {"Authorization": f"Bearer {self.device['token']}"}

    def subscribe(self, endpoint=ENDPOINT, headers=None, keys=KEYS):
        return self.client.post("/api/remote/push-subscription", json={"endpoint": endpoint, "keys": keys}, headers=self.auth if headers is None else headers)

    def second_device(self):
        device = store.redeem_device(store.create_pairing("device")["code"], "iPhone")
        return device, {"Authorization": f"Bearer {device['token']}"}


class RouteTests(PushCase):
    def test_allowlist_has_exactly_the_push_routes(self):
        self.assertTrue(is_allowed("POST", "/api/remote/push-subscription") and is_allowed("DELETE", "/api/remote/push-subscription") and is_allowed("GET", "/api/remote/push-public-key"))
        for method, path in (("GET", "/api/remote/push-subscription"), ("PUT", "/api/remote/push-subscription"), ("POST", "/api/remote/push-public-key"), ("GET", "/api/remote/push-subscription/x"), ("GET", "/api/remote"), ("POST", "/api/remote/pairing"), ("GET", "/api/secrets")):
            self.assertFalse(is_allowed(method, path), f"{method} {path}")
        self.assertFalse(remote_access.needs_approval("POST", "/api/remote/push-subscription"))

    def test_unpaired_requests_are_refused(self):
        self.assertEqual(self.subscribe(headers={}).status_code, 401)
        self.assertEqual(self.subscribe(headers={"Authorization": "Bearer " + "x" * 40}).status_code, 401)
        self.assertEqual(self.client.get("/api/remote/push-public-key").status_code, 401)
        direct = TestClient(self.app)  # listener desktop: tanpa identitas perangkat dari gerbang
        self.assertEqual(direct.post("/api/remote/push-subscription", json={"endpoint": ENDPOINT, "keys": KEYS}).status_code, 403)
        self.assertEqual(direct.delete("/api/remote/push-subscription").status_code, 403)
        self.assertEqual(direct.get("/api/remote/push-public-key").status_code, 403)
        self.assertEqual(db.rows("SELECT * FROM push_subscriptions"), [])

    def test_device_list_flags_notifications_without_the_endpoint(self):
        self.assertFalse(store.list_devices()[0]["notifications"])
        self.assertEqual(self.subscribe().status_code, 200)
        listed = store.list_devices()[0]
        self.assertTrue(listed["notifications"])
        self.assertNotIn(ENDPOINT, str(listed))

    def test_view_only_device_may_subscribe_and_unsubscribe(self):
        store.set_can_approve(self.device["id"], False)
        self.assertEqual(self.subscribe().status_code, 200)
        self.assertEqual(self.client.delete("/api/remote/push-subscription", headers=self.auth).status_code, 200)

    def test_subscription_is_bound_to_the_calling_device_and_replaces_the_old_one(self):
        response = self.subscribe()
        self.assertEqual(response.json(), {"subscribed": True})
        self.assertNotIn("secret-endpoint", response.text)
        other, other_auth = self.second_device()
        self.assertEqual(self.subscribe(ENDPOINT2, other_auth).status_code, 200)
        self.assertEqual({r["device_id"] for r in db.rows("SELECT device_id FROM push_subscriptions")}, {self.device["id"], other["id"]})
        self.subscribe(ENDPOINT2)  # endpoint yang sama dari perangkat lain menggantikan baris perangkat itu
        rows = db.rows("SELECT device_id, endpoint FROM push_subscriptions")
        self.assertEqual([(r["device_id"], r["endpoint"]) for r in rows], [(self.device["id"], ENDPOINT2)])
        self.assertFalse(self.client.delete("/api/remote/push-subscription", headers=other_auth).json()["removed"])
        self.assertTrue(self.client.delete("/api/remote/push-subscription", headers=self.auth).json()["removed"])

    def test_body_cannot_choose_the_device(self):
        other, _ = self.second_device()
        self.client.post("/api/remote/push-subscription", json={"endpoint": ENDPOINT, "keys": KEYS, "device_id": other["id"]}, headers=self.auth)
        self.assertEqual([r["device_id"] for r in db.rows("SELECT device_id FROM push_subscriptions")], [self.device["id"]])

    def test_hostile_endpoints_and_keys_are_refused(self):
        bad = [
            "http://fcm.googleapis.com/x", "https://evil.example.com/x", "https://127.0.0.1/x", "https://localhost/x", "https://[::1]/x",
            "https://fcm.googleapis.com@evil.com/x", "https://user:pw@fcm.googleapis.com/x", "https://fcm.googleapis.com:8443/x", "https://fcm.googleapis.com\\@evil.com/x",
            "https://fcm.googleapis.com.evil.com/x", "https://evilpush.apple.com/x", "https://push.apple.com/x", "https://a.push.apple.com.evil.com/x",
            "https://fcm.googleapis.com/x y", "https://fcm.googleapis.com/x\n", "ftp://fcm.googleapis.com/x", "file:///etc/passwd", "https://fcm.googleapis.com/" + "a" * 2100, "",
        ]
        for endpoint in bad:
            self.assertEqual(self.subscribe(endpoint).status_code, 422, endpoint[:60])
        for good in ("https://updates.push.services.mozilla.com/wpush/v2/abc", "https://wns2-par02p.notify.windows.com/w/?token=abc", "https://web.push.apple.com/Q", "https://fcm.googleapis.com:443/fcm/send/a"):
            self.assertEqual(self.subscribe(good).status_code, 200, good)
        for keys in ({"p256dh": "AAAA", "auth": KEYS["auth"]}, {"p256dh": KEYS["p256dh"], "auth": "AAAA"}, {"p256dh": b64(b"\x05" + bytes(64)), "auth": KEYS["auth"]}, {"p256dh": "!!!", "auth": "!!!"}):
            self.assertEqual(self.subscribe(keys=keys).status_code, 422)
        self.assertEqual(self.client.post("/api/remote/push-subscription", json={"endpoint": ENDPOINT}, headers=self.auth).status_code, 422)

    def test_public_key_is_a_p256_point_and_private_key_never_leaks(self):
        response = self.client.get("/api/remote/push-public-key", headers=self.auth)
        point = base64.urlsafe_b64decode(response.json()["public_key"] + "==")
        self.assertEqual((len(point), point[0]), (65, 4))
        private = secret_store.get(push_web.SECRET_NAME)
        self.assertTrue(private)
        self.assertNotIn(private, response.text)
        self.assertEqual(self.client.get("/api/remote/push-public-key", headers=self.auth).json(), response.json())  # stabil
        self.assertNotIn(push_web.SECRET_NAME, [item["name"] for item in secret_store.status()])
        self.assertIn(push_web.SECRET_NAME.upper(), secret_patterns.works_secret_names())
        self.assertIn("application secret", secret_patterns.denied_ref_reason("env:WEBPUSH_VAPID_PRIVATE") or "")

    def test_lost_vapid_key_clears_subscriptions(self):
        push_web.public_key()
        self.subscribe()
        secret_store.delete(push_web.SECRET_NAME)  # kunci induk hilang / rahasia terhapus
        push_web.public_key()
        self.assertEqual(db.rows("SELECT * FROM push_subscriptions"), [])


class SendTests(PushCase):
    def setUp(self):
        super().setUp()
        push_web.public_key()  # HP mengambil kunci publik sebelum berlangganan
        self.other, self.other_auth = self.second_device()
        self.subscribe()
        self.subscribe(ENDPOINT2, self.other_auth)
        patcher = mock.patch.object(push_web, "webpush")
        self.webpush = patcher.start()
        self.addCleanup(patcher.stop)

    def notify(self, event="needs_approval", channel="desktop", key="k1"):
        return job_store.add_notification(channel, event, "Background task needs approval: secret task title", "run_shell rm -rf C:\\secret\\path", dedupe_key=key)

    def test_waiting_card_sends_one_push_per_device_with_allowed_fields_only(self):
        self.assertTrue(self.notify())
        self.assertEqual(self.webpush.call_count, 2)
        self.assertEqual({call.args[0]["endpoint"] for call in self.webpush.call_args_list}, {ENDPOINT, ENDPOINT2})
        for call in self.webpush.call_args_list:
            data = json.loads(call.kwargs["data"])
            self.assertEqual(set(data), {"web_push", "notification"})
            self.assertEqual(data["web_push"], 8030)
            self.assertEqual(set(data["notification"]), {"title", "body", "navigate"})
            self.assertEqual((data["notification"]["title"], data["notification"]["body"], data["notification"]["navigate"]), ("Works", "1 item waiting for you", f"https://{HOST}/#/inbox"))
            for leaked in ("secret", "run_shell", "rm -rf", "approval"):
                self.assertNotIn(leaked, call.kwargs["data"])
            self.assertEqual(call.kwargs["ttl"], push_web.TTL_SECONDS)
            self.assertEqual(call.kwargs["headers"]["Urgency"], "high")
            self.assertIn("Topic", call.kwargs["headers"])
            self.assertTrue(call.kwargs["requests_session"] is not None)
        self.notify(key="k2")
        self.assertIn("2 items waiting for you", self.webpush.call_args.kwargs["data"])

    def test_done_event_pushes_and_other_events_channels_or_missing_dedupe_do_not(self):
        self.notify("completed", key="d1")
        self.assertEqual(self.webpush.call_count, 2)
        self.assertIn("1 background task finished", self.webpush.call_args.kwargs["data"])
        self.webpush.reset_mock()
        self.notify("budget", key="b1")
        self.notify("completed", channel="history", key="h1")
        self.notify("completed", channel="telegram", key="t1")
        self.notify("completed", key=None)
        self.assertEqual(self.webpush.call_count, 0)

    def test_dedupe_key_prevents_a_second_push_after_restart(self):
        self.notify(key="same")
        self.webpush.reset_mock()
        self.assertEqual(self.notify(key="same"), 0)  # baris sudah ada (mis. proses dimulai ulang dan peristiwa diputar ulang)
        self.assertEqual(self.webpush.call_count, 0)

    def test_dead_subscription_410_and_404_are_deleted_but_5xx_and_429_stay(self):
        def failing(status):
            return WebPushException("Push failed", response=mock.Mock(status_code=status))

        for status, remains in ((410, 1), (404, 1), (500, 2), (429, 2)):
            db.execute("DELETE FROM push_subscriptions")
            self.subscribe()
            self.subscribe(ENDPOINT2, self.other_auth)
            self.webpush.side_effect = lambda info, **kw: (_ for _ in ()).throw(failing(status)) if info["endpoint"] == ENDPOINT else mock.Mock(status_code=201)
            push_web.send_kind("waiting")
            self.assertEqual(len(db.rows("SELECT * FROM push_subscriptions")), remains, status)

    def test_revoked_device_loses_subscription_and_gets_no_push(self):
        store.revoke_device(self.other["id"])
        self.assertEqual([r["device_id"] for r in db.rows("SELECT device_id FROM push_subscriptions")], [self.device["id"]])
        self.notify()
        self.assertEqual([c.args[0]["endpoint"] for c in self.webpush.call_args_list], [ENDPOINT])
        store.revoke_all()
        self.assertEqual(db.rows("SELECT * FROM push_subscriptions"), [])

    def test_expired_device_is_filtered_and_cleaned(self):
        db.execute("UPDATE remote_devices SET expires_at = '2000-01-01T00:00:00+00:00' WHERE id = ?", (self.other["id"],))
        self.notify()
        self.assertEqual([c.args[0]["endpoint"] for c in self.webpush.call_args_list], [ENDPOINT])
        self.assertEqual(len(db.rows("SELECT * FROM push_subscriptions")), 1)

    def test_stale_row_with_foreign_host_is_dropped_not_sent(self):
        db.execute("UPDATE push_subscriptions SET endpoint = 'https://169.254.169.254/latest' WHERE device_id = ?", (self.device["id"],))
        self.notify()
        self.assertEqual([c.args[0]["endpoint"] for c in self.webpush.call_args_list], [ENDPOINT2])
        self.assertEqual(len(db.rows("SELECT * FROM push_subscriptions")), 1)

    def test_push_failure_never_breaks_the_notification_and_logs_no_endpoint_or_key(self):
        self.webpush.side_effect = RuntimeError(f"boom {ENDPOINT} {KEYS['auth']}")
        with self.assertLogs("push_web", level="WARNING") as logs:
            self.assertTrue(self.notify())
        text = "\n".join(logs.output)
        self.assertNotIn("fcm.googleapis.com", text)
        self.assertNotIn(KEYS["auth"], text)
        self.assertEqual(len(db.rows("SELECT * FROM notifications")), 1)
        private = secret_store.get(push_web.SECRET_NAME)
        self.assertNotIn(private, text)

    def test_real_session_does_not_follow_redirects(self):
        seen = {}

        def fake_request(self, method, url, **kwargs):
            seen.update(kwargs)
            return mock.Mock(status_code=201)

        with mock.patch("requests.Session.request", fake_request):
            push_web._NoRedirectSession().post("https://fcm.googleapis.com/x", allow_redirects=True)
        self.assertIs(seen["allow_redirects"], False)


class EncryptionTests(unittest.TestCase):
    def test_payload_is_encrypted_for_real_subscriber_keys(self):
        """pywebpush sungguhan (tanpa jaringan): isi lolos enkripsi RFC 8291 dengan kunci pelanggan yang valid."""
        from cryptography.hazmat.primitives import serialization
        from cryptography.hazmat.primitives.asymmetric import ec

        key = ec.generate_private_key(ec.SECP256R1())
        p256dh = b64(key.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint))
        captured = {}

        class Session(push_web._NoRedirectSession):
            def request(self, method, url, **kwargs):
                captured.update(url=url, **kwargs)
                return mock.Mock(status_code=201, text="", reason="Created", headers={})

        db.reset(":memory:")
        self.addCleanup(db.close)
        secret_store.set_backend(secret_store.MemoryBackend())
        self.addCleanup(secret_store.set_backend, secret_store.WindowsCredentialBackend())
        device = store.redeem_device(store.create_pairing("device")["code"], "Pixel")
        push_web.public_key()
        store.save_push_subscription(device["id"], ENDPOINT, p256dh, b64(os.urandom(16)))
        with mock.patch.object(push_web, "_NoRedirectSession", Session):
            self.assertEqual(push_web.send_kind("waiting"), 1)
        self.assertEqual(captured["url"], ENDPOINT)
        self.assertNotIn(b"Works", captured["data"])  # terenkripsi
        self.assertEqual(captured["headers"]["content-encoding"], "aes128gcm")
        self.assertTrue(captured["headers"]["authorization"].lower().startswith(("vapid ", "webpush ")))


if __name__ == "__main__":
    unittest.main()
