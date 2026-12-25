"""Feed aktivitas terpadu (15.11-b): membaca semua sumber pekerjaan agent dan memetakannya lewat ``run_status``.

Tidak ada tabel baru untuk feed ini. "Belum dibaca" memakai kolom ``seen_at`` di tiap tabel run; ``waiting`` diturunkan dari ``pending_tool_calls``
(pertanyaan atau kartu persetujuan yang menunggu) dan status ``needs_approval``. Proses latar ada di memori (``process_manager``), jadi pemanggil
mengirimkannya lewat ``processes``; tidak punya ``seen_at`` dan tidak pernah dihitung belum dibaca.
"""

from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone
from typing import Any, Iterable, Optional

import run_status
from store import db

WINDOW_DAYS = 7  # = retensi terpendek (agent_tasks); baris yang masih berjalan atau menunggu selalu ikut
PER_SOURCE = 200
TERMINAL = ("done", "failed", "cancelled")
ACTIVE_RAW = ("running", "needs_approval", "waiting", "paused", "working", "judging", "continue")
SEEN_TABLES = {"task": "agent_tasks", "job_run": "job_runs", "subagent_run": "subagent_runs", "background_run": "background_runs", "workflow_run": "workflow_runs", "agent_run": "agent_runs"}
# Judul baris Chat: judul percakapan, atau pesan pengguna pertama. Side chat/incognito tidak pernah masuk ``agent_tasks``.
_TASK_COLUMNS = (
    "id, kind, conversation_id, status, error, created_at, updated_at, seen_at, "
    "(SELECT title FROM conversations c WHERE c.id = agent_tasks.conversation_id) AS conversation_title, "
    "(SELECT substr(content, 1, 400) FROM messages m WHERE m.conversation_id = agent_tasks.conversation_id AND m.role = 'user' AND trim(content) <> '' ORDER BY m.created_at, m.id LIMIT 1) AS first_message"
)


def _cutoff(now: Optional[datetime]) -> str:
    return ((now or datetime.now(timezone.utc)) - timedelta(days=WINDOW_DAYS)).strftime("%Y-%m-%dT%H:%M:%S.%f+00:00")


def _recent(sql_from: str, cutoff: str, columns: str = "*", date_column: str = "created_at", status_column: str = "status") -> list[dict[str, Any]]:
    marks = ",".join("?" for _ in ACTIVE_RAW)
    return db.rows(f"SELECT {columns} FROM {sql_from} WHERE {status_column} IN ({marks}) OR {date_column} >= ? ORDER BY {date_column} DESC LIMIT {PER_SOURCE}", (*ACTIVE_RAW, cutoff))


def _entries(cutoff: str, processes: Iterable[dict[str, Any]]) -> list[dict[str, Any]]:
    linked = {row["task_id"] for row in db.rows("SELECT task_id FROM job_runs WHERE task_id IS NOT NULL")}
    linked |= {row["task_id"] for row in db.rows("SELECT task_id FROM background_runs WHERE task_id IS NOT NULL")}
    entries: list[dict[str, Any]] = []
    for row in _recent("agent_tasks", cutoff, columns=_TASK_COLUMNS):
        if row["id"] not in linked:  # giliran milik jadwal/tugas latar sudah tampil lewat barisnya sendiri
            entries.append(run_status.from_task(row))
    names = {row["id"]: row["name"] for row in db.rows("SELECT id, name FROM scheduled_jobs")}
    for row in _recent("job_runs", cutoff, columns="id, job_id, status, conversation_id, error, substr(result_text, 1, 400) AS result_text, started_at, finished_at, created_at, seen_at"):
        entries.append(run_status.from_job_run(row, names.get(row["job_id"])))
    entries += [run_status.from_subagent_run(row) for row in _recent("subagent_runs", cutoff, columns="id, conversation_id, profile_name, substr(instruction, 1, 400) AS instruction, status, error, created_at, finished_at, seen_at")]
    entries += [run_status.from_background_run(row) for row in _recent("background_runs", cutoff, columns="id, title, conversation_id, status, error, created_at, finished_at, seen_at")]
    entries += [run_status.from_workflow_run(row) for row in _recent("workflow_runs", cutoff, columns="id, workflow_id, name, status, conversation_id, error, created_at, updated_at, finished_at, seen_at")]
    entries += [run_status.from_agent_run(row) for row in _recent("agent_runs", cutoff, columns="id, agent, conversation_id, title, status, summary, error, error_kind, created_at, finished_at, seen_at")]
    for row in _recent("conversation_goals", cutoff, columns="conversation_id, text, phase, reason, created_at, updated_at", date_column="updated_at", status_column="phase"):
        if row["phase"] not in ("waiting", "done"):  # waiting sudah tampil sebagai pertanyaan yang menunggu; done tidak perlu muncul
            entries.append(run_status.from_goal(row))
    covered = {item["conversation_id"] for item in entries if item["status"] == "waiting" and item["conversation_id"]}
    cards: dict[str, str] = {}  # conversation_id -> waiting_kind kartu utamanya
    for row in db.rows("SELECT p.id, p.conversation_id, p.questions, p.created_at, p.updated_at, c.title FROM pending_tool_calls p LEFT JOIN conversations c ON c.id = p.conversation_id WHERE p.status = 'pending' AND p.side_chat_id IS NULL ORDER BY p.created_at DESC LIMIT ?", (PER_SOURCE,)):
        try:
            questions = json.loads(row["questions"]) if isinstance(row["questions"], str) else (row["questions"] or [])
        except ValueError:
            questions = []
        cards[row["conversation_id"]] = run_status.waiting_kind((questions or [{}])[0] or {})
        if row["conversation_id"] in covered:  # kartu yang sama sudah diwakili baris run yang menunggu
            continue
        entries.append(run_status.from_pending(row, questions, row.get("title")))
    entries += [run_status.from_process(info) for info in processes]
    for entry in entries:
        if entry["status"] == "waiting":
            entry["waiting_kind"] = cards.get(entry["conversation_id"]) or ("approval" if entry["reason"] == "approval" else "question")
    return entries


