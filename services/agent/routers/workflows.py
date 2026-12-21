"""Workflow yang bisa dilanjutkan (Fase 15.5-g): definisi, jalankan, setujui/tolak, lanjutkan, batalkan."""

import asyncio
from typing import Any, Optional

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field

import workflows
from store import audit

router = APIRouter()


class WorkflowBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=workflows.MAX_NAME)
    steps: list[dict[str, Any]] = Field(min_length=1, max_length=workflows.MAX_STEPS)
    team_id: Optional[str] = None
    bot_id: Optional[str] = None


class WorkflowPatch(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: Optional[str] = Field(default=None, min_length=1, max_length=workflows.MAX_NAME)
    steps: Optional[list[dict[str, Any]]] = Field(default=None, min_length=1, max_length=workflows.MAX_STEPS)
    team_id: Optional[str] = None
    bot_id: Optional[str] = None


class RunBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    input: str = Field(default="", max_length=workflows.MAX_INPUT)


def _audit(summary: str, **detail: Any) -> None:
    audit.record("workflow", "admin", "approved", summary=summary, detail=detail or None, actor="user")


def _raise(exc: workflows.WorkflowError) -> HTTPException:
    return HTTPException(status_code=exc.status, detail={"code": exc.code, "message": exc.message})


async def _call(func, *args, **kwargs):
    try:
        return await asyncio.to_thread(lambda: func(*args, **kwargs))
    except workflows.WorkflowError as exc:
        raise _raise(exc) from None


def _run_public(run: dict[str, Any]) -> dict[str, Any]:
    return {key: run[key] for key in ("id", "workflow_id", "name", "status", "current_step", "conversation_id", "error", "created_at", "updated_at", "finished_at")} | {
        "team_id": run.get("team_id") or "umum",
        "bot_id": run.get("bot_id"),
        "steps": run["steps"],
        "results": run["results"],
    }


@router.get("/api/workflows")
async def list_workflows(
    team_id: Optional[str] = Query(default=None),
    bot_id: Optional[str] = Query(default=None),
) -> dict:
    return {"workflows": await asyncio.to_thread(lambda: workflows.list_workflows(team_id=team_id, bot_id=bot_id)), "max_steps": workflows.MAX_STEPS}


@router.post("/api/workflows", status_code=201)
async def create_workflow(body: WorkflowBody) -> dict:
    try:
        workflow = await asyncio.to_thread(workflows.create_workflow, body.name, body.steps, team_id=body.team_id, bot_id=body.bot_id)
    except workflows.WorkflowError as exc:
        raise _raise(exc) from None
    await asyncio.to_thread(_audit, "buat workflow", workflow=workflow["id"], steps=len(workflow["steps"]), team_id=workflow["team_id"], bot_id=workflow["bot_id"])
    return workflow


# Rute tetap `runs` didaftarkan sebelum rute ber-parameter.
@router.get("/api/workflows/runs")
async def list_runs(
    limit: int = Query(default=30, ge=1, le=100),
    team_id: Optional[str] = Query(default=None),
    bot_id: Optional[str] = Query(default=None),
) -> dict:
    return {"runs": [_run_public(run) for run in await asyncio.to_thread(lambda: workflows.list_runs(limit, team_id=team_id, bot_id=bot_id))]}


@router.get("/api/workflows/runs/{run_id}")
async def get_run(run_id: str) -> dict:
    run = await asyncio.to_thread(workflows.get_run, run_id)
    if run is None:
        raise HTTPException(status_code=404, detail={"code": "run_not_found", "message": "Workflow run not found."})
    return _run_public(run)


async def _control(action, run_id: str, summary: str, *, on_loop: bool = False) -> dict:
    """``on_loop``: aksi yang bisa memulai driver (approve, resume) harus berjalan di event loop karena ``ensure_driver`` membuat task di sana; operasinya hanya SQLite singkat."""
    if on_loop:
        try:
            run = action(run_id)
        except workflows.WorkflowError as exc:
            raise _raise(exc) from None
    else:
        run = await _call(action, run_id)
    await asyncio.to_thread(_audit, summary, run=run_id, status=run["status"])
    return _run_public(run)


@router.post("/api/workflows/runs/{run_id}/approve")
async def approve_run(run_id: str) -> dict:
    return await _control(workflows.approve, run_id, "setujui langkah workflow", on_loop=True)


@router.post("/api/workflows/runs/{run_id}/reject")
async def reject_run(run_id: str) -> dict:
    return await _control(workflows.reject, run_id, "tolak langkah workflow")


@router.post("/api/workflows/runs/{run_id}/resume")
async def resume_run(run_id: str) -> dict:
    return await _control(workflows.resume, run_id, "lanjutkan workflow", on_loop=True)


@router.post("/api/workflows/runs/{run_id}/cancel")
async def cancel_run(run_id: str) -> dict:
    return await _control(workflows.cancel, run_id, "batalkan workflow")


@router.put("/api/workflows/{workflow_id}")
async def update_workflow(workflow_id: str, body: WorkflowPatch) -> dict:
    changes = body.model_dump(exclude_unset=True)
    kwargs: dict[str, Any] = {}
    if "team_id" in changes:
        kwargs["team_id"] = changes["team_id"]
    if "bot_id" in changes:
        kwargs["bot_id"] = changes["bot_id"]
    workflow = await _call(workflows.update_workflow, workflow_id, changes.get("name"), changes.get("steps"), **kwargs)
    await asyncio.to_thread(_audit, "ubah workflow", workflow=workflow_id, fields=sorted(changes))
    return workflow


@router.delete("/api/workflows/{workflow_id}")
async def delete_workflow(workflow_id: str) -> dict:
    if not await asyncio.to_thread(workflows.delete_workflow, workflow_id):
        raise HTTPException(status_code=404, detail={"code": "workflow_not_found", "message": "Workflow not found."})
    await asyncio.to_thread(_audit, "hapus workflow", workflow=workflow_id)
    return {"removed": True}


@router.post("/api/workflows/{workflow_id}/run", status_code=202)
async def run_workflow(workflow_id: str, body: RunBody) -> dict:
    try:
        run = workflows.start(workflow_id, body.input)  # sinkron di loop: membuat task driver
    except workflows.WorkflowError as exc:
        raise _raise(exc) from None
    await asyncio.to_thread(_audit, "jalankan workflow", workflow=workflow_id, run=run["id"])
    return _run_public(run)
