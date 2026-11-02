"""Chapter percakapan (14b.B3c): penanda judul pada sebuah pesan; ikut terhapus bersama pesannya (``conversation_chapters``)."""

from __future__ import annotations

from typing import Any, Optional

from store import db

MAX_TITLE_CHARS = 120


def clean_title(title: object) -> str:
    return " ".join(str(title or "").split())[:MAX_TITLE_CHARS]


def put(message_id: str, title: str) -> Optional[dict[str, Any]]:
    """Pasang/ganti chapter pada pesan. ``None`` bila pesan tidak ada; ``ValueError`` bila judul kosong."""
    cleaned = clean_title(title)
    if not cleaned:
        raise ValueError("title is required")
    message = db.row("SELECT id, conversation_id FROM messages WHERE id = ?", (message_id,))
    if message is None:
        return None
    return db.row(
        "INSERT INTO conversation_chapters (message_id, conversation_id, title) VALUES (?, ?, ?) "
        "ON CONFLICT (message_id) DO UPDATE SET title = excluded.title RETURNING message_id, conversation_id, title, created_at",
        (message_id, message["conversation_id"], cleaned),
    )


def remove(message_id: str) -> bool:
    return db.execute("DELETE FROM conversation_chapters WHERE message_id = ?", (message_id,)).rowcount > 0


def for_path(conversation_id: str, message_ids: list[str]) -> list[dict[str, Any]]:
    """Chapter yang pesannya ada di ``message_ids`` (jalur aktif), berurutan menurut jalur; cabang tidak aktif disembunyikan."""
    rows = db.rows("SELECT message_id, title, created_at FROM conversation_chapters WHERE conversation_id = ?", (conversation_id,))
    by_message = {row["message_id"]: row for row in rows}
    return [by_message[message_id] for message_id in message_ids if message_id in by_message]
