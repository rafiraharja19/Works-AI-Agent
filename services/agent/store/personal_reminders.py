"""Pengingat pribadi untuk UI (Fase 8-API-1). Tindakan langsung pengguna; usulan agent tetap lewat persetujuan (``tools_reminders``)."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Optional

from store import db

MAX_LIMIT = 200
FIELDS = ("title", "detail", "category", "due_at", "priority", "recurrence", "tags")


def valid_due_at(value: Optional[str]) -> Optional[str]:
    """ISO 8601 atau ``None``; ``ValueError`` bila tidak valid."""
    if not value:
        return None
    datetime.fromisoformat(value.replace("Z", "+00:00"))
    return value


def get(reminder_id: str) -> Optional[dict[str, Any]]:
    return db.row("SELECT * FROM personal_reminders WHERE id = ?", (reminder_id,))


def list_reminders(status: str = "all", limit: int = 100, offset: int = 0) -> dict[str, Any]:
    where = {"pending": " WHERE is_completed = 0", "completed": " WHERE is_completed = 1"}.get(status, "")
    limit = min(max(int(limit), 1), MAX_LIMIT)
    rows = db.rows(
        f"SELECT * FROM personal_reminders{where} ORDER BY is_completed ASC, due_at IS NULL, due_at ASC, created_at DESC LIMIT ? OFFSET ?",
        (limit + 1, max(0, int(offset))),
    )
    return {"reminders": rows[:limit], "has_more": len(rows) > limit}


def create(values: dict[str, Any]) -> dict[str, Any]:
    row = {key: values[key] for key in FIELDS if key in values and values[key] is not None}
    row["title"] = str(row.get("title", "")).strip()
    if "due_at" in row:
        row["due_at"] = valid_due_at(row["due_at"])
    return db.insert("personal_reminders", row)


def update(reminder_id: str, changes: dict[str, Any]) -> Optional[dict[str, Any]]:
    """Kolom yang ada di ``changes`` diubah (``None`` pada detail/category/due_at mengosongkan)."""
    clean = {key: changes[key] for key in FIELDS if key in changes}
    if "title" in clean:
        clean["title"] = str(clean["title"] or "").strip()
    if "due_at" in clean:
        clean["due_at"] = valid_due_at(clean["due_at"])
    if clean:
        sets = ", ".join(f"{key} = ?" for key in clean)
        db.execute(f"UPDATE personal_reminders SET {sets} WHERE id = ?", (*clean.values(), reminder_id))
    return get(reminder_id)


def set_completed(reminder_id: str, completed: bool) -> Optional[dict[str, Any]]:
    stamp = db.now_iso() if completed else None
    if db.execute("UPDATE personal_reminders SET is_completed = ?, completed_at = ? WHERE id = ?", (1 if completed else 0, stamp, reminder_id)).rowcount == 0:
        return None
    return get(reminder_id)


def delete(reminder_id: str) -> bool:
    return db.execute("DELETE FROM personal_reminders WHERE id = ?", (reminder_id,)).rowcount > 0
