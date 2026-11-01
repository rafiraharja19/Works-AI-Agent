"""Endpoint teks ke suara: `POST /api/tts` (Phase 266)."""

import logging
from fastapi import APIRouter
from api_errors import api_error
from fastapi import HTTPException
from fastapi.responses import Response
from gemini_client import generate_speech
from schemas import TtsRequest
from request_context import begin_provider_call_count

logger = logging.getLogger(__name__)

router = APIRouter()


@router.post("/api/tts")
def text_to_speech(
    body: TtsRequest,
):
    """Konversi teks jadi audio WAV via Gemini TTS. Ephemeral -- audio
    TIDAK disimpan ke disk/DB, langsung dikembalikan di response."""

    text = body.text.strip()
    if not text:
        raise api_error(400, "text_required", "Text is required.")

    begin_provider_call_count()

    try:
        audio_bytes = generate_speech(text)
    except Exception as exc:
        logger.error(f"TTS ERROR: {type(exc).__name__}")
        raise api_error(502, "tts_failed", "The audio could not be generated.")

    if not audio_bytes:  # audio kosong bukan keberhasilan (21.7-4, E-17)
        raise api_error(502, "tts_failed", "The audio could not be generated.")
    return Response(content=audio_bytes, media_type="audio/wav")
