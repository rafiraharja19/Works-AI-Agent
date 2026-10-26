"""Slash command dari plugin (15.8-f): daftar untuk menu komposer dan perluasan ``/plugin:perintah argumen`` menjadi prompt. Tidak mengeksekusi apa pun."""

import asyncio
from typing import Optional

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict, Field

import plugin_commands

router = APIRouter()


class ExpandBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    text: str = Field(min_length=1, max_length=8000)


@router.get("/api/plugin-commands")
async def list_plugin_commands() -> dict:
    return {"commands": await asyncio.to_thread(plugin_commands.list_commands)}


@router.post("/api/plugin-commands/expand")
async def expand_plugin_command(body: ExpandBody) -> dict:
    """``{expanded: false}`` bila teks bukan command plugin terpasang (kirim apa adanya); selain itu ``{expanded: true, command, prompt}``."""
    result: Optional[dict] = await asyncio.to_thread(plugin_commands.expand, body.text)
    return {"expanded": True, **result} if result else {"expanded": False}
