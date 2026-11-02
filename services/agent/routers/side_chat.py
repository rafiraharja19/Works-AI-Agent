"""Endpoint pin Side Chat /btw: `GET|PUT|DELETE /api/conversations/{id}/side-chat` (Phase 303)."""

import asyncio
from typing import Optional

import side_chat
from conversations import get_owned_message
from fastapi import APIRouter, HTTPException
from api_errors import api_error
from pydantic import BaseModel, ConfigDict, Field
from store import db

router = APIRouter()

_NOT_FOUND = {"code": "conversation_or_message_not_found", "message": "Conversation or message not found."}


class SideChatPinRequest(BaseModel):
    anchor_message_id: str
    messages: list[dict]


class SideChatTabCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    anchor_message_id: str
    messages: list[dict] = Field(default_factory=list)
    title: Optional[str] = Field(default=None, max_length=side_chat.MAX_TITLE_CHARS)


class SideChatTabUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    anchor_message_id: Optional[str] = None
    messages: Optional[list[dict]] = None
    title: Optional[str] = Field(default=None, max_length=side_chat.MAX_TITLE_CHARS)
    position: Optional[int] = Field(default=None, ge=0, le=100)


def _owned_conversation(conversation_id: str) -> None:
    if db.row("SELECT id FROM conversations WHERE id = ?", (conversation_id,)) is None:
        raise HTTPException(status_code=404, detail=_NOT_FOUND)


@router.get("/api/conversations/{conversation_id}/side-chat")
async def read_side_chat(conversation_id: str) -> dict:
    await asyncio.to_thread(_owned_conversation, conversation_id)
    pin = await asyncio.to_thread(side_chat.get_pin, conversation_id)
    return {"side_chat": pin}


@router.put("/api/conversations/{conversation_id}/side-chat")
async def pin_side_chat(
    conversation_id: str,
    body: SideChatPinRequest,
) -> dict:
    try:
        messages = side_chat.validate_pin_messages(body.messages)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from None
    # Anchor harus pesan asisten milik percakapan ini (juga memeriksa kepemilikan percakapan).
    anchor = await asyncio.to_thread(get_owned_message, conversation_id, body.anchor_message_id)
    if anchor.get("role") != "assistant":
        raise api_error(422, "invalid_anchor", "anchor_message_id must point to an assistant answer.")
    pin = await asyncio.to_thread(side_chat.put_pin, conversation_id, body.anchor_message_id, messages)
    return {"side_chat": pin}


@router.delete("/api/conversations/{conversation_id}/side-chat")
async def unpin_side_chat(conversation_id: str) -> dict:
    await asyncio.to_thread(_owned_conversation, conversation_id)
    await asyncio.to_thread(side_chat.delete_pin, conversation_id)
    return {"deleted": True}


# --- side chat bertab (14b.B3b): banyak per percakapan; endpoint ``/side-chat`` di atas tetap bekerja pada tab pertama ----------------------


async def _checked_anchor(conversation_id: str, anchor_message_id: str) -> None:
    anchor = await asyncio.to_thread(get_owned_message, conversation_id, anchor_message_id)
    if anchor.get("role") != "assistant":
        raise api_error(422, "invalid_anchor", "anchor_message_id must point to an assistant answer.")


def _clean_messages(messages: list[dict]) -> list[dict]:
    try:
        return side_chat.validate_pin_messages(messages)
    except ValueError as exc:
        raise api_error(422, "invalid_side_chat", str(exc)) from None


@router.get("/api/conversations/{conversation_id}/side-chats")
async def list_side_chats(conversation_id: str) -> dict:
    await asyncio.to_thread(_owned_conversation, conversation_id)
    return {"side_chats": await asyncio.to_thread(side_chat.list_tabs, conversation_id)}


@router.post("/api/conversations/{conversation_id}/side-chats", status_code=201)
async def create_side_chat(conversation_id: str, body: SideChatTabCreate) -> dict:
    messages = _clean_messages(body.messages)
    await _checked_anchor(conversation_id, body.anchor_message_id)
    try:
        tab = await asyncio.to_thread(side_chat.create_tab, conversation_id, body.anchor_message_id, messages, body.title)
    except ValueError as exc:
        raise api_error(409, "too_many_side_chats", str(exc)) from None
    return {"side_chat": tab}


@router.patch("/api/conversations/{conversation_id}/side-chats/{side_chat_id}")
async def update_side_chat(conversation_id: str, side_chat_id: str, body: SideChatTabUpdate) -> dict:
    changes = body.model_dump(exclude_unset=True)
    if "messages" in changes:
        changes["messages"] = _clean_messages(changes["messages"] or [])
    if changes.get("anchor_message_id"):
        await _checked_anchor(conversation_id, changes["anchor_message_id"])
    await asyncio.to_thread(_owned_conversation, conversation_id)
    changes = {key: value for key, value in changes.items() if value is not None or key == "title"}
    tab = await asyncio.to_thread(side_chat.update_tab, conversation_id, side_chat_id, changes)
    if tab is None:
        raise api_error(404, "side_chat_not_found", "Side chat not found.")
    return {"side_chat": tab}


@router.delete("/api/conversations/{conversation_id}/side-chats/{side_chat_id}")
async def delete_side_chat(conversation_id: str, side_chat_id: str) -> dict:
    await asyncio.to_thread(_owned_conversation, conversation_id)
    if not await asyncio.to_thread(side_chat.delete_tab, conversation_id, side_chat_id):
        raise api_error(404, "side_chat_not_found", "Side chat not found.")
    return {"deleted": True}
