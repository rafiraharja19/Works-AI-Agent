"""Endpoint side chat bertab: `GET|POST /api/conversations/{id}/side-chats`, `PATCH|DELETE …/side-chats/{sid}` (14b.B3b, dipakai UI sejak 14b.10c)."""

import asyncio
from typing import Optional

import run_manager
import side_actions
import side_chat
import side_proposals
from conversations import get_owned_message
from fastapi import APIRouter, HTTPException
from api_errors import api_error
from pydantic import BaseModel, ConfigDict, Field
from schemas import ActionDecision
from store import db

router = APIRouter()

_NOT_FOUND = {"code": "conversation_or_message_not_found", "message": "Conversation or message not found."}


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
        if run_manager.manager.active_for_side_chat(side_chat_id) or await asyncio.to_thread(side_chat.has_pending_tool_call, side_chat_id):
            raise api_error(409, "side_chat_busy", "Side chat is currently running or awaiting approval.")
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
    run_manager.manager.stop_side_chat(side_chat_id)
    if not await asyncio.to_thread(side_chat.delete_tab, conversation_id, side_chat_id):
        raise api_error(404, "side_chat_not_found", "Side chat not found.")
    return {"deleted": True}


# --- Fase 34.2: send_to_main, antrean, keputusan ActionArtifact side chat. Sengaja TIDAK ada di remote_access.ALLOWED (D-11). ---

class ProposalCreate(BaseModel):
    """Tombol manual "Send to main chat" (D-10): usulan `proposed` dari isi yang dipilih pemilik. Daftar berkas tidak diterima dari klien."""
    model_config = ConfigDict(extra="forbid")

    title: str = Field(max_length=side_chat.MAX_TITLE_CHARS)
    content: str = Field(max_length=side_chat.MAX_TURN_CHARS)


class ProposalSend(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: Optional[str] = Field(default=None, max_length=side_chat.MAX_TITLE_CHARS)
    content: Optional[str] = Field(default=None, max_length=side_chat.MAX_TURN_CHARS)
    files: Optional[list[str]] = Field(default=None, max_length=side_proposals.MAX_FILES)


class SideActionResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    message_id: str
    decisions: list[ActionDecision] = Field(min_length=1)


@router.get("/api/conversations/{conversation_id}/side-chats/{side_chat_id}/proposals")
async def list_proposals(conversation_id: str, side_chat_id: str) -> dict:
    await asyncio.to_thread(_owned_conversation, conversation_id)
    return {"proposals": await asyncio.to_thread(side_proposals.list_for_tab, conversation_id, side_chat_id)}


@router.post("/api/conversations/{conversation_id}/side-chats/{side_chat_id}/proposals", status_code=201)
async def create_proposal(conversation_id: str, side_chat_id: str, body: ProposalCreate) -> dict:
    await asyncio.to_thread(_owned_conversation, conversation_id)
    proposal = await asyncio.to_thread(side_proposals.create_proposal, conversation_id, side_chat_id, body.title, body.content, origin="manual")
    return {"proposal": proposal}


@router.post("/api/conversations/{conversation_id}/side-chats/{side_chat_id}/proposals/{proposal_id}/send")
async def send_proposal(conversation_id: str, side_chat_id: str, proposal_id: str, body: ProposalSend) -> dict:
    await asyncio.to_thread(_owned_conversation, conversation_id)
    return await asyncio.to_thread(
        lambda: side_proposals.decide_send(conversation_id, side_chat_id, proposal_id, title=body.title, content=body.content, files=body.files)
    )


@router.post("/api/conversations/{conversation_id}/side-chats/{side_chat_id}/proposals/{proposal_id}/decline")
async def decline_proposal(conversation_id: str, side_chat_id: str, proposal_id: str) -> dict:
    await asyncio.to_thread(_owned_conversation, conversation_id)
    return await asyncio.to_thread(side_proposals.decline, conversation_id, side_chat_id, proposal_id)


@router.get("/api/conversations/{conversation_id}/side-queue")
async def list_side_queue(conversation_id: str) -> dict:
    await asyncio.to_thread(_owned_conversation, conversation_id)
    return {"queue": await asyncio.to_thread(side_proposals.list_queue, conversation_id)}


@router.patch("/api/conversations/{conversation_id}/side-queue/{proposal_id}")
async def edit_side_queue(conversation_id: str, proposal_id: str, body: ProposalSend) -> dict:
    await asyncio.to_thread(_owned_conversation, conversation_id)
    return {"proposal": await asyncio.to_thread(
        lambda: side_proposals.edit_queued(conversation_id, proposal_id, title=body.title, content=body.content, files=body.files)
    )}


@router.delete("/api/conversations/{conversation_id}/side-queue/{proposal_id}")
async def remove_side_queue(conversation_id: str, proposal_id: str) -> dict:
    await asyncio.to_thread(_owned_conversation, conversation_id)
    return await asyncio.to_thread(side_proposals.remove_queued, conversation_id, proposal_id)


@router.post("/api/conversations/{conversation_id}/side-chats/{side_chat_id}/action-response")
async def side_action_response(conversation_id: str, side_chat_id: str, body: SideActionResponse) -> dict:
    await asyncio.to_thread(_owned_conversation, conversation_id)
    return await asyncio.to_thread(side_actions.apply_decisions, conversation_id, side_chat_id, body.message_id, body.decisions)
