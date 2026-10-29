"""Browser asli untuk agent (15.7-a, 19.10a): sakelar mati-bawaan, daftar situs yang diizinkan, mode, status. Browser dijalankan Works sendiri dengan profil terpisah.

Perubahan yang sama bisa dilakukan lewat chat (tool ``browser_manage``, selalu kartu); keduanya memakai ``browser_control.apply_settings``."""

import asyncio
from typing import Any, Literal, Optional

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict

import browser_control
from api_errors import api_error

router = APIRouter()


class BrowserSettings(BaseModel):
    model_config = ConfigDict(extra="forbid")

    enabled: Optional[bool] = None
    sites: Optional[list[str]] = None
    mode: Optional[Literal["works", "personal"]] = None


def _apply(body: BrowserSettings) -> dict[str, Any]:
    try:
        return browser_control.apply_settings(enabled=body.enabled, sites=body.sites, mode=body.mode)
    except browser_control.BrowserError as exc:
        raise api_error(exc.status, exc.code, str(exc)) from None


@router.get("/api/browser")
async def get_browser() -> dict[str, Any]:
    return await asyncio.to_thread(browser_control.status)


@router.put("/api/browser")
async def put_browser(body: BrowserSettings) -> dict[str, Any]:
    await asyncio.to_thread(_apply, body)
    return await asyncio.to_thread(browser_control.status)
