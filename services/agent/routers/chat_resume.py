"""Endpoint lanjutan ask_user_question: `POST /api/chat/ask-user-response` (Phase 266)."""

import asyncio
from auth import get_current_user
from chat_pipeline.resume_response import _prepare_ask_user_response, _stream_ask_user_response
from fastapi import APIRouter, Header, HTTPException
from conversations import get_active_path, get_or_create_conversation
from pending_tool_calls import load_conversation_pending_question, public_pending_question
from tree_mode import enabled as tree_mode_enabled
from fastapi import Depends
from fastapi.responses import StreamingResponse
from schemas import AskUserQuestionResponseRequest
from response_segments import negotiate_protocol

router = APIRouter()


def _read_pending_question(conversation_id: str, user_id: str) -> dict:
    try:
        if not tree_mode_enabled():
            raise HTTPException(status_code=409, detail={"code": "tree_disabled", "message": "Pohon percakapan belum tersedia."})
        conversation = get_or_create_conversation(conversation_id, user_id)
        pending = load_conversation_pending_question(user_id, conversation_id)
        path = get_active_path(conversation_id) if pending else []
        return {"conversation_id": conversation_id, "pending_question": public_pending_question(pending, conversation, path)}
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(status_code=503, detail={"code": "pending_question_unavailable", "message": "Pertanyaan belum dapat dipulihkan. Muat ulang percakapan."}) from None


@router.get("/api/conversations/{conversation_id}/pending-question")
async def conversation_pending_question(conversation_id: str, current_user: dict = Depends(get_current_user)) -> dict:
    """Discovery read-only terikat pemilik dan jalur aktif; tidak mengekspos checkpoint privat."""
    return await asyncio.to_thread(_read_pending_question, conversation_id, current_user["user_id"])


@router.post("/api/chat/ask-user-response")
async def chat_ask_user_response(
    body: AskUserQuestionResponseRequest,
    current_user: dict = Depends(get_current_user),
    x_response_protocol: str | None = Header(default=None),
):
    """Lanjutkan turn yang dijeda tool ask_user_question setelah user menjawab."""

    pending = await asyncio.to_thread(_prepare_ask_user_response, body, current_user)

    return StreamingResponse(
        _stream_ask_user_response(
            pending=pending,
            answers=[answer.model_dump() for answer in body.answers],
            current_user=current_user,
            protocol_version=negotiate_protocol(x_response_protocol),
        ),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
            "Connection": "keep-alive",
        },
    )
