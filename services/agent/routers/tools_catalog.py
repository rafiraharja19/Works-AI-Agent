"""Layar Tools (15.8-g): daftar semua tool dan pengajuan tool dari form (jalur create_tool yang sama dengan agent). Hanya token sesi; tidak ada di akses jarak jauh."""

import asyncio
from typing import Any, Optional

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict, Field

import tool_authoring
import tools_catalog
from api_errors import api_error

router = APIRouter()


class ToolForm(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=64)
    description: str = Field(min_length=1, max_length=500)
    code: str = Field(min_length=1, max_length=tool_authoring.MAX_CODE_CHARS)
    tests: str = Field(min_length=1, max_length=tool_authoring.MAX_TESTS_CHARS)
    functions: list[str] = Field(min_length=1, max_length=10)
    requirements: Optional[list[str]] = Field(default=None, max_length=5)
    network: Optional[list[str]] = Field(default=None, max_length=20)
    env: Optional[list[str]] = Field(default=None, max_length=20)
    mounts: Optional[list[dict[str, Any]]] = Field(default=None, max_length=10)
    memory_mb: Optional[int] = Field(default=None, ge=32, le=1024)
    timeout_seconds: Optional[int] = Field(default=None, ge=1, le=300)


@router.get("/api/tools-catalog")
async def get_tools_catalog() -> dict[str, Any]:
    return await asyncio.to_thread(tools_catalog.list_all)


@router.post("/api/tools-catalog/authored", status_code=202)
async def submit_tool(body: ToolForm) -> dict[str, Any]:
    try:
        return await asyncio.to_thread(tools_catalog.submit_from_form, body.model_dump())
    except tools_catalog.ToolFormError as exc:
        status = 429 if exc.code == "limit_reached" else 409 if exc.code in ("already_exists", "similar_exists", "request_open") else 400
        raise api_error(status, exc.code, str(exc)) from None
