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
