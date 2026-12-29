"""API Bot (Fase 35.3, ADR §18.4–§18.6): CRUD bot, override/reset pewarisan, duplikat, pindah, dan dokumen SOUL/MEMORY.

Seluruh endpoint ini hanya untuk token sesi lokal (tidak berada di ``remote_access.ALLOWED``). Kebijakan
``monotonic narrowing`` divalidasi saat penulisan dan dihitung ulang oleh ``bot_policy.resolve()`` saat eksekusi.
"""

from __future__ import annotations

import asyncio
import os
from typing import Any, Callable, Optional

from fastapi import APIRouter, Query, Request
from pydantic import BaseModel, ConfigDict, Field

import bot_kickoff
import bot_lines
import bot_look_around
import bot_upkeep
import learning
import bot_policy
import permissions
from api_errors import api_error
from routers.bot_avatars import STORED_NAME_RE, remove_unreferenced
from routers.bot_teams import LineWrite, audit_write, check_remote_full_access, raise_store_error, request_channel
import team_runtime
from store import audit, bot_teams, bots

router = APIRouter()


# --- skema request Pydantic ----------------------------------------------------------------------------------------


class BotCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    team_id: str = Field(min_length=1, max_length=48)
    slug: str = Field(min_length=1, max_length=32)
    name: str = Field(min_length=1, max_length=80)
    role_tag: str = Field(default="umum", max_length=40)
    description: str = Field(default="", max_length=500)
    color_from: str = Field(default="#636366", max_length=32)
    color_to: str = Field(default="#aeaeb2", max_length=32)
    avatar_kind: str = Field(default="initials", max_length=20)
    avatar_ref: Optional[str] = Field(default=None, max_length=128)
    avatar_poster_ref: Optional[str] = Field(default=None, max_length=128)
    avatar_mime: Optional[str] = Field(default=None, max_length=64)
    avatar_meta: Optional[dict[str, Any]] = None
    engine_override: Optional[str] = Field(default=None, max_length=40)
    model_override: Optional[str] = Field(default=None, max_length=100)
    style_override: Optional[str] = Field(default=None, max_length=20)
    work_mode_override: Optional[str] = Field(default=None, max_length=20)
    allowed_folders_override: Optional[list[str]] = None
    allowed_tools_override: Optional[list[str]] = None
    allowed_skills_override: Optional[list[str]] = None
    allowed_mcp_override: Optional[list[str]] = None
    max_usd_per_month_override: Optional[float] = None
    who_can_ask: Optional[dict[str, Any]] = None
    notify_prefs: Optional[dict[str, Any]] = None
    look_around_cfg: Optional[dict[str, Any]] = None
    upkeep_cfg: Optional[dict[str, Any]] = None
    stale_after_hours: int = 72
    soul: str = Field(default="", max_length=bots.BOT_DOC_MAX_CHARS)
    memory: str = Field(default="", max_length=bots.BOT_DOC_MAX_CHARS)


class BotUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    slug: Optional[str] = Field(default=None, min_length=1, max_length=32)
    name: Optional[str] = Field(default=None, min_length=1, max_length=80)
    role_tag: Optional[str] = Field(default=None, max_length=40)
    description: Optional[str] = Field(default=None, max_length=500)
    archived: Optional[bool] = None
    color_from: Optional[str] = Field(default=None, max_length=32)
    color_to: Optional[str] = Field(default=None, max_length=32)
    avatar_kind: Optional[str] = Field(default=None, max_length=20)
    avatar_ref: Optional[str] = Field(default=None, max_length=128)
    avatar_poster_ref: Optional[str] = Field(default=None, max_length=128)
    avatar_mime: Optional[str] = Field(default=None, max_length=64)
    avatar_meta: Optional[dict[str, Any]] = None
    engine_override: Optional[str] = Field(default=None, max_length=40)
    model_override: Optional[str] = Field(default=None, max_length=100)
    style_override: Optional[str] = Field(default=None, max_length=20)
    work_mode_override: Optional[str] = Field(default=None, max_length=20)
    allowed_folders_override: Optional[list[str]] = None
    allowed_tools_override: Optional[list[str]] = None
    allowed_skills_override: Optional[list[str]] = None
    allowed_mcp_override: Optional[list[str]] = None
    max_usd_per_month_override: Optional[float] = None
    who_can_ask: Optional[dict[str, Any]] = None
    notify_prefs: Optional[dict[str, Any]] = None
    look_around_cfg: Optional[dict[str, Any]] = None
    upkeep_cfg: Optional[dict[str, Any]] = None
    stale_after_hours: Optional[int] = None


class BotDuplicateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    target_team_id: Optional[str] = Field(default=None, min_length=1, max_length=48)
    slug: str = Field(min_length=1, max_length=32)
    name: str = Field(min_length=1, max_length=80)


class BotMoveRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    target_team_id: str = Field(min_length=1, max_length=48)


class BotDocUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    content: str = Field(max_length=bots.BOT_DOC_MAX_CHARS)
    summary: str = Field(default="", max_length=bots.SUMMARY_MAX_CHARS)
    expected_version: int = Field(ge=0)
    # "Use theirs": `content` hanya dicatat di riwayat; isi tersimpan tetap berlaku.
    keep_current: bool = False


class BotDocRestore(BaseModel):
    model_config = ConfigDict(extra="forbid")

    version: int = Field(ge=1)
    expected_version: int = Field(ge=0)


# --- helper validasi & metadata kebijakan --------------------------------------------------------------------------


def _policy_metadata_for(bot: dict[str, Any], channel: str) -> Optional[dict[str, Any]]:
    if bot.get("archived"):
        return None
    team = bot_teams.get_team(bot["team_id"])
    if team is None or team.get("archived"):
        return None
    try:
        effective = bot_policy.resolve(bot["team_id"], bot["id"], channel=channel)
    except bot_policy.BotPolicyError:
        return None
    return effective.to_metadata() if effective is not None else None


def _validate_monotonic_narrowing(team: dict[str, Any], payload: dict[str, Any]) -> None:
    """Tolak override bot yang mencoba memperluas batas Team (``monotonic narrowing``)."""
    mode_override = payload.get("work_mode_override")
    if mode_override is not None:
        if mode_override not in bot_policy.WORK_MODE_ORDER:
            raise ValueError("invalid_work_mode_override")
        team_mode = str(team.get("default_work_mode") or "manual")
        if bot_policy.WORK_MODE_ORDER[mode_override] > bot_policy.WORK_MODE_ORDER[team_mode]:
            raise api_error(
                400,
                "policy_widening_forbidden",
                f"Bot work mode '{mode_override}' cannot exceed team default '{team_mode}'.",
            )

    budget_override = payload.get("max_usd_per_month_override")
    team_budget = team.get("max_usd_per_month")
    if budget_override is not None and team_budget is not None and budget_override > team_budget:
        raise api_error(
            400,
            "policy_widening_forbidden",
            "Bot monthly budget cannot exceed the team monthly budget.",
        )

    for override_key, team_key, label in (
        ("allowed_tools_override", "allowed_tools", "tools"),
        ("allowed_skills_override", "allowed_skills", "skills"),
        ("allowed_mcp_override", "allowed_mcp", "MCP entries"),
    ):
        override_val = payload.get(override_key)
        if override_val is None:
            continue
        allowed = set(team.get(team_key) or [])
        extras = sorted(item for item in override_val if item not in allowed)
        if extras:
            raise api_error(
                400,
                "policy_widening_forbidden",
                f"Bot cannot enable {label} outside the team allowlist: {', '.join(extras)}.",
            )

    folders_override = payload.get("allowed_folders_override")
    if folders_override is not None:
        team_roots = [audit.normalize(str(folder)) for folder in (team.get("allowed_folders") or []) if folder]
        for raw_folder in folders_override:
            if not isinstance(raw_folder, str) or not raw_folder.strip() or "\x00" in raw_folder:
                raise api_error(400, "invalid_allowed_folders_override", "Invalid folder path.")
            parts = raw_folder.replace("\\", "/").split("/")
            if ".." in parts or not os.path.isabs(raw_folder):
                raise api_error(400, "policy_widening_forbidden", "Bot folder override must be an absolute path without '..'.")
            canonical = audit.normalize(raw_folder)
            if permissions.forbidden_reason(canonical) is not None or permissions.is_protected(canonical):
                raise api_error(400, "policy_widening_forbidden", "Protected or forbidden paths cannot be granted to a bot.")
            if not any(permissions._is_within(canonical, root) for root in team_roots):
                raise api_error(400, "policy_widening_forbidden", "Bot folder override must stay inside the team's allowed folders.")


