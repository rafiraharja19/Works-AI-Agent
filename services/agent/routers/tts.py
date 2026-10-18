"""Endpoint teks ke suara: `POST /api/tts` (Phase 266)."""

import logging
from auth import get_current_user
from fastapi import APIRouter
from fastapi import Depends, HTTPException
from fastapi.responses import Response
from gemini_client import generate_speech
from schemas import TtsRequest
from request_context import begin_provider_call_count

logger = logging.getLogger(__name__)

router = APIRouter()


@router.post("/api/tts")
def text_to_speech(
    body: TtsRequest,
    current_user: dict = Depends(get_current_user),
):
    """Konversi teks jadi audio WAV via Gemini TTS. Ephemeral -- audio
    TIDAK disimpan ke disk/DB, langsung dikembalikan di response."""

    text = body.text.strip()
    if not text:
        raise HTTPException(status_code=400, detail="text wajib diisi.")

    begin_provider_call_count()

    try:
        audio_bytes = generate_speech(text)
    except Exception as exc:
        logger.error(f"TTS ERROR: {type(exc).__name__}")
        raise HTTPException(status_code=502, detail="Gagal membuat audio.")

    return Response(content=audio_bytes, media_type="audio/wav")
