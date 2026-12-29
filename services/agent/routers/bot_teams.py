"""API Tim Bot (Fase 35.3, ADR §18.4–§18.10): CRUD tim, catatan tim, ekspor/impor templat `.md`, dan impor `~/.orca/bots`.

Seluruh endpoint ini hanya untuk token sesi lokal (tidak berada di ``remote_access.ALLOWED``). Pemeriksaan kanal remote
lewat ``channels.principal_for(request)`` tetap dipasang sebagai lapis pertahanan kedua agar ``full_access`` tidak pernah
bisa diaktifkan dari kanal remote maupun dari berkas impor.
"""

from __future__ import annotations

import asyncio
import json
import re
from pathlib import Path
from typing import Any, Callable, NoReturn, Optional

from fastapi import APIRouter, HTTPException, Query, Request
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel, ConfigDict, Field

import bot_lines
import bot_policy
import bot_team_drafter
import bot_templates
import permissions
import secret_patterns
from api_errors import api_error
from channels import principal_for
from secret_redaction import redact_secrets
from store import audit, bot_teams, bots

router = APIRouter()

TEMPLATE_SCHEMA = "works-bot-team/v1"
MAX_MARKDOWN_IMPORT_CHARS = 256_000
MAX_ORCA_SOUL_BYTES = bots.BOT_DOC_MAX_CHARS
MAX_ORCA_PROFILE_BYTES = 32_768
MAX_IMPORT_BOTS = 32

_NOT_FOUND_CODES = frozenset({
    "team_not_found",
    "bot_not_found",
    "boss_not_found",
    "revision_not_found",
    "line_not_found",
    "target_bot_not_found",
    "proposer_bot_not_found",
    "orca_bots_not_found",
    "orca_bot_not_found",
})
_CONFLICT_CODES = frozenset({
    "doc_version_conflict",
    "team_slug_exists",
    "team_id_exists",
    "default_team_protected",
    "team_has_active_bots",
    "bot_slug_exists",
    "bot_id_exists",
    "boss_already_exists",
    "boss_cannot_be_deleted",
    "target_team_archived",
    "team_archived",
    "proposal_already_decided",
    "is_default_immutable",
})
_FORBIDDEN_CODES = frozenset({
    "inherit_global_forbidden",
    "inherit_global_immutable",
    "full_access_forbidden_in_proposal",
    "remote_full_access_forbidden",
    "path_traversal_forbidden",
    "cross_team_boss_forbidden",
    "boss_approval_forbidden",
    "bot_approval_forbidden",
})
_BOT_SECTION_RE = re.compile(r"^##\s+Bot:\s*(\S+)\s*$")
_FENCE_OPEN_RE = re.compile(r"^(`{3,})(.*)$")

_IMPORT_TEAM_ALLOWED_KEYS = frozenset({
    "schema",
    "slug",
    "name",
    "description",
    "color_from",
    "color_to",
    "default_engine",
    "default_model",
    "default_style",
    "default_work_mode",
    "allowed_tools",
    "allowed_skills",
    "allowed_mcp",
    "max_usd_per_month",
    "muted",
})
_IMPORT_BOT_ALLOWED_KEYS = frozenset({
    "name",
    "role_tag",
    "is_boss",
    "description",
    "color_from",
    "color_to",
    "engine_override",
    "model_override",
    "style_override",
    "work_mode_override",
    "allowed_tools_override",
    "allowed_skills_override",
    "allowed_mcp_override",
    "max_usd_per_month_override",
})
_ORCA_PROFILE_KEYS = frozenset({
    "name",
    "role_tag",
    "description",
    "color_from",
    "color_to",
    "engine",
    "engine_override",
    "style",
    "style_override",
    "work_mode",
    "work_mode_override",
})


# --- helper bersama (dipakai juga oleh routers/bots.py) ------------------------------------------------------------


def request_channel(request: Request) -> str:
    return principal_for(request).channel


def check_remote_full_access(request: Request, work_mode: Optional[str]) -> None:
    if work_mode is None:
        return
    try:
        bot_policy.validate_work_mode_change(work_mode, channel=request_channel(request))
    except bot_policy.BotPolicyError as exc:
        raise api_error(exc.status_code, exc.code, exc.message) from None


def raise_store_error(exc: Exception) -> NoReturn:
    if isinstance(exc, HTTPException):
        raise exc
    if isinstance(exc, bot_policy.BotPolicyError):
        raise api_error(exc.status_code, exc.code, exc.message) from None
    code = str(exc) or "invalid_request"
    if code.startswith("unknown_fields:"):
        raise api_error(400, "unknown_fields", f"Unknown fields: {code.split(':', 1)[1]}") from None
    if code in _NOT_FOUND_CODES:
        raise api_error(404, code, code.replace("_", " ").capitalize() + ".") from None
    if code in _CONFLICT_CODES:
        raise api_error(409, code, code.replace("_", " ").capitalize() + ".") from None
    if code in _FORBIDDEN_CODES:
        raise api_error(403, code, code.replace("_", " ").capitalize() + ".") from None
    raise api_error(400, code, code.replace("_", " ").capitalize() + ".") from None


def audit_write(
    action: str,
    summary: str,
    detail: dict[str, Any],
    *,
    channel: str = "desktop",
) -> None:
    """Catat mutasi admin bot/tim (hanya metadata, tanpa isi SOUL/MEMORY/catatan/rahasia)."""
    audit.record_quietly(action, "admin", "approved", summary=summary, detail=detail, channel=channel, actor="user")


def orca_bots_root() -> Path:
    """Akar direktori impor read-only ``~/.orca/bots`` (dapat disuntik lewat monkeypatch di tes)."""
    return Path.home() / ".orca" / "bots"


def _compact_bot(bot: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": bot["id"],
        "slug": bot["slug"],
        "name": bot["name"],
        "role_tag": bot["role_tag"],
        "is_boss": bot["is_boss"],
        "archived": bot["archived"],
        "color_from": bot["color_from"],
        "color_to": bot["color_to"],
        "avatar_kind": bot["avatar_kind"],
        "avatar_ref": bot["avatar_ref"],
        "avatar_poster_ref": bot["avatar_poster_ref"],
        "avatar_mime": bot["avatar_mime"],
        "avatar_meta": bot["avatar_meta"],
    }