def _validate_avatar_files(avatar: dict[str, Any]) -> None:
    """Foto unggahan hanya boleh menunjuk berkas hasil ``POST /api/bot-avatars`` yang benar-benar ada."""
    if avatar.get("avatar_kind") not in ("image", "animation"):
        return
    refs = [avatar.get("avatar_ref")]
    if avatar.get("avatar_kind") == "animation":
        refs.append(avatar.get("avatar_poster_ref"))
    for ref in refs:
        if not ref or not STORED_NAME_RE.fullmatch(ref) or not bots.resolve_avatar_path(ref).is_file():
            raise api_error(400, "avatar_missing", "Upload the photo again.")


# --- endpoints -----------------------------------------------------------------------------------------------------


@router.get("/api/bots")
async def list_bots(
    request: Request,
    team_id: Optional[str] = Query(default=None),
    include_archived: bool = Query(default=False),
) -> dict[str, Any]:
    channel = request_channel(request)

    def work() -> dict[str, Any]:
        rows = bots.list_bots(team_id=team_id, include_archived=include_archived)
        enriched = [{**bot, "policy": _policy_metadata_for(bot, channel)} for bot in rows]
        return {"bots": enriched}

    return await asyncio.to_thread(work)


@router.post("/api/bots", status_code=201)
async def create_bot(request: Request, body: BotCreate) -> dict[str, Any]:
    channel = request_channel(request)
    check_remote_full_access(request, body.work_mode_override)

    def work() -> dict[str, Any]:
        team = bot_teams.get_team(body.team_id)
        if team is None:
            raise ValueError("team_not_found")
        if team["archived"]:
            raise ValueError("team_archived")
        payload = body.model_dump()
        _validate_monotonic_narrowing(team, payload)
        _validate_avatar_files(payload)
        created = bots.create_bot(is_boss=False, inherit_global=False, doc_source="owner", **payload)
        bot_kickoff.mark_new(created["id"])
        audit_write(
            "bot:create",
            "buat bot",
            {
                "bot_id": created["id"],
                "team_id": created["team_id"],
                "slug": created["slug"],
                "work_mode_override": created["work_mode_override"],
            },
            channel=channel,
        )
        return {"bot": created, "policy": _policy_metadata_for(created, channel)}

    try:
        return await asyncio.to_thread(work)
    except Exception as exc:  # noqa: BLE001
        raise_store_error(exc)


@router.get("/api/bots/{bot_id}")
async def get_bot(request: Request, bot_id: str) -> dict[str, Any]:
    channel = request_channel(request)

    def work() -> dict[str, Any]:
        bot = bots.get_bot(bot_id)
        if bot is None:
            raise ValueError("bot_not_found")
        return {
            # Look around dan upkeep memakai peran `light`, bukan model Bot: kartunya menyebut nama ini.
            "bot": {**bot, "background_model": learning._model()},
            "team_silenced": team_runtime.is_team_silenced(bot.get("team_id")),
            "policy": _policy_metadata_for(bot, channel),
            "docs": {
                "soul": bots.get_bot_doc(bot_id, "soul"),
                "memory": bots.get_bot_doc(bot_id, "memory"),
            },
        }

    try:
        return await asyncio.to_thread(work)
    except Exception as exc:  # noqa: BLE001
        raise_store_error(exc)


@router.patch("/api/bots/{bot_id}")
async def patch_bot(request: Request, bot_id: str, body: BotUpdate) -> dict[str, Any]:
    channel = request_channel(request)
    changes = body.model_dump(exclude_unset=True)
    if "work_mode_override" in changes and changes["work_mode_override"] is not None:
        check_remote_full_access(request, changes["work_mode_override"])
    if "look_around_cfg" in changes and channel != "desktop":
        raise api_error(403, "desktop_only", "Look around can only be changed in the Works desktop app.")

    def work() -> dict[str, Any]:
        current = bots.get_bot(bot_id)
        if current is None:
            raise ValueError("bot_not_found")
        team = bot_teams.get_team(current["team_id"])
        if team is None:
            raise ValueError("team_not_found")
        _validate_monotonic_narrowing(team, changes)
        if any(key.startswith("avatar_") for key in changes):
            _validate_avatar_files({**current, **changes})
        updated = bots.update_bot(bot_id, changes)
        if updated is None:
            raise ValueError("bot_not_found")
        remove_unreferenced([current["avatar_ref"], current["avatar_poster_ref"]])
        audit_write(
            "bot:update",
            "ubah bot",
            {"bot_id": bot_id, "team_id": updated["team_id"], "fields": sorted(changes.keys())},
            channel=channel,
        )
        return {"bot": updated, "policy": _policy_metadata_for(updated, channel)}

    try:
        return await asyncio.to_thread(work)
    except Exception as exc:  # noqa: BLE001
        raise_store_error(exc)


