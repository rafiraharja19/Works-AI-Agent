"""Kanal steer (14c-6, AS-42): catatan untuk giliran chat yang sedang berjalan."""

import asyncio

from fastapi import APIRouter
from pydantic import BaseModel, Field

import steer_inbox
from api_errors import api_error
from channels import layer

router = APIRouter()


class SteerRequest(BaseModel):
    text: str = Field(min_length=1, max_length=steer_inbox.MAX_TEXT)


@router.post("/api/conversations/{conversation_id}/steer")
async def add_steer(conversation_id: str, body: SteerRequest) -> dict:
    """Antre satu catatan; disisipkan setelah langkah tool berikutnya. 409 bila tidak ada giliran berjalan (klien mengirim biasa)."""
    if not layer.runs.active_for(conversation_id):
        raise api_error(409, "no_active_run", "No task is running in this conversation.")
    item = await asyncio.to_thread(steer_inbox.add, conversation_id, body.text)
    if item is None:
        raise api_error(409, "steer_full", "Too many notes are waiting. Wait for the next step.")
    return item


@router.delete("/api/conversations/{conversation_id}/steer/{steer_id}")
async def remove_steer(conversation_id: str, steer_id: str) -> dict:
    """Hapus catatan yang belum disisipkan. 404 bila sudah disisipkan atau tidak ada."""
    if not await asyncio.to_thread(steer_inbox.remove, conversation_id, steer_id):
        raise api_error(404, "steer_not_found", "The note was already added or no longer exists.")
    return {"removed": True}
