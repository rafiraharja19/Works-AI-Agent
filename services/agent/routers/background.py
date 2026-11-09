"""Tugas latar (Fase 15.5-f): mulai (`/bg`), daftar, batalkan, dan tandai dibaca."""

import asyncio
from typing import Optional

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field

import background

router = APIRouter()

_PUBLIC = ("id", "kind", "title", "status", "conversation_id", "source_conversation_id", "error", "created_at", "finished_at", "seen_at")


class StartBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    instruction: str = Field(min_length=1, max_length=background.MAX_INSTRUCTION)
    conversation_id: Optional[str] = Field(default=None, max_length=100)


class AdoptBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    task_id: str = Field(min_length=1, max_length=100)
    conversation_id: str = Field(min_length=1, max_length=100)


def _public(row: dict) -> dict:
    return {key: row.get(key) for key in _PUBLIC}


def _raise(exc: background.BackgroundError) -> HTTPException:
    return HTTPException(status_code=exc.status, detail={"code": exc.code, "message": exc.message})


@router.get("/api/background")
async def list_background(limit: int = Query(default=30, ge=1, le=100)) -> dict:
    rows = await asyncio.to_thread(background.list_runs, limit)
    return {"runs": [_public(row) for row in rows], "max_active": background.MAX_ACTIVE}


@router.post("/api/background", status_code=202)
async def start_background(body: StartBody) -> dict:
    try:
        row = await background.start_bg(body.instruction, body.conversation_id)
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
