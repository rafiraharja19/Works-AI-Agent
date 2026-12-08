"""Pengaturan kanal Telegram untuk aplikasi desktop (Fase 10). Token bot disimpan lewat ``/api/secrets/telegram_bot_token`` (terenkripsi);
rute ini tidak pernah mengembalikan token dan TIDAK ada di daftar putih listener remote."""

import asyncio
from typing import Literal, Optional

from fastapi import APIRouter, HTTPException, Request
from api_errors import api_error
from pydantic import BaseModel, ConfigDict

import channel_screening
import secret_store
from store import audit, remote
from telegram_gateway import TOKEN_SECRET

router = APIRouter()


class TelegramSettings(BaseModel):
    model_config = ConfigDict(extra="forbid")

    telegram_enabled: Optional[bool] = None
    telegram_voice_replies: Optional[Literal["off", "voice_notes", "always"]] = None
    telegram_progress: Optional[Literal["off", "summary", "detail"]] = None
    telegram_screening: Optional[bool] = None


def _audit(summary: str, detail: Optional[dict] = None) -> None:
    try:
        audit.record("telegram_admin", "admin", "approved", summary=summary, detail=detail, actor="user")
    except Exception:  # noqa: BLE001
        pass


async def _status(request: Request) -> dict:
    settings = await asyncio.to_thread(remote.get_settings)
    token_set = bool(await asyncio.to_thread(secret_store.get, TOKEN_SECRET))
    service = request.app.state.telegram_service
    return {"enabled": settings["telegram_enabled"], "token_set": token_set, "allowed_ids": settings["telegram_allowed_ids"], "voice_replies": settings["telegram_voice_replies"], "progress": settings["telegram_progress"], "screening": settings["telegram_screening"], "screening_last_error": channel_screening.last_error("telegram"), **service.status()}


@router.get("/api/telegram")
async def get_telegram(request: Request) -> dict:
    return await _status(request)


@router.put("/api/telegram")
async def put_telegram(body: TelegramSettings, request: Request) -> dict:
    changes = body.model_dump(exclude_none=True)
    try:
        await asyncio.to_thread(remote.update_settings, changes)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from None
    await request.app.state.telegram_service.apply()
    await asyncio.to_thread(_audit, "ubah pengaturan Telegram", changes)
    return await _status(request)


@router.post("/api/telegram/pairing")
async def telegram_pairing() -> dict:
    """Kode 8 karakter, sekali pakai, 5 menit. Pemilik mengirim ``/pair KODE`` ke bot; ID pengirim masuk daftar putih."""
    pairing = await asyncio.to_thread(remote.create_pairing, "telegram")
    await asyncio.to_thread(_audit, "buat kode pairing Telegram")
    return {"code": pairing["code"], "expires_at": pairing["expires_at"]}


@router.delete("/api/telegram/ids/{telegram_id}")
async def remove_id(telegram_id: int, request: Request) -> dict:
    settings = await asyncio.to_thread(remote.get_settings)
    if telegram_id not in settings["telegram_allowed_ids"]:
        raise api_error(404, "telegram_id_not_found", "That ID is not on the list.")
    await asyncio.to_thread(remote.update_settings, {"telegram_allowed_ids": [item for item in settings["telegram_allowed_ids"] if item != telegram_id]})
    await asyncio.to_thread(_audit, "hapus ID Telegram", {"id": telegram_id})
    return await _status(request)
