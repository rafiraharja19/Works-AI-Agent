"""Klaim atomik dan status keputusan action yang disimpan di Supabase."""

import logging
from typing import Any, Literal

logger = logging.getLogger(__name__)

# Kode PostgREST/Postgres untuk "tabel tidak ada": PGRST205 (schema cache) dan 42P01 (undefined_table).
_MISSING_TABLE_CODES = {"PGRST205", "42P01"}
_missing_table_warned = False


def table_missing(exc: BaseException) -> bool:
    """True bila galat berarti tabel `action_decisions` belum ada (migrasi 246 belum diterapkan di database itu)."""
    return getattr(exc, "code", None) in _MISSING_TABLE_CODES


def _warn_missing_table_once() -> None:
    global _missing_table_warned
    if not _missing_table_warned:
        _missing_table_warned = True
        logger.warning(
            "tabel action_decisions belum ada (migrasi 246); approve/reject berjalan tanpa idempotensi sampai migrasi diterapkan"
        )


def claim_decision(
    user_id: str,
    message_id: str,
    op_id: str,
    decision: Literal["approve", "reject"],
) -> bool:
    """Buat klaim pending; hanya pemilik baris baru boleh mengeksekusi operasi."""

    from rag import supabase

    try:
        result = (
            supabase.table("action_decisions")
            .upsert(
                {
                    "user_id": user_id,
                    "message_id": message_id,
                    "op_id": op_id,
                    "decision": decision,
                    "status": "pending",
                },
                on_conflict="message_id,op_id",
                ignore_duplicates=True,
            )
            .execute()
        )
    except Exception as exc:
        if not table_missing(exc):
            raise
        # Fail-open ke perilaku lama (tanpa klaim) agar rilis backend tidak bergantung pada urutan migrasi.
        _warn_missing_table_once()
        return True
    return bool(result.data)


def finish_decision(
    user_id: str,
    message_id: str,
    op_id: str,
    status: Literal["applied", "rejected", "failed"],
    detail: str | None,
) -> None:
    """Simpan hasil akhir klaim milik pemanggil tanpa menimpa hasil terminal."""

    from rag import supabase

    try:
        (
            supabase.table("action_decisions")
            .update({"status": status, "detail": detail})
            .eq("message_id", message_id)
            .eq("op_id", op_id)
            .eq("user_id", user_id)
            .eq("status", "pending")
            .execute()
        )
    except Exception as exc:
        if not table_missing(exc):
            raise
        _warn_missing_table_once()


def get_decision(user_id: str, message_id: str, op_id: str) -> dict[str, Any] | None:
    """Baca keputusan operasi hanya bila baris dimiliki pemanggil."""

    from rag import supabase

    result = (
        supabase.table("action_decisions")
        .select("*")
        .eq("message_id", message_id)
        .eq("op_id", op_id)
        .eq("user_id", user_id)
        .limit(1)
        .execute()
    )
    return result.data[0] if result.data else None


def release_decision(user_id: str, message_id: str, op_id: str) -> None:
    """Lepas klaim pending milik pemanggil setelah exception eksekusi."""

    from rag import supabase

    try:
        (
            supabase.table("action_decisions")
            .delete()
            .eq("message_id", message_id)
            .eq("op_id", op_id)
            .eq("user_id", user_id)
            .eq("status", "pending")
            .execute()
        )
    except Exception as exc:
        if not table_missing(exc):
            raise
        _warn_missing_table_once()
