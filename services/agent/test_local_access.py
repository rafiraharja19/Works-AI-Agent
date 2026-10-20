"""Fase 1b: kunci akses backend lokal (token sesi, Origin, Host, gagal tertutup)."""

import os
import unittest
from unittest import mock

from fastapi import FastAPI
from fastapi.testclient import TestClient

from local_access import LocalAccessMiddleware

TOKEN = "t0ken-uji"
ORIGIN = "app://works"


def make_client() -> TestClient:
    app = FastAPI()

    @app.get("/health")
    def health():
        return {"status": "healthy"}

    @app.get("/secret")
    def secret():
        return {"ok": True}

    app.add_middleware(LocalAccessMiddleware, allowed_origins=[ORIGIN])
    return TestClient(app, base_url="http://127.0.0.1:8000")


class LocalAccessTests(unittest.TestCase):
    def setUp(self) -> None:
        patcher = mock.patch.dict(os.environ, {"WORKS_API_TOKEN": TOKEN, "WORKS_DISABLE_LOCAL_ACCESS": ""})
        patcher.start()
        self.addCleanup(patcher.stop)
        self.client = make_client()

    def get(self, path: str = "/secret", **headers: str):
        return self.client.get(path, headers=headers)

    def test_missing_or_wrong_token_is_rejected(self) -> None:
        self.assertEqual(self.get().status_code, 401)
        self.assertEqual(self.get(Authorization="Bearer salah").status_code, 401)
        self.assertEqual(self.get(Authorization=f"Basic {TOKEN}").status_code, 401)

    def test_valid_token_is_accepted(self) -> None:
        self.assertEqual(self.get(Authorization=f"Bearer {TOKEN}").status_code, 200)
        self.assertEqual(self.get(Authorization=f"Bearer {TOKEN}", Origin=ORIGIN).status_code, 200)

    def test_foreign_origin_is_rejected_even_with_token(self) -> None:
        response = self.get(Authorization=f"Bearer {TOKEN}", Origin="https://evil.example")
        self.assertEqual(response.status_code, 403)
        self.assertEqual(response.json()["detail"]["code"], "origin_not_allowed")

    def test_non_loopback_host_is_rejected(self) -> None:
        response = self.get(Authorization=f"Bearer {TOKEN}", Host="evil.example")
        self.assertEqual(response.status_code, 403)
        self.assertEqual(response.json()["detail"]["code"], "host_not_allowed")
        self.assertEqual(self.get(Authorization=f"Bearer {TOKEN}", Host="localhost:5555").status_code, 200)
        self.assertEqual(self.get(Authorization=f"Bearer {TOKEN}", Host="[::1]:5555").status_code, 200)

    def test_health_needs_no_token_but_still_checks_origin(self) -> None:
        self.assertEqual(self.get("/health").status_code, 200)
        self.assertEqual(self.get("/health", Origin="https://evil.example").status_code, 403)

    def test_fails_closed_without_configured_token(self) -> None:
        with mock.patch.dict(os.environ, {"WORKS_API_TOKEN": ""}):
            self.assertEqual(self.get(Authorization="Bearer ").status_code, 503)
            self.assertEqual(self.get("/health").status_code, 200)

    def test_disable_flag_is_test_only_switch(self) -> None:
        with mock.patch.dict(os.environ, {"WORKS_DISABLE_LOCAL_ACCESS": "1"}):
            self.assertEqual(self.get().status_code, 200)


class MainWiringTests(unittest.TestCase):
    def test_entrypoint_binds_loopback_only(self) -> None:
        import re
        from pathlib import Path

        source = (Path(__file__).parent / "main.py").read_text(encoding="utf-8")
        self.assertNotIn("0.0.0.0", source)
        self.assertNotIn("RENDER", source)
        self.assertRegex(source, re.compile(r'host="127\.0\.0\.1"'))


if __name__ == "__main__":
    unittest.main()
