"""Endpoint lanjutan ask_user_question: `POST /api/chat/ask-user-response` (Phase 266)."""

import asyncio
from typing import Optional

import pending_expiry
import run_context
import side_chat
from chat_pipeline.resume_response import _prepare_ask_user_response
from cli_engine import live_cards
from fastapi import APIRouter, Header, HTTPException, Request
from conversations import get_active_path, get_or_create_conversation
from pending_tool_calls import load_conversation_pending_question, public_pending_question
from tree_mode import enabled as tree_mode_enabled
from fastapi.responses import StreamingResponse
from schemas import AskUserQuestionResponseRequest
from response_segments import negotiate_protocol
from channels import layer, principal_for

router = APIRouter()


def _read_pending_question(conversation_id: str, side_chat_id: Optional[str] = None) -> dict:
    try:
        if not tree_mode_enabled():
            raise HTTPException(status_code=409, detail={"code": "tree_disabled", "message": "Conversation branching is not available yet."})
        conversation = get_or_create_conversation(conversation_id)
        if side_chat_id is not None and side_chat.get_tab(conversation_id, side_chat_id) is None:
            raise HTTPException(status_code=404, detail={"code": "side_chat_not_found", "message": "Side chat not found."})
        side_kwargs = {"side_chat_id": side_chat_id} if side_chat_id is not None else {}
        pending = load_conversation_pending_question(conversation_id, **side_kwargs)
        if pending and pending_expiry.expire_pending(pending):  # 14c-4: dibaca saat sudah kedaluwarsa = ditutup sekarang, tanpa menunggu penyapu
            conversation = get_or_create_conversation(conversation_id)
            pending = load_conversation_pending_question(conversation_id, **side_kwargs)
        path = get_active_path(conversation_id) if (pending and side_chat_id is None) else []
        return {"conversation_id": conversation_id, "pending_question": public_pending_question(pending, conversation, path, **side_kwargs)}
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(status_code=503, detail={"code": "pending_question_unavailable", "message": "The question could not be recovered yet. Reload the conversation."}) from None


@router.get("/api/conversations/{conversation_id}/pending-question")
async def conversation_pending_question(conversation_id: str, side_chat_id: Optional[str] = None) -> dict:
    """Discovery read-only terikat pemilik dan jalur aktif (atau tab ``side_chat_id``); tidak mengekspos checkpoint privat."""
    return await asyncio.to_thread(_read_pending_question, conversation_id, side_chat_id)


@router.post("/api/chat/ask-user-response")
async def chat_ask_user_response(
    request: Request,
    body: AskUserQuestionResponseRequest,
    x_response_protocol: str | None = Header(default=None),
):
    """Lanjutkan turn yang dijeda tool ask_user_question setelah user menjawab."""

    principal = principal_for(request)
    answers = [answer.model_dump() for answer in body.answers]
    card = live_cards.claim(body.pending_id, principal.channel)  # kartu mesin CLI yang run-nya masih hidup (37.3): tanpa baris DB
    if card is not None:
        live_cards.answer(card, answers, principal)
        return _follow(card.run.id)  # dari awal: desktop memulai akumulator kosong, dan frame kartu yang dijawab sudah diganti
    pending = await asyncio.to_thread(run_context.run_in_channel, principal.channel, _prepare_ask_user_response, body)

    run = await layer.start_resume(
        principal,
        pending,
        answers,
        negotiate_protocol(x_response_protocol),
    )
    return _follow(run.id)


def _follow(run_id: str) -> StreamingResponse:
    return StreamingResponse(
        layer.subscribe(run_id),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
            "Connection": "keep-alive",
            "X-Task-Id": run_id,
        },
    )
