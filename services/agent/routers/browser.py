"""Browser asli untuk agent (15.7-a): sakelar mati-bawaan, daftar situs yang diizinkan, status. Browser dijalankan Works sendiri dengan profil terpisah."""

import asyncio
from typing import Any, Optional

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict

import browser_control
import vault
from api_errors import api_error
from store import audit

router = APIRouter()


class BrowserSettings(BaseModel):
    model_config = ConfigDict(extra="forbid")

    enabled: Optional[bool] = None
    sites: Optional[list[str]] = None


def _audit(summary: str, detail: dict) -> None:
    try:
        audit.record("browser_settings", "write", "approved", summary=summary, detail=detail, actor="user")
    except Exception:  # noqa: BLE001
        pass


def _reconnect(enabled: bool) -> bool:
    """Server MCP Playwright disambung ulang agar memakai (atau berhenti memakai) browser Works."""
    from mcp_manager import manager

    manager.disconnect(browser_control.SERVER_ID)
    if not enabled:
        return True
    return bool(manager.connect(browser_control.SERVER_ID))


def _apply(body: BrowserSettings) -> dict[str, Any]:
    was = browser_control.get_settings()["enabled"]
    if body.enabled is True and not was and browser_control.find_browser() is None:
        raise api_error(409, "browser_not_found", "Microsoft Edge or Google Chrome was not found on this computer.")
    try:
        settings = browser_control.update_settings(enabled=body.enabled, sites=body.sites)
    except vault.VaultError as exc:
        raise api_error(400, exc.code, str(exc)) from None
    if body.enabled is True and not was:
        if not browser_control.start() or not browser_control.wait_ready():
            browser_control.update_settings(enabled=False)
            browser_control.stop()
            raise api_error(409, "browser_start_failed", "The browser could not be started. Close other windows that use the same profile and try again.")
        _reconnect(True)
    elif body.enabled is False and was:
        browser_control.stop()
        _reconnect(False)
    _audit("ubah pengaturan browser", {"enabled": settings["enabled"], "sites": settings["sites"]})
    return settings


@router.get("/api/browser")
async def get_browser() -> dict[str, Any]:
    return await asyncio.to_thread(browser_control.status)


@router.put("/api/browser")
async def put_browser(body: BrowserSettings) -> dict[str, Any]:
    await asyncio.to_thread(_apply, body)
    return await asyncio.to_thread(browser_control.status)
