"""Rollback giliran (Fase 15.1-e): `GET /api/checkpoints`, `GET /api/checkpoints/{id}/diff`, `POST /api/checkpoints/restore`."""

import asyncio

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field

import rollback

router = APIRouter()


class RestoreBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    checkpoint_ids: list[int] = Field(min_length=1, max_length=500)


@router.get("/api/checkpoints")
async def list_checkpoints(conversation_id: str = Query(min_length=1, max_length=200), limit: int = Query(default=rollback.DEFAULT_TURNS, ge=1, le=100)) -> dict:
    return {"turns": await asyncio.to_thread(rollback.list_turns, conversation_id, limit)}


@router.get("/api/checkpoints/{checkpoint_id}/diff")
async def checkpoint_diff(checkpoint_id: int) -> dict:
    try:
        return await asyncio.to_thread(rollback.diff_for, checkpoint_id)
    except LookupError:
        raise HTTPException(status_code=404, detail={"code": "checkpoint_not_found", "message": "Checkpoint not found."}) from None


@router.post("/api/checkpoints/restore")
async def restore_checkpoints(body: RestoreBody) -> dict:
    try:
        return await asyncio.to_thread(rollback.restore, body.checkpoint_ids)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail={"code": "invalid_checkpoints", "message": str(exc)}) from None
