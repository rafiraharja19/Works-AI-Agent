"""Akses data percakapan dan pesan untuk UI (Fase 8-API-1): pengganti PostgREST Supabase yang dulu dipakai ``apps/ui``.

Semua fungsi sinkron (panggil lewat ``asyncio.to_thread``). Bentuk baris = kolom tabel apa adanya (JSON dan boolean sudah didekode).
"""

from __future__ import annotations

from typing import Any, Optional

from store import db
from store import rpc

MAX_LIMIT = 100
MAX_TITLE_CHARS = 300


class ConflictError(Exception):
    """Baris berubah sejak dibaca klien (compare-and-set gagal)."""


def _like(text: str) -> str:
    return "%" + text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"


def _limit(value: int, default: int = 30) -> int:
    return min(max(int(value or default), 1), MAX_LIMIT)


def get_conversation(conversation_id: str) -> Optional[dict[str, Any]]:
    return db.row("SELECT * FROM conversations WHERE id = ?", (conversation_id,))


def list_conversations(*, archived: bool = False, query: str = "", limit: int = 30, offset: int = 0) -> dict[str, Any]:
    """Terbaru dulu (``updated_at``, lalu ``id``). ``has_more`` memakai satu baris cadangan."""
    limit = _limit(limit)
    sql = "SELECT * FROM conversations WHERE archived = ?"
    params: list[Any] = [1 if archived else 0]
    if query.strip():
        sql += " AND title LIKE ? ESCAPE '\\'"
        params.append(_like(query.strip()))
    sql += " ORDER BY updated_at DESC, id DESC LIMIT ? OFFSET ?"
    params += [limit + 1, max(0, int(offset))]
    rows = db.rows(sql, params)
    return {"conversations": rows[:limit], "has_more": len(rows) > limit}


def latest_conversation() -> Optional[dict[str, Any]]:
    """Percakapan tidak terarsip dengan pesan terbaru (untuk melanjutkan saat aplikasi dibuka)."""
    return db.row("SELECT * FROM conversations WHERE archived = 0 ORDER BY last_message_at IS NULL, last_message_at DESC, id DESC LIMIT 1")


def search_titles(query: str, limit: int = 20) -> list[dict[str, Any]]:
    if not query.strip():
        return []
    return db.rows(
        "SELECT id, title, updated_at, archived FROM conversations WHERE title LIKE ? ESCAPE '\\' ORDER BY updated_at DESC LIMIT ?",
        (_like(query.strip()), _limit(limit, 20)),
    )


def create_conversation() -> dict[str, Any]:
    return db.insert("conversations", {})


def update_conversation(conversation_id: str, changes: dict[str, Any]) -> Optional[dict[str, Any]]:
    """Ubah ``title`` / ``pinned`` / ``unread`` (kunci lain diabaikan). ``None`` bila percakapan tidak ada."""
    allowed = {key: changes[key] for key in ("title", "pinned", "unread") if key in changes}
    if "title" in allowed and allowed["title"] is not None:
        allowed["title"] = str(allowed["title"]).strip()[:MAX_TITLE_CHARS] or None
    for key in ("pinned", "unread"):
        if key in allowed:
            allowed[key] = 1 if allowed[key] else 0
    if allowed:
        sets = ", ".join(f"{key} = ?" for key in allowed)
        db.execute(f"UPDATE conversations SET {sets} WHERE id = ?", (*allowed.values(), conversation_id))
    return get_conversation(conversation_id)


def set_archived(conversation_id: str, archived: bool, *, expected_updated_at: Optional[str] = None, expected_archived: Optional[bool] = None) -> Optional[dict[str, Any]]:
    """Arsip/pulihkan. Bila ``expected_*`` diberikan: compare-and-set (undo tidak boleh menimpa perubahan yang lebih baru) -> ``ConflictError``."""
    if get_conversation(conversation_id) is None:
        return None
    sql, params = "UPDATE conversations SET archived = ? WHERE id = ?", [1 if archived else 0, conversation_id]
    if expected_updated_at is not None:
        sql += " AND updated_at = ?"
        params.append(expected_updated_at)
    if expected_archived is not None:
        sql += " AND archived = ?"
        params.append(1 if expected_archived else 0)
    if db.execute(sql, params).rowcount == 0:
        raise ConflictError("Percakapan berubah; muat ulang sebelum mencoba lagi.")
    return get_conversation(conversation_id)


def set_all_archived(archived: bool) -> int:
    """Arsip/pulihkan semua yang berada di keadaan sebaliknya; ``pinned`` tidak berubah."""
    return db.execute("UPDATE conversations SET archived = ? WHERE archived = ?", (1 if archived else 0, 0 if archived else 1)).rowcount


def delete_conversation(conversation_id: str) -> bool:
    return db.execute("DELETE FROM conversations WHERE id = ?", (conversation_id,)).rowcount > 0


def delete_all_conversations() -> int:
    return db.execute("DELETE FROM conversations").rowcount


def list_messages(conversation_id: str) -> list[dict[str, Any]]:
    """Semua pesan (semua cabang), tertua dulu."""
    return db.rows("SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at ASC, id ASC", (conversation_id,))


def active_path(conversation_id: str) -> list[dict[str, Any]]:
    """Pesan pada jalur cabang aktif (akar -> daun aktif)."""
    return rpc.conversation_active_path(conversation_id)


def delete_messages_from(conversation_id: str, from_created_at: str) -> int:
    """Hapus pesan percakapan mulai dari cap waktu ini (inklusif), untuk edit/ulang pesan."""
    with db.transaction() as conn:
        return conn.execute("DELETE FROM messages WHERE conversation_id = ? AND created_at >= ?", (conversation_id, from_created_at)).rowcount
