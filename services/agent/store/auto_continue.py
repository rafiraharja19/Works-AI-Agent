"""Penyimpanan persisten tugas auto-continue saat seluruh rantai model gagal kuota <= 24 jam (Fase 31b.6).

INVARIAN KEAMANAN:
- ``UNIQUE`` partial index ``auto_continue_one_active_per_conv`` menjamin paling banyak 1 tugas ``pending``/``running`` per percakapan.
- Klaim eksekusi atomik: ``UPDATE ... SET status = 'running' WHERE id = ? AND status = 'pending'``.
- ``error_code`` hanya menerima token kode aman (bukan pesan galat mentah atau rahasia).
- ``public_task()`` tidak pernah mengembalikan ``resume_state_json``.
"""

from __future__ import annotations

import json
import re
import sqlite3
import uuid
from datetime import datetime, timezone
from typing import Any, Optional

from store import db

MAX_AUTO_CONTINUE_ATTEMPTS = 2
MAX_WAIT_SECONDS = 86400
MAX_RESUME_STATE_BYTES = 524288
VALID_MODES = frozenset({"retry_turn", "resume_loop"})
VALID_STATUSES = frozenset({"pending", "running", "completed", "cancelled", "superseded", "failed", "expired"})
_SAFE_CODE_RE = re.compile(r"^[a-z0-9_:-]{1,64}\Z")


def new_id() -> str:
    return f"ac_{uuid.uuid4().hex}"


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def db_iso(dt: datetime) -> str:
    """Format UTC ISO-8601 konsisten dengan ``db.now_iso()`` untuk perbandingan SQLite."""
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f+00:00")


def sse_iso(value: str | datetime) -> str:
    """Format UTC ISO-8601 ringkas untuk frame SSE / REST (mis. ``2026-12-20T05:00:00Z``)."""
    dt = parse_iso(value) if isinstance(value, str) else value
    if dt is None:
        return str(value)
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def parse_iso(value: Any) -> Optional[datetime]:
    if not isinstance(value, str) or not value.strip():
        return None
    try:
        dt = datetime.fromisoformat(value.strip().replace("Z", "+00:00"))
    except ValueError:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def sanitize_error_code(code: Optional[str]) -> Optional[str]:
    if not code:
        return None
    cleaned = str(code).strip().lower()[:64]
    return cleaned if _SAFE_CODE_RE.match(cleaned) else "failed"


def _row_to_public(row: dict[str, Any], *, now: Optional[datetime] = None) -> dict[str, Any]:
    moment = now or utc_now()
    resume_dt = parse_iso(row.get("resume_at"))
    wait_seconds = max(0, int((resume_dt - moment).total_seconds())) if resume_dt is not None else 0
    return {
        "id": row["id"],
        "conversation_id": row["conversation_id"],
        "user_message_id": row["user_message_id"],
        "expected_leaf_id": row["expected_leaf_id"],
        "mode": row["mode"],
        "provider_id": row["provider_id"],
        "model_id": row["model_id"],
        "reason": row["reason"],
        "attempt": int(row["attempt"]),
        "status": row["status"],
        "resume_at": sse_iso(row["resume_at"]),
        "wait_seconds": wait_seconds,
        "created_at": sse_iso(row["created_at"]) if row.get("created_at") else None,
        "started_at": sse_iso(row["started_at"]) if row.get("started_at") else None,
        "finished_at": sse_iso(row["finished_at"]) if row.get("finished_at") else None,
        "run_id": row.get("run_id"),
        "error_code": row.get("error_code"),
    }


def public_task(row: Optional[dict[str, Any]], *, now: Optional[datetime] = None) -> Optional[dict[str, Any]]:
    return None if row is None else _row_to_public(row, now=now)


