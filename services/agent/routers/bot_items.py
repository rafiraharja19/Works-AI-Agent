"""API pemilik untuk papan Item dan antrean tindak lanjut Bot (35.5b). Token sesi lokal saja."""

from __future__ import annotations

import asyncio
from typing import Any, Callable, Optional

from fastapi import APIRouter, Query
from pydantic import BaseModel, ConfigDict, Field

from api_errors import api_error
from store import bot_items

router = APIRouter()


class ItemAnswer(BaseModel):
    model_config = ConfigDict(extra="forbid")

    question_id: str = Field(max_length=64)
    option: Optional[int] = None
    text: Optional[str] = Field(default=None, max_length=bot_items.CONTENT_LIMIT)


class QueueContent(BaseModel):
    model_config = ConfigDict(extra="forbid")

    content: str = Field(max_length=bot_items.CONTENT_LIMIT)


async def _run(work: Callable[[], Any]) -> Any:
    try:
        return await asyncio.to_thread(work)
    except bot_items.ItemError as exc:
        raise api_error(exc.status, exc.code, exc.message) from None


@router.get("/api/bot-teams/{team_id}/items")
async def list_bot_items(team_id: str, bot_id: Optional[str] = Query(default=None)) -> dict[str, Any]:
    return {"items": await _run(lambda: bot_items.list_items(team_id, bot_id))}


@router.post("/api/bot-teams/{team_id}/items/{item_id}/answer")
async def answer_bot_item(team_id: str, item_id: str, body: ItemAnswer) -> dict[str, Any]:
    await _run(lambda: bot_items.answer(team_id, item_id, body.question_id, body.option, body.text))
    return {"ok": True}


@router.post("/api/bot-teams/{team_id}/items/{item_id}/resume")
async def resume_bot_item(team_id: str, item_id: str) -> dict[str, Any]:
    await _run(lambda: bot_items.resume(team_id, item_id))
    return {"ok": True}


@router.post("/api/bot-teams/{team_id}/items/{item_id}/done")
async def finish_bot_item(team_id: str, item_id: str) -> dict[str, Any]:
    await _run(lambda: bot_items.mark_done(team_id, item_id))
    return {"ok": True}


@router.get("/api/bot-queue")
async def list_ready_bot_queues() -> dict[str, Any]:
    return {"conversation_ids": await _run(bot_items.pending_conversations)}


@router.get("/api/conversations/{conversation_id}/bot-queue")
async def list_bot_queue(conversation_id: str) -> dict[str, Any]:
    return {"queue": await _run(lambda: bot_items.list_queue(conversation_id))}


@router.post("/api/conversations/{conversation_id}/bot-queue", status_code=201)
async def add_bot_queue(conversation_id: str, body: QueueContent) -> dict[str, Any]:
    return {"id": await _run(lambda: bot_items.enqueue(conversation_id, body.content))}


@router.post("/api/conversations/{conversation_id}/bot-queue/claim")
async def claim_bot_queue(conversation_id: str) -> dict[str, Any]:
    return {"entry": await _run(lambda: bot_items.claim(conversation_id))}


@router.post("/api/conversations/{conversation_id}/bot-queue/hold")
async def hold_bot_queue(conversation_id: str) -> dict[str, Any]:
    await _run(lambda: bot_items.hold(conversation_id))
    return {"ok": True}


@router.post("/api/conversations/{conversation_id}/bot-queue/release")
async def release_bot_queue(conversation_id: str) -> dict[str, Any]:
    await _run(lambda: bot_items.release(conversation_id))
    return {"ok": True}


@router.post("/api/conversations/{conversation_id}/bot-queue/{queue_id}/sent")
async def sent_bot_queue(conversation_id: str, queue_id: str) -> dict[str, Any]:
    await _run(lambda: bot_items.sent(conversation_id, queue_id))
    return {"ok": True}


@router.patch("/api/conversations/{conversation_id}/bot-queue/{queue_id}")
async def edit_bot_queue(conversation_id: str, queue_id: str, body: QueueContent) -> dict[str, Any]:
    await _run(lambda: bot_items.edit_queued(conversation_id, queue_id, body.content))
    return {"ok": True}


@router.delete("/api/conversations/{conversation_id}/bot-queue/{queue_id}")
async def remove_bot_queue(conversation_id: str, queue_id: str) -> dict[str, Any]:
    await _run(lambda: bot_items.remove_queued(conversation_id, queue_id))
    return {"ok": True}
