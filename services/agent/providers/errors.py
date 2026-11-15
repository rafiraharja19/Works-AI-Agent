"""Klasifikasi galat provider. 'quota' = 429 (jangan ulang di model yang sama), 'transient' = layak diulang, 'permanent' = sisanya."""

from __future__ import annotations

QUOTA_STATUS = {429}
TRANSIENT_STATUS = {500, 502, 503, 504}
TRANSIENT_MARKERS = ("internal", "unavailable", "deadline", "timeout", "timed out", "connection", "overloaded")


class ProviderError(RuntimeError):
    """Galat dari adapter yang sudah dinormalkan: ``status_code`` (HTTP bila ada) dan ``kind`` (quota/transient/permanent)."""

    def __init__(self, message: str, status: int | None = None, kind: str | None = None, retry_after: float | None = None) -> None:
        super().__init__(message)
        self.status_code = status
        self.retry_after = retry_after  # detik, dari header Retry-After bila ada
        self.kind = kind or classify_error(self)


MODEL_UNFIT_STATUS = {404, 413}


def model_unfit(exc: BaseException) -> bool:
    """413 (permintaan terlalu besar untuk paket) atau 404 (model tidak ada untuk kunci ini): model cadangan layak dicoba, mengulang di model yang sama tidak."""
    code = getattr(exc, "code", None) or getattr(exc, "status_code", None)
    text = str(exc).lower()
    return code in MODEL_UNFIT_STATUS or "model_not_found" in text or "request too large" in text


_REASONS = {
    401: "the provider rejected the API key",
    402: "the provider account has no credit left",
    403: "the provider rejected the API key",
    404: "the selected model is not available for this key",
    413: "the request is larger than the token limit of your provider plan",
    429: "the provider rate limit or daily quota was reached",
}


def user_reason(exc: BaseException) -> str | None:
    """Alasan singkat dan aman (tanpa isi galat mentah) untuk ditampilkan ke pengguna; None bila tidak dikenali."""
    if not isinstance(exc, ProviderError):
        return None
    if model_unfit(exc) and exc.status_code not in _REASONS:
        return _REASONS[404]
    if exc.status_code in _REASONS:
        return _REASONS[exc.status_code]
    if exc.kind == "quota":
        return _REASONS[429]
    if exc.kind == "transient":
        return "the provider is temporarily unavailable"
    return None


def with_reason(message: str, exc: BaseException) -> str:
    reason = user_reason(exc)
    return f"{message} Reason: {reason}." if reason else message


def answer_error_code(exc: BaseException, configured: bool = True) -> str:
    """Kode galat stabil untuk frame SSE lanjutan jawaban kartu (11.2za); UI memilih teks dan boleh/tidaknya mengulang dari kode ini."""
    if not configured:
        return "provider_unconfigured"
    status = getattr(exc, "status_code", None) or getattr(exc, "code", None)
    text = str(exc).lower()
    if status in (401, 403) or (status == 400 and "api key" in text):
        return "provider_rejected"
    if status in QUOTA_STATUS or getattr(exc, "kind", None) == "quota" or "resource_exhausted" in text:
        return "rate_limited"
    if isinstance(status, int) and status >= 500:
        return "provider_unavailable"
    if isinstance(exc, (TimeoutError, ConnectionError, OSError)) or getattr(exc, "kind", None) == "transient" or "timeout" in type(exc).__name__.lower() or "connect" in type(exc).__name__.lower():
        return "network"
    return "unknown"


def error_frame_code(exc: BaseException) -> str:
    """`code` untuk frame galat stream (L1.4): 'belum ada penyedia berkunci' didahulukan (kunci placeholder membuat Google menolak dengan 400)."""
    try:
        from routers.inbox import setup_status

        configured = bool(setup_status()["ready"])
    except Exception:  # noqa: BLE001 - gagal membaca status tidak boleh menutupi galat aslinya
        configured = True
    return answer_error_code(exc, configured)


def classify_error(exc: BaseException) -> str:
    code = getattr(exc, "code", None) or getattr(exc, "status_code", None)
    text = str(exc).lower()
    if code in QUOTA_STATUS or "resource_exhausted" in text or "429" in text:
        return "quota"
    if code in TRANSIENT_STATUS or isinstance(exc, (TimeoutError, ConnectionError)):
        return "transient"
    if any(marker in text for marker in TRANSIENT_MARKERS):
        return "transient"
    return "permanent"