def schedule_task(
    *,
    conversation_id: str,
    user_message_id: str,
    expected_leaf_id: str,
    mode: str,
    provider_id: str,
    model_id: str,
    resume_at: datetime,
    attempt: int = 1,
    resume_state: Optional[dict[str, Any]] = None,
    now: Optional[datetime] = None,
    task_id: Optional[str] = None,
) -> Optional[dict[str, Any]]:
    """Jadwalkan 1 tugas ``pending``. Mengembalikan ``None`` bila melanggar syarat atau sudah ada tugas aktif."""
    if mode not in VALID_MODES:
        raise ValueError(f"invalid auto-continue mode: {mode}")
    if not conversation_id or not user_message_id or not expected_leaf_id:
        raise ValueError("conversation_id, user_message_id, and expected_leaf_id are required")
    if isinstance(attempt, bool) or not isinstance(attempt, int) or not 1 <= attempt <= MAX_AUTO_CONTINUE_ATTEMPTS:
        return None
    moment = (now or utc_now()).astimezone(timezone.utc)
    resume_utc = resume_at.astimezone(timezone.utc)
    wait = (resume_utc - moment).total_seconds()
    if wait <= 0 or wait > MAX_WAIT_SECONDS:
        return None
    state_json: Optional[str] = None
    if mode == "resume_loop":
        if not isinstance(resume_state, dict):
            raise ValueError("resume_state is required for resume_loop mode")
        state_json = json.dumps(resume_state, ensure_ascii=False, separators=(",", ":"))
        if len(state_json.encode("utf-8")) > MAX_RESUME_STATE_BYTES:
            return None
    elif isinstance(resume_state, dict) and resume_state:
        state_json = json.dumps(resume_state, ensure_ascii=False, separators=(",", ":"))
        if len(state_json.encode("utf-8")) > MAX_RESUME_STATE_BYTES:
            return None
    tid = task_id or new_id()
    created_iso = db_iso(moment)
    resume_iso = db_iso(resume_utc)
    safe_provider = str(provider_id or "unknown").strip()[:64] or "unknown"
    safe_model = str(model_id or "unknown").strip()[:128] or "unknown"
    try:
        db.execute(
            "INSERT INTO auto_continue_tasks "
            "(id, conversation_id, user_message_id, expected_leaf_id, mode, resume_state_json, "
            " provider_id, model_id, reason, attempt, status, resume_at, created_at) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'quota', ?, 'pending', ?, ?)",
            (tid, conversation_id, user_message_id, expected_leaf_id, mode, state_json, safe_provider, safe_model, attempt, resume_iso, created_iso),
        )
    except sqlite3.IntegrityError:
        return None
    return get_task(tid)


def get_task(task_id: str) -> Optional[dict[str, Any]]:
    return db.row("SELECT * FROM auto_continue_tasks WHERE id = ?", (task_id,))


def get_pending_for_conversation(conversation_id: str, *, now: Optional[datetime] = None) -> Optional[dict[str, Any]]:
    """Tugas ``pending`` aktif untuk percakapan (bentuk publik tanpa ``resume_state_json``), atau ``None``."""
    row = db.row(
        "SELECT * FROM auto_continue_tasks WHERE conversation_id = ? AND status = 'pending' ORDER BY created_at DESC LIMIT 1",
        (conversation_id,),
    )
    return public_task(row, now=now)


def cancel_for_conversation(conversation_id: str, *, now: Optional[datetime] = None) -> Optional[dict[str, Any]]:
    """Batalkan tugas ``pending`` untuk percakapan ini (tombol Don't continue). Mengembalikan bentuk publik atau ``None``."""
    moment = now or utc_now()
    with db.transaction():
        row = db.row(
            "SELECT * FROM auto_continue_tasks WHERE conversation_id = ? AND status = 'pending' LIMIT 1",
            (conversation_id,),
        )
        if row is None:
            return None
        cur = db.execute(
            "UPDATE auto_continue_tasks SET status = 'cancelled', finished_at = ? "
            "WHERE id = ? AND status = 'pending'",
            (db_iso(moment), row["id"]),
        )
        if cur.rowcount != 1:
            return None
    updated = get_task(row["id"])
    return public_task(updated, now=moment)


def supersede_for_conversation(
    conversation_id: str,
    *,
    exclude_task_id: Optional[str] = None,
    error_code: str = "conversation_changed",
    now: Optional[datetime] = None,
) -> int:
    """Tandai semua tugas ``pending`` pada percakapan ini sebagai ``superseded`` (batal diam-diam)."""
    moment = now or utc_now()
    code = sanitize_error_code(error_code)
    if exclude_task_id:
        cur = db.execute(
            "UPDATE auto_continue_tasks SET status = 'superseded', finished_at = ?, error_code = ? "
            "WHERE conversation_id = ? AND status = 'pending' AND id != ?",
            (db_iso(moment), code, conversation_id, exclude_task_id),
        )
    else:
        cur = db.execute(
            "UPDATE auto_continue_tasks SET status = 'superseded', finished_at = ?, error_code = ? "
            "WHERE conversation_id = ? AND status = 'pending'",
            (db_iso(moment), code, conversation_id),
        )
    return int(cur.rowcount or 0)


