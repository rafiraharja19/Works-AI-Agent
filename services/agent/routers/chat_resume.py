"""Endpoint lanjutan ask_user_question: `POST /api/chat/ask-user-response` (Phase 266)."""

import asyncio
from chat_pipeline.resume_response import _prepare_ask_user_response
from fastapi import APIRouter, Header, HTTPException, Request
from conversations import get_active_path, get_or_create_conversation
import pending_expiry
from pending_tool_calls import load_conversation_pending_question, public_pending_question
from tree_mode import enabled as tree_mode_enabled
from fastapi.responses import StreamingResponse
from schemas import AskUserQuestionResponseRequest
from response_segments import negotiate_protocol
from channels import layer, principal_for

router = APIRouter()


def _read_pending_question(conversation_id: str) -> dict:
    try:
        if not tree_mode_enabled():
            raise HTTPException(status_code=409, detail={"code": "tree_disabled", "message": "Conversation branching is not available yet."})
        conversation = get_or_create_conversation(conversation_id)
        pending = load_conversation_pending_question(conversation_id)
        if pending and pending_expiry.expire_pending(pending):  # 14c-4: dibaca saat sudah kedaluwarsa = ditutup sekarang, tanpa menunggu penyapu
            conversation = get_or_create_conversation(conversation_id)
            pending = load_conversation_pending_question(conversation_id)
        path = get_active_path(conversation_id) if pending else []
        return {"conversation_id": conversation_id, "pending_question": public_pending_question(pending, conversation, path)}
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(status_code=503, detail={"code": "pending_question_unavailable", "message": "The question could not be recovered yet. Reload the conversation."}) from None


@router.get("/api/conversations/{conversation_id}/pending-question")
async def conversation_pending_question(conversation_id: str) -> dict:
    """Discovery read-only terikat pemilik dan jalur aktif; tidak mengekspos checkpoint privat."""
    return await asyncio.to_thread(_read_pending_question, conversation_id)


@router.post("/api/chat/ask-user-response")
async def chat_ask_user_response(
    request: Request,
    body: AskUserQuestionResponseRequest,
    x_response_protocol: str | None = Header(default=None),
):
    """Lanjutkan turn yang dijeda tool ask_user_question setelah user menjawab."""

    pending = await asyncio.to_thread(_prepare_ask_user_response, body)

    run = await layer.start_resume(
        principal_for(request),
        pending,
        [answer.model_dump() for answer in body.answers],
        negotiate_protocol(x_response_protocol),
    )
    return StreamingResponse(
        layer.subscribe(run.id),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
            "Connection": "keep-alive",
            "X-Task-Id": run.id,
        },
    )
