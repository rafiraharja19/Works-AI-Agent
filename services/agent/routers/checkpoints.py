"""Rollback giliran (Fase 15.1-e): `GET /api/checkpoints`, `GET /api/checkpoints/{id}/diff`, `GET /api/checkpoints/{id}/content`, `POST /api/checkpoints/restore`."""

import asyncio

from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import Response
from pydantic import BaseModel, ConfigDict, Field

import rollback

router = APIRouter()

_CONTENT_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "sandbox",
    "Cache-Control": "no-store",
}


class RestoreBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    checkpoint_ids: list[int] = Field(min_length=1, max_length=500)


@router.get("/api/checkpoints")
async def list_checkpoints(conversation_id: str = Query(min_length=1, max_length=200), limit: int = Query(default=rollback.DEFAULT_TURNS, ge=1, le=100)) -> dict:
    return {"turns": await asyncio.to_thread(rollback.list_turns, conversation_id, limit)}


@router.get("/api/checkpoints/{checkpoint_id}/content")
async def checkpoint_content(
    checkpoint_id: int,
    conversation_id: str = Query(min_length=1, max_length=200),
) -> Response:
    try:
        data, media_type = await asyncio.to_thread(rollback.read_content, checkpoint_id, conversation_id)
    except LookupError:
        raise HTTPException(status_code=404, detail={"code": "checkpoint_not_found", "message": "Checkpoint not found."}) from None
    except rollback.CheckpointContentError as exc:
        raise HTTPException(status_code=exc.status_code, detail={"code": exc.code, "message": exc.message}) from None
    return Response(content=data, media_type=media_type, headers=_CONTENT_HEADERS)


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
