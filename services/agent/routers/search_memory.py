"""Pencarian pesan dan pengelolaan memori agent (Fase 6)."""

import asyncio
from typing import Literal, Optional

from fastapi import APIRouter, HTTPException, Query
from api_errors import api_error
from pydantic import BaseModel, ConfigDict, Field

import agent_memory
import bot_lines
from store import search as message_search

router = APIRouter()


class MemoryCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    content: str = Field(min_length=1, max_length=agent_memory.MAX_CONTENT_CHARS)
    kind: Literal["fact", "episode", "procedure", "preference"] = "fact"
    importance: int = Field(default=3, ge=1, le=5)


class MemoryUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    content: Optional[str] = Field(default=None, min_length=1, max_length=agent_memory.MAX_CONTENT_CHARS)
    kind: Optional[Literal["fact", "episode", "procedure", "preference"]] = None
    importance: Optional[int] = Field(default=None, ge=1, le=5)
    state: Optional[Literal["active"]] = None  # pulihkan memori basi/arsip (15.4-c)


@router.get("/api/search")
async def search_messages(q: str = Query(min_length=1, max_length=200), limit: int = Query(default=20, ge=1, le=100), conversation_id: Optional[str] = Query(default=None)) -> dict:
    """Pencarian teks penuh pada pesan (pengganti RPC search_messages)."""
    results = await asyncio.to_thread(message_search.search_messages, q, limit, conversation_id)
    return {"results": results}


@router.get("/api/memories")
async def list_memories(limit: int = Query(default=100, ge=1, le=500), offset: int = Query(default=0, ge=0), kind: Optional[str] = Query(default=None)) -> dict:
    items = await asyncio.to_thread(agent_memory.list_memories, limit, offset, kind)
    return {"memories": items, "total": await asyncio.to_thread(agent_memory.count)}


@router.get("/api/memories/search")
async def search_memories(q: str = Query(min_length=1, max_length=300), k: int = Query(default=5, ge=1, le=20)) -> dict:
    return {"memories": await asyncio.to_thread(agent_memory.search, q, k, touch=False)}


@router.post("/api/memories", status_code=201)
async def create_memory(body: MemoryCreate) -> dict:
    try:
        return await asyncio.to_thread(agent_memory.add, body.content, body.kind, importance=body.importance, source="user")
    except agent_memory.MemoryError_ as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from None


@router.patch("/api/memories/{memory_id}")
async def update_memory(memory_id: str, body: MemoryUpdate) -> dict:
    try:
        updated = await asyncio.to_thread(agent_memory.update, memory_id, content=body.content, kind=body.kind, importance=body.importance, state=body.state)
    except agent_memory.MemoryError_ as exc:
        raise api_error(409 if "already" in str(exc) else 400, "memory_invalid", str(exc)) from None
    if updated is None:
        raise api_error(404, "memory_not_found", "Memory not found.")
    return updated


@router.delete("/api/memories/{memory_id}")
async def delete_memory(memory_id: str, undo: bool = False) -> dict:
    """Bawaan = lupakan beserta riwayatnya; ``undo`` hanya membatalkan versi ini (31e.9b)."""
    if memory_id.startswith("bot_line:"):  # baris MEMORY Bot yang diganti belajar: hanya Undo
        _, bot_id, version = (memory_id.split(":", 2) + ["", ""])[:3]
        removed = undo and await asyncio.to_thread(bot_lines.revert, bot_id, version, "Undid a learned change")
    else:
        removed = await asyncio.to_thread(agent_memory.delete, memory_id, undo=undo)
    if not removed:
        raise api_error(404, "memory_not_found", "Memory not found.")
    return {"removed": True}


@router.get("/api/memories/{memory_id}/history")
async def memory_history(memory_id: str) -> dict:
    """31e.9b: semua versi yang tersambung dengan ingatan ini, yang berlaku dulu."""
    items = await asyncio.to_thread(agent_memory.history, memory_id)
    if not items:
        raise api_error(404, "memory_not_found", "Memory not found.")
    return {"memories": items}


@router.post("/api/memories/{memory_id}/restore")
async def restore_memory(memory_id: str) -> dict:
    """Batalkan penggantian: versi lama ini berlaku lagi."""
    restored = await asyncio.to_thread(agent_memory.restore, memory_id)
    if restored is None:
        raise api_error(404, "memory_not_found", "Memory not found.")
    return restored
