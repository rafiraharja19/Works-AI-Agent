"""Endpoint pin Side Chat /btw: `GET|PUT|DELETE /api/conversations/{id}/side-chat` (Phase 303)."""

import asyncio

import side_chat
from auth import get_current_user
from conversations import get_owned_message
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from rag import supabase

router = APIRouter()

_NOT_FOUND = "Percakapan atau pesan tidak ditemukan."


class SideChatPinRequest(BaseModel):
    anchor_message_id: str
    messages: list[dict]


def _owned_conversation(conversation_id: str, user_id: str) -> None:
    rows = (
        supabase.table("conversations").select("id").eq("id", conversation_id).eq("user_id", user_id).limit(1).execute()
    )
    if not rows.data:
        raise HTTPException(status_code=404, detail=_NOT_FOUND)


@router.get("/api/conversations/{conversation_id}/side-chat")
async def read_side_chat(conversation_id: str, current_user: dict = Depends(get_current_user)) -> dict:
    user_id = current_user["user_id"]
    await asyncio.to_thread(_owned_conversation, conversation_id, user_id)
    pin = await asyncio.to_thread(side_chat.get_pin, supabase, user_id, conversation_id)
    return {"side_chat": pin}


@router.put("/api/conversations/{conversation_id}/side-chat")
async def pin_side_chat(
    conversation_id: str,
    body: SideChatPinRequest,
    current_user: dict = Depends(get_current_user),
) -> dict:
    user_id = current_user["user_id"]
    try:
        messages = side_chat.validate_pin_messages(body.messages)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from None
    # Anchor harus pesan asisten milik percakapan ini (juga memeriksa kepemilikan percakapan).
    anchor = await asyncio.to_thread(get_owned_message, conversation_id, body.anchor_message_id, user_id)
    if anchor.get("role") != "assistant":
        raise HTTPException(status_code=422, detail="anchor_message_id harus menunjuk jawaban asisten.")
    pin = await asyncio.to_thread(side_chat.put_pin, supabase, user_id, conversation_id, body.anchor_message_id, messages)
    return {"side_chat": pin}


@router.delete("/api/conversations/{conversation_id}/side-chat")
async def unpin_side_chat(conversation_id: str, current_user: dict = Depends(get_current_user)) -> dict:
    user_id = current_user["user_id"]
    await asyncio.to_thread(_owned_conversation, conversation_id, user_id)
    await asyncio.to_thread(side_chat.delete_pin, supabase, user_id, conversation_id)
    return {"deleted": True}
