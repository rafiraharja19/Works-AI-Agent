"""Satu kamus status untuk semua pekerjaan agent (15.11-a): murni, tanpa I/O.

Setiap sumber (tugas chat, jadwal, subagent, tugas latar, workflow, tujuan, proses latar, pertanyaan/persetujuan yang menunggu) punya status sendiri di tabelnya;
modul ini memetakannya ke enam status yang sama dan satu bentuk baris, supaya UI, notifikasi, dan tray tidak perlu tahu perbedaannya:

``running`` · ``waiting`` (menunggu pengguna; ``reason`` approval|question|auth|resume) · ``paused`` · ``done`` · ``failed`` · ``cancelled``.

Status di tabel lama TIDAK diubah; ini hanya pemetaan di atasnya. Status yang tidak dikenal menjadi ``failed`` dengan ``reason`` ``unknown`` (bukan galat), supaya
status baru di masa depan tidak menjatuhkan feed. ``summary`` selalu satu baris, disamarkan dari rahasia, dan maksimal 160 karakter; teks perintah proses TIDAK
dipakai (bisa memuat rahasia).
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Optional

from agent_context import handoff
from secret_redaction import redact_secrets

STATUSES = ("running", "waiting", "paused", "done", "failed", "cancelled")
DISPLAY_ORDER = ("waiting", "running", "paused", "failed", "done", "cancelled")  # waiting paling atas
SUMMARY_CHARS = 160

# status sumber -> (status baku, alasan)
_TASK = {"running": ("running", None), "completed": ("done", None), "failed": ("failed", "error"), "cancelled": ("cancelled", None), "interrupted": ("failed", "interrupted"), "budget_exceeded": ("failed", "budget")}
_JOB_RUN = {**_TASK, "needs_approval": ("waiting", "approval"), "skipped": ("done", "skipped")}
_SUBAGENT = {"running": ("running", None), "waiting": ("running", "dependency"), "completed": ("done", None), "failed": ("failed", "error"), "cancelled": ("cancelled", None), "budget_exceeded": ("failed", "budget"), "needs_approval": ("waiting", "approval")}
_BACKGROUND = {"running": ("running", None), "completed": ("done", None), "failed": ("failed", "error"), "needs_approval": ("waiting", "approval"), "cancelled": ("cancelled", None)}
_WORKFLOW = {"running": ("running", None), "waiting": ("waiting", "approval"), "paused": ("paused", None), "completed": ("done", None), "failed": ("failed", "error"), "cancelled": ("cancelled", None)}
_GOAL = {"working": ("running", None), "judging": ("running", None), "continue": ("running", None), "waiting": ("waiting", "question"), "paused": ("paused", None), "done": ("done", None), "stopped": ("cancelled", "limit")}
_PROCESS = {"running": ("running", None), "stopped": ("cancelled", None)}
_AGENT_RUN = {"running": ("running", None), "completed": ("done", None), "failed": ("failed", "error"), "cancelled": ("cancelled", None), "interrupted": ("failed", "interrupted")}
_AGENT_ERROR_KIND = {"auth": "auth", "budget": "budget"}  # error_kind lain tetap ``error``


def summarize(text: Any) -> str:
    """Satu baris, disamarkan, maksimal ``SUMMARY_CHARS``."""
    if not text:
        return ""
    line = " ".join(str(text).split())
    return redact_secrets(line)[:SUMMARY_CHARS]


def _iso(value: Any) -> Optional[str]:
    if value is None:
        return None
    if isinstance(value, (int, float)):
        return datetime.fromtimestamp(float(value), tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f+00:00")
    return str(value)


def _entry(source: str, source_id: Any, status: str, reason: Optional[str], title: str, summary: str, row: dict[str, Any], *, updated: Any = None, created: Any = None, conversation_id: Any = None) -> dict[str, Any]:
    created_at = _iso(created if created is not None else row.get("created_at"))
    return {
        "source": source,
        "id": str(source_id),
        "status": status,
        "reason": reason,
        "title": summarize(title) or source,
        "summary": summary,
        "conversation_id": conversation_id if conversation_id is not None else row.get("conversation_id"),
        "created_at": created_at,
        "updated_at": _iso(updated) or created_at,
        "seen_at": row.get("seen_at"),
    }


def _map(table: dict[str, tuple[str, Optional[str]]], status: Any, error: Any = None) -> tuple[str, Optional[str]]:
    mapped, reason = table.get(str(status), ("failed", "unknown"))
    if reason in ("error", "interrupted") and error == "backend_restarted":
        return mapped, "restart"  # tidak dapat dilanjutkan karena backend dimulai ulang
    if mapped == "paused" and error == "backend_restarted":
        return mapped, "resume"
    if mapped == "paused" and error == "needs_approval":
        return "waiting", "approval"  # workflow berhenti di persetujuan (disimpan di kolom error)
    return mapped, reason


def from_task(row: dict[str, Any]) -> dict[str, Any]:
    status, reason = _map(_TASK, row.get("status"), row.get("error"))
    title = summarize(row.get("conversation_title")) or summarize(row.get("first_message")) or ("Resumed chat task" if row.get("kind") == "resume" else "Chat task")
    return _entry("task", row.get("id"), status, reason, title, summarize(row.get("error")) if status == "failed" and reason not in ("restart", "interrupted") else "", row, updated=row.get("updated_at"))


def from_job_run(row: dict[str, Any], job_name: Optional[str] = None) -> dict[str, Any]:
    status, reason = _map(_JOB_RUN, row.get("status"), row.get("error"))
    return _entry("job_run", row.get("id"), status, reason, f"Scheduled: {job_name}" if job_name else "Scheduled job", summarize(row.get("result_text") if status == "done" else row.get("error")), row, updated=row.get("finished_at") or row.get("started_at"))


def from_subagent_run(row: dict[str, Any]) -> dict[str, Any]:
    status, reason = _map(_SUBAGENT, row.get("status"), row.get("error"))
    title = row.get("profile_name") or "Subagent"
    return _entry("subagent_run", row.get("id"), status, reason, f"Subagent: {title}", summarize(handoff.goal_of(row.get("instruction") or "")), row, updated=row.get("finished_at"))


def from_background_run(row: dict[str, Any]) -> dict[str, Any]:
    status, reason = _map(_BACKGROUND, row.get("status"), row.get("error"))
    return _entry("background_run", row.get("id"), status, reason, f"Background: {row.get('title') or 'task'}", summarize(row.get("error")) if status == "failed" and reason != "restart" else "", row, updated=row.get("finished_at"))


def from_workflow_run(row: dict[str, Any]) -> dict[str, Any]:
    status, reason = _map(_WORKFLOW, row.get("status"), row.get("error"))
    summary = "" if status in ("waiting", "paused") and row.get("error") in ("needs_approval", "backend_restarted") else summarize(row.get("error"))
    return _entry("workflow_run", row.get("id"), status, reason, f"Workflow: {row.get('name') or 'run'}", summary, row, updated=row.get("updated_at") or row.get("finished_at"))


def from_agent_run(row: dict[str, Any]) -> dict[str, Any]:
    """Run agent coding eksternal (``agent_runs``). Alasan gagal mengikuti ``error_kind`` (token ditolak -> ``auth``, anggaran -> ``budget``); judul tidak memuat prompt penuh."""
    status, reason = _map(_AGENT_RUN, row.get("status"), row.get("error"))
    if status == "failed" and reason == "error":
        reason = _AGENT_ERROR_KIND.get(str(row.get("error_kind")), "error")
    summary = row.get("summary") if status == "done" else (row.get("error") if reason not in ("restart", "interrupted") else "")
    return _entry("agent_run", row.get("id"), status, reason, f"Agent: {row.get('agent') or 'agent'} · {row.get('title') or 'task'}", summarize(summary), row, updated=row.get("finished_at"))


def from_goal(row: dict[str, Any]) -> dict[str, Any]:
    status, reason = _map(_GOAL, row.get("phase"))
    return _entry("goal", row.get("conversation_id"), status, reason, f"Goal: {row.get('text') or ''}", summarize(row.get("reason")), row, updated=row.get("updated_at"), conversation_id=row.get("conversation_id"))


def pending_kind(first: dict[str, Any]) -> str:
    """``approval`` / ``plan`` / ``question`` dari ``kind`` kartu (14b.B2a); tanpa ``kind`` = ``question``."""
    kind = first.get("kind")
    if kind in ("approval", "plan", "question"):
        return kind
    return "question"


def waiting_kind(first: dict[str, Any]) -> str:
    """Ikon status (36.0g): hanya ``approval`` yang minta izin; rencana, pertanyaan, dan ``kind`` kosong = ``question``."""
    return "approval" if pending_kind(first) == "approval" else "question"


def pending_summary(kind: str, first: dict[str, Any]) -> str:
    """Satu baris Inggris untuk daftar Activity (14b.B2f); isi kode/teks kartu tidak ikut masuk."""
    tool, target = str(first.get("tool") or "").strip(), str(first.get("target") or "").strip()
    if kind == "approval" and tool:
        return summarize(f"Approve {tool}: {target}" if target else f"Approve {tool}")
    if kind == "plan":
        return summarize(first.get("summary") or "Review the plan")
    if kind == "approval":
        return summarize(first.get("summary") or first.get("question") or "Approve an action")
    return summarize(first.get("question"))


def from_pending(row: dict[str, Any], questions: Optional[list[dict[str, Any]]] = None, conversation_title: Optional[str] = None) -> dict[str, Any]:
    """Pertanyaan, rencana, atau kartu persetujuan yang menunggu di sebuah percakapan (``pending_tool_calls``). Jenisnya dari ``kind`` kartu."""
    first = (questions or [{}])[0] if questions else {}
    kind = pending_kind(first)
    entry = _entry("pending", row.get("id"), "waiting", "approval" if kind == "approval" else "question", conversation_title or "Conversation", pending_summary(kind, first), row, updated=row.get("updated_at") or row.get("created_at"))
    entry["kind"] = kind
    return entry


def from_process(info: dict[str, Any]) -> dict[str, Any]:
    """Proses latar (``process_manager``). Judul memakai ``label`` (nama program), TIDAK PERNAH teks perintah."""
    exit_code = info.get("exit_code")
    if info.get("status") == "exited":
        status, reason = ("done", None) if exit_code == 0 else ("failed", "exit_code")
    else:
        status, reason = _PROCESS.get(str(info.get("status")), ("failed", "unknown"))
    summary = f"exit code {exit_code}" if status == "failed" and exit_code is not None else ""
    return _entry("process", info.get("id"), status, reason, f"Process: {info.get('label') or 'background process'}", summary, info, updated=info.get("finished_at") or info.get("started_at"), created=info.get("started_at"), conversation_id=None)


def dedupe_key(source: str, source_id: Any, status: str, step: Any = None) -> str:
    """Kunci idempotensi notifikasi ``source:id:status[:step]``: peristiwa yang sama tidak menulis dua notifikasi (mis. setelah restart atau pemulihan)."""
    return f"{source}:{source_id}:{status}" + (f":{step}" if step is not None else "")


def sort_key(entry: dict[str, Any]) -> tuple[int, str]:
    """Urutan tampil: ``waiting`` > ``running`` > ``paused`` > ``failed`` > ``done`` > ``cancelled``, lalu yang terbaru dulu (kunci kedua dibalik oleh pemanggil)."""
    return DISPLAY_ORDER.index(entry["status"]) if entry["status"] in DISPLAY_ORDER else len(DISPLAY_ORDER), entry.get("updated_at") or ""


def order(entries: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Terurut menurut ``DISPLAY_ORDER`` dan, dalam satu status, yang paling baru diperbarui lebih dulu."""
    newest_first = sorted(entries, key=lambda item: item.get("updated_at") or "", reverse=True)
    return sorted(newest_first, key=lambda item: sort_key(item)[0])
