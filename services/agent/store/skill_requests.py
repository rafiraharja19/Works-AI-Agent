"""Permintaan skill dari agent (Fase 9.5). Agent hanya MENULIS baris di sini; supervisor yang memproses (``supervisor/skill_worker.py``).

Modul ini sengaja tidak mengimpor ``supervisor``: ini satu-satunya jembatan data dari sisi agent ke supervisor.
"""

from __future__ import annotations

import json
import shutil
from pathlib import Path
from typing import Any, Optional

from store import db

MAX_PER_DAY = 10  # menjaga kuota penilai (20/24 jam) tidak habis oleh satu agent
ACTIVE_STATUSES = ("baru", "diproses", "menunggu_penilai", "menunggu_persetujuan")


def requests_dir() -> Path:
    return db.data_dir() / "skill-requests"


def _decode(row: Optional[dict[str, Any]]) -> Optional[dict[str, Any]]:
    if row is None:
        return None
    row = dict(row)
    row["report"] = json.loads(row["report"]) if isinstance(row.get("report"), str) else (row.get("report") or {})
    return row


def count_last_day() -> int:
    return int(db.scalar("SELECT COUNT(*) FROM skill_requests WHERE created_at >= ?", (db.now_iso(-86400),)))


def open_for(name: str) -> Optional[dict[str, Any]]:
    marks = ",".join("?" * len(ACTIVE_STATUSES))
    return _decode(db.row(f"SELECT * FROM skill_requests WHERE name = ? AND status IN ({marks}) ORDER BY id DESC LIMIT 1", (name, *ACTIVE_STATUSES)))


def count_for_task(task_id: str, item_kind: str) -> int:
    return int(db.scalar("SELECT COUNT(*) FROM skill_requests WHERE task_id = ? AND item_kind = ?", (task_id, item_kind)))


def create(name: str, kind: str, *, task_id: Optional[str] = None, reason: str = "", source_folder: Optional[Path] = None, item_kind: str = "skill") -> dict[str, Any]:
    """Catat permintaan. ``source_folder`` (create/update) disalin ke folder permintaan milik supervisor."""
    with db.transaction():
        cursor = db.execute("INSERT INTO skill_requests (name, kind, task_id, reason, item_kind) VALUES (?, ?, ?, ?, ?)", (name, kind, task_id, reason[:500], item_kind))
        request_id = int(cursor.lastrowid)
        if source_folder is not None:
            target = requests_dir() / str(request_id)
            shutil.rmtree(target, ignore_errors=True)  # sisa dari basis data lain (id dipakai ulang)
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copytree(source_folder, target / name, symlinks=True)  # tautan disalin sebagai tautan agar gerbang menolaknya (21.6-5, D1-36)
            db.execute("UPDATE skill_requests SET folder = ? WHERE id = ?", (str(target / name), request_id))
    return get(request_id)  # type: ignore[return-value]


def get(request_id: int) -> Optional[dict[str, Any]]:
    return _decode(db.row("SELECT * FROM skill_requests WHERE id = ?", (request_id,)))


def recent(limit: int = 10, task_id: Optional[str] = None) -> list[dict[str, Any]]:
    if task_id:
        rows = db.rows("SELECT * FROM skill_requests WHERE task_id = ? ORDER BY id DESC LIMIT ?", (task_id, limit))
    else:
        rows = db.rows("SELECT * FROM skill_requests ORDER BY id DESC LIMIT ?", (limit,))
    return [_decode(r) for r in rows]  # type: ignore[misc]


def waiting(item_kind: Optional[str] = None) -> list[dict[str, Any]]:
    """Semua permintaan ``menunggu_persetujuan`` (terbaru dulu), tanpa batas jumlah: kartu persetujuan tidak boleh tenggelam oleh permintaan baru (H-39)."""
    if item_kind:
        rows = db.rows("SELECT * FROM skill_requests WHERE status = 'menunggu_persetujuan' AND item_kind = ? ORDER BY id DESC", (item_kind,))
    else:
        rows = db.rows("SELECT * FROM skill_requests WHERE status = 'menunggu_persetujuan' ORDER BY id DESC")
    return [_decode(r) for r in rows]  # type: ignore[misc]


def next_pending() -> Optional[dict[str, Any]]:
    """Permintaan tertua yang siap diproses: 'baru', atau 'menunggu_penilai' yang sudah lewat jeda ulang (10 menit)."""
    return _decode(
        db.row(
            "SELECT * FROM skill_requests WHERE status = 'baru' OR (status = 'menunggu_penilai' AND updated_at <= ?) ORDER BY id LIMIT 1",
            (db.now_iso(-600),),
        )
    )


def requeue_interrupted() -> int:
    """Kembalikan permintaan yang tertinggal di ``diproses`` (supervisor mati di tengah pemeriksaan) ke ``baru``. Dipanggil saat worker mulai (21.6-4, D1-01)."""
    return db.execute("UPDATE skill_requests SET status = 'baru', updated_at = ? WHERE status = 'diproses'", (db.now_iso(),)).rowcount


def update(request_id: int, **fields: Any) -> dict[str, Any]:
    allowed = {"status", "report", "registry_version", "attempts"}
    sets, values = [], []
    for key, value in fields.items():
        if key not in allowed:
            raise ValueError(f"kolom tidak boleh diubah: {key}")
        sets.append(f"{key} = ?")
        values.append(json.dumps(value, ensure_ascii=False) if key == "report" else value)
    sets.append("updated_at = ?")
    values += [db.now_iso(), request_id]
    db.execute(f"UPDATE skill_requests SET {', '.join(sets)} WHERE id = ?", values)
    return get(request_id)  # type: ignore[return-value]
