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

TTS_MAX_CHARS = 5000
TRUNCATED_HEADER = "X-TTS-Truncated"


def clip_for_speech(text: str, limit: int = TTS_MAX_CHARS) -> str:
    """Potong pada akhir kalimat terakhir sebelum ``limit`` (cadangan: spasi terakhir, lalu potong keras)."""
    if len(text) <= limit:
        return text
    head = text[:limit]
    for index in range(len(head) - 1, limit // 2, -1):
        if head[index] in ".!?" and (index + 1 == len(head) or head[index + 1].isspace()):
            return head[: index + 1].strip()
    cut = head.rfind(" ")
    return (head[:cut] if cut > limit // 2 else head).strip()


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

    clipped = clip_for_speech(text)
    begin_provider_call_count()

    try:
        audio_bytes = generate_speech(clipped)
    except Exception as exc:
        logger.error(f"TTS ERROR: {type(exc).__name__}")
        raise api_error(502, "tts_failed", "The audio could not be generated.")

    if not audio_bytes:  # audio kosong bukan keberhasilan (21.7-4, E-17)
        raise api_error(502, "tts_failed", "The audio could not be generated.")
    return Response(content=audio_bytes, media_type="audio/wav", headers={TRUNCATED_HEADER: "1"} if clipped != text else None)
