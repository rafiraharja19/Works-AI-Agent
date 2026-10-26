"""Run agent coding eksternal (15.12-e): daftar dan diff untuk ditinjau pemilik. Penggabungan TIDAK ada di sini: hanya lewat kartu persetujuan tool ``coding_agent``."""

import asyncio
import os

from fastapi import APIRouter, Query

import worktrees
from api_errors import api_error
from store import agent_runs, audit

router = APIRouter()

PUBLIC_FIELDS = (
    "id", "agent", "status", "title", "summary", "repo", "worktree_id", "branch", "base_commit", "conversation_id", "error", "error_kind", "exit_code", "cost_usd",
    "created_at", "finished_at", "merged_at", "merged_into", "merge_commit",
)


def _public(row: dict) -> dict:
    return {**{key: row.get(key) for key in PUBLIC_FIELDS}, "worktree_exists": os.path.isdir(row.get("worktree_path") or "")}


@router.get("/api/agent-runs")
async def list_agent_runs(limit: int = Query(default=50, ge=1, le=200)) -> dict:
    rows = await asyncio.to_thread(agent_runs.list_recent, limit)
    return {"runs": [_public(row) for row in rows]}


@router.get("/api/agent-runs/{run_id}/diff")
async def run_diff(run_id: str) -> dict:
    row = await asyncio.to_thread(agent_runs.get, run_id)
    if row is None:
        raise api_error(404, "run_not_found", "Agent run not found.")
    try:
        result = await asyncio.to_thread(worktrees.diff, row["repo"], row["worktree_id"], row["base_commit"])
        blocked = await asyncio.to_thread(worktrees.blocked_files, row["repo"], result["files"])
    except worktrees.WorktreeError as exc:
        raise api_error(409, "worktree_unavailable", str(exc)) from None
    return {
        "run": _public(row),
        **result,
        "blocked": blocked,
        "mergeable": row["status"] == "completed" and not row.get("merged_at") and bool(result["files"]) and not blocked,
    }


@router.delete("/api/agent-runs/{run_id}/worktree")
async def remove_run_worktree(run_id: str) -> dict:
    """Buang worktree dan cabang ``works/agent-*`` sebuah run yang tidak berjalan (hasil sebagian ikut hilang). Catatan run tetap ada."""
    row = await asyncio.to_thread(agent_runs.get, run_id)
    if row is None:
        raise api_error(404, "run_not_found", "Agent run not found.")
    if row["status"] == "running":
        raise api_error(409, "run_active", "Stop the run before removing its worktree.")
    try:
        removed = await asyncio.to_thread(worktrees.remove, row["repo"], row["worktree_id"])
    except worktrees.WorktreeError as exc:
        raise api_error(409, "worktree_unavailable", str(exc)) from None
    await asyncio.to_thread(audit.record, "coding_agent", "exec", "approved", summary=f"hapus worktree run {row['id'][:8]}", detail={"run_id": row["id"], "worktree": row["worktree_id"], "removed": removed}, actor="user")
    return {"removed": removed}


@router.post("/api/agent-runs/{run_id}/stop")
async def stop_run(run_id: str) -> dict:
    """Hentikan run yang berjalan (tindakan pemilik). Worktree dibiarkan agar hasil sebagian bisa ditinjau atau dibuang."""
    import tools_coding_agent

    result = await asyncio.to_thread(tools_coding_agent.stop_run, run_id)
    if result.get("error") == "run_not_found":
        raise api_error(404, "run_not_found", "Agent run not found.")
    if result.get("error") == "not_running":
        raise api_error(409, "not_running", result["message"])
    return {"run_id": result["run_id"], "status": result["status"]}
