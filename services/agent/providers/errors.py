"""Klasifikasi galat provider (5 kategori): ``quota``, ``transient``, ``model_unavailable``, ``auth``, ``permanent``."""

from __future__ import annotations

import re
from typing import Any, Callable

ERROR_KINDS = frozenset({"quota", "transient", "model_unavailable", "auth", "permanent"})
QUOTA_STATUS = {429}
TRANSIENT_STATUS = {500, 502, 503, 504, 520, 522, 524, 529}
AUTH_STATUS = {401, 402}
MODEL_UNAVAILABLE_STATUS = {404}
TRANSIENT_MARKERS = ("internal", "unavailable", "deadline", "timeout", "timed out", "connection", "overloaded")

# Token kode status/reason upstream yang aman untuk log diagnostik (bukan pesan bebas atau rahasia).
_SAFE_TOKEN_RE = re.compile(r"^[A-Z][A-Z0-9_]{1,48}\Z")
_KEY_REJECTED_REASONS = frozenset({
    "API_KEY_INVALID",
    "API_KEY_SERVICE_BLOCKED",
    "API_KEY_HTTP_REFERRER_BLOCKED",
    "API_KEY_IP_ADDRESS_BLOCKED",
    "API_KEY_ANDROID_APP_BLOCKED",
    "API_KEY_IOS_APP_BLOCKED",
})
_KEY_ERROR_MARKERS = (
    "api key",
    "api_key",
    "unregistered callers",
    "invalid credentials",
    "unauthorized",
)
_AUTH_400_MARKERS = (
    "api key not valid",
    "api key expired",
    "invalid api key",
    "api_key_invalid",
)
_MODEL_UNAVAILABLE_MARKERS = (
    "not found",
    "does not exist",
    "not supported for generatecontent",
    "is no longer available",
    "decommissioned",
    "not available",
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


def _safe_token(value: Any) -> str | None:
    if isinstance(value, str):
        candidate = value.strip()
        if _SAFE_TOKEN_RE.match(candidate):
            return candidate
    return None


class ProviderError(RuntimeError):
    """Galat dari adapter yang sudah dinormalkan: ``status_code`` (HTTP bila ada) dan ``kind`` (quota/transient/model_unavailable/auth/permanent)."""

    def __init__(
        self,
        message: str,
        status: int | None = None,
        kind: str | None = None,
        retry_after: float | None = None,
        *,
        upstream_status: str | None = None,
        upstream_reason: str | None = None,
        error_code: str | None = None,
        error_type: str | None = None,
    ) -> None:
        super().__init__(message)
        self.status_code = status
        self.retry_after = retry_after  # detik, dari header Retry-After atau RetryInfo bila ada
        self.upstream_status = _safe_token(upstream_status)
        self.upstream_reason = _safe_token(upstream_reason)
        self.error_code = error_code.strip().lower()[:64] if isinstance(error_code, str) and error_code.strip() else None
        self.error_type = error_type.strip().lower()[:64] if isinstance(error_type, str) and error_type.strip() else None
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
    status_token = _safe_token(getattr(exc, "upstream_status", None))
    if status_token is None:
        status_token = _safe_token(getattr(exc, "status", None))

    reason_token = _safe_token(getattr(exc, "upstream_reason", None))
    details: Any = getattr(exc, "details", None)
    if isinstance(details, dict):
        err = details.get("error") if isinstance(details.get("error"), dict) else details
        if status_token is None:
            status_token = _safe_token(err.get("status"))
        if reason_token is None:
            items = err.get("details")
            if isinstance(items, list):
                for item in items:
                    if isinstance(item, dict):
                        candidate = _safe_token(item.get("reason"))
                        if candidate is not None:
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
    if reason in _KEY_REJECTED_REASONS:
        return True
    if any(marker in text for marker in _KEY_ERROR_MARKERS):
        return True
    if reason in {"SERVICE_DISABLED", "ACCESS_TOKEN_SCOPE_INSUFFICIENT", "BILLING_DISABLED"}:
        return False
    if any(marker in text for marker in _PERMISSION_ERROR_MARKERS):
        return False
    return True


_CONTEXT_OVERFLOW_MARKERS = (
    "context_length_exceeded",
    "maximum context length",  # OpenAI-compatible
    "prompt is too long",  # Anthropic
    "exceeds the maximum number of tokens",  # Gemini
    "exceeds the context window",
    "exceed_context_size",
    "available context size",  # llama.cpp / LM Studio
)


def context_overflow(exc: BaseException) -> bool:
    """Provider menolak karena percakapan terlalu panjang untuk jendela model (31c.1, K-4)."""
    if _http_status(exc) not in (None, 400, 413, 422):
        return False
    text = f"{getattr(exc, 'error_code', None) or ''} {exc}".lower()
    return any(marker in text for marker in _CONTEXT_OVERFLOW_MARKERS)


def model_unfit(exc: BaseException) -> bool:
    """413 (permintaan terlalu besar untuk paket) atau 404/model_unavailable: model cadangan layak dicoba, mengulang di model yang sama tidak."""
    code = _http_status(exc)
    text = str(exc).lower()
    if code in MODEL_UNFIT_STATUS or "model_not_found" in text or "request too large" in text or context_overflow(exc):
        return True
    return classify_error(exc) == "model_unavailable"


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
    if context_overflow(exc):
        return "the conversation is too long for this model"
    if model_unfit(exc) and status not in _REASONS:
        return _REASONS[404]
    if status in _REASONS:
        return _REASONS[status]
    if isinstance(status, int) and status >= 500:
        return "the provider is temporarily unavailable"
    kind = getattr(exc, "kind", None)
    if kind == "quota":
        return _REASONS[429]
    if kind == "auth":
        return _REASONS[401]
    if kind == "model_unavailable":
        return _REASONS[404]
    if kind == "transient":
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
    if status in AUTH_STATUS:
        return "provider_rejected"
    if status == 403:
        return "provider_rejected" if _is_key_rejected_403(exc, text) else "provider_permission_denied"
    if status == 400:
        if any(marker in text for marker in _KEY_ERROR_MARKERS):
            return "provider_rejected"
        if "location is not supported" in text:
            return "provider_permission_denied"
        if getattr(exc, "kind", None) == "model_unavailable":
            return "model_not_found"
        return "provider_bad_request"
    if status == 404 or "model_not_found" in text or getattr(exc, "kind", None) == "model_unavailable":
        return "model_not_found"
    if getattr(exc, "kind", None) == "auth":
        return "provider_rejected"
    if status in QUOTA_STATUS or getattr(exc, "kind", None) == "quota" or "resource_exhausted" in text:
        return "rate_limited"
    if isinstance(status, int) and status >= 500:
        return "provider_unavailable"
    if isinstance(exc, (TimeoutError, ConnectionError, OSError)) or getattr(exc, "kind", None) == "transient" or "timeout" in type(exc).__name__.lower() or "connect" in type(exc).__name__.lower():
        return "network"
    return "unknown"


# Diisi ``routers.inbox`` saat diimpor: lapisan providers tidak mengimpor lapisan router (31e.2).
provider_ready: Callable[[], bool] | None = None


def error_frame_code(exc: BaseException) -> str:
    """`code` untuk frame galat stream (L1.4): 'belum ada penyedia siap' didahulukan (kunci placeholder membuat Google menolak dengan 400)."""
    try:
        configured = provider_ready() if provider_ready else True
    except Exception:  # noqa: BLE001 - gagal membaca status tidak boleh menutupi galat aslinya
        configured = True
    return answer_error_code(exc, configured)


def classify_error(exc: BaseException) -> str:
    """Klasifikasi kanonik 5 kategori (ADR 31b §2.1): ``quota``, ``auth``, ``model_unavailable``, ``transient``, ``permanent``."""
    if isinstance(exc, DecisionBlocked):
        return "permanent"
    existing_kind = getattr(exc, "kind", None)
    if existing_kind in ERROR_KINDS:
        return existing_kind

    code = _http_status(exc)
    status_token, reason_token = _upstream_tokens(exc)
    error_code = str(getattr(exc, "error_code", "") or "").strip().lower()
    error_type = str(getattr(exc, "error_type", "") or "").strip().lower()
    text = str(exc).lower()

    # 1. quota: 429, RESOURCE_EXHAUSTED, rate_limit_exceeded/insufficient_quota, rate_limit_error (tanpa cek substring mentah "429")
    if (
        code in QUOTA_STATUS
        or status_token == "RESOURCE_EXHAUSTED"
        or "resource_exhausted" in text
        or error_code in {"rate_limit_exceeded", "insufficient_quota"}
        or "rate_limit_exceeded" in text
        or "insufficient_quota" in text
        or error_type in {"rate_limit_error", "tokens", "requests"}
        or "rate_limit_error" in text
    ):
        return "quota"

    # 2. auth: 401/402, UNAUTHENTICATED, 403 key-rejected, Gemini 400 API_KEY_INVALID, error_code/type auth
    if (
        code in AUTH_STATUS
        or status_token == "UNAUTHENTICATED"
        or reason_token in _KEY_REJECTED_REASONS
        or error_code in {"invalid_api_key"}
        or error_type in {"authentication_error", "billing_error"}
        or (code == 403 and _is_key_rejected_403(exc, text))
        or (code == 400 and (reason_token == "API_KEY_INVALID" or any(marker in text for marker in _AUTH_400_MARKERS)))
    ):
        return "auth"

    # 3. model_unavailable: 404, NOT_FOUND, model_not_found/model_decommissioned, 400 model tidak ditemukan/didukung
    if (
        code in MODEL_UNAVAILABLE_STATUS
        or status_token == "NOT_FOUND"
        or error_code in {"model_not_found", "model_decommissioned"}
        or "model_not_found" in text
        or "model_decommissioned" in text
        or (error_type == "not_found_error" and "model" in text)
        or (code == 400 and "model" in text and any(marker in text for marker in _MODEL_UNAVAILABLE_MARKERS))
    ):
        return "model_unavailable"

    # 4. transient: 5xx/529, INTERNAL/UNAVAILABLE/DEADLINE_EXCEEDED, overloaded_error/api_error, timeout/koneksi
    if (
        code in TRANSIENT_STATUS
        or status_token in {"INTERNAL", "UNAVAILABLE", "DEADLINE_EXCEEDED"}
        or error_type in {"api_error", "overloaded_error"}
        or isinstance(exc, (TimeoutError, ConnectionError))
        or ((code is None or code >= 500) and any(marker in text for marker in TRANSIENT_MARKERS))
    ):
        return "transient"

    return "permanent"
