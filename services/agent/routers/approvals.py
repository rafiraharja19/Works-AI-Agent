"""Kebijakan persetujuan (Fase 15.1-f): aturan regex izinkan/tolak, batas waktu kartu, daftar blocklist keras, dan izin sesi."""

import asyncio
from typing import Literal, Optional

from fastapi import APIRouter, Header, HTTPException, Query, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, ConfigDict, Field

import approval_card
import approval_policy as policy
import approval_rule_card
import permissions
from channels import layer, principal_for
from chat_pipeline.resume_response import _prepare_ask_user_response
from response_segments import negotiate_protocol
from schemas import AskUserQuestionAnswer, AskUserQuestionResponseRequest
from store import app_settings, audit

router = APIRouter()


class RuleBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    action: Literal["allow", "deny"]
    tool: Literal["run_shell", "file", "mcp_call"]
    pattern: str = Field(min_length=1, max_length=policy.MAX_PATTERN_CHARS)
    note: str = Field(default="", max_length=policy.MAX_NOTE_CHARS)


class RuleToggleBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    enabled: bool


class PolicySettingsBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    timeout_minutes: Optional[int] = Field(default=None, ge=policy.TIMEOUT_BOUNDS[0], le=policy.TIMEOUT_BOUNDS[1])
    smart_approval: Optional[bool] = None
    smart_approval_judge: Optional[Literal["fast", "decision"]] = None
    smart_approval_strictness: Optional[Literal["strict", "normal", "relaxed"]] = None


def _not_found(rule_id: int) -> HTTPException:
    return HTTPException(status_code=404, detail={"code": "rule_not_found", "message": f"Rule {rule_id} not found."})


@router.get("/api/approval-policy")
async def get_policy() -> dict:
    def build() -> dict:
        return {"settings": policy.get_settings(), "rules": policy.list_rules(), "blocklist": policy.blocklist(), "session_allowances": policy.session_count()}

    return await asyncio.to_thread(build)


@router.put("/api/approval-policy/settings")
async def put_policy_settings(body: PolicySettingsBody) -> dict:
    try:
        settings = await asyncio.to_thread(policy.update_settings, body.model_dump(exclude_none=True))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail={"code": "invalid_settings", "message": str(exc)}) from None
    await asyncio.to_thread(audit.record_quietly, "approvals:settings", "admin", "approved", summary="ubah pengaturan persetujuan", detail=settings, actor="user")
    return settings


@router.post("/api/approval-rules", status_code=201)
async def create_rule(body: RuleBody) -> dict:
    try:
        rule = await asyncio.to_thread(policy.add_rule, body.action, body.tool, body.pattern, body.note)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail={"code": "invalid_rule", "message": str(exc)}) from None
    await asyncio.to_thread(audit.record_quietly, "approvals:rule", "admin", "approved", summary=f"tambah aturan {body.action} {body.tool}", detail={"id": rule["id"], "action": body.action, "tool": body.tool}, actor="user")
    return {"rule": rule}


@router.patch("/api/approval-rules/{rule_id}")
async def toggle_rule(rule_id: int, body: RuleToggleBody) -> dict:
    rule = await asyncio.to_thread(policy.set_enabled, rule_id, body.enabled)
    if rule is None:
        raise _not_found(rule_id)
    await asyncio.to_thread(audit.record_quietly, "approvals:rule", "admin", "approved", summary=f"{'aktifkan' if body.enabled else 'nonaktifkan'} aturan {rule_id}", detail={"id": rule_id, "enabled": body.enabled}, actor="user")
    return {"rule": rule}


@router.delete("/api/approval-rules/{rule_id}")
async def remove_rule(rule_id: int) -> dict:
    if not await asyncio.to_thread(policy.delete_rule, rule_id):
        raise _not_found(rule_id)
    await asyncio.to_thread(audit.record_quietly, "approvals:rule", "admin", "approved", summary=f"hapus aturan {rule_id}", detail={"id": rule_id}, actor="user")
    return {"deleted": rule_id}


class CardRuleBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    pattern: str = Field(min_length=1, max_length=policy.MAX_PATTERN_CHARS)
    scope: Literal["folder", "everywhere"]


