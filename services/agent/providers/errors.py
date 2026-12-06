"""Klasifikasi galat provider. 'quota' = 429 (jangan ulang di model yang sama), 'transient' = layak diulang, 'permanent' = sisanya."""

from __future__ import annotations

import re
from typing import Any

QUOTA_STATUS = {429}
TRANSIENT_STATUS = {500, 502, 503, 504}
TRANSIENT_MARKERS = ("internal", "unavailable", "deadline", "timeout", "timed out", "connection", "overloaded")

# Token kode status/reason upstream yang aman untuk log diagnostik (bukan pesan bebas atau rahasia).
_SAFE_TOKEN_RE = re.compile(r"^[A-Z][A-Z0-9_]{1,48}\Z")
_KEY_ERROR_MARKERS = (
    "api key",
    "api_key",
    "unregistered callers",
    "invalid credentials",
    "unauthorized",
)
_PERMISSION_ERROR_MARKERS = (
    "has not been used in project",
    "service_disabled",
    "api is disabled",
    "location is not supported",
    "region",
    "country",
    "billing",
    "permission_denied",
    "permission denied",
    "not authorized to access",
    "does not have permission",
)


class ProviderError(RuntimeError):
    """Galat dari adapter yang sudah dinormalkan: ``status_code`` (HTTP bila ada) dan ``kind`` (quota/transient/permanent)."""

    def __init__(self, message: str, status: int | None = None, kind: str | None = None, retry_after: float | None = None) -> None:
        super().__init__(message)
        self.status_code = status
        self.retry_after = retry_after  # detik, dari header Retry-After bila ada
        self.kind = kind or classify_error(self)


DECISION_BLOCK_CODES = frozenset({"safety", "prohibited_content", "blocklist", "image_safety", "content_blocked"})


class DecisionBlocked(ProviderError):
    """Decision API menolak input lewat filter keamanan (26b.1). ``reason``: kode blokir; bukan galat kunci atau kuota, jadi tidak diulang."""

    def __init__(self, reason: str) -> None:
        super().__init__(f"the decision input was blocked by the provider ({reason})", status=400, kind="permanent")
        self.reason = reason


MODEL_UNFIT_STATUS = {404, 413}


def _http_status(exc: BaseException) -> int | None:
    for attr in ("status_code", "code"):
        value = getattr(exc, attr, None)
        if isinstance(value, int) and not isinstance(value, bool):
            return value
    return None


def _upstream_tokens(exc: BaseException) -> tuple[str | None, str | None]:
    """Ekstrak `(status, reason)` upstream berbentuk token aman (mis. `PERMISSION_DENIED`, `API_KEY_INVALID`). Tidak pernah mengembalikan teks bebas atau kunci."""
    status_token: str | None = None
    raw_status = getattr(exc, "status", None)
    if isinstance(raw_status, str) and _SAFE_TOKEN_RE.match(raw_status.strip()):
        status_token = raw_status.strip()

    reason_token: str | None = None
    details: Any = getattr(exc, "details", None)
    if isinstance(details, dict):
        err = details.get("error") if isinstance(details.get("error"), dict) else details
        if status_token is None and isinstance(err.get("status"), str) and _SAFE_TOKEN_RE.match(err["status"].strip()):
            status_token = err["status"].strip()
        items = err.get("details")
        if isinstance(items, list):
            for item in items:
                if isinstance(item, dict) and isinstance(item.get("reason"), str):
                    candidate = item["reason"].strip()
                    if _SAFE_TOKEN_RE.match(candidate):
                        reason_token = candidate
                        break
    return status_token, reason_token


def upstream_diagnostic(exc: BaseException) -> str:
    """Ringkasan aman untuk log diagnostik: hanya status HTTP dan kode status/reason upstream, tanpa kunci atau header."""
    parts: list[str] = []
    status = _http_status(exc)
    if status is not None:
        parts.append(f"http={status}")
    status_token, reason_token = _upstream_tokens(exc)
    if status_token:
        parts.append(f"status={status_token}")
    if reason_token:
        parts.append(f"reason={reason_token}")
    return " ".join(parts)


def _is_key_rejected_403(exc: BaseException, text: str) -> bool:
    _, reason = _upstream_tokens(exc)
    if reason in {"API_KEY_INVALID", "API_KEY_SERVICE_BLOCKED", "API_KEY_HTTP_REFERRER_BLOCKED", "API_KEY_IP_ADDRESS_BLOCKED", "API_KEY_ANDROID_APP_BLOCKED", "API_KEY_IOS_APP_BLOCKED"}:
        return True
    if any(marker in text for marker in _KEY_ERROR_MARKERS):
        return True
    if reason in {"SERVICE_DISABLED", "ACCESS_TOKEN_SCOPE_INSUFFICIENT", "BILLING_DISABLED"}:
        return False
    if any(marker in text for marker in _PERMISSION_ERROR_MARKERS):
        return False
    return True


