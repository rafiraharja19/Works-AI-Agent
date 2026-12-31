"""Tugas latar (Fase 15.5-f): mulai (`/bg`), daftar, batalkan, dan tandai dibaca."""

import asyncio
from typing import Any, Optional

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field

import background
import tools_skills
import process_manager
from secret_redaction import redact_secrets, redact_values
from store import audit

router = APIRouter()

_PUBLIC = ("id", "kind", "title", "status", "conversation_id", "source_conversation_id", "error", "created_at", "finished_at", "seen_at")


class StartBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    instruction: str = Field(min_length=1, max_length=background.MAX_INSTRUCTION)
    conversation_id: Optional[str] = Field(default=None, max_length=100)
    skills: list[str] = Field(default_factory=list)  # 38.1b
    plugins: list[str] = Field(default_factory=list)  # 38.2o


class AdoptBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    task_id: str = Field(min_length=1, max_length=100)
    conversation_id: str = Field(min_length=1, max_length=100)


class StopProcessBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    conversation_id: str = Field(min_length=1, max_length=100)


def _public(row: dict) -> dict:
    return {key: row.get(key) for key in _PUBLIC}


def _process_public(info: process_manager.ProcInfo) -> dict[str, Any]:
    view = info.view()
    safe_command = redact_values(redact_secrets(str(view["command"])), info.secret_values)
    return {
        "id": view["id"],
        "command": safe_command,
        "label": info.label,
        "status": view["status"],
        "exit_code": view["exit_code"],
        "started_at": view["started_at"],
        "finished_at": view["finished_at"],
    }


def _list_shell_processes(conversation_id: str) -> list[dict[str, Any]]:
    found: list[dict[str, Any]] = []
    for view in process_manager.list_processes(conversation_id, scoped=True):
        info = process_manager.get(view["id"])
        if info is None or info.kind != "shell" or info.conversation_id != conversation_id:
            continue
        found.append(_process_public(info))
    return found


def _raise(exc: background.BackgroundError) -> HTTPException:
    return HTTPException(status_code=exc.status, detail={"code": exc.code, "message": exc.message})


@router.get("/api/background")
async def list_background(limit: int = Query(default=30, ge=1, le=100)) -> dict:
    rows = await asyncio.to_thread(background.list_runs, limit)
    return {"runs": [_public(row) for row in rows], "max_active": background.MAX_ACTIVE}


@router.post("/api/background", status_code=202)
async def start_background(body: StartBody) -> dict:
    if body.skills:  # ditolak sebelum tugas tercatat; sumber webhook/email ikut ditolak
        await asyncio.to_thread(tools_skills.check_chosen, body.skills, body.conversation_id)
    if body.plugins:
        await asyncio.to_thread(tools_skills.check_plugins, body.plugins, body.conversation_id)
    try:
        row = await background.start_bg(body.instruction, body.conversation_id, skills=body.skills, plugins=body.plugins)
    except background.BackgroundError as exc:
        raise _raise(exc) from None
    await asyncio.to_thread(background.audit_started, "bg", row)
    return _public(row)


@router.post("/api/background/adopt", status_code=202)
async def adopt_background(body: AdoptBody) -> dict:
    try:
        row = background.adopt(body.task_id, body.conversation_id)
    except background.BackgroundError as exc:
        raise _raise(exc) from None
    await asyncio.to_thread(background.audit_started, "bg", row)
    return _public(row)


@router.post("/api/background/{run_id}/cancel")
async def cancel_background(run_id: str) -> dict:
    try:
        return _public(await asyncio.to_thread(background.cancel, run_id))
    except background.BackgroundError as exc:
        raise _raise(exc) from None


@router.post("/api/background/{run_id}/seen")
async def seen_background(run_id: str) -> dict:
    try:
        return _public(await asyncio.to_thread(background.mark_seen, run_id))
    except background.BackgroundError as exc:
        raise _raise(exc) from None


@router.get("/api/background/processes")
async def list_background_processes(conversation_id: str = Query(min_length=1, max_length=100)) -> dict:
    rows = await asyncio.to_thread(_list_shell_processes, conversation_id)
    return {"processes": rows}


@router.post("/api/background/processes/{process_id}/stop")
async def stop_background_process(process_id: str, body: StopProcessBody) -> dict:
    info = process_manager.get(process_id)
    if info is None or info.kind != "shell" or info.conversation_id != body.conversation_id:
        raise HTTPException(status_code=404, detail={"code": "not_found", "message": "Background process not found."})
    await asyncio.to_thread(process_manager.stop, info)
    await asyncio.to_thread(
        audit.record_quietly,
        "process_manage",
        "read",
        "executed",
        summary=f"stop {info.id}",
        detail={"process_id": info.id},
        conversation_id=body.conversation_id,
        actor="user",
    )
    return _process_public(info)