def _card_error(exc: approval_rule_card.CardRuleError) -> HTTPException:
    return HTTPException(status_code=exc.status, detail={"code": exc.code, "message": exc.message})


@router.get("/api/approvals/{pending_id}/rule")
async def preview_card_rule(
    pending_id: str,
    pattern: Optional[str] = Query(default=None, max_length=policy.MAX_PATTERN_CHARS),
    scope: Optional[Literal["folder", "everywhere"]] = None,
) -> dict:
    """Saran pola dan contoh cocok/tidak cocok untuk panel "Edit rule" di kartu izin (26.2)."""
    try:
        return await asyncio.to_thread(approval_rule_card.preview, pending_id, pattern, scope)
    except approval_rule_card.CardRuleError as exc:
        raise _card_error(exc) from None


@router.post("/api/approvals/{pending_id}/rule")
async def create_card_rule(pending_id: str, body: CardRuleBody, request: Request, x_response_protocol: str | None = Header(default=None)) -> StreamingResponse:
    """Simpan aturan izinkan dari kartu lalu setujui kartu itu lewat jalur lanjut giliran yang sama dengan ``ask-user-response`` (SSE).

    Sengaja tidak ada di ``remote_access.ALLOWED``: perangkat remote ditolak.
    """
    try:
        rule = await asyncio.to_thread(approval_rule_card.create_rule, pending_id, body.pattern, body.scope)
    except approval_rule_card.CardRuleError as exc:
        raise _card_error(exc) from None
    try:
        # pertanyaan diambil dari kartu tersimpan oleh pemeriksa jawaban; isi ``question`` tidak dipakai untuk memutuskan
        answer = AskUserQuestionAnswer(question="Approval", selected=[approval_card.APPROVE_ID])
        pending = await asyncio.to_thread(_prepare_ask_user_response, AskUserQuestionResponseRequest(pending_id=pending_id, answers=[answer]))
        if pending.get("receipt") is not None:
            raise HTTPException(status_code=409, detail={"code": "approval_already_answered", "message": "This card was already answered."})
        run = await layer.start_resume(principal_for(request), pending, [answer.model_dump()], negotiate_protocol(x_response_protocol))
    except BaseException:  # kartu tidak jadi disetujui: aturan tidak boleh tertinggal
        policy.delete_rule(rule["id"])
        raise
    await asyncio.to_thread(audit.record_quietly, "approvals:rule", "admin", "approved", summary=f"tambah aturan dari kartu izin ({body.scope})", detail={"id": rule["id"], "tool": rule["tool"], "scope": body.scope}, actor="user")
    return StreamingResponse(
        layer.subscribe(run.id),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no", "Connection": "keep-alive", "X-Task-Id": run.id},
    )


@router.delete("/api/approval-session")
async def clear_session() -> dict:
    cleared = await asyncio.to_thread(policy.clear_session) + await asyncio.to_thread(permissions.clear_session_grants)  # izin folder luar sesi ikut dibersihkan (16b)
    await asyncio.to_thread(audit.record_quietly, "approvals:session", "admin", "approved", summary="bersihkan izin sesi", detail={"cleared": cleared}, actor="user")
    return {"cleared": cleared}


class OutsideAccessBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    enabled: bool


@router.get("/api/outside-access")
async def get_outside_access() -> dict:
    """Akses di luar folder yang diizinkan (Fase 16b): aktif = agent boleh MEMINTA akses lewat kartu; jalur terlarang tetap tertutup."""
    enabled = await asyncio.to_thread(app_settings.outside_access_enabled)
    return {"enabled": enabled, "forbidden_always": ["system and program folders", "Works data", "keys (.ssh, .aws, ...)", "browser profiles", "secret-looking files"]}


@router.put("/api/outside-access")
async def put_outside_access(body: OutsideAccessBody) -> dict:
    await asyncio.to_thread(app_settings.set_outside_access, body.enabled)
    await asyncio.to_thread(audit.record_quietly, "outside_access", "admin", "approved", summary="akses luar folder " + ("dinyalakan" if body.enabled else "dimatikan"), actor="user")
    return {"enabled": body.enabled}
