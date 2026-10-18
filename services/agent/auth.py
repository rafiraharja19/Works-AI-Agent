import base64
import hashlib
import json
import os
import threading
import time
from collections import OrderedDict
from typing import Any

from fastapi import HTTPException, Request

from config import SUPABASE_SERVICE_ROLE_KEY, SUPABASE_URL
from supabase import create_client

import logging

logger = logging.getLogger(__name__)


# ============================================================
# SUPABASE AUTH CLIENT
# ============================================================

supabase_auth = create_client(
    SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY,
)


# ============================================================
# CACHE VALIDASI TOKEN (Phase 263)
# ============================================================
# Hanya hasil validasi yang SUKSES yang disimpan, dengan kunci sha256(token) (token mentah tidak pernah disimpan).
# TTL = min(AUTH_CACHE_TTL_SECONDS, sisa umur `exp` JWT). `exp` dibaca tanpa verifikasi hanya untuk membatasi TTL,
# karena token yang masuk cache sudah divalidasi GoTrue. Kegagalan/401 tidak pernah di-cache.

AUTH_CACHE_MAX_ENTRIES = 2048
_DEFAULT_CACHE_TTL_SECONDS = 60

_cache_lock = threading.Lock()
_token_cache: "OrderedDict[str, tuple[float, dict[str, Any]]]" = OrderedDict()


def cache_ttl_seconds() -> int:
    """`AUTH_CACHE_TTL_SECONDS` (default 60; 0 mematikan cache; nilai tidak sah → default)."""
    raw = os.getenv("AUTH_CACHE_TTL_SECONDS")
    if raw is None or not raw.strip():
        return _DEFAULT_CACHE_TTL_SECONDS
    try:
        value = int(raw)
    except ValueError:
        return _DEFAULT_CACHE_TTL_SECONDS
    return value if value >= 0 else _DEFAULT_CACHE_TTL_SECONDS


def _token_key(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _token_exp(token: str) -> float | None:
    """Ambil klaim `exp` dari payload JWT tanpa verifikasi; None bila tidak terbaca."""
    try:
        payload = token.split(".")[1]
        payload += "=" * (-len(payload) % 4)
        exp = json.loads(base64.urlsafe_b64decode(payload.encode("ascii"))).get("exp")
    except (IndexError, ValueError, UnicodeError, AttributeError):
        return None
    return float(exp) if isinstance(exp, (int, float)) and not isinstance(exp, bool) else None


def _cache_get(key: str, now: float) -> dict[str, Any] | None:
    with _cache_lock:
        entry = _token_cache.get(key)
        if entry is None:
            return None
        expires_at, user = entry
        if expires_at <= now:
            _token_cache.pop(key, None)
            return None
        _token_cache.move_to_end(key)
        return dict(user)


def _cache_put(key: str, token: str, user: dict[str, Any], now: float) -> None:
    ttl = float(cache_ttl_seconds())
    exp = _token_exp(token)
    if exp is not None:
        ttl = min(ttl, exp - now)
    if ttl <= 0:
        return
    with _cache_lock:
        _token_cache[key] = (now + ttl, dict(user))
        _token_cache.move_to_end(key)
        while len(_token_cache) > AUTH_CACHE_MAX_ENTRIES:
            _token_cache.popitem(last=False)


def clear_token_cache() -> None:
    """Kosongkan cache (dipakai test)."""
    with _cache_lock:
        _token_cache.clear()


# ============================================================
# AUTHENTICATION
# ============================================================

def get_current_user(request: Request) -> dict[str, Any]:
    """
    Validate the Supabase access token from the Authorization header.

    Expected header:

        Authorization: Bearer <access_token>

    Returns:

        {
            "user_id": "...",
            "email": "...",
            "roles": []
        }

    `roles` sengaja kosong (Phase 263): tidak ada policy yang mensyaratkan peran, jadi query `user_roles` per request
    dihapus; `resource_policy.is_authorized` tetap fail-closed bila kelak ada policy yang mensyaratkan peran.

    Raises:

        401 when the request is unauthenticated or
        the access token is invalid.
    """

    authorization = request.headers.get("Authorization")

    if not authorization:
        raise HTTPException(
            status_code=401,
            detail="Authentication required.",
        )

    scheme, _, token = authorization.partition(" ")

    if scheme.lower() != "bearer" or not token.strip():
        raise HTTPException(
            status_code=401,
            detail="Invalid Authorization header.",
        )

    token = token.strip()
    use_cache = cache_ttl_seconds() > 0
    key = _token_key(token) if use_cache else ""
    if use_cache:
        cached = _cache_get(key, time.time())
        if cached is not None:
            return cached

    try:
        response = supabase_auth.auth.get_user(token)

        user = response.user

        if user is None:
            raise HTTPException(
                status_code=401,
                detail="Invalid or expired access token.",
            )
        current_user: dict[str, Any] = {
            "user_id": str(user.id),
            "email": user.email,
            "roles": [],
        }

    except HTTPException:
        raise

    except Exception as exc:
        # ASCII murni dan tanpa isi token/pesan galat mentah: emoji membuat print() crash di console Windows (cp1252),
        # mengubah 401 yang seharusnya recoverable jadi 500 tak tertangani.
        logger.warning(f"Authentication failed: {type(exc).__name__}")

        raise HTTPException(
            status_code=401,
            detail="Invalid or expired access token.",
        )

    if use_cache:
        _cache_put(key, token, current_user, time.time())
    return dict(current_user)