def _team_summary(team: dict[str, Any], *, include_archived_bots: bool = False) -> dict[str, Any]:
    team_bots = bots.list_bots(team_id=team["id"], include_archived=include_archived_bots)
    active_bots = [b for b in team_bots if not b["archived"]]
    boss = next((b for b in active_bots if b["is_boss"]), None)
    return {
        **team,
        "boss_id": boss["id"] if boss else None,
        "bot_count": len(active_bots),
        "non_boss_count": sum(1 for b in active_bots if not b["is_boss"]),
        "bots": [_compact_bot(b) for b in team_bots],
    }


def _has_secret_content(text: str) -> bool:
    if not text:
        return False
    return bool(secret_patterns.find_secrets(text, allow_placeholders=False) or redact_secrets(text) != text)


def _has_traversal_token(raw: str) -> bool:
    return "\x00" in raw or "/" in raw or "\\" in raw or ":" in raw or ".." in raw


# --- skema request Pydantic ----------------------------------------------------------------------------------------


class TeamCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    slug: str = Field(min_length=1, max_length=32)
    name: str = Field(min_length=1, max_length=80)
    description: str = Field(default="", max_length=500)
    color_from: str = Field(default="#636366", max_length=32)
    color_to: str = Field(default="#aeaeb2", max_length=32)
    avatar_kind: str = Field(default="initials", max_length=20)
    avatar_ref: Optional[str] = Field(default=None, max_length=128)
    avatar_poster_ref: Optional[str] = Field(default=None, max_length=128)
    avatar_mime: Optional[str] = Field(default=None, max_length=64)
    avatar_meta: Optional[dict[str, Any]] = None
    pinned: bool = True
    sidebar_order: int = 0
    default_engine: str = Field(default="works", max_length=40)
    default_model: Optional[str] = Field(default=None, max_length=100)
    default_style: str = Field(default="balanced", max_length=20)
    default_work_mode: str = Field(default="manual", max_length=20)
    allowed_folders: list[str] = Field(default_factory=list)
    allowed_tools: list[str] = Field(default_factory=list)
    allowed_skills: list[str] = Field(default_factory=list)
    allowed_mcp: list[str] = Field(default_factory=list)
    max_usd_per_month: Optional[float] = None
    muted: bool = False
    quiet_hours: Optional[dict[str, Any]] = None
    channel_routes: dict[str, Any] = Field(default_factory=dict)
    boss_soul: Optional[str] = Field(default=None, max_length=65536)


class TeamUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    slug: Optional[str] = Field(default=None, min_length=1, max_length=32)
    name: Optional[str] = Field(default=None, min_length=1, max_length=80)
    description: Optional[str] = Field(default=None, max_length=500)
    color_from: Optional[str] = Field(default=None, max_length=32)
    color_to: Optional[str] = Field(default=None, max_length=32)
    avatar_kind: Optional[str] = Field(default=None, max_length=20)
    avatar_ref: Optional[str] = Field(default=None, max_length=128)
    avatar_poster_ref: Optional[str] = Field(default=None, max_length=128)
    avatar_mime: Optional[str] = Field(default=None, max_length=64)
    avatar_meta: Optional[dict[str, Any]] = None
    pinned: Optional[bool] = None
    sidebar_order: Optional[int] = None
    archived: Optional[bool] = None
    default_engine: Optional[str] = Field(default=None, max_length=40)
    default_model: Optional[str] = Field(default=None, max_length=100)
    default_style: Optional[str] = Field(default=None, max_length=20)
    default_work_mode: Optional[str] = Field(default=None, max_length=20)
    allowed_folders: Optional[list[str]] = None
    allowed_tools: Optional[list[str]] = None
    allowed_skills: Optional[list[str]] = None
    allowed_mcp: Optional[list[str]] = None
    max_usd_per_month: Optional[float] = None
    muted: Optional[bool] = None
    quiet_hours: Optional[dict[str, Any]] = None
    channel_routes: Optional[dict[str, Any]] = None


class TeamDocUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    content: str = Field(max_length=bot_teams.TEAM_NOTES_MAX_CHARS)


class LineWrite(BaseModel):
    """Satu baris MEMORY Bot atau catatan Team (31e.11b1); batas per entri MEMORY dicek store."""

    model_config = ConfigDict(extra="forbid")

    text: str = Field(min_length=1, max_length=bot_teams.TEAM_NOTES_MAX_CHARS)
    expected_version: int = Field(ge=0)


class TeamImportMarkdownRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    markdown: str = Field(min_length=1, max_length=MAX_MARKDOWN_IMPORT_CHARS)
    slug: Optional[str] = Field(default=None, min_length=1, max_length=32)
    name: Optional[str] = Field(default=None, min_length=1, max_length=80)
    pinned: bool = True


class OrcaImportRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    slug: str = Field(min_length=1, max_length=128)
    target_slug: Optional[str] = Field(default=None, min_length=1, max_length=32)
    name: Optional[str] = Field(default=None, min_length=1, max_length=80)


# --- serialisasi & parser templat `.md` (tanpa dependensi eksternal) -----------------------------------------------


def _fence_for(text: str) -> str:
    longest = max((len(match.group(0)) for match in re.finditer(r"`+", text)), default=2)
    return "`" * max(3, longest + 1)


def _dump_scalar(value: Any) -> str:
    return json.dumps(value, ensure_ascii=False)


def _parse_scalar(raw: str) -> Any:
    text = raw.strip()
    if text == "":
        return ""
    if text[0] in ('"', "[", "{"):
        return json.loads(text)
    lowered = text.lower()
    if lowered in ("null", "none", "~"):
        return None
    if lowered == "true":
        return True
    if lowered == "false":
        return False
    if re.fullmatch(r"-?\d+", text):
        return int(text)
    if re.fullmatch(r"-?\d+\.\d+", text):
        return float(text)
    return text