@router.delete("/api/bots/{bot_id}")
async def delete_bot(request: Request, bot_id: str, hard: bool = Query(default=False)) -> dict[str, Any]:
    channel = request_channel(request)

    def work() -> dict[str, Any]:
        current = bots.get_bot(bot_id)
        if current is None:
            raise ValueError("bot_not_found")
        if hard:
            if not bots.delete_bot(bot_id):
                raise ValueError("bot_not_found")
            remove_unreferenced([current["avatar_ref"], current["avatar_poster_ref"]])
        else:
            if bots.archive_bot(bot_id) is None:
                raise ValueError("bot_not_found")
        audit_write(
            "bot:delete",
            "arsip/hapus bot",
            {"bot_id": bot_id, "team_id": current["team_id"], "hard": hard},
            channel=channel,
        )
        return {"ok": True, "bot_id": bot_id, "archived": not hard, "deleted": hard}

    try:
        return await asyncio.to_thread(work)
    except Exception as exc:  # noqa: BLE001
        raise_store_error(exc)


@router.post("/api/bots/{bot_id}/duplicate", status_code=201)
async def duplicate_bot(request: Request, bot_id: str, body: BotDuplicateRequest) -> dict[str, Any]:
    channel = request_channel(request)

    def work() -> dict[str, Any]:
        source = bots.get_bot(bot_id)
        if source is None:
            raise ValueError("bot_not_found")
        check_remote_full_access(request, source.get("work_mode_override"))
        target_team_id = body.target_team_id or source["team_id"]
        target_team = bot_teams.get_team(target_team_id)
        if target_team is None:
            raise ValueError("team_not_found")
        if target_team["archived"]:
            raise ValueError("target_team_archived")
        created = bots.duplicate_bot(bot_id, target_team_id, body.slug, body.name)
        audit_write(
            "bot:duplicate",
            "duplikat bot",
            {"source_bot_id": bot_id, "new_bot_id": created["id"], "target_team_id": target_team_id},
            channel=channel,
        )
        return {"bot": created, "policy": _policy_metadata_for(created, channel)}

    try:
        return await asyncio.to_thread(work)
    except Exception as exc:  # noqa: BLE001
        raise_store_error(exc)


@router.post("/api/bots/{bot_id}/move")
async def move_bot(request: Request, bot_id: str, body: BotMoveRequest) -> dict[str, Any]:
    channel = request_channel(request)

    def work() -> dict[str, Any]:
        source = bots.get_bot(bot_id)
        if source is None:
            raise ValueError("bot_not_found")
        moved = bots.move_bot(bot_id, body.target_team_id)
        audit_write(
            "bot:move",
            "pindah bot",
            {"bot_id": bot_id, "from_team_id": source["team_id"], "to_team_id": body.target_team_id},
            channel=channel,
        )
        return {"bot": moved, "policy": _policy_metadata_for(moved, channel)}

    try:
        return await asyncio.to_thread(work)
    except Exception as exc:  # noqa: BLE001
        raise_store_error(exc)


@router.get("/api/bots/{bot_id}/docs/{kind}")
async def get_bot_doc(bot_id: str, kind: str) -> dict[str, Any]:
    if kind not in bots.DOC_KINDS:
        raise api_error(400, "invalid_doc_kind", "Invalid bot document kind.")

    def work() -> dict[str, Any]:
        if bots.get_bot(bot_id) is None:
            raise ValueError("bot_not_found")
        return {"doc": bots.get_bot_doc(bot_id, kind)}

    try:
        return await asyncio.to_thread(work)
    except Exception as exc:  # noqa: BLE001
        raise_store_error(exc)


