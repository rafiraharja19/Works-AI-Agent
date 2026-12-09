"""
upload_limits.py

Batas keras unggahan file chat (Fase 2 rencana penyimpanan file) dan ukuran
body endpoint non-chat (Phase 250, jaring pengaman memori sesuai revisi K3).
Batas unggahan hanya berlaku pada POST /api/chat/stream. Middleware
BodySizeLimitMiddleware membatasi body POST/PUT/PATCH/DELETE pada path lain;
batas ini bukan batas panjang pesan atau teks.

Sebelum modul ini backend TIDAK punya batas ukuran/jumlah file sama sekali.
Batas diberlakukan di dua lapis:

1. `UploadSizeLimitMiddleware` (ASGI murni) -- menolak request berukuran
   terlalu besar SEBELUM body multipart diproses/di-spool ke disk, baik lewat
   header Content-Length maupun dengan menghitung byte yang mengalir (untuk
   upload chunked tanpa Content-Length).
2. `validate_uploads()` -- pemeriksaan per file (ukuran, jumlah, file kosong)
   yang dipanggil di endpoint SEBELUM kuota harian dikonsumsi dan SEBELUM
   file diunggah ke Gemini.

Semua galat memakai bentuk detail yang sama supaya frontend bisa memetakan
ke pesan yang tepat:

    {"detail": {"code": "...", "message": "...", ...}}

Kode: file_too_large, too_many_files, file_empty, request_too_large.

Nilai bisa diubah lewat environment (tanpa deploy ulang kode):
    MAX_UPLOAD_FILE_MB (default 10), MAX_FILES_PER_MESSAGE (default 20),
    MAX_UPLOAD_REQUEST_MB (default 60), MAX_JSON_BODY_MB (default 10).
"""

import os
from typing import Any, Dict, Iterable, Optional

from fastapi import HTTPException
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send


def _env_number(name: str, default: float) -> float:
    raw = os.getenv(name)
    if raw is None or not raw.strip():
        return default
    try:
        value = float(raw)
    except ValueError:
        return default
    return value if value > 0 else default


MB = 1024 * 1024

# Batas file yang BOLEH diproses AI (hasil kompres di frontend harus di bawah ini).
MAX_UPLOAD_FILE_BYTES = int(_env_number("MAX_UPLOAD_FILE_MB", 10) * MB)
MAX_FILES_PER_MESSAGE = int(_env_number("MAX_FILES_PER_MESSAGE", 20))
# Audio dan video (15.2-d, PLAN 3.4): batas per berkas 25 MB; tidak dikompres di browser, diproses Gemini Files API.
MAX_MEDIA_FILE_BYTES = int(_env_number("MAX_MEDIA_FILE_MB", 25) * MB)
_MEDIA_EXTENSIONS = (".mp3", ".wav", ".m4a", ".aac", ".ogg", ".oga", ".flac", ".opus", ".mp4", ".m4v", ".mov", ".webm", ".mkv")
# Batas total satu request (semua file + field lain). Sengaja lebih longgar
# dari MAX_FILES_PER_MESSAGE x MAX_UPLOAD_FILE_BYTES supaya pemeriksaan per file
# yang memberi pesan spesifik; ini hanya jaring pengaman awal.
MAX_UPLOAD_REQUEST_BYTES = int(_env_number("MAX_UPLOAD_REQUEST_MB", 60) * MB)
# Header/boundary multipart + field non-file (pesan, riwayat) ikut menambah ukuran.
REQUEST_OVERHEAD_BYTES = 512 * 1024
# Jaring pengaman memori body non-chat, bukan batas panjang pesan/teks (K3).
MAX_JSON_BODY_BYTES = int(_env_number("MAX_JSON_BODY_MB", 10) * MB)

UPLOAD_LIMITED_PATHS = frozenset({"/api/chat/stream"})


def upload_error_detail(code: str, message: str, **extra: Any) -> Dict[str, Any]:
    return {"code": code, "message": message, **extra}


class UploadLimitError(HTTPException):
    """HTTPException dengan detail terstruktur (code + message)."""

    def __init__(self, status_code: int, code: str, message: str, **extra: Any) -> None:
        super().__init__(
            status_code=status_code,
            detail=upload_error_detail(code, message, **extra),
        )


def _format_mb(num_bytes: int) -> str:
    value = num_bytes / MB
    return f"{value:.0f}" if value >= 10 or value == int(value) else f"{value:.1f}"


def _upload_size(upload: Any) -> Optional[int]:
    """Ukuran file yang sudah di-spool Starlette (UploadFile.size), dengan
    cadangan seek/tell untuk objek yang tidak punya atribut itu."""

    size = getattr(upload, "size", None)
    if isinstance(size, int):
        return size

    handle = getattr(upload, "file", None)
    if handle is None:
        return None
    try:
        position = handle.tell()
        handle.seek(0, os.SEEK_END)
        end = handle.tell()
        handle.seek(position)
        return end
    except (OSError, ValueError):
        return None


def is_media_upload(upload: Any) -> bool:
    """Audio/video menurut tipe MIME klien atau (bila kosong/umum) ekstensi nama berkas."""
    content_type = str(getattr(upload, "content_type", None) or "").lower()
    if content_type.startswith(("audio/", "video/")):
        return True
    return str(getattr(upload, "filename", None) or "").lower().endswith(_MEDIA_EXTENSIONS)