def _shared_text(text: str) -> str:
    """Teks yang keluar lewat Export: rahasia berbentuk dikenal dan kredensial (35.9 B5) disamarkan."""
    return secret_patterns.mask_credentials(redact_secrets(text))


def _export_team_markdown(team: dict[str, Any], team_bots: list[dict[str, Any]]) -> str:
    """Bangun dokumen templat `.md` bersih tanpa MEMORY, catatan tim, folder lokal, kanal, atau rahasia."""
    safe_mode = "auto" if team.get("default_work_mode") == "full_access" else team.get("default_work_mode", "manual")
    lines = [
        "---",
        f"schema: {_dump_scalar(TEMPLATE_SCHEMA)}",
        f"slug: {_dump_scalar(team['slug'])}",
        f"name: {_dump_scalar(_shared_text(team['name']))}",
        f"description: {_dump_scalar(_shared_text(team['description']))}",
        f"color_from: {_dump_scalar(team['color_from'])}",
        f"color_to: {_dump_scalar(team['color_to'])}",
        f"default_engine: {_dump_scalar(team['default_engine'])}",
        f"default_model: {_dump_scalar(team['default_model'])}",
        f"default_style: {_dump_scalar(team['default_style'])}",
        f"default_work_mode: {_dump_scalar(safe_mode)}",
        f"allowed_tools: {_dump_scalar(team['allowed_tools'])}",
        f"allowed_skills: {_dump_scalar(team['allowed_skills'])}",
        f"allowed_mcp: {_dump_scalar(team['allowed_mcp'])}",
        f"max_usd_per_month: {_dump_scalar(team['max_usd_per_month'])}",
        f"muted: {_dump_scalar(bool(team['muted']))}",
        "---",
        "",
    ]

    for bot in team_bots:
        if bot.get("archived"):
            continue
        soul_doc = bots.get_bot_doc(bot["id"], "soul")
        soul_text = _shared_text((soul_doc["content"] if soul_doc else "").replace("\r\n", "\n"))
        bot_mode = bot.get("work_mode_override")
        if bot_mode == "full_access":
            bot_mode = "auto"
        lines.extend([
            f"## Bot: {bot['slug']}",
            f"- name: {_dump_scalar(_shared_text(bot['name']))}",
            f"- role_tag: {_dump_scalar(bot['role_tag'])}",
            f"- is_boss: {_dump_scalar(bool(bot['is_boss']))}",
            f"- description: {_dump_scalar(_shared_text(bot['description']))}",
            f"- color_from: {_dump_scalar(bot['color_from'])}",
            f"- color_to: {_dump_scalar(bot['color_to'])}",
            f"- engine_override: {_dump_scalar(bot['engine_override'])}",
            f"- model_override: {_dump_scalar(bot['model_override'])}",
            f"- style_override: {_dump_scalar(bot['style_override'])}",
            f"- work_mode_override: {_dump_scalar(bot_mode)}",
            f"- allowed_tools_override: {_dump_scalar(bot['allowed_tools_override'])}",
            f"- allowed_skills_override: {_dump_scalar(bot['allowed_skills_override'])}",
            f"- allowed_mcp_override: {_dump_scalar(bot['allowed_mcp_override'])}",
            f"- max_usd_per_month_override: {_dump_scalar(bot['max_usd_per_month_override'])}",
            "",
            "### SOUL",
        ])
        fence = _fence_for(soul_text)
        lines.append(f"{fence}markdown")
        if soul_text:
            lines.append(soul_text)
        lines.extend([fence, ""])

    return "\n".join(lines).rstrip() + "\n"


def _parse_team_markdown(markdown: str) -> tuple[dict[str, Any], list[dict[str, Any]], list[str]]:
    text = markdown.replace("\r\n", "\n")
    lines = text.split("\n")
    if not lines or lines[0].strip() != "---":
        raise ValueError("invalid_template_frontmatter")
    end_idx = next((idx for idx in range(1, len(lines)) if lines[idx].strip() == "---"), None)
    if end_idx is None:
        raise ValueError("invalid_template_frontmatter")

    warnings: list[str] = []
    team_meta: dict[str, Any] = {}
    for raw_line in lines[1:end_idx]:
        stripped = raw_line.strip()
        if not stripped or stripped.startswith("#"):
            continue
        if ":" not in stripped:
            raise ValueError("invalid_template_frontmatter")
        key, raw_val = stripped.split(":", 1)
        key = key.strip()
        try:
            value = _parse_scalar(raw_val)
        except json.JSONDecodeError:
            raise ValueError("invalid_template_value") from None
        if key in ("allowed_folders", "channel_routes", "quiet_hours"):
            warnings.append(f"team_field_ignored:{key}")
            continue
        if key not in _IMPORT_TEAM_ALLOWED_KEYS:
            raise ValueError(f"unknown_template_field:{key}")
        team_meta[key] = value

    schema = team_meta.pop("schema", TEMPLATE_SCHEMA)
    if schema != TEMPLATE_SCHEMA:
        raise ValueError("invalid_template_schema")

    parsed_bots: list[dict[str, Any]] = []
    idx = end_idx + 1
    while idx < len(lines):
        line = lines[idx]
        if not line.strip():
            idx += 1
            continue
        match = _BOT_SECTION_RE.match(line)
        if match is None:
            raise ValueError("invalid_template_section")
        bot_slug = match.group(1).strip()
        if _has_traversal_token(bot_slug):
            raise ValueError("path_traversal_forbidden")
        bot_meta: dict[str, Any] = {"slug": bot_slug, "soul": ""}
        idx += 1
        in_soul = False
        while idx < len(lines):
            cur = lines[idx]
            if _BOT_SECTION_RE.match(cur):
                break
            if not cur.strip():
                idx += 1
                continue
            if cur.strip() == "### SOUL":
                in_soul = True
                idx += 1
                if idx < len(lines):
                    fence_match = _FENCE_OPEN_RE.match(lines[idx])
                    if fence_match:
                        fence = fence_match.group(1)
                        idx += 1
                        soul_lines: list[str] = []
                        while idx < len(lines) and lines[idx].strip() != fence:
                            soul_lines.append(lines[idx])
                            idx += 1
                        if idx >= len(lines):
                            raise ValueError("unclosed_soul_fence")
                        idx += 1
                        bot_meta["soul"] = "\n".join(soul_lines)
                        continue
                plain_lines: list[str] = []
                while idx < len(lines) and not _BOT_SECTION_RE.match(lines[idx]):
                    plain_lines.append(lines[idx])
                    idx += 1
                bot_meta["soul"] = "\n".join(plain_lines).strip()
                break
            if in_soul or not cur.startswith("- ") or ":" not in cur:
                raise ValueError("invalid_template_bot_field")
            key, raw_val = cur[2:].split(":", 1)
            key = key.strip()
            try:
                value = _parse_scalar(raw_val)
            except json.JSONDecodeError:
                raise ValueError("invalid_template_value") from None
            if key in ("memory", "allowed_folders_override", "avatar_ref", "avatar_poster_ref", "avatar_kind", "avatar_mime", "inherit_global"):
                warnings.append(f"bot_field_ignored:{bot_slug}:{key}")
                idx += 1
                continue
            if key not in _IMPORT_BOT_ALLOWED_KEYS:
                raise ValueError(f"unknown_template_bot_field:{key}")
            bot_meta[key] = value
            idx += 1
        parsed_bots.append(bot_meta)
        if len(parsed_bots) > MAX_IMPORT_BOTS:
            raise ValueError("too_many_bots_in_template")

    return team_meta, parsed_bots, warnings


