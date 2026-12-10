"""Fase 21.6-11 (H-29..H-34, H-42, H-44): OAuth Google tahan galat dan pemutusan di tengah jalan, admin tidak gagal setelah aksi berhasil, proses latar selesai walau keturunan memegang pipa, reap tidak melupakan PID yang gagal dibunuh."""

import asyncio
import subprocess
import sys
import tempfile
import time
import unittest

import offline_stubs
from pathlib import Path
from unittest import mock

import httpx
from fastapi import HTTPException

import google_oauth
import process_manager as pm
import secret_store
from routers import admin
from store import db
from store import mcp as mcp_store
from test_process_manager import BackgroundCase


class OAuthCase(unittest.TestCase):
    def setUp(self):
        offline_stubs.block(self, "revoke")
        db.reset(":memory:")
        self.addCleanup(db.close)
        secret_store.set_backend(secret_store.MemoryBackend())
        self.addCleanup(secret_store.set_backend, secret_store.MemoryBackend())
        secret_store.put(google_oauth.CLIENT_ID_SECRET, "client-id-123456")
        secret_store.put(google_oauth.CLIENT_SECRET_SECRET, "client-secret")
        self.addCleanup(google_oauth.cancel_login)
        self.addCleanup(lambda: google_oauth._last_error.update({"code": "", "message": ""}))
        google_oauth._access.update({"token": "", "expires": 0.0})  # sisa token dari tes lain tidak boleh menutupi penyegaran
        self.addCleanup(lambda: google_oauth._access.update({"token": "", "expires": 0.0}))

    @staticmethod
    def transport(payload, status=200):
        return httpx.MockTransport(lambda request: httpx.Response(status, json=payload))

    def good_payload(self, **extra):
        return {"access_token": "at", "expires_in": 3600, "refresh_token": "rt-123", "scope": " ".join(google_oauth.SCOPES), **extra}


class CallbackTests(OAuthCase):
    def test_the_callback_handler_has_a_socket_timeout(self):  # H-30
        self.assertEqual(google_oauth._make_handler("s").timeout, 5)

    def test_an_unexpected_error_while_finishing_the_login_answers_400_and_is_recorded(self):  # H-29
        started = google_oauth.begin_login(open_listener=True)
        redirect = [part for part in started["auth_url"].split("&") if part.startswith("redirect_uri=")][0]
        port = int(redirect.split("%3A")[-1].split("%2F")[0])
        with mock.patch.object(google_oauth, "complete_login", side_effect=RuntimeError("penyimpanan rahasia rusak")):
            response = httpx.Client(trust_env=False, timeout=5).get(f"http://127.0.0.1:{port}/callback?state={started['state']}&code=abc")
        self.assertEqual(response.status_code, 400)
        self.assertEqual(google_oauth.status()["error"]["code"], "internal_error")


class GenerationTests(OAuthCase):
    def test_a_disconnect_during_the_code_exchange_stores_nothing(self):  # H-31
        started = google_oauth.begin_login(open_listener=False)

        def exchange(data, transport=None):
            google_oauth.disconnect()  # pemilik memutus tepat saat penukaran berjalan
            return self.good_payload()

        with mock.patch.object(google_oauth, "_post_token", side_effect=exchange):
            with self.assertRaises(google_oauth.GoogleOAuthError):
                google_oauth.complete_login(started["state"], "kode")
        self.assertFalse(google_oauth.connected())

    def test_a_disconnect_during_a_refresh_does_not_resurrect_the_access_token(self):
        secret_store.put(google_oauth.REFRESH_SECRET, "rt-lama")

        def refresh(data, transport=None):
            google_oauth.disconnect()
            return {"access_token": "baru", "expires_in": 3600}

        with mock.patch.object(google_oauth, "_post_token", side_effect=refresh):
            try:
                google_oauth.access_token()
            except google_oauth.GoogleOAuthError:
                pass
        self.assertEqual(google_oauth._access["token"], "")


