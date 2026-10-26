"""Works sebagai server MCP read-only (15.8-a): sakelar, token khusus, status. Token polos hanya dikembalikan sekali, saat dibuat."""

import asyncio
from typing import Any

from fastapi import APIRouter, Request
from pydantic import BaseModel, ConfigDict

import mcp_serve
from api_errors import api_error
from store import audit

router = APIRouter()


class McpServeSettings(BaseModel):
    model_config = ConfigDict(extra="forbid")

    enabled: bool


def _audit(summary: str) -> None:
    try:
        audit.record("mcp_serve_admin", "write", "approved", summary=summary, actor="user")  # tanpa token
    except Exception:  # noqa: BLE001
        pass


@router.get("/api/mcp-serve")
async def get_mcp_serve(request: Request) -> dict[str, Any]:
    return request.app.state.mcp_serve.status()


@router.put("/api/mcp-serve")
async def put_mcp_serve(body: McpServeSettings, request: Request) -> dict[str, Any]:
    if body.enabled and not (await asyncio.to_thread(mcp_serve.get_settings))["token_set"]:
        raise api_error(409, "token_required", "Create an access token first, then turn the server on.")
    await asyncio.to_thread(mcp_serve.set_enabled, body.enabled)
    await asyncio.to_thread(_audit, "nyalakan server MCP" if body.enabled else "matikan server MCP")
    return await request.app.state.mcp_serve.apply()


@router.post("/api/mcp-serve/token")
async def create_token(request: Request) -> dict[str, Any]:
    token = await asyncio.to_thread(mcp_serve.rotate_token)
    await asyncio.to_thread(_audit, "buat token server MCP")
    status = await request.app.state.mcp_serve.apply()
    return {**status, "token": token}


@router.delete("/api/mcp-serve/token")
async def delete_token(request: Request) -> dict[str, Any]:
    await asyncio.to_thread(mcp_serve.clear_token)
    await asyncio.to_thread(_audit, "hapus token server MCP")
    return await request.app.state.mcp_serve.apply()