def _read_orca_file(base_resolved: Path, target_dir: Path, filename: str, max_bytes: int) -> Optional[str]:
    """Baca satu berkas non-rahasia, non-symlink langsung di dalam ``target_dir``."""
    if _has_traversal_token(filename) or permissions.is_secret_filename(filename):
        raise ValueError("path_traversal_forbidden")
    candidate = target_dir / filename
    if not candidate.exists() and not permissions.is_link_like(candidate):
        return None
    if permissions.is_link_like(candidate):
        raise ValueError("path_traversal_forbidden")
    resolved = candidate.resolve()
    if not permissions._is_within(str(resolved), str(base_resolved)) or resolved.parent != target_dir:
        raise ValueError("path_traversal_forbidden")
    if not resolved.is_file():
        return None
    size = resolved.stat().st_size
    if size > max_bytes:
        raise ValueError("orca_file_too_large")
    raw = resolved.read_bytes()
    if b"\x00" in raw[:4096]:
        raise ValueError("orca_binary_file_rejected")
    return raw.decode("utf-8", errors="replace").replace("\r\n", "\n")


# --- endpoints -----------------------------------------------------------------------------------------------------


@router.get("/api/bot-teams")
async def list_bot_teams(include_archived: bool = Query(default=False)) -> dict[str, Any]:
    def work() -> dict[str, Any]:
        teams = bot_teams.list_teams(include_archived=include_archived)
        return {"teams": [_team_summary(team, include_archived_bots=include_archived) for team in teams]}

    return await asyncio.to_thread(work)


@router.post("/api/bot-teams", status_code=201)
async def create_bot_team(request: Request, body: TeamCreate) -> dict[str, Any]:
    channel = request_channel(request)
    check_remote_full_access(request, body.default_work_mode)

    def work() -> dict[str, Any]:
        team = bot_teams.create_team(**body.model_dump())
        boss = bots.get_team_boss(team["id"])
        audit_write(
            "bot_team:create",
            "buat tim bot",
            {
                "team_id": team["id"],
                "slug": team["slug"],
                "default_work_mode": team["default_work_mode"],
                "folder_count": len(team["allowed_folders"]),
                "tool_count": len(team["allowed_tools"]),
                "skill_count": len(team["allowed_skills"]),
                "mcp_count": len(team["allowed_mcp"]),
            },
            channel=channel,
        )
        return {"team": _team_summary(team), "boss": boss}

    try:
        return await asyncio.to_thread(work)
    except Exception as exc:  # noqa: BLE001
        raise_store_error(exc)


class TeamDraftRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    description: str = Field(max_length=20_000)


class TeamFromDraft(BaseModel):
    model_config = ConfigDict(extra="forbid")

    draft: dict[str, Any]  # divalidasi ulang penuh oleh bot_team_drafter.save_draft


@router.post("/api/bot-teams/draft")
async def draft_bot_team(body: TeamDraftRequest) -> dict[str, Any]:
    """Draf Tim dari deskripsi (35.6d, TB-10). Tidak menulis apa pun."""
    try:
        return await asyncio.wait_for(
            asyncio.to_thread(bot_team_drafter.generate_draft, body.description),
            timeout=bot_team_drafter.TIMEOUT_SECONDS,
        )
    except asyncio.TimeoutError:  # shortcut: utas panggilan model tetap selesai sendiri; tidak ada tulis DB, jadi aman
        raise api_error(504, "draft_timeout", "The draft took too long. Try again.") from None
    except bot_team_drafter.DraftError as exc:
        raise api_error(exc.status_code, exc.code, exc.message) from None


@router.post("/api/bot-teams/from-draft", status_code=201)
async def create_bot_team_from_draft(request: Request, body: TeamFromDraft) -> dict[str, Any]:
    """Simpan sekali draf yang sudah ditinjau pemilik: Team + Boss + semua bot atomik."""
    channel = request_channel(request)

    def work() -> dict[str, Any]:
        team_id, count = bot_team_drafter.save_draft(body.draft)
        team = bot_teams.get_team(team_id)
        audit_write(
            "bot_team:create_from_draft",
            "buat tim bot dari draf",
            {"team_id": team_id, "slug": team["slug"], "bot_count": count, "default_work_mode": team["default_work_mode"]},
            channel=channel,
        )
        return {"team": _team_summary(team), "boss": bots.get_team_boss(team_id)}

    try:
        return await asyncio.to_thread(work)
    except bot_team_drafter.DraftError as exc:
        raise api_error(exc.status_code, exc.code, exc.message) from None
    except Exception as exc:  # noqa: BLE001
        raise_store_error(exc)


