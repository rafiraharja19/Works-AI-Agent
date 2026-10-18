"""Phase 263: autentikasi tanpa query peran dan cache validasi token yang sukses."""

import base64
import json
import os
import unittest
from types import SimpleNamespace
from unittest import mock

from fastapi import HTTPException

import auth


def _token(exp: float | None = None, marker: str = "a") -> str:
    payload: dict = {"sub": marker}
    if exp is not None:
        payload["exp"] = exp
    body = base64.urlsafe_b64encode(json.dumps(payload).encode()).decode().rstrip("=")
    return f"header.{body}.signature-{marker}"


def _request(token: str | None) -> SimpleNamespace:
    headers = {"Authorization": f"Bearer {token}"} if token is not None else {}
    return SimpleNamespace(headers=headers)


class _FakeAuthClient:
    def __init__(self, valid: bool = True) -> None:
        self.valid = valid
        self.calls: list[str] = []
        self.table_calls: list[str] = []
        self.auth = self

    def get_user(self, token: str) -> SimpleNamespace:
        self.calls.append(token)
        if not self.valid:
            return SimpleNamespace(user=None)
        return SimpleNamespace(user=SimpleNamespace(id="user-1", email="u@example.test"))

    def table(self, name: str):
        self.table_calls.append(name)
        raise AssertionError("query tabel tidak boleh dipanggil saat autentikasi")


class AuthCacheTests(unittest.TestCase):
    def setUp(self) -> None:
        auth.clear_token_cache()
        self.client = _FakeAuthClient()
        patcher = mock.patch.object(auth, "supabase_auth", self.client)
        patcher.start()
        self.addCleanup(patcher.stop)
        env = mock.patch.dict(os.environ, {"AUTH_CACHE_TTL_SECONDS": "60"})
        env.start()
        self.addCleanup(env.stop)
        self.addCleanup(auth.clear_token_cache)

    def test_valid_token_validated_once_for_two_requests_without_roles_query(self) -> None:
        token = _token(exp=10_000_000_000)
        first = auth.get_current_user(_request(token))
        second = auth.get_current_user(_request(token))
        self.assertEqual(first, {"user_id": "user-1", "email": "u@example.test", "roles": []})
        self.assertEqual(first, second)
        self.assertEqual(len(self.client.calls), 1)
        self.assertEqual(self.client.table_calls, [])

    def test_different_tokens_use_separate_entries(self) -> None:
        auth.get_current_user(_request(_token(exp=10_000_000_000, marker="a")))
        auth.get_current_user(_request(_token(exp=10_000_000_000, marker="b")))
        self.assertEqual(len(self.client.calls), 2)

    def test_entry_expires_after_ttl(self) -> None:
        token = _token(exp=10_000_000_000)
        with mock.patch.object(auth.time, "time", return_value=1_000.0):
            auth.get_current_user(_request(token))
        with mock.patch.object(auth.time, "time", return_value=1_061.0):
            auth.get_current_user(_request(token))
        self.assertEqual(len(self.client.calls), 2)

    def test_short_exp_limits_ttl(self) -> None:
        token = _token(exp=1_005.0)
        with mock.patch.object(auth.time, "time", return_value=1_000.0):
            auth.get_current_user(_request(token))
        with mock.patch.object(auth.time, "time", return_value=1_004.0):
            auth.get_current_user(_request(token))
        with mock.patch.object(auth.time, "time", return_value=1_006.0):
            auth.get_current_user(_request(token))
        self.assertEqual(len(self.client.calls), 2)

    def test_failed_token_is_never_cached(self) -> None:
        self.client.valid = False
        token = _token(exp=10_000_000_000)
        for _ in range(2):
            with self.assertRaises(HTTPException) as ctx:
                auth.get_current_user(_request(token))
            self.assertEqual(ctx.exception.status_code, 401)
        self.assertEqual(len(self.client.calls), 2)

    def test_network_error_is_401_and_not_cached(self) -> None:
        def boom(token: str):
            raise RuntimeError("koneksi gagal berisi rahasia")

        self.client.get_user = boom
        with self.assertRaises(HTTPException) as ctx:
            auth.get_current_user(_request(_token(exp=10_000_000_000)))
        self.assertEqual(ctx.exception.status_code, 401)
        self.assertEqual(len(auth._token_cache), 0)

    def test_ttl_zero_disables_cache(self) -> None:
        with mock.patch.dict(os.environ, {"AUTH_CACHE_TTL_SECONDS": "0"}):
            token = _token(exp=10_000_000_000)
            auth.get_current_user(_request(token))
            auth.get_current_user(_request(token))
        self.assertEqual(len(self.client.calls), 2)

    def test_invalid_ttl_env_uses_default(self) -> None:
        for raw in ("abc", "-5", ""):
            with self.subTest(raw=raw), mock.patch.dict(os.environ, {"AUTH_CACHE_TTL_SECONDS": raw}):
                self.assertEqual(auth.cache_ttl_seconds(), 60)

    def test_cache_is_bounded(self) -> None:
        with mock.patch.object(auth, "AUTH_CACHE_MAX_ENTRIES", 3):
            for marker in "abcde":
                auth.get_current_user(_request(_token(exp=10_000_000_000, marker=marker)))
            self.assertEqual(len(auth._token_cache), 3)

    def test_cache_does_not_store_raw_token(self) -> None:
        token = _token(exp=10_000_000_000)
        auth.get_current_user(_request(token))
        self.assertNotIn(token, auth._token_cache)

    def test_missing_or_non_bearer_header_is_401(self) -> None:
        for request in (_request(None), SimpleNamespace(headers={"Authorization": "Basic abc"})):
            with self.subTest(headers=request.headers), self.assertRaises(HTTPException) as ctx:
                auth.get_current_user(request)
            self.assertEqual(ctx.exception.status_code, 401)
        self.assertEqual(self.client.calls, [])


if __name__ == "__main__":
    unittest.main()
