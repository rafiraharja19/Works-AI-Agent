"""Endpoint pin Side Chat /btw: `GET|PUT|DELETE /api/conversations/{id}/side-chat` (Phase 303)."""

import asyncio

import side_chat
from conversations import get_owned_message
from fastapi import APIRouter, HTTPException
from api_errors import api_error
from pydantic import BaseModel
from store import db

router = APIRouter()

_NOT_FOUND = {"code": "conversation_or_message_not_found", "message": "Conversation or message not found."}


class SideChatPinRequest(BaseModel):
    anchor_message_id: str
    messages: list[dict]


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