class TemplateUse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    team_id: Optional[str] = Field(default=None, max_length=64)  # wajib untuk templat Bot; kosong untuk templat Tim


@router.get("/api/bot-templates")
async def list_bot_templates() -> dict[str, Any]:
    return await asyncio.to_thread(bot_templates.listing)


@router.post("/api/bot-templates/{template_id}/use", status_code=201)
async def use_bot_template(request: Request, template_id: str, body: TemplateUse) -> dict[str, Any]:
    """Salin sekali templat bawaan (35.8b). Klien hanya mengirim ID; jadwal selalu dibuat dalam keadaan mati."""
    channel = request_channel(request)

    def work() -> dict[str, Any]:
        if body.team_id:
            new_bot_id, warnings = bot_templates.use_bot(template_id, body.team_id)
            audit_write(
                "bot_team:use_bot_template",
                "buat bot dari templat",
                {"team_id": body.team_id, "bot_id": new_bot_id, "template_id": template_id},
                channel=channel,
            )
            return {"bot": bots.get_bot(new_bot_id), "warnings": warnings}
        team_id, count, warnings = bot_templates.use_team(template_id)
        audit_write(
            "bot_team:use_team_template",
            "buat tim bot dari templat",
            {"team_id": team_id, "bot_count": count, "template_id": template_id},
            channel=channel,
        )
        return {"team": _team_summary(bot_teams.get_team(team_id)), "boss": bots.get_team_boss(team_id), "warnings": warnings}

    try:
        return await asyncio.to_thread(work)
    except bot_team_drafter.DraftError as exc:
        raise api_error(exc.status_code, exc.code, exc.message) from None
    except Exception as exc:  # noqa: BLE001
        raise_store_error(exc)


@router.post("/api/bot-teams/import-markdown", status_code=201)
async def import_bot_team_markdown(request: Request, body: TeamImportMarkdownRequest) -> dict[str, Any]:
    channel = request_channel(request)

    def work() -> dict[str, Any]:
        team_meta, parsed_bots, warnings = _parse_team_markdown(body.markdown)
        raw_slug = body.slug if body.slug is not None else team_meta.get("slug")
        if isinstance(raw_slug, str) and _has_traversal_token(raw_slug):
            raise ValueError("path_traversal_forbidden")
        slug = bot_teams.validate_slug(raw_slug)
        name = bot_teams.validate_name(body.name if body.name is not None else team_meta.get("name") or slug)
        description = bot_teams.validate_description(team_meta.get("description") or "")

        # TB-10: impor tidak pernah boleh menyalakan full_access.
        raw_mode = team_meta.get("default_work_mode") or "manual"
        if raw_mode == "full_access":
            raw_mode = "auto"
            warnings.append("default_work_mode_downgraded:full_access->auto")
        if raw_mode not in bot_teams.VALID_WORK_MODES:
            raise ValueError("invalid_default_work_mode")

        # Tolak bila teks profil atau SOUL memuat pola rahasia.
        if _has_secret_content(name) or _has_secret_content(description):
            raise ValueError("secret_detected_in_import")
        for bot_spec in parsed_bots:
            bot_policy_slug = bot_spec["slug"]
            if _has_traversal_token(bot_policy_slug):
                raise ValueError("path_traversal_forbidden")
            bot_teams.validate_slug(bot_policy_slug)
            if _has_secret_content(str(bot_spec.get("name") or "")) or _has_secret_content(str(bot_spec.get("description") or "")) or _has_secret_content(str(bot_spec.get("soul") or "")):
                raise ValueError("secret_detected_in_import")

        team_tools = bot_teams.validate_string_list(team_meta.get("allowed_tools") or [], "allowed_tools") or []
        team_skills = bot_teams.validate_string_list(team_meta.get("allowed_skills") or [], "allowed_skills") or []
        team_mcp = bot_teams.validate_string_list(team_meta.get("allowed_mcp") or [], "allowed_mcp") or []
        team_mode_rank = bot_policy.WORK_MODE_ORDER[raw_mode]
        team_budget = bot_teams.validate_positive_float(team_meta.get("max_usd_per_month"), "max_usd_per_month")

        boss_spec = next((b for b in parsed_bots if b.get("is_boss") is True or b["slug"] == "boss"), None)
        boss_soul = boss_spec.get("soul") if boss_spec and boss_spec.get("soul") else None

        team = bot_teams.create_team(
            slug,
            name,
            description=description,
            color_from=str(team_meta.get("color_from") or "#636366"),
            color_to=str(team_meta.get("color_to") or "#aeaeb2"),
            avatar_kind="initials",
            pinned=body.pinned,
            default_engine=str(team_meta.get("default_engine") or "works"),
            default_model=team_meta.get("default_model"),
            default_style=str(team_meta.get("default_style") or "balanced"),
            default_work_mode=raw_mode,
            allowed_folders=[],
            allowed_tools=team_tools,
            allowed_skills=team_skills,
            allowed_mcp=team_mcp,
            max_usd_per_month=team_budget,
            muted=bool(team_meta.get("muted", False)),
            boss_soul=boss_soul,
        )

        created_bots: list[dict[str, Any]] = []
        boss = bots.get_team_boss(team["id"])
        if boss is not None:
            if boss_spec is not None:
                boss_updates: dict[str, Any] = {}
                if boss_spec.get("name"):
                    boss_updates["name"] = boss_spec["name"]
                if boss_spec.get("description") is not None:
                    boss_updates["description"] = boss_spec["description"]
                if boss_spec.get("color_from"):
                    boss_updates["color_from"] = boss_spec["color_from"]
                if boss_spec.get("color_to"):
                    boss_updates["color_to"] = boss_spec["color_to"]
                if boss_spec.get("engine_override") is not None:
                    boss_updates["engine_override"] = boss_spec["engine_override"]
                if boss_spec.get("model_override") is not None:
                    boss_updates["model_override"] = boss_spec["model_override"]
                if boss_spec.get("style_override") is not None:
                    boss_updates["style_override"] = boss_spec["style_override"]
                b_mode = boss_spec.get("work_mode_override")
                if b_mode == "full_access":
                    b_mode = "auto"
                    warnings.append("bot_work_mode_downgraded:boss:full_access->auto")
                if b_mode is not None:
                    if b_mode not in bot_teams.VALID_WORK_MODES:
                        raise ValueError("invalid_work_mode_override")
                    if bot_policy.WORK_MODE_ORDER[b_mode] > team_mode_rank:
                        b_mode = raw_mode
                        warnings.append(f"bot_work_mode_clamped:boss->{raw_mode}")
                    boss_updates["work_mode_override"] = b_mode
                if boss_updates:
                    boss = bots.update_bot(boss["id"], boss_updates) or boss
            created_bots.append(boss)

        team_tools_set = set(team_tools)
        team_skills_set = set(team_skills)
        team_mcp_set = set(team_mcp)

        for bot_spec in parsed_bots:
            if bot_spec is boss_spec:
                continue
            b_slug = bot_spec["slug"]
            b_name = bot_spec.get("name") or b_slug
            b_mode = bot_spec.get("work_mode_override")
            if b_mode == "full_access":
                b_mode = "auto"
                warnings.append(f"bot_work_mode_downgraded:{b_slug}:full_access->auto")
            if b_mode is not None:
                if b_mode not in bot_teams.VALID_WORK_MODES:
                    raise ValueError("invalid_work_mode_override")
                if bot_policy.WORK_MODE_ORDER[b_mode] > team_mode_rank:
                    b_mode = raw_mode
                    warnings.append(f"bot_work_mode_clamped:{b_slug}->{raw_mode}")

            def _clamp_list(field_key: str, allowed_set: set[str]) -> Optional[list[str]]:
                raw_list = bot_spec.get(field_key)
                if raw_list is None:
                    return None
                validated = bot_teams.validate_string_list(raw_list, field_key) or []
                kept = [item for item in validated if item in allowed_set]
                if len(kept) != len(validated):
                    warnings.append(f"bot_override_clamped:{b_slug}:{field_key}")
                return kept

            b_budget = bot_teams.validate_positive_float(
                bot_spec.get("max_usd_per_month_override"), "max_usd_per_month_override"
            )
            if b_budget is not None and team_budget is not None and b_budget > team_budget:
                b_budget = team_budget
                warnings.append(f"bot_budget_clamped:{b_slug}")

            created_bots.append(
                bots.create_bot(
                    team["id"],
                    b_slug,
                    b_name,
                    role_tag=str(bot_spec.get("role_tag") or "umum"),
                    description=str(bot_spec.get("description") or ""),
                    is_boss=False,
                    color_from=str(bot_spec.get("color_from") or team["color_from"]),
                    color_to=str(bot_spec.get("color_to") or team["color_to"]),
                    avatar_kind="initials",
                    inherit_global=False,
                    engine_override=bot_spec.get("engine_override"),
                    model_override=bot_spec.get("model_override"),
                    style_override=bot_spec.get("style_override"),
                    work_mode_override=b_mode,
                    allowed_folders_override=None,
                    allowed_tools_override=_clamp_list("allowed_tools_override", team_tools_set),
                    allowed_skills_override=_clamp_list("allowed_skills_override", team_skills_set),
                    allowed_mcp_override=_clamp_list("allowed_mcp_override", team_mcp_set),
                    max_usd_per_month_override=b_budget,
                    soul=str(bot_spec.get("soul") or ""),
                    memory="",
                    doc_source="import",
                )
            )

        audit_write(
            "bot_team:import_markdown",
            "impor templat tim bot",
            {
                "team_id": team["id"],
                "slug": team["slug"],
                "bot_count": len(created_bots),
                "warning_count": len(warnings),
            },
            channel=channel,
        )
        return {"team": _team_summary(team), "bots": created_bots, "warnings": warnings}

    try:
        return await asyncio.to_thread(work)
    except Exception as exc:  # noqa: BLE001
        raise_store_error(exc)