def _audit_doc(bot_id: str, doc: dict[str, Any]) -> None:
    bot = bots.get_bot(bot_id)
    audit_write(
        "bot:doc_update",
        "perbarui dokumen bot",
        {
            "bot_id": bot_id,
            "team_id": bot["team_id"] if bot else None,
            "doc_kind": doc["doc_kind"],
            "version": doc["version"],
            "length": len(doc["content"]),
        },
    )


@router.put("/api/bots/{bot_id}/docs/{kind}")
async def put_bot_doc(request: Request, bot_id: str, kind: str, body: BotDocUpdate) -> dict[str, Any]:
    if kind not in bots.DOC_KINDS:
        raise api_error(400, "invalid_doc_kind", "Invalid bot document kind.")

    def work() -> dict[str, Any]:
        if body.keep_current:
            doc = bots.keep_current_doc(bot_id, kind, body.content, body.expected_version)
        else:
            doc = bots.set_bot_doc(
                bot_id, kind, body.content, source="owner", summary=body.summary, expected_version=body.expected_version
            )
        _audit_doc(bot_id, doc)
        return {"doc": doc}

    return await _owner_desktop(request, work)


@router.post("/api/bots/{bot_id}/docs/{kind}/restore")
async def restore_bot_doc(request: Request, bot_id: str, kind: str, body: BotDocRestore) -> dict[str, Any]:
    def work() -> dict[str, Any]:
        doc = bots.restore_bot_doc(bot_id, kind, body.version, body.expected_version)
        _audit_doc(bot_id, doc)
        return {"doc": doc}

    return await _owner_desktop(request, work)


@router.get("/api/bots/{bot_id}/history")
async def get_bot_history(request: Request, bot_id: str) -> dict[str, Any]:
    return await _owner_desktop(request, lambda: bots.bot_doc_history(bot_id))


# --- MEMORY Bot per baris (31e.11b1): hanya desktop ----------------------------------------------------------------


async def _memory_line_change(request: Request, bot_id: str, key: Optional[str], text: Optional[str], expected_version: int) -> dict[str, Any]:
    def work() -> dict[str, Any]:
        result = bot_lines.owner_change("bot", bot_id, key, text, expected_version)
        _audit_doc(bot_id, bots.get_bot_doc(bot_id, "memory"))
        return result

    return await _owner_desktop(request, work)


@router.get("/api/bots/{bot_id}/memory-lines")
async def list_bot_memory_lines(request: Request, bot_id: str) -> dict[str, Any]:
    return await _owner_desktop(request, lambda: bot_lines.owner_lines("bot", bot_id))


@router.post("/api/bots/{bot_id}/memory-lines", status_code=201)
async def add_bot_memory_line(request: Request, bot_id: str, body: LineWrite) -> dict[str, Any]:
    return await _memory_line_change(request, bot_id, None, body.text, body.expected_version)


@router.put("/api/bots/{bot_id}/memory-lines/{key}")
async def edit_bot_memory_line(request: Request, bot_id: str, key: str, body: LineWrite) -> dict[str, Any]:
    return await _memory_line_change(request, bot_id, key, body.text, body.expected_version)


@router.delete("/api/bots/{bot_id}/memory-lines/{key}")
async def forget_bot_memory_line(request: Request, bot_id: str, key: str, expected_version: int = Query(ge=0)) -> dict[str, Any]:
    return await _memory_line_change(request, bot_id, key, None, expected_version)


@router.put("/api/bots/{bot_id}/memory-lines/{key}/pin")
async def pin_bot_memory_line(request: Request, bot_id: str, key: str) -> dict[str, Any]:
    return await _owner_desktop(request, lambda: bot_lines.owner_pin("bot", bot_id, key, True))


@router.delete("/api/bots/{bot_id}/memory-lines/{key}/pin")
async def unpin_bot_memory_line(request: Request, bot_id: str, key: str) -> dict[str, Any]:
    return await _owner_desktop(request, lambda: bot_lines.owner_pin("bot", bot_id, key, False))


# --- wawancara chat pertama dan usulan bot (35.6e) -----------------------------------------------------------------


