"""Penyimpanan snapshot jendela rate-limit per (provider, key_ref, window_kind) (Fase 31b.5).

INVARIAN KEAMANAN: hanya referensi kunci (``env:*``, ``secret:*``, atau ``__default__`` untuk provider lokal) yang boleh disimpan;
nilai kunci API mentah ditolak di sini maupun oleh ``CHECK`` SQLite.
"""

from __future__ import annotations

from typing import Any, Optional

from store import db

ALLOWED_WINDOW_KINDS = frozenset({
    "requests_rpm",
    "tokens_tpm",
    "requests_rpd",
    "tokens_tpd",
    "requests_window",
    "tokens_window",
})
ALLOWED_STATUSES = frozenset({"known", "unknown"})
ALLOWED_SOURCES = frozenset({"header", "error_body", "unknown"})
DEFAULT_KEY_REF = "__default__"


def is_valid_key_ref(ref: Any) -> bool:
    return isinstance(ref, str) and (ref == DEFAULT_KEY_REF or ref.startswith("env:") or ref.startswith("secret:"))


def _normalize_key_ref(key_ref: Optional[str]) -> str:
    ref = (key_ref or "").strip() or DEFAULT_KEY_REF
    if not is_valid_key_ref(ref):
        raise ValueError("key_ref must be '__default__', 'env:*', or 'secret:*'")
    return ref


def _nonneg_int(value: Any) -> Optional[int]:
    if isinstance(value, bool) or not isinstance(value, int):
        return None
    return value if value >= 0 else None


def upsert_rate_limit_snapshot(
    provider_id: str,
    key_ref: Optional[str],
    snapshot: Any,
    *,
    observed_at: Optional[str] = None,
) -> int:
    """Simpan seluruh jendela dalam ``snapshot`` secara fail-safe terhadap penimpaan ``known`` oleh ``unknown``.

    Jendela berstatus ``unknown`` tidak pernah menimpa baris ``known`` yang sudah tersimpan (dan tidak pernah mengubah nilai menjadi ``0``).
    Mengembalikan jumlah jendela yang diproses.
    """
    ref = _normalize_key_ref(key_ref)
    windows = getattr(snapshot, "windows", None)
    if not windows:
        return 0
    stamp = observed_at or db.now_iso()
    written = 0
    with db.transaction():
        for win in windows:
            kind = getattr(win, "window", None)
            status = getattr(win, "status", "unknown")
            source = getattr(win, "source", "unknown")
            if kind not in ALLOWED_WINDOW_KINDS or status not in ALLOWED_STATUSES:
                continue
            if source not in ALLOWED_SOURCES:
                source = "header" if status == "known" else "unknown"
            if status == "unknown":
                # Jangan timpa snapshot known dengan unknown (mis. Gemini 200 tanpa header).
                db.execute(
                    "INSERT INTO provider_rate_limits "
                    "(provider_id, key_ref, window_kind, status, limit_value, remaining_value, reset_at, source, observed_at) "
                    "VALUES (?, ?, ?, 'unknown', NULL, NULL, NULL, 'unknown', ?) "
                    "ON CONFLICT (provider_id, key_ref, window_kind) DO UPDATE SET "
                    "observed_at = excluded.observed_at "
                    "WHERE provider_rate_limits.status = 'unknown'",
                    (provider_id, ref, kind, stamp),
                )
            else:
                limit_val = _nonneg_int(getattr(win, "limit", None))
                remaining_val = _nonneg_int(getattr(win, "remaining", None))
                reset_at = getattr(win, "reset_at", None)
                reset_str = reset_at if isinstance(reset_at, str) and reset_at.strip() else None
                db.execute(
                    "INSERT INTO provider_rate_limits "
                    "(provider_id, key_ref, window_kind, status, limit_value, remaining_value, reset_at, source, observed_at) "
                    "VALUES (?, ?, ?, 'known', ?, ?, ?, ?, ?) "
                    "ON CONFLICT (provider_id, key_ref, window_kind) DO UPDATE SET "
                    "status = excluded.status, "
                    "limit_value = excluded.limit_value, "
                    "remaining_value = excluded.remaining_value, "
                    "reset_at = excluded.reset_at, "
                    "source = excluded.source, "
                    "observed_at = excluded.observed_at",
                    (provider_id, ref, kind, limit_val, remaining_val, reset_str, source, stamp),
                )
            written += 1
    return written


def list_rate_limits(provider_id: Optional[str] = None) -> list[dict[str, Any]]:
    """Ambil baris ``provider_rate_limits`` (seluruh provider atau satu provider)."""
    if provider_id is not None:
        return db.rows(
            "SELECT provider_id, key_ref, window_kind, status, limit_value, remaining_value, reset_at, source, observed_at "
            "FROM provider_rate_limits WHERE provider_id = ? "
            "ORDER BY key_ref, window_kind",
            (provider_id,),
        )
    return db.rows(
        "SELECT provider_id, key_ref, window_kind, status, limit_value, remaining_value, reset_at, source, observed_at "
        "FROM provider_rate_limits ORDER BY provider_id, key_ref, window_kind"
    )
