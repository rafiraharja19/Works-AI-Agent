"""
storage_utils.py

Simpan file biner hasil AI (gambar) ke disk lokal di bawah folder files
(`<WORKS_DATA_DIR>/files/ai-generated/...`). Modul ini TIDAK berkomunikasi dengan Gemini.

Gambar percakapan tersimpan memakai `ai-generated/<conversation_id>/<uuid>.png`; gambar incognito memakai
`ai-generated/incognito/<uuid>.png` dan dibersihkan oleh `purge_incognito_images` (dipanggil saat aplikasi mulai)
setelah `AI_IMAGE_INCOGNITO_RETENTION_HOURS` jam. URL yang dikembalikan relatif ke backend lokal
(`/api/files/<path>`); rute yang melayaninya ditambahkan di Fase 1b.
"""

import logging
import os
import time
import uuid
from pathlib import Path

from fastapi import HTTPException

from store import db
from store.maintenance import linked

logger = logging.getLogger(__name__)

AI_GENERATED_DIRNAME = "ai-generated"
INCOGNITO_SEGMENT = "incognito"
FILES_URL_PREFIX = "/api/files/"


def incognito_retention_hours() -> int:
    """Retensi incognito dalam jam; nilai selain integer positif memakai 24 jam."""
    try:
        hours: int = int(os.getenv("AI_IMAGE_INCOGNITO_RETENTION_HOURS", "24"))
    except ValueError:
        return 24
    return hours if hours > 0 else 24


def upload_ai_generated_image(
    conversation_id: str | None,
    data: bytes,
    content_type: str = "image/png",
) -> tuple[str, str]:
    """Simpan gambar dan kembalikan (URL relatif, path relatif terhadap folder files).

    ID percakapan None berarti incognito.
    """
    extension: str = "png" if content_type == "image/png" else "bin"
    segment: str = conversation_id if conversation_id is not None else INCOGNITO_SEGMENT
    path: str = f"{AI_GENERATED_DIRNAME}/{segment}/{uuid.uuid4()}.{extension}"
    try:
        target: Path = (db.files_dir() / path)
        target.parent.mkdir(parents=True, exist_ok=True)
        with open(target, "xb") as handle:
            handle.write(data)
    except OSError as exc:
        raise HTTPException(status_code=502, detail="Could not save the AI image.") from exc
    return FILES_URL_PREFIX + path, path


def upload_ai_generated_audio(conversation_id: str | None, data: bytes) -> tuple[str, str]:
    """Simpan audio WAV hasil TTS di folder yang sama dengan gambar AI; (URL relatif, path relatif). ID None = incognito."""
    segment: str = conversation_id if conversation_id is not None else INCOGNITO_SEGMENT
    path: str = f"{AI_GENERATED_DIRNAME}/{segment}/{uuid.uuid4()}.wav"
    try:
        target: Path = db.files_dir() / path
        target.parent.mkdir(parents=True, exist_ok=True)
        with open(target, "xb") as handle:
            handle.write(data)
    except OSError as exc:
        raise HTTPException(status_code=502, detail="Could not save the AI audio.") from exc
    return FILES_URL_PREFIX + path, path


def upload_ai_generated_file(conversation_id: str | None, data: bytes, extension: str) -> str:
    """Salin berkas hasil tool (mis. write_file) ke folder yang sama; kembalikan path relatif. Ekstensi harus alfanumerik 1-16 karakter (7.8)."""
    segment: str = conversation_id if conversation_id is not None else INCOGNITO_SEGMENT
    path: str = f"{AI_GENERATED_DIRNAME}/{segment}/{uuid.uuid4()}.{extension}"
    try:
        target: Path = db.files_dir() / path
        target.parent.mkdir(parents=True, exist_ok=True)
        with open(target, "xb") as handle:
            handle.write(data)
    except OSError as exc:
        raise HTTPException(status_code=502, detail="Could not save the generated file.") from exc
    return path


def purge_incognito_images(now: float | None = None) -> int:
    """Hapus gambar incognito yang lebih tua dari retensi. Mengembalikan jumlah file terhapus; tidak pernah melempar."""
    folder: Path = db.files_dir() / AI_GENERATED_DIRNAME / INCOGNITO_SEGMENT
    cutoff: float = (time.time() if now is None else now) - incognito_retention_hours() * 3600
    removed = 0
    try:
        entries = list(folder.iterdir()) if folder.is_dir() and not (linked(folder) or linked(folder.parent)) else []
    except OSError as exc:
        logger.warning("gagal membaca folder gambar incognito: %s", type(exc).__name__)
        return 0
    for entry in entries:
        try:
            if not linked(entry) and entry.is_file() and entry.stat().st_mtime < cutoff:
                entry.unlink()
                removed += 1
        except OSError as exc:
            logger.warning("gagal menghapus gambar incognito: %s", type(exc).__name__)
    return removed
