"""
storage_utils.py

Upload file biner (gambar hasil AI) ke Supabase Storage dan membuat
signed URL. Modul ini TIDAK berkomunikasi dengan Gemini -- hanya
Supabase Storage.
"""

import os
import uuid

from fastapi import HTTPException

from rag import supabase

AI_GENERATED_BUCKET = "ai-generated"


def incognito_retention_hours() -> int:
    """Retensi incognito dalam jam; nilai selain integer positif memakai 24 jam."""
    try:
        hours: int = int(os.getenv("AI_IMAGE_INCOGNITO_RETENTION_HOURS", "24"))
    except ValueError:
        return 24
    return hours if hours > 0 else 24


def upload_ai_generated_image(
    user_id: str,
    conversation_id: str | None,
    data: bytes,
    content_type: str = "image/png",
    expires_in: int = 60 * 60 * 24 * 7,
) -> tuple[str, str]:
    """Unggah gambar dan kembalikan (signed URL, path relatif dalam bucket).

    Percakapan tersimpan memakai `<user_id>/<conversation_id>/<uuid>.png`.
    ID None memakai `<user_id>/incognito/<uuid>.png` dan masa berlaku URL
    mengikuti retensi incognito, mengabaikan `expires_in` percakapan tersimpan.
    Pemanggil menyediakan user dari token dan ID percakapan yang sudah diperiksa.
    """
    extension: str = "png" if content_type == "image/png" else "bin"
    segment: str = conversation_id if conversation_id is not None else "incognito"
    path: str = f"{user_id}/{segment}/{uuid.uuid4()}.{extension}"
    if conversation_id is None:
        expires_in = incognito_retention_hours() * 3600

    try:
        bucket = supabase.storage.from_(AI_GENERATED_BUCKET)
        bucket.upload(
            path=path,
            file=data,
            file_options={"content-type": content_type},
        )
        result = bucket.create_signed_url(path, expires_in)
        url: str | None = result.get("signedURL") or result.get("signedUrl")
    except Exception as exc:
        raise HTTPException(status_code=502, detail="Gagal menyimpan gambar AI.") from exc
    if not url:
        raise HTTPException(status_code=502, detail="Gagal membuat signed URL untuk gambar.")
    return url, path