def validate_uploads(uploads: Iterable[Any]) -> None:
    """Tolak file yang melanggar batas. `uploads` boleh berisi None / UploadFile
    tanpa nama (form kosong) -- keduanya diabaikan."""

    files = [u for u in uploads if u is not None and getattr(u, "filename", None)]

    if len(files) > MAX_FILES_PER_MESSAGE:
        raise UploadLimitError(
            400,
            "too_many_files",
            f"Maksimal {MAX_FILES_PER_MESSAGE} file per pesan.",
            max_files=MAX_FILES_PER_MESSAGE,
            received=len(files),
        )

    for upload in files:
        size = _upload_size(upload)
        name = getattr(upload, "filename", "") or ""

        if size is not None and size == 0:
            raise UploadLimitError(
                400,
                "file_empty",
                f"File \"{name}\" kosong.",
                filename=name,
            )

        limit = MAX_MEDIA_FILE_BYTES if is_media_upload(upload) else MAX_UPLOAD_FILE_BYTES
        if size is not None and size > limit:
            raise UploadLimitError(
                413,
                "file_too_large",
                (
                    f"File \"{name}\" terlalu besar untuk diproses "
                    f"({_format_mb(size)} MB; maksimal {_format_mb(limit)} MB)."
                ),
                filename=name,
                size=size,
                max_bytes=limit,
            )


async def _limit_request_body(
    app: ASGIApp,
    scope: Scope,
    receive: Receive,
    send: Send,
    *,
    max_bytes: int,
    error_message: str,
    include_received_size: bool = False,
) -> None:
    """Periksa ukuran yang dideklarasikan dan byte yang dibaca tanpa buffering."""

    headers = {key.lower(): value for key, value in scope.get("headers", [])}
    declared = headers.get(b"content-length")
    if declared and declared.isdigit() and int(declared) > max_bytes:
        response = JSONResponse(
            status_code=413,
            content={
                "detail": upload_error_detail(
                    "request_too_large",
                    error_message,
                    max_bytes=max_bytes,
                    size=int(declared),
                )
            },
        )
        await response(scope, receive, send)
        return

    received = 0

    async def limited_receive() -> Message:
        nonlocal received
        message = await receive()
        if message["type"] == "http.request":
            received += len(message.get("body", b""))
            if received > max_bytes:
                # HTTPException dibiarkan lewat oleh FastAPI saat membaca body,
                # sehingga ukuran berlebih dirender sebagai 413, bukan galat 400.
                extra: dict[str, int] = {"max_bytes": max_bytes}
                if include_received_size:
                    extra["size"] = received
                raise UploadLimitError(
                    413,
                    "request_too_large",
                    error_message,
                    **extra,
                )
        return message

    await app(scope, limited_receive, send)


class UploadSizeLimitMiddleware:
    """Middleware ASGI murni: batasi ukuran body request unggahan chat.

    Dipasang SEBELUM CORSMiddleware di `main.py` (middleware yang ditambahkan
    belakangan berada di luar) supaya respons 413 ikut memperoleh header CORS --
    tanpa itu browser hanya melihat galat jaringan buram, bukan pesan kita.
    """

    def __init__(
        self,
        app: ASGIApp,
        max_bytes: Optional[int] = None,
        paths: Iterable[str] = UPLOAD_LIMITED_PATHS,
    ) -> None:
        self.app = app
        self.max_bytes = (
            max_bytes
            if max_bytes is not None
            else MAX_UPLOAD_REQUEST_BYTES + REQUEST_OVERHEAD_BYTES
        )
        self.paths = frozenset(paths)

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if (
            scope["type"] != "http"
            or scope.get("method") != "POST"
            or scope.get("path") not in self.paths
        ):
            await self.app(scope, receive, send)
            return

        await _limit_request_body(
            self.app,
            scope,
            receive,
            send,
            max_bytes=self.max_bytes,
            error_message=(
                "Ukuran total unggahan terlalu besar "
                f"(maksimal {_format_mb(self.max_bytes)} MB per pesan)."
            ),
        )


class BodySizeLimitMiddleware:
    """Batasi body non-chat sebagai jaring pengaman memori, tanpa batas teks.

    Daftarkan sebelum CORSMiddleware agar respons 413 memperoleh header CORS.
    Path unggahan tetap memakai batas dan pesan UploadSizeLimitMiddleware.
    """

    def __init__(
        self,
        app: ASGIApp,
        max_bytes: int | None = None,
        excluded_paths: Iterable[str] = UPLOAD_LIMITED_PATHS,
    ) -> None:
        self.app = app
        self.max_bytes = max_bytes if max_bytes is not None else MAX_JSON_BODY_BYTES
        self.excluded_paths = frozenset(excluded_paths)

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if (
            scope["type"] != "http"
            or scope.get("method") not in {"POST", "PUT", "PATCH", "DELETE"}
            or scope.get("path") in self.excluded_paths
        ):
            await self.app(scope, receive, send)
            return

        await _limit_request_body(
            self.app,
            scope,
            receive,
            send,
            max_bytes=self.max_bytes,
            error_message=(
                "Ukuran permintaan terlalu besar "
                f"(maksimal {_format_mb(self.max_bytes)} MB)."
            ),
            include_received_size=True,
        )
