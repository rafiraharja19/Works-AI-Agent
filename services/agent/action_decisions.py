"""Klaim atomik dan status keputusan action yang disimpan di SQLite lokal (tabel ``action_decisions``).

Parameter ``user_id`` dipertahankan untuk pemanggil tetapi tidak dipakai (satu pengguna).
"""

from typing import Any, Literal

from store import db


def claim_decision(
    user_id: str,
    message_id: str,
    op_id: str,
    decision: Literal["approve", "reject"],
) -> bool:
    """Buat klaim pending; hanya yang berhasil menyisipkan baris (PK message_id+op_id) boleh mengeksekusi operasi."""

    cursor = db.execute(
        "INSERT OR IGNORE INTO action_decisions (message_id, op_id, decision, status, created_at, updated_at) "
        "VALUES (?, ?, ?, 'pending', ?, ?)",
        (message_id, op_id, decision, db.now_iso(), db.now_iso()),
    )
    return cursor.rowcount > 0


def finish_decision(
    user_id: str,
    message_id: str,
    op_id: str,
    status: Literal["applied", "rejected", "failed"],
    detail: str | None,
) -> None:
    """Simpan hasil akhir klaim tanpa menimpa hasil terminal."""

    db.execute(
        "UPDATE action_decisions SET status = ?, detail = ? WHERE message_id = ? AND op_id = ? AND status = 'pending'",
        (status, detail, message_id, op_id),
    )


def get_decision(user_id: str, message_id: str, op_id: str) -> dict[str, Any] | None:
    """Baca keputusan operasi."""

    return db.row("SELECT * FROM action_decisions WHERE message_id = ? AND op_id = ?", (message_id, op_id))


def release_decision(user_id: str, message_id: str, op_id: str) -> None:
    """Lepas klaim pending setelah exception eksekusi (baris terminal tidak disentuh)."""

    db.execute("DELETE FROM action_decisions WHERE message_id = ? AND op_id = ? AND status = 'pending'", (message_id, op_id))
