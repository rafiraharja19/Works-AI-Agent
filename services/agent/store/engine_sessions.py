"""Id sesi resume mesin CLI per (percakapan, mesin), tabel ``conversation_engine_sessions`` (37.2)."""

from __future__ import annotations

from typing import Optional

from store import db

MAX_IDLE_DAYS = 30


def load(conversation_id: str, engine: str, work_folder: Optional[str]) -> Optional[str]:
    """Id sesi hanya bila folder kerjanya sama dan belum diam lebih dari ``MAX_IDLE_DAYS``."""
    found = db.row(
        "SELECT session_id FROM conversation_engine_sessions "
        "WHERE conversation_id = ? AND engine = ? AND work_folder IS ? AND last_used_at >= ?",
        (conversation_id, engine, work_folder, db.now_iso(-MAX_IDLE_DAYS * 86400)),
    )
    return found["session_id"] if found else None


def save(conversation_id: str, engine: str, session_id: str, work_folder: Optional[str], engine_version: Optional[str]) -> None:
    """Percakapan yang sudah dihapus diabaikan. Id sesi baru = ``created_at`` baru dan belum melihat pesan apa pun."""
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
