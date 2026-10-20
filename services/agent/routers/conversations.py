"""REST percakapan dan pesan untuk UI (Fase 8-API-1): daftar, buat, ubah, arsip, hapus, pesan, jalur aktif."""

import asyncio
from typing import Optional

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field

from store import chat_data

router = APIRouter()

_NOT_FOUND = "Percakapan tidak ditemukan."


class ConversationPatch(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: Optional[str] = Field(default=None, max_length=1000)
    pinned: Optional[bool] = None
    unread: Optional[bool] = None


class ArchiveRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    archived: bool
    expected_updated_at: Optional[str] = Field(default=None, max_length=64)
    expected_archived: Optional[bool] = None


class ArchiveAllRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    archived: bool


def _found(row: Optional[dict]) -> dict:
    if row is None:
        raise HTTPException(status_code=404, detail=_NOT_FOUND)
    return row


# Rute statis dideklarasikan sebelum rute `{conversation_id}`.


@router.get("/api/conversations")
async def list_conversations(
    archived: bool = False,
    q: str = Query(default="", max_length=200),
    limit: int = Query(default=30, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
) -> dict:
    return await asyncio.to_thread(lambda: chat_data.list_conversations(archived=archived, query=q, limit=limit, offset=offset))


@router.get("/api/conversations/latest")
async def latest_conversation() -> dict:
    return {"conversation": await asyncio.to_thread(chat_data.latest_conversation)}


@router.get("/api/conversations/titles")
async def search_titles(q: str = Query(min_length=1, max_length=200), limit: int = Query(default=20, ge=1, le=100)) -> dict:
    return {"results": await asyncio.to_thread(chat_data.search_titles, q, limit)}


@router.post("/api/conversations/archive-all")
async def archive_all(body: ArchiveAllRequest) -> dict:
    return {"updated": await asyncio.to_thread(chat_data.set_all_archived, body.archived)}


@router.delete("/api/conversations")
async def delete_all(confirm: str = Query(default="")) -> dict:
    if confirm != "all":
        raise HTTPException(status_code=400, detail={"code": "confirm_required", "message": "Tambahkan ?confirm=all untuk menghapus semua percakapan."})
    return {"deleted": await asyncio.to_thread(chat_data.delete_all_conversations)}


@router.post("/api/conversations", status_code=201)
async def create_conversation() -> dict:
    return {"conversation": await asyncio.to_thread(chat_data.create_conversation)}


@router.get("/api/conversations/{conversation_id}")
async def read_conversation(conversation_id: str) -> dict:
    return {"conversation": _found(await asyncio.to_thread(chat_data.get_conversation, conversation_id))}


@router.patch("/api/conversations/{conversation_id}")
async def patch_conversation(conversation_id: str, body: ConversationPatch) -> dict:
    changes = body.model_dump(exclude_unset=True)
    return {"conversation": _found(await asyncio.to_thread(chat_data.update_conversation, conversation_id, changes))}


@router.post("/api/conversations/{conversation_id}/archive")
async def archive_conversation(conversation_id: str, body: ArchiveRequest) -> dict:
    def work() -> dict:
        try:
            return _found(chat_data.set_archived(conversation_id, body.archived, expected_updated_at=body.expected_updated_at, expected_archived=body.expected_archived))
        except chat_data.ConflictError as exc:
            raise HTTPException(status_code=409, detail={"code": "archive_conflict", "message": str(exc)}) from None

    return {"conversation": await asyncio.to_thread(work)}


@router.delete("/api/conversations/{conversation_id}")
async def delete_conversation(conversation_id: str) -> dict:
    if not await asyncio.to_thread(chat_data.delete_conversation, conversation_id):
        raise HTTPException(status_code=404, detail=_NOT_FOUND)
    return {"deleted": True}


@router.get("/api/conversations/{conversation_id}/messages")
async def list_messages(conversation_id: str) -> dict:
    _found(await asyncio.to_thread(chat_data.get_conversation, conversation_id))
    return {"messages": await asyncio.to_thread(chat_data.list_messages, conversation_id)}


@router.get("/api/conversations/{conversation_id}/active-path")
async def active_path(conversation_id: str) -> dict:
    conversation = _found(await asyncio.to_thread(chat_data.get_conversation, conversation_id))
    return {"active_leaf_id": conversation.get("active_leaf_id"), "messages": await asyncio.to_thread(chat_data.active_path, conversation_id)}


@router.delete("/api/conversations/{conversation_id}/messages")
async def delete_messages_from(conversation_id: str, from_created_at: str = Query(min_length=1, max_length=64)) -> dict:
    _found(await asyncio.to_thread(chat_data.get_conversation, conversation_id))
    return {"deleted": await asyncio.to_thread(chat_data.delete_messages_from, conversation_id, from_created_at)}
