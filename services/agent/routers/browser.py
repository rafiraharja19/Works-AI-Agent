"""Browser asli untuk agent (15.7-a, 19.10): sakelar mati-bawaan, daftar situs yang diizinkan, mode, token ekstensi, status. Mode ``works`` memakai browser Works (profil terpisah);
mode ``personal`` memakai browser harian lewat Playwright Extension.

Perubahan yang sama bisa diminta agent lewat chat (tool ``browser_manage``, selalu kartu); keduanya memakai ``browser_control.apply_settings``."""

import asyncio
from typing import Any, Literal, Optional

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict, Field

import browser_control
from api_errors import api_error

router = APIRouter()


class BrowserSettings(BaseModel):
    model_config = ConfigDict(extra="forbid")

    enabled: Optional[bool] = None
    sites: Optional[list[str]] = None
    mode: Optional[Literal["works", "personal", "tab"]] = None
    profile_dir_name: Optional[str] = Field(default=None, max_length=64)


class ExtensionToken(BaseModel):
    model_config = ConfigDict(extra="forbid")

    value: str = Field(min_length=1, max_length=512)


def _apply(body: BrowserSettings) -> dict[str, Any]:
    try:
        return browser_control.apply_settings(enabled=body.enabled, sites=body.sites, mode=body.mode, profile_dir_name=body.profile_dir_name)
    except browser_control.BrowserError as exc:
        raise api_error(exc.status, exc.code, str(exc)) from None


class TabAgentConnection(BaseModel):
    """34.9c: alamat+token API tab agen dari proses main. Host SELALU 127.0.0.1 (tidak diterima dari payload); bidang lain ditolak."""

    model_config = ConfigDict(extra="forbid")
    port: int = Field(ge=1, le=65535, strict=True)
    token: str = Field(pattern=r"^[0-9a-f]{48}$")


@router.post("/api/browser/tab-agent/connection")
async def post_tab_agent_connection(body: TabAgentConnection) -> dict[str, bool]:
    """Hanya tulis, hanya memori: tidak ada GET dan tidak ada respons yang memuat port/token; tidak dicatat di log/audit. Bukan bagian ``remote_access.ALLOWED``."""
    import browser_tab

    browser_tab.set_connection(body.port, body.token)
    return {"ok": True}


@router.get("/api/browser")
async def get_browser() -> dict[str, Any]:
    return await asyncio.to_thread(browser_control.status)


@router.put("/api/browser")
async def put_browser(body: BrowserSettings) -> dict[str, Any]:
    await asyncio.to_thread(_apply, body)
    return await asyncio.to_thread(browser_control.status)


@router.post("/api/browser/show")
async def show_browser() -> dict[str, Any]:
    """Tombol globe: munculkan jendela browser Works (dijalankan dulu bila belum ada). ``{started, mode}``."""
    try:
        return await asyncio.to_thread(browser_control.show)
    except browser_control.BrowserError as exc:
        raise api_error(exc.status, exc.code, str(exc)) from None


@router.get("/api/browser/activity")
async def browser_activity(conversation_id: Optional[str] = None) -> dict[str, Any]:
    """Banner dan kartu rail "Browser activity" (14b 10.4): keadaan sesi agen dan jejak aksi (waktu, origin, aksi; tanpa isi form)."""
    items = await asyncio.to_thread(browser_control.trail, conversation_id)
    return {"enabled": browser_control.get_settings()["enabled"], "session": browser_control.session_view(), "actions": items}


@router.post("/api/browser/stop")
async def stop_browser_control() -> dict[str, Any]:
    """Tombol Stop di banner: hentikan aksi, tutup sesi browser, lepaskan kendali."""
    await asyncio.to_thread(browser_control.stop_control)
    return {"session": browser_control.session_view()}


@router.put("/api/browser/extension-token")
async def put_extension_token(body: ExtensionToken) -> dict[str, Any]:
    """Token opsional dari halaman status Playwright Extension: tanpa token, browser meminta izin setiap sambungan baru. Disimpan terenkripsi sebagai rahasia server; nilainya tidak pernah dikembalikan."""
    try:
        await asyncio.to_thread(browser_control.set_extension_token, body.value)
    except browser_control.BrowserError as exc:
        raise api_error(exc.status, exc.code, str(exc)) from None
    return await asyncio.to_thread(browser_control.status)


@router.delete("/api/browser/extension-token")
async def delete_extension_token() -> dict[str, Any]:
    removed = await asyncio.to_thread(browser_control.clear_extension_token)
    if not removed:
        raise api_error(404, "extension_token_not_found", "No extension token is stored.")
    return await asyncio.to_thread(browser_control.status)
