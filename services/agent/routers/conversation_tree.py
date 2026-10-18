"""Endpoint backend untuk navigasi dan fork pohon percakapan (Phase 292)."""

import asyncio

from auth import get_current_user
from conversations import (
    fork_conversation_from_message,
    get_active_path,
    get_or_create_conversation,
    get_owned_message,
    set_active_branch,
)
from fastapi import APIRouter, Depends, HTTPException
from schemas import ConversationTreeTargetRequest
from tree_mode import enabled as tree_mode_enabled

router = APIRouter()


def _require_tree() -> None:
    if not tree_mode_enabled():
        raise HTTPException(status_code=409, detail={"code": "tree_disabled", "message": "Pohon percakapan belum aktif atau migrasi database belum tersedia."})


@router.post("/api/conversations/{conversation_id}/active-branch")
async def activate_branch(
    conversation_id: str,
    body: ConversationTreeTargetRequest,
    current_user: dict = Depends(get_current_user),
) -> dict:
    _require_tree()
    await asyncio.to_thread(get_owned_message, conversation_id, body.message_id, current_user["user_id"])
    leaf = await asyncio.to_thread(set_active_branch, conversation_id, body.message_id)
    if not leaf:
        raise HTTPException(status_code=422, detail={"code": "invalid_branch_target", "message": "Pesan bukan target cabang yang valid."})
    path = await asyncio.to_thread(get_active_path, conversation_id)
    return {"conversation_id": conversation_id, "active_leaf_id": leaf, "messages": path}


@router.post("/api/conversations/{conversation_id}/fork")
async def fork_branch(
    conversation_id: str,
    body: ConversationTreeTargetRequest,
    current_user: dict = Depends(get_current_user),
) -> dict:
    _require_tree()
    conversation = await asyncio.to_thread(get_or_create_conversation, conversation_id, current_user["user_id"])
    await asyncio.to_thread(get_owned_message, conversation_id, body.message_id, current_user["user_id"])
    result = await asyncio.to_thread(fork_conversation_from_message, conversation, body.message_id, current_user["user_id"])
    return {
        "conversation_id": result["conversation"]["id"],
        "title": result["conversation"].get("title"),
        "messages": result["path"],
        "attachments_copied": result["attachments_copied"],
    }
