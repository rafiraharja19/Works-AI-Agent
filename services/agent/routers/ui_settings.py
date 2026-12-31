"""Pengaturan tampilan (14b.B3d): mode developer, pengakuan peringatan mode Auto, tampilan aktivitas tool, dan saklar global notifikasi Telegram. Hanya nilai; tidak ada efek keamanan."""

import asyncio
from typing import Literal, Optional

from fastapi import APIRouter
from api_errors import api_error
from pydantic import BaseModel, ConfigDict, StrictInt

import automation_pause
from store import app_settings

router = APIRouter()


class UiSettingsUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    developer_mode: Optional[bool] = None
    auto_mode_warning_ack: Optional[bool] = None
    tool_activity_view: Optional[Literal["collapsed", "expanded"]] = None
    notify_telegram: Optional[bool] = None
    automation_paused: Optional[bool] = None
    coding_rules: Optional[Literal["off", "lite", "full", "ultra"]] = None
    auto_continue_on_quota: Optional[bool] = None
    instruction_chars: Optional[StrictInt] = None  # di luar rentang: dijepit saat disimpan
    instruction_folders: Optional[StrictInt] = None
    suggest_next_message: Optional[bool] = None


@router.get("/api/ui-settings")
async def get_ui_settings() -> dict:
    def read() -> dict:
        return {**app_settings.get_ui_settings(), "automation_paused_since": app_settings.automation_paused_since()}

    return await asyncio.to_thread(read)


@router.get("/api/ui-settings/suggest-next-message")
async def get_suggest_next_message() -> dict:
    """Hanya sakelar saran pesan, supaya web remote tidak meminta saran saat mati tanpa bisa membaca setelan lain."""
    settings = await asyncio.to_thread(app_settings.get_ui_settings)
    return {"enabled": settings["suggest_next_message"]}


@router.put("/api/ui-settings")
async def put_ui_settings(body: UiSettingsUpdate) -> dict:
    changes = {key: value for key, value in body.model_dump().items() if value is not None}
    try:
        if "automation_paused" in changes:
            return await asyncio.to_thread(automation_pause.set_paused, changes["automation_paused"], channel="desktop", changes=changes)
        return await asyncio.to_thread(app_settings.update_ui_settings, changes)
    except ValueError as exc:
        raise api_error(422, "invalid_setting", str(exc)) from None