@router.get("/api/bot-policy-options")
async def get_bot_policy_options() -> dict[str, Any]:
    """Pilihan global untuk editor izin Tim/Bot di Settings."""

    def work() -> dict[str, Any]:
        servers = bot_policy.global_enabled_mcp() - set(bot_policy._mcp_tool_server_map())
        return {
            "tools": sorted(bot_policy.global_enabled_tools()),
            "skills": sorted(bot_policy.global_enabled_skills()),
            "mcp": sorted(servers),
            "folders": sorted(str(row["path"]) for row in audit.list_folders()),
        }

    return await asyncio.to_thread(work)


@router.get("/api/bot-teams/{team_id}")
async def get_bot_team(team_id: str) -> dict[str, Any]:
    def work() -> dict[str, Any]:
        team = bot_teams.get_team(team_id)
        if team is None:
            raise ValueError("team_not_found")
        notes = bot_teams.get_team_notes(team_id)
        team_bots = bots.list_bots(team_id=team_id, include_archived=True)
        return {
            "team": _team_summary(team, include_archived_bots=True),
            "docs": {"notes": notes},
            "bots": team_bots,
            "ignored": bot_policy.team_ignored(team),
        }

    try:
        return await asyncio.to_thread(work)
    except Exception as exc:  # noqa: BLE001
        raise_store_error(exc)


@router.get("/api/bot-teams/{team_id}/boss")
async def get_bot_team_boss(request: Request, team_id: str) -> dict[str, Any]:
    channel = request_channel(request)

    def work() -> dict[str, Any]:
        team = bot_teams.get_team(team_id)
        if team is None:
            raise ValueError("team_not_found")
        boss = bots.get_team_boss(team_id)
        if boss is None:
            raise ValueError("boss_not_found")
        policy_meta: Optional[dict[str, Any]] = None
        effective: Optional[bot_policy.EffectiveBotPolicy] = None
        if not team["archived"]:
            try:
                effective = bot_policy.resolve(team_id, boss["id"], channel=channel)
                if effective is not None:
                    policy_meta = effective.to_metadata()
            except bot_policy.BotPolicyError:
                policy_meta = None
        autonomy = bot_policy.boss_autonomy_mode(effective).to_dict()
        return {
            "boss": boss,
            "policy": policy_meta,
            "autonomy": autonomy,
            "docs": {"soul": bots.get_bot_doc(boss["id"], "soul")},
        }

    try:
        return await asyncio.to_thread(work)
    except Exception as exc:  # noqa: BLE001
        raise_store_error(exc)


