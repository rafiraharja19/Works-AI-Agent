"""Retry satu langkah tool (14c-5, AS-41): `POST /api/conversations/{conversation_id}/tool-steps/{call_id}/retry`."""

import asyncio

from fastapi import APIRouter, HTTPException

import tool_retry

router = APIRouter()


@router.post("/api/conversations/{conversation_id}/tool-steps/{call_id}/retry")
async def retry_tool_step(conversation_id: str, call_id: str) -> dict:
    """Jalankan ulang langkah tool yang galat dengan argumen yang sama, lewat kebijakan izin yang sama. Hasil menimpa item aktivitas."""
    try:
        return await asyncio.to_thread(tool_retry.retry, conversation_id, call_id)
    except tool_retry.RetryError as exc:
        raise HTTPException(status_code=exc.status, detail={"code": exc.code, "message": exc.message}) from exc