def model_unfit(exc: BaseException) -> bool:
    """413 (permintaan terlalu besar untuk paket) atau 404 (model tidak ada untuk kunci ini): model cadangan layak dicoba, mengulang di model yang sama tidak."""
    code = _http_status(exc)
    text = str(exc).lower()
    return code in MODEL_UNFIT_STATUS or "model_not_found" in text or "request too large" in text


_REASONS = {
    400: "the provider rejected the request parameters",
    401: "the provider rejected the API key",
    402: "the provider account has no credit left",
    403: "the provider rejected the API key",
    404: "the selected model is not available for this key",
    413: "the request is larger than the token limit of your provider plan",
    429: "the provider rate limit or daily quota was reached",
}


def user_reason(exc: BaseException) -> str | None:
    """Alasan singkat dan aman (tanpa isi galat mentah) untuk ditampilkan ke pengguna; None bila tidak dikenali."""
    status = _http_status(exc)
    if not isinstance(exc, ProviderError) and status is None:
        return None
    text = str(exc).lower()
    if status == 400 and any(marker in text for marker in _KEY_ERROR_MARKERS):
        return _REASONS[401]
    if status == 403 and not _is_key_rejected_403(exc, text):
        return "the provider denied access for this project or region"
    if status == 400 and "location is not supported" in text:
        return "the provider is not available in your region"
    if model_unfit(exc) and status not in _REASONS:
        return _REASONS[404]
    if status in _REASONS:
        return _REASONS[status]
    if isinstance(status, int) and status >= 500:
        return "the provider is temporarily unavailable"
    if getattr(exc, "kind", None) == "quota":
        return _REASONS[429]
    if getattr(exc, "kind", None) == "transient":
        return "the provider is temporarily unavailable"
    return None


def with_reason(message: str, exc: BaseException) -> str:
    reason = user_reason(exc)
    return f"{message} Reason: {reason}." if reason else message


def answer_error_code(exc: BaseException, configured: bool = True) -> str:
    """Kode galat stabil untuk frame SSE lanjutan jawaban kartu (11.2za); UI memilih teks dan boleh/tidaknya mengulang dari kode ini."""
    if not configured:
        return "provider_unconfigured"
    status = _http_status(exc)
    text = str(exc).lower()
    if status == 401:
        return "provider_rejected"
    if status == 403:
        return "provider_rejected" if _is_key_rejected_403(exc, text) else "provider_permission_denied"
    if status == 400:
        if any(marker in text for marker in _KEY_ERROR_MARKERS):
            return "provider_rejected"
        if "location is not supported" in text:
            return "provider_permission_denied"
        return "provider_bad_request"
    if status == 404 or "model_not_found" in text:
        return "model_not_found"
    if status in QUOTA_STATUS or getattr(exc, "kind", None) == "quota" or "resource_exhausted" in text:
        return "rate_limited"
    if isinstance(status, int) and status >= 500:
        return "provider_unavailable"
    if isinstance(exc, (TimeoutError, ConnectionError, OSError)) or getattr(exc, "kind", None) == "transient" or "timeout" in type(exc).__name__.lower() or "connect" in type(exc).__name__.lower():
        return "network"
    return "unknown"


def error_frame_code(exc: BaseException) -> str:
    """`code` untuk frame galat stream (L1.4): 'belum ada penyedia siap' didahulukan (kunci placeholder membuat Google menolak dengan 400)."""
    try:
        from routers.inbox import setup_status

        try:
            configured = bool(setup_status(check_docker=False)["ready"])
        except TypeError:
            configured = bool(setup_status()["ready"])
    except Exception:  # noqa: BLE001 - gagal membaca status tidak boleh menutupi galat aslinya
        configured = True
    return answer_error_code(exc, configured)


def classify_error(exc: BaseException) -> str:
    code = _http_status(exc)
    text = str(exc).lower()
    if code in QUOTA_STATUS or "resource_exhausted" in text or "429" in text:
        return "quota"
    if code in TRANSIENT_STATUS or isinstance(exc, (TimeoutError, ConnectionError)):
        return "transient"
    if any(marker in text for marker in TRANSIENT_MARKERS):
        return "transient"
    return "permanent"