@router.patch("/api/bot-teams/{team_id}")
async def patch_bot_team(request: Request, team_id: str, body: TeamUpdate) -> dict[str, Any]:
    channel = request_channel(request)
    changes = body.model_dump(exclude_unset=True)
    if "default_work_mode" in changes and changes["default_work_mode"] is not None:
        check_remote_full_access(request, changes["default_work_mode"])

    def work() -> dict[str, Any]:
        current = bot_teams.get_team(team_id)
        if current is None:
            raise ValueError("team_not_found")
        if current["is_default"] and "slug" in changes and changes["slug"] != current["slug"]:
            raise ValueError("default_team_protected")
        updated = bot_teams.update_team(team_id, changes)
        if updated is None:
            raise ValueError("team_not_found")
        audit_write(
            "bot_team:update",
            "ubah tim bot",
            {
                "team_id": team_id,
                "fields": sorted(changes.keys()),
                "default_work_mode": updated["default_work_mode"] if "default_work_mode" in changes else None,
            },
            channel=channel,
        )
        return {"team": _team_summary(updated)}

    try:
        return await asyncio.to_thread(work)
    except Exception as exc:  # noqa: BLE001
        raise_store_error(exc)


@router.delete("/api/bot-teams/{team_id}")
async def delete_bot_team(request: Request, team_id: str, hard: bool = Query(default=False)) -> dict[str, Any]:
    channel = request_channel(request)

    def work() -> dict[str, Any]:
        if hard:
            if not bot_teams.delete_team(team_id):
                raise ValueError("team_not_found")
        else:
            archived = bot_teams.archive_team(team_id)
            if archived is None:
                raise ValueError("team_not_found")
        audit_write(
            "bot_team:delete",
            "arsip/hapus tim bot",
            {"team_id": team_id, "hard": hard},
            channel=channel,
        )
        return {"ok": True, "team_id": team_id, "archived": not hard, "deleted": hard}

    try:
        return await asyncio.to_thread(work)
    except Exception as exc:  # noqa: BLE001
        raise_store_error(exc)


@router.get("/api/bot-teams/{team_id}/docs/{kind}")
async def get_bot_team_doc(team_id: str, kind: str) -> dict[str, Any]:
    if kind != "notes":
        raise api_error(400, "invalid_doc_kind", "Invalid team document kind.")

    def work() -> dict[str, Any]:
        doc = bot_teams.get_team_notes(team_id)
        if doc is None:
            raise ValueError("team_not_found")
        return {"doc": doc}

    try:
        return await asyncio.to_thread(work)
    except Exception as exc:  # noqa: BLE001
        raise_store_error(exc)


@router.put("/api/bot-teams/{team_id}/docs/{kind}")
async def put_bot_team_doc(request: Request, team_id: str, kind: str, body: TeamDocUpdate) -> dict[str, Any]:
    if kind != "notes":
        raise api_error(400, "invalid_doc_kind", "Invalid team document kind.")
    channel = request_channel(request)

    def work() -> dict[str, Any]:
        doc = bot_teams.set_team_notes(team_id, body.content)
        audit_write(
            "bot_team:doc_update",
            "perbarui catatan tim bot",
            {"team_id": team_id, "doc_kind": kind, "version": doc["version"], "length": len(doc["content"])},
            channel=channel,
        )
        return {"doc": doc}

    try:
        return await asyncio.to_thread(work)
    except Exception as exc:  # noqa: BLE001
        raise_store_error(exc)


# --- catatan Team per baris (31e.11b1): hanya desktop ---------------------------------------------------------------


async def _note_lines(request: Request, team_id: str, work: Callable[[], Any], audited: bool = False) -> dict[str, Any]:
    if request_channel(request) != "desktop":
        raise api_error(403, "desktop_only", "This can only be done in the Works desktop app.")

    def run() -> dict[str, Any]:
        result = work()
        if audited:
            doc = bot_teams.get_team_notes(team_id)
            audit_write(
                "bot_team:doc_update",
                "perbarui catatan tim bot",
                {"team_id": team_id, "doc_kind": "notes", "version": doc["version"], "length": len(doc["content"])},
            )
        return result

    try:
        return await asyncio.to_thread(run)
    except Exception as exc:  # noqa: BLE001
        raise_store_error(exc)


@router.get("/api/bot-teams/{team_id}/note-lines")
async def list_team_note_lines(request: Request, team_id: str) -> dict[str, Any]:
    return await _note_lines(request, team_id, lambda: bot_lines.owner_lines("team", team_id))


@router.post("/api/bot-teams/{team_id}/note-lines", status_code=201)
async def add_team_note_line(request: Request, team_id: str, body: LineWrite) -> dict[str, Any]:
    return await _note_lines(request, team_id, lambda: bot_lines.owner_change("team", team_id, None, body.text, body.expected_version), audited=True)


@router.put("/api/bot-teams/{team_id}/note-lines/{key}")
async def edit_team_note_line(request: Request, team_id: str, key: str, body: LineWrite) -> dict[str, Any]:
    return await _note_lines(request, team_id, lambda: bot_lines.owner_change("team", team_id, key, body.text, body.expected_version), audited=True)


@router.delete("/api/bot-teams/{team_id}/note-lines/{key}")
async def delete_team_note_line(request: Request, team_id: str, key: str, expected_version: int = Query(ge=0)) -> dict[str, Any]:
    return await _note_lines(request, team_id, lambda: bot_lines.owner_change("team", team_id, key, None, expected_version), audited=True)


@router.put("/api/bot-teams/{team_id}/note-lines/{key}/pin")
async def pin_team_note_line(request: Request, team_id: str, key: str) -> dict[str, Any]:
    return await _note_lines(request, team_id, lambda: bot_lines.owner_pin("team", team_id, key, True))