def expire_stale(now: Optional[datetime] = None) -> int:
    """Tandai baris ``pending`` yang berusia > 24 jam sejak ``created_at`` sebagai ``expired``."""
    moment = (now or utc_now()).astimezone(timezone.utc)
    now_iso = db_iso(moment)
    rows = db.rows("SELECT id, created_at, resume_at FROM auto_continue_tasks WHERE status = 'pending'")
    expired = 0
    for row in rows:
        created = parse_iso(row.get("created_at"))
        resume_dt = parse_iso(row.get("resume_at"))
        if created is None or resume_dt is None or (moment - created).total_seconds() > MAX_WAIT_SECONDS:
            cur = db.execute(
                "UPDATE auto_continue_tasks SET status = 'expired', finished_at = ?, error_code = 'expired' "
                "WHERE id = ? AND status = 'pending'",
                (now_iso, row["id"]),
            )
            expired += int(cur.rowcount or 0)
    return expired


def claim_due_tasks(now: Optional[datetime] = None, *, limit: int = 10) -> list[dict[str, Any]]:
    """Klaim atomik tugas ``pending`` yang sudah jatuh tempo (``pending -> running``).

    Memakai ``UPDATE ... SET status = 'running', started_at = ? WHERE id = ? AND status = 'pending'`` sehingga dua tick
    yang bertabrakan tidak pernah mengklaim baris yang sama.
    """
    moment = (now or utc_now()).astimezone(timezone.utc)
    expire_stale(moment)
    now_iso = db_iso(moment)
    rows = db.rows(
        "SELECT * FROM auto_continue_tasks WHERE status = 'pending' ORDER BY resume_at ASC LIMIT ?",
        (max(1, int(limit)) * 3,),
    )
    claimed: list[dict[str, Any]] = []
    for row in rows:
        if len(claimed) >= limit:
            break
        resume_dt = parse_iso(row.get("resume_at"))
        if resume_dt is None or resume_dt > moment:
            continue
        cur = db.execute(
            "UPDATE auto_continue_tasks SET status = 'running', started_at = ? "
            "WHERE id = ? AND status = 'pending'",
            (now_iso, row["id"]),
        )
        if cur.rowcount == 1:
            fresh = get_task(row["id"])
            if fresh is not None:
                claimed.append(fresh)
    return claimed


def _finish(task_id: str, status: str, *, run_id: Optional[str] = None, error_code: Optional[str] = None, now: Optional[datetime] = None) -> bool:
    if status not in VALID_STATUSES:
        raise ValueError(f"invalid status: {status}")
    moment = (now or utc_now()).astimezone(timezone.utc)
    cur = db.execute(
        "UPDATE auto_continue_tasks SET status = ?, finished_at = ?, run_id = COALESCE(?, run_id), error_code = COALESCE(?, error_code) "
        "WHERE id = ? AND status IN ('pending', 'running')",
        (status, db_iso(moment), run_id, sanitize_error_code(error_code), task_id),
    )
    return cur.rowcount == 1


def mark_completed(task_id: str, *, run_id: Optional[str] = None, now: Optional[datetime] = None) -> bool:
    return _finish(task_id, "completed", run_id=run_id, now=now)


def mark_failed(task_id: str, *, error_code: str, run_id: Optional[str] = None, now: Optional[datetime] = None) -> bool:
    return _finish(task_id, "failed", run_id=run_id, error_code=error_code, now=now)


def mark_superseded(task_id: str, *, error_code: str = "conversation_changed", now: Optional[datetime] = None) -> bool:
    return _finish(task_id, "superseded", error_code=error_code, now=now)


def release_to_pending(task_id: str) -> bool:
    """Kembalikan baris ``running`` yang belum dijalankan ke ``pending`` (mis. saat giliran lain sedang aktif atau budget/pause aktif)."""
    cur = db.execute(
        "UPDATE auto_continue_tasks SET status = 'pending', started_at = NULL WHERE id = ? AND status = 'running' AND run_id IS NULL",
        (task_id,),
    )
    return cur.rowcount == 1


def attach_run_id(task_id: str, run_id: str) -> bool:
    cur = db.execute(
        "UPDATE auto_continue_tasks SET run_id = ? WHERE id = ? AND status = 'running'",
        (run_id, task_id),
    )
    return cur.rowcount == 1


def mark_orphaned_running_failed(
    *,
    error_code: str = "interrupted_restart",
    now: Optional[datetime] = None,
) -> int:
    """Saat backend mulai: tandai baris ``running`` yatim dari proses lama sebagai ``failed`` agar UNIQUE index tidak terkunci."""
    moment = (now or utc_now()).astimezone(timezone.utc)
    code = sanitize_error_code(error_code)
    cur = db.execute(
        "UPDATE auto_continue_tasks SET status = 'failed', finished_at = ?, error_code = COALESCE(?, error_code) "
        "WHERE status = 'running'",
        (db_iso(moment), code),
    )
    return int(cur.rowcount or 0)