def _decorate(entry: dict[str, Any]) -> dict[str, Any]:
    entry["unread"] = entry["status"] in TERMINAL and entry["source"] in SEEN_TABLES and not entry.get("seen_at")
    return entry


def collect(status: Optional[str] = None, limit: int = 50, now: Optional[datetime] = None, processes: Optional[Iterable[dict[str, Any]]] = None) -> dict[str, Any]:
    """Feed terurut (``waiting`` paling atas). ``status`` menyaring satu status baku; ``waiting_count`` dan ``unread_count`` dihitung dari seluruh feed, bukan dari halaman."""
    if status is not None and status not in run_status.STATUSES:
        raise ValueError(f"status must be one of: {', '.join(run_status.STATUSES)}")
    ordered = [_decorate(item) for item in run_status.order(_entries(_cutoff(now), list(processes or [])))]
    shown = [item for item in ordered if status is None or item["status"] == status]
    return {
        "items": shown[: max(1, min(int(limit), PER_SOURCE))],
        "total": len(shown),
        "waiting_count": sum(1 for item in ordered if item["status"] == "waiting"),
        "unread_count": sum(1 for item in ordered if item["unread"]),
    }


def mark_seen(refs: list[dict[str, str]]) -> int:
    """Tandai baris yang sudah selesai sebagai dibaca. Sumber tanpa ``seen_at`` (pending, goal, process) dan baris yang masih berjalan/menunggu diabaikan."""
    now = db.now_iso()
    changed = 0
    for ref in refs:
        table = SEEN_TABLES.get(str(ref.get("source")))
        if table is None:
            continue
        changed += db.execute(_MARK_SQL[table], (now, str(ref.get("id")))).rowcount
    return changed


_MARK_SQL = {
    "agent_tasks": "UPDATE agent_tasks SET seen_at = ? WHERE id = ? AND seen_at IS NULL AND status NOT IN ('running')",
    "job_runs": "UPDATE job_runs SET seen_at = ? WHERE id = ? AND seen_at IS NULL AND status NOT IN ('running', 'needs_approval')",
    "subagent_runs": "UPDATE subagent_runs SET seen_at = ? WHERE id = ? AND seen_at IS NULL AND status NOT IN ('running', 'waiting', 'needs_approval')",
    "background_runs": "UPDATE background_runs SET seen_at = ? WHERE id = ? AND seen_at IS NULL AND status NOT IN ('running', 'needs_approval')",
    "agent_runs": "UPDATE agent_runs SET seen_at = ? WHERE id = ? AND seen_at IS NULL AND status NOT IN ('running')",
    "workflow_runs": "UPDATE workflow_runs SET seen_at = ? WHERE id = ? AND seen_at IS NULL AND status NOT IN ('running', 'waiting', 'paused')",
}
