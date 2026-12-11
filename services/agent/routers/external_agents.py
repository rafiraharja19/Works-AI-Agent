"""Pengaturan agent coding eksternal (15.12-f): sakelar utama (mati bawaan) dan status deteksi. Token tidak pernah dikembalikan; hanya ada atau tidak."""

import asyncio
from typing import Any

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict

import external_agents
import worktrees
from api_errors import api_error
from store import audit

router = APIRouter()


class SettingsBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    enabled: bool


def _snapshot() -> dict[str, Any]:
    return {
        "enabled": external_agents.enabled(),
        "agents": [external_agents.detect(agent) for agent in external_agents.AGENTS],
        "token_secret": external_agents.TOKEN_SECRET,
        "limits": {
            "max_concurrent": 1,
            "timeout_minutes": external_agents.TIMEOUT_SECONDS // 60,
            "default_budget_usd": external_agents.DEFAULT_BUDGET_USD,
            "max_budget_usd": external_agents.MAX_BUDGET_USD,
            "max_worktrees": worktrees.MAX_WORKTREES,
        },
    }


@router.get("/api/external-agents")
async def get_external_agents() -> dict:
    snapshot = await asyncio.to_thread(_snapshot)
    for agent in snapshot["agents"]:
        agent.pop("path", None)  # jalur biner tidak perlu keluar dari backend
    return snapshot


@router.put("/api/external-agents/settings")
async def put_external_agents_settings(body: SettingsBody) -> dict:
    await asyncio.to_thread(external_agents.set_enabled, body.enabled)
    await asyncio.to_thread(audit.record, "external_agents:settings", "admin", "approved", summary="nyalakan agent coding eksternal" if body.enabled else "matikan agent coding eksternal", detail={"enabled": body.enabled}, actor="user")
    return await get_external_agents()


class UpdateBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    confirm: bool  # harus true: pembaruan menjalankan program pihak ketiga atas klik pemilik


def _known(agent: str) -> str:
    if agent not in external_agents.SPECS:
        raise api_error(404, "unknown_agent", "Unknown agent.")
    return agent


def _update_error(exc: external_agents.ExternalAgentError) -> Exception:
    return api_error(409 if exc.code == "busy" else 400, exc.code, exc.message)


@router.get("/api/external-agents/versions")
async def get_external_agent_versions(refresh: int = 0) -> dict:
    """Ringkasan versi semua agen (installed, latest, needs_update, can_update, update_command, status). Tidak mengubah apa pun. ``?refresh=1`` melewati cache (maks sekali per 60 dtk per sumber)."""
    return {"agents": await asyncio.to_thread(external_agents.check_versions, refresh=refresh == 1)}


@router.post("/api/external-agents/update-all")
async def post_external_agents_update_all(body: UpdateBody) -> dict:
    """Perbarui berurutan semua agen yang bisa dan perlu diperbarui. Hanya lewat akses lokal."""
    if not body.confirm:
        raise api_error(400, "confirmation_required", "The update needs explicit confirmation.")
    try:
        return await asyncio.to_thread(external_agents.update_all, confirmed=True)
    except external_agents.ExternalAgentError as exc:
        raise _update_error(exc) from None


@router.get("/api/external-agents/{agent}/version")
async def get_external_agent_version(agent: str, refresh: int = 0) -> dict:
    """Versi terpasang vs terbaru (cache 1 jam; ``?refresh=1`` melewati cache maks sekali per 60 dtk; tanpa jalur biner). Tidak mengubah apa pun."""
    return await asyncio.to_thread(external_agents.check_version, _known(agent), refresh=refresh == 1)


@router.post("/api/external-agents/{agent}/update")
async def post_external_agent_update(agent: str, body: UpdateBody) -> dict:
    """Jalankan pembaruan terpin. Hanya lewat akses lokal (tidak ada di daftar putih ``remote_access``)."""
    if not body.confirm:
        raise api_error(400, "confirmation_required", "The update needs explicit confirmation.")
    try:
        return await asyncio.to_thread(external_agents.run_update, _known(agent), confirmed=True)
    except external_agents.ExternalAgentError as exc:
        raise _update_error(exc) from None
