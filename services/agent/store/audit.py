"""Log audit append-only dan folder yang diizinkan (Fase 4)."""

from __future__ import annotations

import json
import os
from typing import Any, Optional

from store import db

MAX_SUMMARY_CHARS = 300
MAX_DETAIL_CHARS = 4000


def record(
    tool: str,
    tier: str,
    decision: str,
    *,
    summary: str = "",
    detail: Optional[dict[str, Any]] = None,
    channel: str = "desktop",
    task_id: Optional[str] = None,
    conversation_id: Optional[str] = None,
    actor: str = "agent",
) -> int:
    """Tambah satu baris audit. Ringkasan dan detail dipotong; pemanggil wajib tidak menaruh isi file atau rahasia."""
    text = _detail_json(detail)
    cursor = db.execute(
        "INSERT INTO audit_log (channel, task_id, conversation_id, actor, tool, tier, decision, summary, detail) "
        "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        (channel, task_id, conversation_id, actor, tool, tier, decision, summary[:MAX_SUMMARY_CHARS], text),
    )
    return int(cursor.lastrowid)


def _detail_json(detail: Optional[dict[str, Any]]) -> Optional[str]:
    """JSON detail yang selalu valid: terlalu panjang diganti pratinjau terpotong, tak bisa diserialisasi diganti penanda (21.7-2, G-20)."""
    if not detail:
        return None
    try:
        text = json.dumps(detail, ensure_ascii=False, default=str)
    except (TypeError, ValueError):
        return json.dumps({"unserializable": True})
    if len(text) <= MAX_DETAIL_CHARS:
        return text
    return json.dumps({"truncated": True, "preview": text[: max(MAX_DETAIL_CHARS - 40, 0)]}, ensure_ascii=False)[:MAX_DETAIL_CHARS * 2]


def record_quietly(*args: Any, **kwargs: Any) -> Optional[int]:
    """``record`` untuk aksi yang SUDAH berhasil: audit yang gagal tidak boleh mengubah sukses nyata menjadi galat (21.7-2, G-17)."""
    try:
        return record(*args, **kwargs)
    except Exception:  # noqa: BLE001
        return None


def recent(limit: int = 100, tool: Optional[str] = None) -> list[dict[str, Any]]:
    if tool:
        return db.rows("SELECT * FROM audit_log WHERE tool = ? ORDER BY id DESC LIMIT ?", (tool, limit))
    return db.rows("SELECT * FROM audit_log ORDER BY id DESC LIMIT ?", (limit,))


# --- folder yang diizinkan -----------------------------------------------------------------------------------------


def normalize(path: str) -> str:
    """Path absolut kanonik (symlink diselesaikan, huruf kecil di Windows) untuk perbandingan."""
    return os.path.normcase(os.path.realpath(os.path.abspath(os.path.expanduser(path))))


def add_folder(path: str, access: str = "read") -> dict[str, Any]:
    if access not in ("read", "readwrite"):
        raise ValueError("access must be 'read' or 'readwrite'")
    canonical = normalize(path)
    if not os.path.isdir(canonical):
        raise ValueError(f"not a folder: {path}")
    if canonical == os.path.normcase(os.path.realpath(os.path.splitdrive(canonical)[0] + os.sep)):
        raise ValueError("a drive root cannot be allowed")
    db.execute(
        "INSERT INTO allowed_folders (id, path, access) VALUES (?, ?, ?) ON CONFLICT (path) DO UPDATE SET access = excluded.access",
        (db.new_id(), canonical, access),
    )
    return db.row("SELECT * FROM allowed_folders WHERE path = ?", (canonical,))


def remove_folder(path: str) -> bool:
    return db.execute("DELETE FROM allowed_folders WHERE path = ?", (normalize(path),)).rowcount > 0


def list_folders() -> list[dict[str, Any]]:
    return db.rows("SELECT * FROM allowed_folders ORDER BY path")