async def _owner_desktop(request: Request, work: Callable[[], Any]) -> Any:
    """Keputusan pemilik: hanya dari aplikasi desktop, apa pun mode izinnya."""
    if request_channel(request) != "desktop":
        raise api_error(403, "desktop_only", "This can only be done in the Works desktop app.")
    try:
        return await asyncio.to_thread(work)
    except Exception as exc:  # noqa: BLE001
        raise_store_error(exc)


def _upkeep(bot_id: str, action: str, work: Callable[[], dict[str, Any]]) -> dict[str, Any]:
    try:
        result = work()
    except bot_upkeep.UpkeepError as exc:
        raise api_error(exc.status, exc.code, exc.message) from None
    audit_write(f"bot:upkeep_{action}", "perapian memori Bot", {"bot_id": bot_id, "result": result.get("result", action), "version": (result["doc"] or {}).get("version")})
    return result


@router.post("/api/bots/{bot_id}/upkeep/run")
async def run_bot_upkeep(request: Request, bot_id: str) -> dict[str, Any]:
    """"Tidy now": hanya memori Bot ini."""
    return await _owner_desktop(request, lambda: _upkeep(bot_id, "run", lambda: bot_upkeep.run(bot_id)))


@router.post("/api/bots/{bot_id}/upkeep/undo")
async def undo_bot_upkeep(request: Request, bot_id: str) -> dict[str, Any]:
    return await _owner_desktop(request, lambda: _upkeep(bot_id, "undo", lambda: bot_upkeep.undo(bot_id)))


def _look_around(bot_id: str, action: str, work: Callable[[], dict[str, Any]]) -> dict[str, Any]:
    try:
        result = work()
    except bot_look_around.LookAroundError as exc:
        raise api_error(exc.status, exc.code, exc.message) from None
    audit_write(f"bot:look_around_{action}", "look around Bot", {"bot_id": bot_id, "result": result.get("result", action)})
    return result


@router.post("/api/bots/{bot_id}/look-around/run")
async def run_bot_look_around(request: Request, bot_id: str) -> dict[str, Any]:
    """"Look now": hanya membaca; hasilnya daftar saran."""
    return await _owner_desktop(request, lambda: _look_around(bot_id, "run", lambda: bot_look_around.run(bot_id)))


@router.post("/api/bots/{bot_id}/look-around/suggestions/{suggestion_id}/dismiss")
async def dismiss_bot_suggestion(request: Request, bot_id: str, suggestion_id: str) -> dict[str, Any]:
    return await _owner_desktop(request, lambda: _look_around(bot_id, "dismiss", lambda: bot_look_around.dismiss(bot_id, suggestion_id)))


@router.post("/api/bots/{bot_id}/conversation")
async def open_bot_conversation(request: Request, bot_id: str) -> dict[str, Any]:
    """Dipanggil saat pesan pertama dikirim, bukan saat layar Bot dibuka."""
    return await _owner_desktop(request, lambda: {"conversation_id": bot_kickoff.conversation_for_first_message(bot_id)})


@router.post("/api/bots/{bot_id}/kickoff/start")
async def start_kickoff(request: Request, bot_id: str) -> dict[str, Any]:
    return await _owner_desktop(request, lambda: {"conversation_id": bot_kickoff.start(bot_id)})


@router.post("/api/bots/{bot_id}/kickoff/skip")
async def skip_kickoff(request: Request, bot_id: str) -> dict[str, Any]:
    return await _owner_desktop(request, lambda: {"skipped": bot_kickoff.skip(bot_id)})


@router.get("/api/bot-proposals")
async def list_conversation_bot_proposals(request: Request, conversation_id: str = Query(min_length=1, max_length=64)) -> dict[str, Any]:
    return await _owner_desktop(request, lambda: bot_kickoff.conversation_view(conversation_id))


@router.post("/api/bot-proposals/{proposal_id}/approve")
async def approve_bot_proposal(request: Request, proposal_id: str) -> dict[str, Any]:
    return await _owner_desktop(request, lambda: {"proposal": bot_kickoff.approve(proposal_id)})


@router.post("/api/bot-proposals/{proposal_id}/decline")
async def decline_bot_proposal(request: Request, proposal_id: str) -> dict[str, Any]:
    return await _owner_desktop(request, lambda: {"proposal": bot_kickoff.decline(proposal_id)})
