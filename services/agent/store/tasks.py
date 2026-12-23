"""Akses tabel ``agent_tasks`` dan ``agent_events`` (Run Manager, Fase 3)."""

from __future__ import annotations

from typing import Any, Optional

from store import db

TERMINAL_STATUSES = ("completed", "failed", "cancelled", "interrupted", "budget_exceeded")


def create(task_id: str, kind: str, conversation_id: Optional[str], channel: str = "desktop") -> dict[str, Any]:
    return db.insert(
        "agent_tasks",
        {"id": task_id, "kind": kind, "conversation_id": conversation_id, "channel": channel, "status": "running"},
    )


def append_events(task_id: str, events: list[tuple[int, str]]) -> None:
    """Simpan batch ``(seq, frame)`` dan majukan ``last_seq`` dalam satu transaksi. Idempoten per (task_id, seq)."""
    if not events:
        return
    with db.transaction():
        db.connection().executemany(
            "INSERT OR IGNORE INTO agent_events (task_id, seq, frame) VALUES (?, ?, ?)",
            [(task_id, seq, frame) for seq, frame in events],
        )
        db.execute(
            "UPDATE agent_tasks SET last_seq = MAX(last_seq, ?), updated_at = ? WHERE id = ?",
            (max(seq for seq, _ in events), db.now_iso(), task_id),
        )


def replace_event(task_id: str, seq: int, frame: str) -> None:
    db.execute("UPDATE agent_events SET frame = ? WHERE task_id = ? AND seq = ?", (frame, task_id, seq))


def finish(task_id: str, status: str, error: Optional[str] = None) -> None:
    now = db.now_iso()
    db.execute(
        "UPDATE agent_tasks SET status = ?, error = ?, updated_at = ?, finished_at = ? WHERE id = ? AND status = 'running'",
        (status, error, now, now, task_id),
    )


def get(task_id: str) -> Optional[dict[str, Any]]:
    return db.row("SELECT * FROM agent_tasks WHERE id = ?", (task_id,))


def list_recent(limit: int = 50, conversation_id: Optional[str] = None) -> list[dict[str, Any]]:
    if conversation_id:
        return db.rows(
            "SELECT * FROM agent_tasks WHERE conversation_id = ? ORDER BY created_at DESC, id DESC LIMIT ?",
            (conversation_id, limit),
        )
    return db.rows("SELECT * FROM agent_tasks ORDER BY created_at DESC, id DESC LIMIT ?", (limit,))


def events_after(task_id: str, after_seq: int = 0, limit: int = 5000) -> list[tuple[int, str]]:
    return [
        (int(row["seq"]), row["frame"])
        for row in db.rows(
            "SELECT seq, frame FROM agent_events WHERE task_id = ? AND seq > ? ORDER BY seq LIMIT ?",
            (task_id, max(after_seq, 0), limit),
        )
    ]


def mark_interrupted(task_id: Optional[str] = None) -> int:
    """Tugas yang masih 'running' tetapi tidak hidup di proses ini tidak mungkin dilanjutkan.

    Tanpa ``task_id`` (dipanggil saat backend mulai) semua yang 'running' ditandai; dengan ``task_id`` hanya satu.
    """
    now = db.now_iso()
    sql = "UPDATE agent_tasks SET status = 'interrupted', error = 'backend_restarted', updated_at = ?, finished_at = ? WHERE status = 'running'"
    params: tuple = (now, now)
    if task_id is not None:
        sql += " AND id = ?"
        params += (task_id,)
    return db.execute(sql, params).rowcount


def purge_older_than(days: int) -> int:
    """Hapus tugas selesai yang lebih tua dari ``days`` hari (event ikut terhapus lewat ON DELETE CASCADE)."""
    if days <= 0:
        return 0
    cutoff = db.now_iso(-days * 86400)
    cursor = db.execute("DELETE FROM agent_tasks WHERE status != 'running' AND created_at < ?", (cutoff,))
    return cursor.rowcount
