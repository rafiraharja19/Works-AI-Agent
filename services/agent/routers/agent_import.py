"""Impor dari agent lain (15.8-e): pindai folder OpenClaw/Hermes/Claude Code ke antrean, lalu pemilik menyetujui atau menolak. Hanya token sesi; tanpa tool agent dan tanpa akses jarak jauh."""

import asyncio
from typing import Literal, Optional

from fastapi import APIRouter, Query
from pydantic import BaseModel, ConfigDict, Field

import agent_import
import catalog_import
import skills_store
from api_errors import api_error

router = APIRouter()


class ScanBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    agent: Literal["openclaw", "hermes", "claude_code"]
    path: Optional[str] = Field(default=None, max_length=1024)


def _status(exc: agent_import.ImportError_) -> int:
    return {"not_found": 404, "already_decided": 409, "too_long": 409, "queue_full": 429, "memory_rejected": 409}.get(exc.code, 400)


@router.get("/api/agent-import")
async def list_items(status: Optional[Literal["queued", "approved", "rejected"]] = Query(default=None), limit: int = Query(default=200, ge=1, le=500)) -> dict:
    return {"items": await asyncio.to_thread(agent_import.list_items, status, limit)}


@router.post("/api/agent-import/scan", status_code=202)
async def scan(body: ScanBody) -> dict:
    try:
        return await asyncio.to_thread(agent_import.scan, body.agent, body.path)
    except agent_import.ImportError_ as exc:
        raise api_error(_status(exc), exc.code, str(exc)) from None
    except (catalog_import.CatalogError, skills_store.SkillError) as exc:
        raise api_error(429, "catalog_quota", str(exc)) from None


@router.post("/api/agent-import/{item_id}/approve")
async def approve(item_id: str) -> dict:
    try:
        return await asyncio.to_thread(agent_import.approve, item_id)
    except agent_import.ImportError_ as exc:
        raise api_error(_status(exc), exc.code, str(exc)) from None


@router.post("/api/agent-import/{item_id}/reject")
async def reject(item_id: str) -> dict:
    try:
        return await asyncio.to_thread(agent_import.reject, item_id)
    except agent_import.ImportError_ as exc:
        raise api_error(_status(exc), exc.code, str(exc)) from None


@router.delete("/api/agent-import/{item_id}")
async def remove(item_id: str) -> dict:
    if not await asyncio.to_thread(agent_import.remove, item_id):
        raise api_error(404, "not_found", "There is no such imported item.")
    return {"removed": True}
