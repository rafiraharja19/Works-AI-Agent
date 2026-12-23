"""Mode pengerjaan Manual / Plan / Auto / Full access (Fase 18.1, 31d.1): per percakapan dan mode terakhir."""

import asyncio
from typing import Literal

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, ConfigDict

import work_mode
from channels import principal_for
from store import audit

router = APIRouter()

_NOT_FOUND = {"code": "conversation_not_found", "message": "Conversation not found."}


class ModeBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    mode: Literal["manual", "plan", "auto"]


class ConversationModeBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    mode: Literal["manual", "plan", "auto", "full_access"]


@router.get("/api/conversations/{conversation_id}/mode")
async def get_conversation_mode(conversation_id: str) -> dict:
    """Mode pengerjaan percakapan ini dan mode terakhir (dipakai percakapan baru)."""

    def work() -> dict:
        from store import db

        if db.row("SELECT 1 FROM conversations WHERE id = ?", (conversation_id,)) is None:
            raise HTTPException(status_code=404, detail=_NOT_FOUND)
        return {"mode": work_mode.get(conversation_id), "last_mode": work_mode.last_mode(), "modes": list(work_mode.MODES)}

    return await asyncio.to_thread(work)


@router.put("/api/conversations/{conversation_id}/mode")
async def put_conversation_mode(conversation_id: str, body: ConversationModeBody, request: Request) -> dict:
    """Ganti mode percakapan dan jadikan mode terakhir. Hanya dari desktop; dicatat di audit."""

    def work() -> dict:
        try:  # full_access hanya dari desktop (31d.1); kanal diambil dari asal permintaan
            previous = work_mode.set_mode(conversation_id, body.mode, channel=principal_for(request).channel)
        except work_mode.WorkModeError as exc:
            raise HTTPException(status_code=403, detail={"code": "mode_not_allowed", "message": str(exc)}) from exc
        if previous is None:
            raise HTTPException(status_code=404, detail=_NOT_FOUND)
        return {"mode": body.mode, "previous": previous}

    result = await asyncio.to_thread(work)
    await asyncio.to_thread(
        audit.record, "conversation:mode", "admin", "approved",
        summary="ganti mode pengerjaan", detail={"conversation_id": conversation_id, "from": result["previous"], "to": result["mode"]}, actor="user",
    )
    return {"mode": result["mode"]}


@router.get("/api/work-mode/settings")
async def get_work_mode_settings() -> dict:
    return {"last_mode": await asyncio.to_thread(work_mode.last_mode), "modes": list(work_mode.MODES)}


@router.put("/api/work-mode/settings")
async def put_work_mode_settings(body: ModeBody) -> dict:
    """Atur mode yang dipakai percakapan baru (mode terakhir)."""
    await asyncio.to_thread(work_mode.set_last_mode, body.mode)
    await asyncio.to_thread(audit.record, "work_mode", "admin", "approved", summary="atur mode terakhir", detail={"mode": body.mode}, actor="user")
    return {"last_mode": body.mode}
