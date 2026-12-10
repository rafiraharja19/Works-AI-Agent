"""Katalog aturan prompt (31.3c): cek versi upstream, pratinjau, pembaruan dan reset atas klik pemilik. Hanya akses lokal (tidak ada di daftar putih ``remote_access``)."""

import asyncio

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict, Field

import prompt_rules
from api_errors import api_error

router = APIRouter()

_STATUS = {"busy": 409, "preview_changed": 409, "diff_too_large": 413, "preview_required": 400, "confirmation_required": 400}


class UpdateBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    confirm: bool  # harus true: teks hasil unduhan menjadi system prompt
    preview_hash: str = Field(pattern=r"^[0-9a-f]{64}$")  # hash dari GET .../preview terakhir; beda = 409


class ResetBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    confirm: bool


def _known(rule: str) -> str:
    if rule not in prompt_rules.RULES:
        raise api_error(404, "unknown_rule", "Unknown rule.")
    return rule


@router.get("/api/prompt-rules/versions")
async def get_prompt_rule_versions(refresh: int = 0) -> dict:
    """Versi terpasang vs upstream untuk semua aturan (cache 1 jam; ``?refresh=1`` melewati cache maks sekali per 60 dtk per aturan). Tidak mengubah apa pun."""
    return {"rules": [await asyncio.to_thread(prompt_rules.check_version, rule, refresh=refresh == 1) for rule in prompt_rules.RULES]}


@router.get("/api/prompt-rules/{rule}/preview")
async def get_prompt_rule_preview(rule: str) -> dict:
    """Diff ringkas versi terbaru vs terpasang. Tidak menerapkan apa pun."""
    return await asyncio.to_thread(prompt_rules.preview, _known(rule))


@router.post("/api/prompt-rules/{rule}/update")
async def post_prompt_rule_update(rule: str, body: UpdateBody) -> dict:
    _known(rule)
    try:
        return await asyncio.to_thread(prompt_rules.run_update, rule, confirmed=body.confirm, preview_hash=body.preview_hash)
    except prompt_rules.PromptRuleError as exc:
        raise api_error(_STATUS.get(exc.code, 400), exc.code, exc.message) from None


@router.post("/api/prompt-rules/{rule}/reset")
async def post_prompt_rule_reset(rule: str, body: ResetBody) -> dict:
    _known(rule)
    try:
        return await asyncio.to_thread(prompt_rules.run_reset, rule, confirmed=body.confirm)
    except prompt_rules.PromptRuleError as exc:
        raise api_error(_STATUS.get(exc.code, 400), exc.code, exc.message) from None
