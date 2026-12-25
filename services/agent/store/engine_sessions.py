"""Id sesi resume mesin CLI per (percakapan, mesin), tabel ``conversation_engine_sessions`` (37.2)."""

from __future__ import annotations

from typing import Optional

from store import db

MAX_IDLE_DAYS = 30
TRUSTED_MARK = "|trusted"  # di kolom ``work_folder``; ``|`` tidak sah di jalur Windows


def load(conversation_id: str, engine: str, work_folder: Optional[str], trusted: bool = False) -> Optional[str]:
    """Id sesi hanya bila folder kerjanya sama dan belum diam lebih dari ``MAX_IDLE_DAYS``.

    Sesi yang pernah memuat isi folder tepercaya dilupakan begitu percaya itu tidak berlaku lagi (``trusted`` = percaya berlaku sekarang).
    """
    found = db.row(
        "SELECT session_id, work_folder FROM conversation_engine_sessions "
        "WHERE conversation_id = ? AND engine = ? AND last_used_at >= ?",
        (conversation_id, engine, db.now_iso(-MAX_IDLE_DAYS * 86400)),
    )
    if not found:
        return None
    saved = found["work_folder"]
    marked = bool(saved) and saved.endswith(TRUSTED_MARK)
    if (saved.removesuffix(TRUSTED_MARK) if saved else saved) != work_folder or (marked and not trusted):
        if marked:
            forget(conversation_id, engine)
        return None
    return found["session_id"]


def save(conversation_id: str, engine: str, session_id: str, work_folder: Optional[str], engine_version: Optional[str],
         trusted: bool = False) -> None:
    """Percakapan yang sudah dihapus diabaikan. Id sesi baru = ``created_at`` baru dan belum melihat pesan apa pun."""
    if trusted and work_folder:
        work_folder += TRUSTED_MARK
    now = db.now_iso()
    db.execute(
        "INSERT INTO conversation_engine_sessions "
        "(conversation_id, engine, session_id, work_folder, engine_version, created_at, last_used_at) "
        "SELECT ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM conversations WHERE id = ?) "
        "ON CONFLICT (conversation_id, engine) DO UPDATE SET "
        "created_at = CASE WHEN session_id = excluded.session_id THEN created_at ELSE excluded.created_at END, "
        "last_message_id = CASE WHEN session_id = excluded.session_id THEN last_message_id END, "
        "session_id = excluded.session_id, work_folder = excluded.work_folder, "
        "engine_version = excluded.engine_version, last_used_at = excluded.last_used_at",
        (conversation_id, engine, session_id, work_folder, engine_version, now, now, conversation_id),
    )


def forget(conversation_id: str, engine: str) -> None:
    db.execute("DELETE FROM conversation_engine_sessions WHERE conversation_id = ? AND engine = ?", (conversation_id, engine))


def mark_seen(conversation_id: str, engine: str, message_id: str) -> None:
    db.execute("UPDATE conversation_engine_sessions SET last_message_id = ? WHERE conversation_id = ? AND engine = ?",
               (message_id, conversation_id, engine))
