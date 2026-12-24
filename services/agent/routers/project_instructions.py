"""Instruksi proyek (Fase 15.4-f): folder diizinkan mana yang AGENTS.md / CLAUDE.md-nya masuk prompt."""

import asyncio
from typing import Any

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ConfigDict, Field

import project_instructions
from store import app_settings, audit

router = APIRouter()


class EnableBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    path: str = Field(min_length=1, max_length=1000)
    enabled: bool


def _audit(summary: str, **detail: Any) -> None:
    audit.record("project_instructions", "admin", "approved", summary=summary, detail=detail or None, actor="user")


@router.get("/api/project-instructions")
async def get_project_instructions() -> dict:
    def read() -> dict:
        settings = app_settings.get_ui_settings()
        return {"folders": project_instructions.overview(), "max_folders": settings["instruction_folders"], "max_chars": settings["instruction_chars"], "total_chars": project_instructions.TOTAL_CHARS}

    return await asyncio.to_thread(read)


@router.put("/api/project-instructions")
async def put_project_instructions(body: EnableBody) -> dict:
    try:
        folder = await asyncio.to_thread(project_instructions.set_enabled, body.path, body.enabled)
    except project_instructions.InstructionError as exc:
        raise HTTPException(status_code=exc.status, detail={"code": exc.code, "message": exc.message}) from None
    await asyncio.to_thread(_audit, "nyalakan instruksi proyek" if body.enabled else "matikan instruksi proyek", path=folder["path"])
    return {"folder": folder}
