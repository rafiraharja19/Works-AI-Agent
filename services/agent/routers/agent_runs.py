"""Run agent coding eksternal (15.12-e): daftar dan diff untuk ditinjau pemilik. Penggabungan TIDAK ada di sini: hanya lewat kartu persetujuan tool ``coding_agent``."""

import asyncio

from fastapi import APIRouter, Query

import worktrees
from api_errors import api_error
from store import agent_runs

router = APIRouter()

PUBLIC_FIELDS = (
    "id", "agent", "status", "title", "summary", "repo", "worktree_id", "branch", "base_commit", "conversation_id", "error", "error_kind", "exit_code", "cost_usd",
    "created_at", "finished_at", "merged_at", "merged_into", "merge_commit",
)


def _public(row: dict) -> dict:
    return {key: row.get(key) for key in PUBLIC_FIELDS}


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
