"""Pengaturan kanal WhatsApp (19.9) untuk aplikasi desktop: pengakuan risiko, nomor yang diizinkan, pemasangan komponen, tautan perangkat (QR), putuskan tautan.

Rute-rute ini TIDAK ada di daftar putih listener remote. QR hanya dikembalikan selama status ``qr`` dan tidak pernah dicatat.
"""

import asyncio
from typing import Literal, Optional

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, ConfigDict

import channel_screening
import whatsapp_install
from api_errors import api_error
from store import audit
from store import whatsapp as wa_store

router = APIRouter()


class WhatsAppSettings(BaseModel):
    model_config = ConfigDict(extra="forbid")

    whatsapp_enabled: Optional[bool] = None
    whatsapp_acknowledged: Optional[bool] = None
    whatsapp_allowed_numbers: Optional[list[str]] = None
    whatsapp_progress: Optional[Literal["off", "summary", "detail"]] = None
    whatsapp_screening: Optional[bool] = None


def _audit(summary: str, detail: Optional[dict] = None) -> None:
    try:
        audit.record("whatsapp_admin", "admin", "approved", summary=summary, detail=detail, actor="user")
    except Exception:  # noqa: BLE001
        pass


async def _status(request: Request) -> dict:
    settings = await asyncio.to_thread(wa_store.get_settings)
    ok, reason = await asyncio.to_thread(whatsapp_install.supported)
    have = await asyncio.to_thread(whatsapp_install.installed)
    return {
        "enabled": settings["whatsapp_enabled"],
        "acknowledged": settings["whatsapp_acknowledged"],
        "allowed_numbers": settings["whatsapp_allowed_numbers"],
        "progress": settings["whatsapp_progress"],
        "screening": settings["whatsapp_screening"],
        "screening_last_error": channel_screening.last_error("whatsapp"),
        "supported": ok,
        "unsupported_reason": reason or None,
        "component_installed": have,
        **request.app.state.whatsapp_service.status(),
    }


@router.get("/api/whatsapp")
async def get_whatsapp(request: Request) -> dict:
    return await _status(request)


@router.put("/api/whatsapp")
async def put_whatsapp(body: WhatsAppSettings, request: Request) -> dict:
    changes = body.model_dump(exclude_none=True)
    if changes.get("whatsapp_enabled") and not await asyncio.to_thread(whatsapp_install.installed):
        raise api_error(409, "component_missing", "Install the WhatsApp component first.")
    try:
        await asyncio.to_thread(wa_store.update_settings, changes)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from None
    await request.app.state.whatsapp_service.apply()
    await asyncio.to_thread(_audit, "ubah pengaturan WhatsApp", {key: value for key, value in changes.items() if key != "whatsapp_allowed_numbers"})
    return await _status(request)


@router.post("/api/whatsapp/install", status_code=202)
async def install_component(request: Request) -> dict:
    """Unduh wheel neonize dan dependensinya yang dipin dengan hash; hanya dari ``files.pythonhosted.org``. Tidak ada yang berjalan sebelum kanal dinyalakan."""
    try:
        await asyncio.to_thread(whatsapp_install.install)
    except whatsapp_install.InstallError as exc:
        raise api_error(409, exc.code, str(exc)) from None
    await asyncio.to_thread(_audit, "pasang komponen WhatsApp")
    return await _status(request)


@router.delete("/api/whatsapp/install")
async def remove_component(request: Request) -> dict:
    await request.app.state.whatsapp_service.unlink()
    await asyncio.to_thread(wa_store.update_settings, {"whatsapp_enabled": False})
    await asyncio.to_thread(whatsapp_install.remove)
    await asyncio.to_thread(_audit, "hapus komponen WhatsApp dan sesi")
    return await _status(request)


@router.post("/api/whatsapp/unlink")
async def unlink_phone(request: Request) -> dict:
    """Putuskan HP yang tertaut dan hapus sesi lokal. Kanal tetap menyala dan menampilkan QR baru."""
    service = request.app.state.whatsapp_service
    await service.unlink()
    await service.apply()
    await asyncio.to_thread(_audit, "putuskan tautan WhatsApp")
    return await _status(request)
