"""Riwayat delegasi ke agent coding eksternal (tabel ``agent_runs``, 15.12-c). Isi prompt penuh tidak disimpan; hanya hash dan ringkasan yang disamarkan."""

from __future__ import annotations

import hashlib
import os
import subprocess
import threading
import uuid
from typing import Any, Optional

from secret_redaction import redact_secrets
from store import db

FINISHED = ("completed", "failed", "cancelled", "interrupted")
TITLE_CHARS = 120
SUMMARY_CHARS = 4000
ORPHAN_KIND = "orphan"  # ``error_kind`` catatan yang dibuat ulang untuk salinan yatim
ORPHAN_TITLE = "Leftover copy from an older task (its record expired)"
_adopt_lock = threading.Lock()


def prompt_hash(prompt: str) -> str:
    return hashlib.sha256(prompt.encode("utf-8", errors="replace")).hexdigest()


def _title(prompt: str) -> str:
    return redact_secrets(" ".join(prompt.split()))[:TITLE_CHARS]


def create(agent: str, repo: str, worktree: dict[str, Any], prompt: str, *, conversation_id: Optional[str] = None, process_id: Optional[str] = None, guard: Optional[str] = None) -> dict[str, Any]:
    run_id = str(uuid.uuid4())
    db.execute(
        "INSERT INTO agent_runs (id, agent, conversation_id, repo, worktree_id, worktree_path, branch, base_commit, prompt_hash, title, process_id, guard, created_at) "
        "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        (run_id, agent, conversation_id, repo, worktree["id"], worktree["path"], worktree["branch"], worktree["base_commit"], prompt_hash(prompt), _title(prompt), process_id, guard, db.now_iso()),
    )
    return get(run_id)  # type: ignore[return-value]


def get(run_id: str) -> Optional[dict[str, Any]]:
    return db.row("SELECT * FROM agent_runs WHERE id = ?", (run_id,))


def list_recent(limit: int = 50) -> list[dict[str, Any]]:
    return db.rows("SELECT * FROM agent_runs ORDER BY created_at DESC LIMIT ?", (max(1, min(int(limit), 200)),))


def active() -> list[dict[str, Any]]:
    return db.rows("SELECT * FROM agent_runs WHERE status = 'running' ORDER BY created_at")


def adopt_orphans(repo: str) -> set[str]:
    """Buat ulang catatan untuk salinan yatim ``repo`` supaya muncul di daftar run dan bisa dihapus pemiliknya. Tidak menghapus apa pun.

    Mengembalikan id semua salinan berjenis itu (tidak dihitung pada batas salinan)."""
    import worktrees

    with _adopt_lock:
        known = {row["worktree_id"] for row in db.rows("SELECT worktree_id FROM agent_runs")}
        for item in worktrees.orphans(repo, known):
            now = db.now_iso()
            db.execute(
                "INSERT INTO agent_runs (id, agent, repo, worktree_id, worktree_path, branch, base_commit, prompt_hash, title, status, error_kind, created_at, finished_at, seen_at) "
                "VALUES (?, 'claude', ?, ?, ?, ?, ?, '', ?, 'interrupted', ?, ?, ?, ?)",
                (str(uuid.uuid4()), repo, item["id"], item["path"], item["branch"], item["base_commit"], ORPHAN_TITLE, ORPHAN_KIND, now, now, now),
            )
        return {row["worktree_id"] for row in db.rows("SELECT worktree_id FROM agent_runs WHERE error_kind = ?", (ORPHAN_KIND,))}


def adopt_all_orphans() -> int:
    """``adopt_orphans`` untuk setiap repo yang dikenal (folder ``readwrite`` dan repo catatan run)."""
    import worktrees
    from store import audit

    repos = {row["path"] for row in audit.list_folders() if row["access"] == "readwrite"} | {row["repo"] for row in db.rows("SELECT DISTINCT repo FROM agent_runs")}
    before = db.scalar("SELECT count(*) FROM agent_runs")
    for repo in {os.path.normcase(os.path.abspath(r)): r for r in repos}.values():
        if not os.path.isdir(os.path.join(repo, worktrees.WORKTREES_DIR)):
            continue
        try:
            adopt_orphans(repo)
        except (OSError, subprocess.SubprocessError, worktrees.WorktreeError):
            continue  # repo yang tidak bisa diperiksa dibiarkan
    return db.scalar("SELECT count(*) FROM agent_runs") - before


def set_process(run_id: str, process_id: str) -> None:
    db.execute("UPDATE agent_runs SET process_id = ? WHERE id = ? AND status = 'running'", (process_id, run_id))


def finish(run_id: str, status: str, *, summary: str = "", error: Optional[str] = None, error_kind: Optional[str] = None, exit_code: Optional[int] = None, cost_usd: Optional[float] = None) -> bool:
    """Akhiri satu run yang masih ``running``. ``False`` bila sudah selesai atau tidak ada (selesai hanya sekali, aman dipanggil ulang)."""
    if status not in FINISHED:
        raise ValueError(f"unknown final status: {status}")
    cursor = db.execute(
        "UPDATE agent_runs SET status = ?, summary = ?, error = ?, error_kind = ?, exit_code = ?, cost_usd = ?, finished_at = ? WHERE id = ? AND status = 'running'",
        (status, redact_secrets(summary)[:SUMMARY_CHARS], redact_secrets(error)[:300] if error else None, error_kind, exit_code, cost_usd, db.now_iso(), run_id),
    )
    return cursor.rowcount > 0


def mark_interrupted() -> int:
    """Saat backend mulai: run ``running`` dari proses lama tidak mungkin dilanjutkan (prosesnya sudah dibunuh ``process_manager.reap_orphans``).
    Worktree dibiarkan supaya hasil sebagian bisa ditinjau atau dibuang pemilik."""
    now = db.now_iso()
    return db.execute("UPDATE agent_runs SET status = 'interrupted', error = 'backend_restarted', finished_at = ? WHERE status = 'running'", (now,)).rowcount


def mark_merged(run_id: str, branch: str, commit: str) -> bool:
    """Catat penggabungan (sekali): hanya run selesai yang belum digabung."""
    cursor = db.execute(
        "UPDATE agent_runs SET merged_at = ?, merged_into = ?, merge_commit = ? WHERE id = ? AND status = 'completed' AND merged_at IS NULL",
        (db.now_iso(), branch[:200], commit[:40], run_id),
    )
    return cursor.rowcount > 0
