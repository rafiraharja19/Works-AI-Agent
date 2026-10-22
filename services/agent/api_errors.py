"""Bentuk galat API yang seragam (Fase 12.4): ``{"detail": {"code": "...", "message": "..."}}``.

* ``code``: pengenal stabil (huruf kecil/garis bawah) yang boleh dipakai UI untuk memberi tindakan ("Add an API key"), tidak berubah antar versi.
* ``message``: kalimat bahasa Inggris untuk pengguna (UI berbahasa Inggris). Log dan komentar internal tetap bahasa Indonesia.

``normalize_http_exception`` dipasang sebagai handler global: ``HTTPException`` lama yang masih memakai ``detail`` berupa teks dibungkus menjadi
``{"code": "http_<status>", "message": <teks>}``, sehingga klien selalu menerima satu bentuk.
"""

from __future__ import annotations

from typing import Any, Optional

from fastapi import HTTPException, Request
from fastapi.exception_handlers import http_exception_handler
from starlette.exceptions import HTTPException as StarletteHTTPException


def api_error(status_code: int, code: str, message: str, headers: Optional[dict[str, str]] = None) -> HTTPException:
    return HTTPException(status_code=status_code, detail={"code": code, "message": message}, headers=headers)


def detail_message(detail: Any) -> str:
    """Teks pesan dari ``detail`` HTTPException (dict ``{code, message}`` atau teks lama)."""
    if isinstance(detail, dict) and "message" in detail:
        return str(detail["message"])
    return str(detail)


def error_body(status_code: int, detail: Any) -> dict[str, Any]:
    if isinstance(detail, dict) and "message" in detail:
        return {"code": str(detail.get("code") or f"http_{status_code}"), **{k: v for k, v in detail.items() if k != "code"}}
    if isinstance(detail, list):  # galat validasi FastAPI (422) tetap memakai daftar aslinya
        return {"code": "validation_error", "message": "The request is not valid.", "errors": detail}
    return {"code": f"http_{status_code}", "message": str(detail)}


async def normalize_http_exception(request: Request, exc: StarletteHTTPException):
    if isinstance(exc.detail, dict) and "code" in exc.detail and "message" in exc.detail:
        return await http_exception_handler(request, exc)
    wrapped = StarletteHTTPException(status_code=exc.status_code, detail=error_body(exc.status_code, exc.detail), headers=exc.headers)
    return await http_exception_handler(request, wrapped)
