"""Plugin sebagai paket (Fase 11): ajukan, setujui/tolak, lepas. Hanya lewat listener desktop (tidak ada di daftar putih remote).

Mengajukan TIDAK mengaktifkan apa pun; komponen (skill, server MCP) baru aktif setelah ``approve`` oleh pengguna. Agent tidak punya tool
untuk memasang plugin."""

import asyncio
from typing import Literal, Optional

from fastapi import APIRouter, HTTPException
from api_errors import api_error
from pydantic import BaseModel, ConfigDict, Field

import mcp_manager
import plugin_store

router = APIRouter()


class InstallRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    source: Literal["folder", "zip", "git"]
    location: str = Field(min_length=1, max_length=2000)
    subdir: Optional[str] = Field(default=None, max_length=300)


def _bad(exc: Exception) -> HTTPException:
    return HTTPException(status_code=400, detail=str(exc))


@router.get("/api/plugins")
async def list_plugins() -> dict:
    installed = await asyncio.to_thread(plugin_store.list_plugins)
    proposals = await asyncio.to_thread(plugin_store.list_proposals)
    return {"installed": installed, "proposals": proposals}


@router.post("/api/plugins/install", status_code=201)
async def install_plugin(body: InstallRequest) -> dict:
    """Ajukan dari folder/zip/git (https). Masuk antrean persetujuan; belum aktif."""
    try:
        return await asyncio.to_thread(plugin_store.install, body.source, body.location, subdir=body.subdir)
    except plugin_store.PluginError as exc:
        raise _bad(exc) from None


@router.post("/api/plugins/{name}/approve")
async def approve_plugin(name: str) -> dict:
    try:
        result = await asyncio.to_thread(plugin_store.approve, name)
    except plugin_store.PluginError as exc:
        raise _bad(exc) from None
    for server_id in result["servers_removed"]:
        await asyncio.to_thread(mcp_manager.manager.disconnect, server_id)
    connected = {server_id: await asyncio.to_thread(mcp_manager.manager.connect, server_id) for server_id in result["servers_to_connect"]}
    return {"plugin": result["plugin"], "connected": connected}


@router.post("/api/plugins/{name}/reject")
async def reject_plugin(name: str) -> dict:
    if not await asyncio.to_thread(plugin_store.reject, name):
        raise api_error(404, "plugin_proposal_not_found", "There is no proposal for that plugin.")
    return {"rejected": True}


@router.delete("/api/plugins/{name}")
async def remove_plugin(name: str) -> dict:
    installed = await asyncio.to_thread(plugin_store.get, name)
    if installed is None:
        raise api_error(404, "plugin_not_installed", "That plugin is not installed.")
    for server_id in installed["installed_servers"]:
        await asyncio.to_thread(mcp_manager.manager.disconnect, server_id)
    await asyncio.to_thread(plugin_store.remove, name)
    return {"removed": True}