@router.delete("/api/bot-teams/{team_id}/note-lines/{key}/pin")
async def unpin_team_note_line(request: Request, team_id: str, key: str) -> dict[str, Any]:
    return await _note_lines(request, team_id, lambda: bot_lines.owner_pin("team", team_id, key, False))


@router.get("/api/bot-teams/{team_id}/export")
async def export_bot_team_markdown(team_id: str) -> PlainTextResponse:
    def work() -> tuple[str, str]:
        team = bot_teams.get_team(team_id)
        if team is None:
            raise ValueError("team_not_found")
        team_bots = bots.list_bots(team_id=team_id, include_archived=False)
        return team["slug"], _export_team_markdown(team, team_bots)

    try:
        slug, content = await asyncio.to_thread(work)
    except Exception as exc:  # noqa: BLE001
        raise_store_error(exc)

    safe_slug = re.sub(r"[^a-z0-9-]", "-", slug)[:32] or "team"
    return PlainTextResponse(
        content=content,
        media_type="text/markdown; charset=utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="{safe_slug}.md"',
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.post("/api/bot-teams/{team_id}/import-orca", status_code=201)
async def import_orca_bot(request: Request, team_id: str, body: OrcaImportRequest) -> dict[str, Any]:
    channel = request_channel(request)

    def work() -> dict[str, Any]:
        team = bot_teams.get_team(team_id)
        if team is None:
            raise ValueError("team_not_found")
        if team["archived"]:
            raise ValueError("team_archived")

        raw_slug = body.slug
        if _has_traversal_token(raw_slug) or raw_slug != raw_slug.strip():
            raise ValueError("path_traversal_forbidden")
        orca_slug = bot_teams.validate_slug(raw_slug)

        base = orca_bots_root()
        if not base.exists() or not base.is_dir():
            raise ValueError("orca_bots_not_found")
        base_resolved = base.resolve()

        candidate = base / orca_slug
        if permissions.is_link_like(candidate):
            raise ValueError("path_traversal_forbidden")
        target_dir = candidate.resolve()
        if not permissions._is_within(str(target_dir), str(base_resolved)) or target_dir.parent != base_resolved:
            raise ValueError("path_traversal_forbidden")
        if not target_dir.is_dir():
            raise ValueError("orca_bot_not_found")

        warnings: list[str] = []
        soul_text = _read_orca_file(base_resolved, target_dir, "SOUL.md", MAX_ORCA_SOUL_BYTES) or ""
        if soul_text and _has_secret_content(soul_text):
            soul_text = ""
            warnings.append("soul_skipped_contains_secret")

        profile_raw = _read_orca_file(base_resolved, target_dir, "profile.json", MAX_ORCA_PROFILE_BYTES)
        if profile_raw is None:
            profile_raw = _read_orca_file(base_resolved, target_dir, "bot.json", MAX_ORCA_PROFILE_BYTES)
        profile_data: dict[str, Any] = {}
        if profile_raw is not None:
            try:
                loaded = json.loads(profile_raw)
            except json.JSONDecodeError:
                raise ValueError("invalid_orca_profile") from None
            if not isinstance(loaded, dict):
                raise ValueError("invalid_orca_profile")
            for key, value in loaded.items():
                if key not in _ORCA_PROFILE_KEYS:
                    continue
                profile_data[key] = value

        dest_slug = bot_teams.validate_slug(body.target_slug if body.target_slug is not None else orca_slug)
        raw_name = body.name if body.name is not None else (profile_data.get("name") or orca_slug)
        dest_name = bot_teams.validate_name(raw_name)
        dest_desc = bot_teams.validate_description(str(profile_data.get("description") or ""))
        if _has_secret_content(dest_name) or _has_secret_content(dest_desc):
            raise ValueError("secret_detected_in_import")

        raw_mode = profile_data.get("work_mode_override")
        if raw_mode is None:
            raw_mode = profile_data.get("work_mode")
        team_rank = bot_policy.WORK_MODE_ORDER[team["default_work_mode"]]
        work_mode_override: Optional[str] = None
        if raw_mode == "full_access":
            work_mode_override = "plan" if team_rank < bot_policy.WORK_MODE_ORDER["manual"] else "manual"
            warnings.append(f"work_mode_downgraded:full_access->{work_mode_override}")
        elif raw_mode is not None:
            if raw_mode not in bot_teams.VALID_WORK_MODES:
                warnings.append("invalid_work_mode_ignored")
            else:
                work_mode_override = raw_mode if bot_policy.WORK_MODE_ORDER[raw_mode] <= team_rank else team["default_work_mode"]
                if work_mode_override != raw_mode:
                    warnings.append(f"work_mode_clamped:{raw_mode}->{work_mode_override}")

        raw_style = profile_data.get("style_override") or profile_data.get("style")
        style_override = raw_style if raw_style in bot_teams.VALID_STYLES else None
        raw_engine = profile_data.get("engine_override") or profile_data.get("engine")
        engine_override = raw_engine if isinstance(raw_engine, str) and 1 <= len(raw_engine.strip()) <= 40 else None

        created = bots.create_bot(
            team_id,
            dest_slug,
            dest_name,
            role_tag=str(profile_data.get("role_tag") or "umum")[:bots.ROLE_TAG_MAX_CHARS],
            description=dest_desc,
            is_boss=False,
            color_from=str(profile_data.get("color_from") or team["color_from"]),
            color_to=str(profile_data.get("color_to") or team["color_to"]),
            avatar_kind="initials",
            inherit_global=False,
            engine_override=engine_override,
            style_override=style_override,
            work_mode_override=work_mode_override,
            soul=soul_text,
            memory="",
            doc_source="import",
        )
        audit_write(
            "bot_team:import_orca",
            "impor bot dari orca",
            {
                "team_id": team_id,
                "bot_id": created["id"],
                "orca_slug": orca_slug,
                "has_soul": bool(soul_text),
                "warning_count": len(warnings),
            },
            channel=channel,
        )
        return {"bot": created, "imported_from": orca_slug, "warnings": warnings}

    try:
        return await asyncio.to_thread(work)
    except Exception as exc:  # noqa: BLE001
        raise_store_error(exc)
