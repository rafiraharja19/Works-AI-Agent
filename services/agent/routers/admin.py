"""Pengaturan izin dan server MCP (Fase 4): folder yang diizinkan, log audit, dan persetujuan pemasangan server MCP.

Semua rute ini memerlukan token sesi desktop. Agent tidak punya tool untuk memanggilnya: menyetujui folder atau server MCP hanya
dapat dilakukan pengguna lewat UI/API, bukan oleh model dan bukan lewat kanal chat.
"""

import asyncio
from typing import Literal, Optional

from fastapi import APIRouter, HTTPException, Query
from api_errors import api_error
from pydantic import BaseModel, ConfigDict, Field

import mcp_manager
from store import audit
from store import mcp as mcp_store

router = APIRouter()


class FolderRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    path: str = Field(min_length=1, max_length=1024)
    access: Literal["read", "readwrite"] = "read"


class McpServerRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(min_length=1, max_length=32)
    transport: Literal["stdio", "http"]
    command: Optional[str] = Field(default=None, max_length=1024)
    args: list[str] = Field(default_factory=list, max_length=64)
    cwd: Optional[str] = Field(default=None, max_length=1024)
    url: Optional[str] = Field(default=None, max_length=2048)
    env_refs: dict[str, str] = Field(default_factory=dict)
    trust: Literal["read", "ask"] = "ask"


@router.get("/api/permissions/folders")
async def list_folders() -> dict:
    return {"folders": await asyncio.to_thread(audit.list_folders)}


@router.post("/api/permissions/folders")
async def add_folder(body: FolderRequest) -> dict:
    try:
        folder = await asyncio.to_thread(audit.add_folder, body.path, body.access)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from None
    await asyncio.to_thread(audit.record, "allowed_folders", "admin", "approved", summary=f"izinkan folder ({body.access})", detail={"path": folder["path"]}, actor="user")
    return folder


@router.delete("/api/permissions/folders")
async def remove_folder(path: str = Query(min_length=1)) -> dict:
    removed = await asyncio.to_thread(audit.remove_folder, path)
    if not removed:
        raise api_error(404, "folder_not_found", "That folder is not on the allowed list.")
    await asyncio.to_thread(audit.record, "allowed_folders", "admin", "denied", summary="cabut izin folder", detail={"path": path}, actor="user")
    return {"removed": True}


@router.get("/api/audit")
async def get_audit(limit: int = Query(default=100, ge=1, le=500), tool: Optional[str] = Query(default=None)) -> dict:
    return {"entries": await asyncio.to_thread(audit.recent, limit, tool)}


@router.get("/api/mcp/servers")
async def list_mcp_servers() -> dict:
    servers = await asyncio.to_thread(mcp_store.list_servers)
    runtime = {item["id"]: item for item in mcp_manager.manager.status()}
    return {"servers": [{**server, "runtime": runtime.get(server["id"])} for server in servers]}


@router.post("/api/mcp/servers", status_code=201)
async def add_mcp_server(body: McpServerRequest) -> dict:
    """Daftarkan server (status ``pending``): belum dijalankan sampai disetujui lewat ``/approve``."""
    try:
        server = await asyncio.to_thread(
            mcp_store.add_server, body.id, body.transport, command=body.command, args=body.args, cwd=body.cwd, url=body.url, env_refs=body.env_refs, trust=body.trust
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from None
    except Exception:  # id ganda dsb.
        raise api_error(409, "mcp_server_exists", "A server with that id already exists.") from None
    return server


@router.post("/api/mcp/servers/{server_id}/approve")
async def approve_mcp_server(server_id: str) -> dict:
    if not await asyncio.to_thread(mcp_store.set_status, server_id, "approved"):
        raise api_error(404, "mcp_server_not_found", "Server not found.")
    await asyncio.to_thread(audit.record, f"mcp:{server_id}", "admin", "approved", summary="setujui pemasangan server MCP", actor="user")
    connected = await asyncio.to_thread(mcp_manager.manager.connect, server_id)
    return {"id": server_id, "status": "approved", "connected": connected}


@router.post("/api/mcp/servers/{server_id}/deny")
async def deny_mcp_server(server_id: str) -> dict:
    await asyncio.to_thread(mcp_manager.manager.disconnect, server_id)
    if not await asyncio.to_thread(mcp_store.set_status, server_id, "denied"):
        raise api_error(404, "mcp_server_not_found", "Server not found.")
    await asyncio.to_thread(audit.record, f"mcp:{server_id}", "admin", "denied", summary="tolak server MCP", actor="user")
    return {"id": server_id, "status": "denied"}


@router.delete("/api/mcp/servers/{server_id}")
async def delete_mcp_server(server_id: str) -> dict:
    await asyncio.to_thread(mcp_manager.manager.disconnect, server_id)
    if not await asyncio.to_thread(mcp_store.delete, server_id):
        raise api_error(404, "mcp_server_not_found", "Server not found.")
    await asyncio.to_thread(audit.record, f"mcp:{server_id}", "admin", "denied", summary="hapus server MCP", actor="user")
    return {"removed": True}
