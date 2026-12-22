"""Unggah dan penyajian foto profil Bot (Fase 35.6f, ADR §18). Hanya token sesi lokal (tidak di ``remote_access.ALLOWED``).

Berkas tersimpan di ``<WORKS_DATA_DIR>/bot-avatars/`` dengan nama buatan server. Badan permintaan adalah JSON
``{"data": base64, "poster": base64|null}``, dibaca bertahap dengan batas keras.
"""

from __future__ import annotations

import asyncio
import base64
import binascii
import json
import logging
import os
import re
import time
import uuid
from pathlib import Path
from typing import Any, Optional

from fastapi import APIRouter, Request
from fastapi.responses import FileResponse

import avatar_media
from api_errors import api_error
from store import bots, db

router = APIRouter()
logger = logging.getLogger(__name__)

# Dua berkas base64 (masing-masing <= 2 MB) plus bingkai JSON.
MAX_BODY_BYTES = 2 * (avatar_media.MAX_BYTES * 4 // 3 + 4) + 1024
ORPHAN_AGE_SECONDS = 24 * 3600
STORED_NAME_RE = re.compile(r"[0-9a-f]{32}(-poster)?\.(webp|gif|mp4|webm)")
_MIME_BY_EXT = {"webp": "image/webp", "gif": "image/gif", "mp4": "video/mp4", "webm": "video/webm"}


async def _read_limited(request: Request) -> bytes:
    too_large = api_error(413, "avatar_too_large", "The file is larger than 2 MB.")
    declared = request.headers.get("content-length", "")
    if declared.isdigit() and int(declared) > MAX_BODY_BYTES:
        raise too_large
    body = bytearray()
    async for chunk in request.stream():
        body += chunk
        if len(body) > MAX_BODY_BYTES:
            raise too_large
    return bytes(body)


def _decode(value: Any) -> bytes:
    if not isinstance(value, str) or not value:
        raise api_error(400, "avatar_invalid_request", "The upload is not valid.")
    try:
        return base64.b64decode(value, validate=True)
    except (binascii.Error, ValueError):
        raise api_error(400, "avatar_invalid_request", "The upload is not valid.") from None


def _referenced_names() -> set[str]:
    names: set[str] = set()
    for table in ("bots", "bot_teams"):
        for row in db.rows(f"SELECT avatar_ref, avatar_poster_ref FROM {table}"):
            names.update(v for v in (row["avatar_ref"], row["avatar_poster_ref"]) if v)
    return names


def remove_unreferenced(names: list[Optional[str]]) -> None:
    """Hapus berkas lama setelah transaksi DB selesai; berkas yang masih dipakai bot/Team lain dibiarkan."""
    candidates = [n for n in names if n and STORED_NAME_RE.fullmatch(n)]
    if not candidates:
        return
    try:
        used = _referenced_names()
        for name in candidates:
            if name not in used:
                bots.resolve_avatar_path(name).unlink(missing_ok=True)
    except OSError:
        logger.warning("Could not remove an old bot avatar file.")


def _sweep_orphans() -> None:
    """Unggahan yang tidak pernah dipakai (dialog dibatalkan, simpan gagal) dibuang setelah sehari."""
    cutoff = time.time() - ORPHAN_AGE_SECONDS
    try:
        stale = [p.name for p in bots.avatar_dir().iterdir() if p.stat().st_mtime < cutoff]
    except OSError:
        return
    remove_unreferenced(stale)


def _write(path: Path, data: bytes) -> None:
    temp = path.with_name(path.name + ".tmp")
    try:
        temp.write_bytes(data)
        os.replace(temp, path)
    finally:
        temp.unlink(missing_ok=True)


def _store(data: bytes, poster: Optional[bytes]) -> dict[str, Any]:
    info = avatar_media.inspect(data)
    if info.animated:
        if poster is None:
            raise avatar_media.AvatarRejected("avatar_poster_required", "A moving photo needs a still first frame.")
        still = avatar_media.inspect(poster)
        if still.animated or still.mime != "image/webp":
            raise avatar_media.AvatarRejected("avatar_poster_invalid", "The still first frame is not valid.")
    elif poster is not None:
        raise avatar_media.AvatarRejected("avatar_poster_invalid", "A still photo does not take a first frame.")

    _sweep_orphans()
    stem = uuid.uuid4().hex
    name = f"{stem}.{info.ext}"
    poster_name = f"{stem}-poster.webp" if poster is not None else None
    bots.avatar_dir().mkdir(parents=True, exist_ok=True)
    written: list[Path] = []
    try:
        for file_name, content in ((name, data), (poster_name, poster)):
            if file_name is not None and content is not None:
                path = bots.resolve_avatar_path(file_name)
                _write(path, content)
                written.append(path)
    except OSError:
        for path in written:
            path.unlink(missing_ok=True)
        raise api_error(500, "avatar_save_failed", "Could not save the photo.") from None
    return {
        "avatar_kind": "animation" if info.animated else "image",
        "avatar_ref": name,
        "avatar_poster_ref": poster_name,
        "avatar_mime": info.mime,
        "avatar_meta": {"width": info.width, "height": info.height, "duration": round(info.duration, 2)},
    }


@router.post("/api/bot-avatars", status_code=201)
async def upload_bot_avatar(request: Request) -> dict[str, Any]:
    raw = await _read_limited(request)
    try:
        payload = json.loads(raw)
    except (ValueError, RecursionError):
        payload = None
    if not isinstance(payload, dict) or set(payload) - {"data", "poster"}:
        raise api_error(400, "avatar_invalid_request", "The upload is not valid.")
    data = _decode(payload.get("data"))
    poster = None if payload.get("poster") is None else _decode(payload["poster"])
    try:
        return await asyncio.to_thread(_store, data, poster)
    except avatar_media.AvatarRejected as exc:
        raise api_error(400, exc.code, exc.message) from None


@router.get("/api/bot-avatars/{name}")
async def get_bot_avatar(name: str) -> FileResponse:
    missing = api_error(404, "avatar_not_found", "Photo not found.")
    if not STORED_NAME_RE.fullmatch(name):
        raise missing
    path = bots.resolve_avatar_path(name)
    if not path.is_file():
        raise missing
    return FileResponse(
        path,
        media_type=_MIME_BY_EXT[name.rsplit(".", 1)[1]],
        headers={
            "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": "default-src 'none'; sandbox",
            "Cache-Control": "private, max-age=31536000, immutable",
        },
    )
