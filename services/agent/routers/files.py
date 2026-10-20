"""Sajikan blob lokal (lampiran chat dan gambar AI) dari folder files (Fase 1b)."""

import mimetypes

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse

from chat_files import CHAT_FILES_DIRNAME, blob_path
from storage_utils import AI_GENERATED_DIRNAME

router = APIRouter()

_SERVED_ROOTS = (AI_GENERATED_DIRNAME, CHAT_FILES_DIRNAME)
_NOT_FOUND = HTTPException(status_code=404, detail="File tidak ditemukan.")


@router.get("/api/files/{path:path}")
async def get_file(path: str):
    """Hanya `ai-generated/` dan `chat-uploads/`; path yang keluar dari folder files ditolak sebagai 404."""

    if path.split("/", 1)[0] not in _SERVED_ROOTS:
        raise _NOT_FOUND
    try:
        target = blob_path(path)
    except ValueError:
        raise _NOT_FOUND from None
    if not target.is_file():
        raise _NOT_FOUND
    media_type = mimetypes.guess_type(target.name)[0] or "application/octet-stream"
    return FileResponse(
        target,
        media_type=media_type,
        headers={"X-Content-Type-Options": "nosniff", "Content-Security-Policy": "sandbox", "Cache-Control": "private, no-store"},
    )