class PayloadTests(OAuthCase):
    def test_a_token_reply_that_is_not_a_json_object_is_an_error(self):  # H-32
        started = google_oauth.begin_login(open_listener=False, transport=self.transport([1, 2, 3]))
        with self.assertRaises(google_oauth.GoogleOAuthError):
            google_oauth.complete_login(started["state"], "kode")

    def test_a_refresh_reply_without_an_access_token_is_an_error_not_a_key_error(self):
        secret_store.put(google_oauth.REFRESH_SECRET, "rt")
        with self.assertRaises(google_oauth.GoogleOAuthError):
            google_oauth.access_token(self.transport({"expires_in": 3600}))


class AdminTests(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        secret_store.set_backend(secret_store.MemoryBackend())
        self.addCleanup(secret_store.set_backend, secret_store.MemoryBackend())

    def test_an_audit_failure_after_adding_a_folder_does_not_turn_success_into_an_error(self):  # H-33
        with tempfile.TemporaryDirectory() as tmp:
            with mock.patch.object(admin.audit, "record", side_effect=RuntimeError("audit rusak")):
                folder = asyncio.run(admin.add_folder(admin.FolderRequest(path=tmp, access="read")))
        self.assertTrue(folder["path"])

    def test_deleting_a_server_keeps_the_row_when_a_secret_cannot_be_removed(self):  # H-34
        mcp_store.add_server("srv", "stdio", command="echo", args=[], cwd=None, url=None, env_refs=[], trust="read", auth="none")
        names = ["mcp_srv_a", "mcp_srv_b"]
        for name in names:
            secret_store.put(name, "nilai")
        removed = []
        real = secret_store.delete

        def flaky(name):
            removed.append(name)
            if name == names[0]:
                raise secret_store.SecretError("gagal")
            return real(name)

        with mock.patch.object(admin.mcp_secrets, "per_server_secret_names", return_value=names), mock.patch.object(secret_store, "delete", side_effect=flaky):
            with self.assertRaises(HTTPException):
                asyncio.run(admin.delete_mcp_server("srv"))
        self.assertEqual(removed, names)  # tiap rahasia dicoba
        self.assertIsNotNone(mcp_store.get("srv"))  # baris tetap ada supaya bisa diulang


class ProcessTests(BackgroundCase):
    def test_a_process_whose_descendant_holds_the_pipe_still_finishes(self):  # H-42
        # cwd cucu di luar self.work: cucu yang hidup mengunci folder kerja saat TemporaryDirectory dibersihkan (WinError 32)
        code = f"import subprocess,sys;subprocess.Popen([sys.executable,'-c','import time;time.sleep(30)'],cwd={tempfile.gettempdir()!r})"
        info = pm.start("x", self.work, argv=[sys.executable, "-c", code])
        self.assertTrue(info.done.wait(10), "status tetap 'running' walau prosesnya sudah selesai")
        self.assertEqual(info.status, "exited")

    @unittest.skipUnless(sys.platform == "win32", "pembuatan waktu proses hanya dibaca di Windows")
    def test_reap_keeps_a_pid_it_failed_to_kill(self):  # H-44
        orphan = subprocess.Popen([sys.executable, "-c", "import time;time.sleep(60)"], creationflags=subprocess.CREATE_NO_WINDOW)
        self.addCleanup(lambda: orphan.poll() is None and orphan.kill())
        pm._write_pids([{"pid": orphan.pid, "started_at": pm._started_at(orphan.pid), "label": "orphan"}])
        failed = subprocess.CompletedProcess(args=[], returncode=1, stdout=b"", stderr=b"Access is denied")
        with mock.patch.object(pm.subprocess, "run", return_value=failed):
            self.assertEqual(pm.reap_orphans(), 0)
        self.assertEqual([item["pid"] for item in pm._read_pids()], [orphan.pid])


if __name__ == "__main__":
    unittest.main()
