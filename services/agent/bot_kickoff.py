"""Wawancara chat pertama Bot baru, tool ``propose_bot_config`` (35.6e, TB-10), dan ``propose_bot`` (35.8c).

* Wawancara: hanya Bot yang dibuat lewat ``POST /api/bots``; keadaan disimpan di ``app_settings`` (``bot_kickoff.<bot_id>``), sapaan ditulis sekali sebagai pesan biasa.
* Tool: hanya menulis baris ``pending`` di ``bot_proposals`` atas nama Bot pemilik percakapan (diambil dari ``run_context``). Tidak pernah menulis ``bots``/``bot_docs``.
* Menerapkan usulan hanya lewat ``approve`` (endpoint pemilik desktop), yang memvalidasi ulang dalam satu transaksi.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import unicodedata
from datetime import datetime, timezone
from typing import Any, Optional

from fastapi import HTTPException

import bot_policy
import channels
import run_context
from api_errors import api_error, detail_message
from providers.tools import FunctionDeclaration, Tool
from store import audit, bot_teams, bots, db

TOOL_NAME = "propose_bot_config"
NEW_BOT_TOOL_NAME = "propose_bot"
TOOL_NAMES = {TOOL_NAME, NEW_BOT_TOOL_NAME}
MAX_PENDING = 3
DAILY_NEW_BOT_LIMIT = 3  # per Bot pengusul per hari lokal (35.8c, mockup layar 6)
NEW_BOT_LIMITS = {"name": 80, "description": 500, "role_tag": 40, "soul": 8000}
MAX_ITEMS = 40
MAX_ITEM_CHARS = 512
TEXT_LIMITS = {"soul": 8000, "description": 500, "role_tag": 40, "reason": 500}
LIST_FIELDS = ("tools", "skills", "mcp", "folders")
BOT_COLUMNS = {
    "description": "description",
    "role_tag": "role_tag",
    "style": "style_override",
    "work_mode": "work_mode_override",
    "tools": "allowed_tools_override",
    "skills": "allowed_skills_override",
    "mcp": "allowed_mcp_override",
    "folders": "allowed_folders_override",
}
WORK_MODES = ("manual", "plan", "auto")  # full_access tidak pernah bisa diusulkan
_STATE_PREFIX = "bot_kickoff."


# --- wawancara -----------------------------------------------------------------------------------------------------


def _state(bot_id: str) -> Optional[dict[str, Any]]:
    row = db.row("SELECT value FROM app_settings WHERE key = ?", (_STATE_PREFIX + bot_id,))
    if row is None:
        return None
    try:
        value = json.loads(row["value"]) if isinstance(row["value"], str) else row["value"]
    except ValueError:
        return None
    return value if isinstance(value, dict) else None


def _set_state(bot_id: str, status: str, conversation_id: Optional[str] = None) -> None:
    db.execute(
        "INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
        (_STATE_PREFIX + bot_id, json.dumps({"status": status, "conversation_id": conversation_id}), db.now_iso()),
    )


def mark_new(bot_id: str) -> None:
    _set_state(bot_id, "pending")


def is_active(bot_id: Optional[str], conversation_id: Optional[str]) -> bool:
    state = _state(bot_id) if bot_id else None
    return bool(state and state.get("status") == "active" and conversation_id and state.get("conversation_id") == conversation_id)


def greeting(bot_name: str, team_name: str) -> str:
    return (
        f"Hi, I am {bot_name}, a new bot in {team_name}. Before we start, tell me a few things:\n\n"
        "1. **Role:** what should I take care of?\n"
        "2. **Style:** short, balanced, or detailed answers?\n"
        "3. **Folders:** where do the files I need live?\n"
        "4. **Tools:** is there anything I must be able to use?\n\n"
        "Answer in your own words. I will suggest my setup on a card, and nothing changes until you approve it. "
        "You can also skip this and just ask me something."
    )


def start(bot_id: str) -> Optional[str]:
    """Buat percakapan wawancara sekali saja; kembalikan id-nya, atau None bila tidak (lagi) menunggu."""
    from conversations import advance_active_leaf, get_or_create_conversation, insert_message, set_conversation_title

    with db.transaction():
        bot = bots.get_bot(bot_id)
        state = _state(bot_id)
        if bot is None or bot["archived"] or bot["is_boss"] or not state or state.get("status") != "pending":
            return None
        team = bot_teams.get_team(bot["team_id"]) or {}
        conversation_id = get_or_create_conversation(None, team_id=bot["team_id"], bot_id=bot_id)["id"]
        message = insert_message(conversation_id, "assistant", greeting(bot["name"], str(team.get("name") or "this team")))
        advance_active_leaf(conversation_id, None, message["id"])
        set_conversation_title(conversation_id, f"{bot['name']} setup")
        _set_state(bot_id, "active", conversation_id)
    return conversation_id


def conversation_for_first_message(bot_id: str) -> str:
    """Percakapan ber-``bot_id`` untuk pesan pertama pemilik (35.5b). Tanpa ini pesan jadi chat biasa: SOUL dan ``bot_policy`` tidak berlaku.

    Menolak Bot/Team yang tidak ada atau diarsipkan. Idempoten: wawancara yang menunggu atau percakapan kosong dipakai lagi.
    """
    from conversations import get_or_create_conversation

    with db.transaction():
        bot = bots.get_bot(bot_id)
        if bot is None:
            raise ValueError("bot_not_found")
        bot_policy.resolve(bot["team_id"], bot_id, channel="desktop")
        interview = start(bot_id)
        if interview:
            return interview
        empty = db.row(
            "SELECT id FROM conversations c WHERE bot_id = ? AND team_id = ? AND archived = 0 "
            "AND NOT EXISTS (SELECT 1 FROM messages m WHERE m.conversation_id = c.id) LIMIT 1",
            (bot_id, bot["team_id"]),
        )
        if empty:
            return empty["id"]
        return get_or_create_conversation(None, team_id=bot["team_id"], bot_id=bot_id)["id"]


def skip(bot_id: str) -> None:
    state = _state(bot_id)
    if state and state.get("status") in ("pending", "active"):
        _set_state(bot_id, "skipped", state.get("conversation_id"))


def prompt_block(bot_id: Optional[str], conversation_id: Optional[str]) -> str:
    if not is_active(bot_id, conversation_id):
        return ""
    return (
        "<first_chat_interview>\n"
        "This is your first chat with the owner and you already greeted them. Learn your role, answer style, folders, and tools. "
        f"Ask at most one short follow-up, then call {TOOL_NAME} with only the settings the owner asked for. "
        "If the owner asks for something else instead, help with that and do not push the interview.\n"
        "</first_chat_interview>"
    )


# --- usulan --------------------------------------------------------------------------------------------------------


class ProposalError(Exception):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


def _soul(bot_id: str) -> tuple[str, int]:
    doc = bots.get_bot_doc(bot_id, "soul") or {}
    return str(doc.get("content") or ""), int(doc.get("version") or 0)


def _fingerprint(bot: dict[str, Any]) -> str:
    state = [bot.get("team_id"), *(bot.get(column) for column in BOT_COLUMNS.values()), _soul(bot["id"])[1]]
    return hashlib.sha256(json.dumps(state, sort_keys=True, default=str).encode("utf-8")).hexdigest()


def _current_values(bot: dict[str, Any]) -> dict[str, Any]:
    """Nilai efektif saat ini (override atau warisan), untuk kolom "lama" di kartu."""
    policy = bot_policy.resolve(bot["team_id"], bot["id"], channel="desktop")
    assert policy is not None
    return {
        "soul": _soul(bot["id"])[0],
        "description": str(bot.get("description") or ""),
        "role_tag": str(bot.get("role_tag") or ""),
        "style": policy.style,
        "work_mode": policy.work_mode,
        "tools": sorted(policy.allowed_tools - TOOL_NAMES),
        "skills": sorted(policy.allowed_skills),
        "mcp": sorted(policy.allowed_mcp),
        "folders": list(policy.allowed_folders),
    }


def _clean_folder(raw: str) -> str:
    from bot_team_drafter import check_folder

    real = check_folder(raw)
    # symlink/junction: jalur nyata berbeda dari yang tertulis, jadi kartu tidak akan jujur -> tolak
    if real is None or os.path.normcase(os.path.abspath(raw)) != os.path.normcase(real):
        raise ProposalError("folder_not_allowed", "A folder is missing, protected, a link, a network path, or not absolute.")
    return real


def _validate(team_id: str, changes: dict[str, Any]) -> dict[str, Any]:
    """Skema ketat + batas pemasangan, Team, dan folder. Dipakai saat mengusulkan dan lagi saat menyetujui."""
    from bot_team_drafter import has_secret, installed_capabilities
    from routers.bots import _validate_monotonic_narrowing

    unknown = set(changes) - {"soul", *BOT_COLUMNS}
    if unknown:
        raise ProposalError("invalid_arguments", "Unknown setting in the suggestion.")
    clean: dict[str, Any] = {}
    for key, value in changes.items():
        if key in LIST_FIELDS:
            if not isinstance(value, list) or len(value) > MAX_ITEMS or not all(isinstance(item, str) and 0 < len(item) <= MAX_ITEM_CHARS for item in value):
                raise ProposalError("invalid_arguments", f"'{key}' must be a list of at most {MAX_ITEMS} names.")
            clean[key] = sorted({_clean_folder(item) if key == "folders" else item for item in value})
            continue
        if not isinstance(value, str) or "\x00" in value or len(value) > TEXT_LIMITS.get(key, 20):
            raise ProposalError("invalid_arguments", f"'{key}' is not text or is too long.")
        if has_secret(value):
            raise ProposalError("secret_not_allowed", "Remove the password, key, or token from the suggestion.")
        clean[key] = value.strip()
    if "style" in clean and clean["style"] not in bot_teams.VALID_STYLES:
        raise ProposalError("invalid_arguments", "'style' must be short, balanced, or detailed.")
    if "work_mode" in clean and clean["work_mode"] not in WORK_MODES:
        raise ProposalError("invalid_arguments", "'work_mode' must be manual, plan, or auto. Full access is never suggested.")
    if "role_tag" in clean:
        try:
            clean["role_tag"] = bots._validate_role_tag(clean["role_tag"])
        except ValueError:
            raise ProposalError("invalid_arguments", "'role_tag' must be a short lowercase tag.") from None
    available = installed_capabilities()
    for key in ("tools", "skills", "mcp"):
        if set(clean.get(key, ())) - set(available[key]):
            raise ProposalError("not_installed", f"'{key}' contains a name that is not installed or not enabled.")
    team = bot_teams.get_team(team_id)
    if team is None or team["archived"]:
        raise ProposalError("team_unavailable", "The team is no longer available.")
    try:
        _validate_monotonic_narrowing(team, {BOT_COLUMNS[key]: value for key, value in clean.items() if key in BOT_COLUMNS})
    except HTTPException as exc:
        raise ProposalError("policy_widening_forbidden", detail_message(exc.detail)) from None
    return clean


def _stale(row: dict[str, Any], bot: Optional[dict[str, Any]]) -> bool:
    return bot is None or bool(bot["archived"]) or _fingerprint(bot) != row["payload"].get("base")


def propose(bot_id: str, conversation_id: str, args: dict[str, Any]) -> dict[str, Any]:
    with db.transaction():
        bot = bots.get_bot(bot_id)
        conversation = db.row("SELECT bot_id FROM conversations WHERE id = ?", (conversation_id,))
        if bot is None or bot["archived"] or bot["is_boss"] or not conversation or conversation["bot_id"] != bot_id:
            raise ProposalError("not_available", "This chat cannot suggest a bot setup.")
        pending = 0
        for row in bots.list_bot_proposals(target_bot_id=bot_id, status="pending", kind="config_diff"):
            if _stale(row, bot):
                bots.decide_bot_proposal(row["id"], "expired")
            else:
                pending += 1
        if pending >= MAX_PENDING:
            raise ProposalError("too_many_pending", "There are already open suggestions. The owner must decide on them first.")
        args = dict(args)
        reason = args.pop("reason", "")
        if not isinstance(reason, str) or len(reason) > TEXT_LIMITS["reason"]:
            raise ProposalError("invalid_arguments", "'reason' is not text or is too long.")
        from bot_team_drafter import has_secret

        if has_secret(reason):
            raise ProposalError("secret_not_allowed", "Remove the password, key, or token from the suggestion.")
        clean = _validate(bot["team_id"], args)
        current = _current_values(bot)
        clean = {key: value for key, value in clean.items() if value != current[key]}
        if not clean:
            raise ProposalError("no_change", "Nothing differs from the current setup.")
        payload = {"changes": clean, "before": {key: current[key] for key in clean}, "base": _fingerprint(bot), "reason": reason.strip()}
        row = bots.create_bot_proposal("config_diff", bot["team_id"], payload, target_bot_id=bot_id, proposer_bot_id=bot_id, conversation_id=conversation_id)
        if is_active(bot_id, conversation_id):
            _set_state(bot_id, "done", conversation_id)
    return row


# --- usulan Bot baru (35.8c) ---------------------------------------------------------------------------------------


def _new_bot_fields(args: dict[str, Any]) -> dict[str, str]:
    """Hanya identitas dan instruksi. Izin, folder, alat, mesin, dan Team tidak bisa diminta: Bot baru mewarisi Team."""
    from bot_team_drafter import has_secret

    if set(args) - set(NEW_BOT_LIMITS):
        raise ProposalError("invalid_arguments", "Only name, description, role_tag, and soul can be suggested.")
    clean: dict[str, str] = {}
    for key, limit in NEW_BOT_LIMITS.items():
        value = args.get(key, "umum" if key == "role_tag" else "")
        if not isinstance(value, str) or len(value) > limit:
            raise ProposalError("invalid_arguments", f"'{key}' is not text or is too long.")
        value = value.strip()
        # karakter tak terlihat (bidi, zero-width, tag Unicode) membuat kartu berbeda dari yang disimpan
        if any(unicodedata.category(char) in ("Cc", "Cf", "Co", "Cs") and not (key == "soul" and char in "\n\r\t") for char in value):
            raise ProposalError("invalid_arguments", f"'{key}' contains hidden or control characters.")
        if has_secret(value):
            raise ProposalError("secret_not_allowed", "Remove the password, key, or token from the suggestion.")
        clean[key] = value
    if not clean["name"] or not clean["description"]:
        raise ProposalError("invalid_arguments", "'name' and 'description' are required.")
    return clean


def _slug(name: str) -> str:
    ascii_name = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", ascii_name).strip("-")[:32].strip("-") or "bot-" + hashlib.sha256(name.encode("utf-8")).hexdigest()[:8]


def _name_taken(team_id: str, name: str) -> bool:
    slug = _slug(name)
    return any(bot["slug"] == slug or bot["name"].casefold() == name.casefold() for bot in bots.list_bots(team_id=team_id, include_archived=True))


def _new_bot_stale(row: dict[str, Any]) -> bool:
    proposer = bots.get_bot(row["proposer_bot_id"]) if row["proposer_bot_id"] else None
    team = bot_teams.get_team(row["team_id"])
    if proposer is None or proposer["archived"] or proposer["team_id"] != row["team_id"] or team is None or team["archived"]:
        return True
    return _name_taken(row["team_id"], row["payload"]["bot"]["name"])


def _new_bot_work_mode(team: Optional[dict[str, Any]]) -> Optional[str]:
    """Bot usulan AI tidak pernah Full access, juga bila Team-nya Full access (TB-10)."""
    return "auto" if team and team.get("default_work_mode") == "full_access" else None


def propose_new_bot(bot_id: str, conversation_id: str, args: dict[str, Any]) -> dict[str, Any]:
    with db.transaction():
        bot = bots.get_bot(bot_id)
        conversation = db.row("SELECT bot_id, origin_channel FROM conversations WHERE id = ?", (conversation_id,))
        if bot is None or bot["archived"] or not conversation or conversation["bot_id"] != bot_id or (conversation["origin_channel"] or "desktop") != "desktop":
            raise ProposalError("not_available", "This chat cannot suggest a new bot.")
        midnight = datetime.now().astimezone().replace(hour=0, minute=0, second=0, microsecond=0)
        used = db.scalar(
            "SELECT COUNT(*) FROM bot_proposals WHERE kind = 'new_bot' AND proposer_bot_id = ? AND created_at >= ?",
            (bot_id, midnight.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f+00:00")),
        )
        if used >= DAILY_NEW_BOT_LIMIT:
            raise ProposalError("daily_limit", f"This bot already made {DAILY_NEW_BOT_LIMIT} bot suggestions today. Try again tomorrow.")
        fields = _new_bot_fields(args)
        team = bot_teams.get_team(bot["team_id"])
        if team is None or team["archived"]:
            raise ProposalError("team_unavailable", "The team is no longer available.")
        pending = bots.list_bot_proposals(team_id=bot["team_id"], status="pending", kind="new_bot")
        if _name_taken(bot["team_id"], fields["name"]) or any(_slug(row["payload"]["bot"]["name"]) == _slug(fields["name"]) for row in pending):
            raise ProposalError("name_taken", "A bot or an open suggestion with this name already exists.")
        payload = {"bot": fields, "ordinal": used + 1}
        return bots.create_bot_proposal("new_bot", bot["team_id"], payload, proposer_bot_id=bot_id, conversation_id=conversation_id)


def _new_bot_view(row: dict[str, Any]) -> dict[str, Any]:
    proposer = bots.get_bot(row["proposer_bot_id"]) if row["proposer_bot_id"] else None
    team = bot_teams.get_team(row["team_id"])
    status = "expired" if row["status"] == "pending" and _new_bot_stale(row) else row["status"]
    return {
        "id": row["id"],
        "kind": "new_bot",
        "bot_id": row["proposer_bot_id"],
        "bot_name": proposer["name"] if proposer else "Bot",
        "status": status,
        **row["payload"]["bot"],
        "team_name": str(team["name"]) if team else "",
        "work_mode": _new_bot_work_mode(team),
        "ordinal": row["payload"].get("ordinal"),
        "daily_limit": DAILY_NEW_BOT_LIMIT,
        "created_at": row["created_at"],
    }


def _approve_new_bot(proposal_id: str) -> None:
    with db.transaction():
        row = _pending_row(proposal_id)
        stale = _new_bot_stale(row)
        if stale:
            bots.decide_bot_proposal(proposal_id, "expired")
        else:
            try:
                fields = _new_bot_fields(row["payload"]["bot"])
            except ProposalError as exc:
                raise api_error(409, exc.code, exc.message) from None
            created = bots.create_bot(
                row["team_id"], _slug(fields["name"]), fields["name"], role_tag=fields["role_tag"], description=fields["description"], soul=fields["soul"],
                work_mode_override=_new_bot_work_mode(bot_teams.get_team(row["team_id"])), is_boss=False, inherit_global=False, doc_source="bot_chat",
            )
            mark_new(created["id"])
            bots.decide_bot_proposal(proposal_id, "approved")
            audit.record("bot:proposal", "write", "approved", summary="create suggested bot", detail={"proposal_id": proposal_id, "bot_id": created["id"], "team_id": row["team_id"]}, channel="desktop", actor="user")
    if stale:  # di luar transaksi supaya status "expired" tetap tersimpan
        raise api_error(409, "proposal_stale", "This bot can no longer be created. Ask for a new suggestion.")


def view(row: dict[str, Any]) -> dict[str, Any]:
    if row["kind"] == "new_bot":
        return _new_bot_view(row)
    bot = bots.get_bot(row["target_bot_id"])
    status = "expired" if row["status"] == "pending" and _stale(row, bot) else row["status"]
    payload = row["payload"]
    return {
        "id": row["id"],
        "kind": "config_diff",
        "bot_id": row["target_bot_id"],
        "bot_name": bot["name"] if bot else "Bot",
        "status": status,
        "changes": payload.get("changes") or {},
        "before": payload.get("before") or {},
        "reason": payload.get("reason") or "",
        "created_at": row["created_at"],
    }


def conversation_view(conversation_id: str) -> dict[str, Any]:
    conversation = db.row("SELECT bot_id FROM conversations WHERE id = ?", (conversation_id,))
    bot_id = conversation["bot_id"] if conversation else None
    rows = db.rows("SELECT id FROM bot_proposals WHERE conversation_id = ? ORDER BY created_at, id", (conversation_id,))
    proposals = [view(bots.get_bot_proposal(row["id"])) for row in rows]
    return {"proposals": proposals, "interview_bot_id": bot_id if is_active(bot_id, conversation_id) else None}


def _pending_row(proposal_id: str) -> dict[str, Any]:
    row = bots.get_bot_proposal(proposal_id)
    if row is None:
        raise api_error(404, "proposal_not_found", "Suggestion not found.")
    if row["status"] != "pending":
        raise api_error(409, "proposal_already_decided", "This suggestion was already decided.")
    return row


def approve(proposal_id: str) -> dict[str, Any]:
    """Terapkan sekali, atomik. Galat validasi membatalkan semuanya dan usulan tetap ``pending``."""
    if (bots.get_bot_proposal(proposal_id) or {}).get("kind") == "new_bot":
        _approve_new_bot(proposal_id)
        return view(bots.get_bot_proposal(proposal_id))
    with db.transaction():
        row = _pending_row(proposal_id)
        bot = bots.get_bot(row["target_bot_id"])
        stale = _stale(row, bot)
        if stale:
            bots.decide_bot_proposal(proposal_id, "expired")
        else:
            try:
                changes = _validate(bot["team_id"], row["payload"]["changes"])
            except ProposalError as exc:
                raise api_error(409, exc.code, exc.message) from None
            if changes != row["payload"]["changes"]:
                raise api_error(409, "proposal_changed", "A folder in this suggestion now points somewhere else.")
            columns = {BOT_COLUMNS[key]: value for key, value in changes.items() if key in BOT_COLUMNS}
            if columns:
                bots.update_bot(bot["id"], columns)
            if "soul" in changes:
                bots.set_bot_doc(bot["id"], "soul", changes["soul"], source="bot_chat", summary="Approved suggestion")
            bots.decide_bot_proposal(proposal_id, "approved")
            audit.record("bot:proposal", "write", "approved", summary="apply bot setup", detail={"proposal_id": proposal_id, "bot_id": bot["id"], "fields": sorted(changes)}, channel="desktop", actor="user")
    if stale:  # di luar transaksi supaya status "expired" tetap tersimpan
        raise api_error(409, "proposal_stale", "The bot changed after this suggestion. Ask for a new one.")
    return view(bots.get_bot_proposal(proposal_id))


def decline(proposal_id: str) -> dict[str, Any]:
    with db.transaction():
        _pending_row(proposal_id)
        bots.decide_bot_proposal(proposal_id, "declined")
    return view(bots.get_bot_proposal(proposal_id))


# --- tool ----------------------------------------------------------------------------------------------------------

_STRING_LIST = {"type": "ARRAY", "items": {"type": "STRING"}}
PROPOSE_BOT_CONFIG = FunctionDeclaration(
    name=TOOL_NAME,
    description=(
        "Suggest a new setup for YOURSELF (this bot). It only shows the owner a card with old and new values; nothing changes until the owner approves. "
        "Send only the settings to change. A list replaces the whole current list. Full access cannot be suggested."
    ),
    parameters={
        "type": "OBJECT",
        "properties": {
            "soul": {"type": "STRING", "description": "Your full instructions (max 8000 characters)."},
            "description": {"type": "STRING", "description": "Short role description (max 500)."},
            "role_tag": {"type": "STRING", "description": "Short lowercase role tag (max 40)."},
            "style": {"type": "STRING", "description": "short, balanced, or detailed."},
            "work_mode": {"type": "STRING", "description": "Permission mode: manual, plan, or auto."},
            "tools": {**_STRING_LIST, "description": "Tool names you may use."},
            "skills": {**_STRING_LIST, "description": "Installed skill names."},
            "mcp": {**_STRING_LIST, "description": "MCP entries."},
            "folders": {**_STRING_LIST, "description": "Absolute folder paths inside the team's folders."},
            "reason": {"type": "STRING", "description": "One sentence on why (max 500)."},
        },
    },
)
PROPOSE_BOT_CONFIG_TOOL = Tool(function_declarations=[PROPOSE_BOT_CONFIG])
PROPOSE_BOT = FunctionDeclaration(
    name=NEW_BOT_TOOL_NAME,
    description=(
        f"Suggest ONE new bot for your team when no existing bot covers a recurring need. It only shows the owner a card; no bot exists until the owner presses Create. "
        f"The new bot gets the team's permissions, never more. Limit: {DAILY_NEW_BOT_LIMIT} suggestions per day. Only use it when the owner's own request calls for it."
    ),
    parameters={
        "type": "OBJECT",
        "properties": {
            "name": {"type": "STRING", "description": "Bot name (max 80)."},
            "description": {"type": "STRING", "description": "What it does and why the team needs it (max 500)."},
            "role_tag": {"type": "STRING", "description": "Short lowercase role tag (max 40)."},
            "soul": {"type": "STRING", "description": "Its full instructions (max 8000 characters)."},
        },
        "required": ["name", "description"],
    },
)
PROPOSE_BOT_TOOL = Tool(function_declarations=[PROPOSE_BOT])


def _offered_here() -> bool:
    context = run_context.current()
    return bool(context.bot_id) and not context.subagent and context.channel == channels.CHANNEL_DESKTOP and context.envelope is None and context.work_mode is None


def available() -> bool:
    """Hanya model utama di chat desktop milik Bot non-Boss (bukan subagen, jadwal, atau kanal jauh)."""
    if not _offered_here():
        return False
    try:
        bot = bots.get_bot(run_context.current().bot_id)
        return bool(bot) and not bot["is_boss"] and not bot["archived"]
    except Exception:  # noqa: BLE001 - DB tidak boleh menjatuhkan chat
        return False


def new_bot_available() -> bool:
    """Seperti ``available`` tetapi Boss juga boleh, dan giliran berisi muatan luar (webhook, web, penyaring kanal) tidak."""
    if not _offered_here() or run_context.tainted_by():
        return False
    try:
        bot = bots.get_bot(run_context.current().bot_id)
        return bool(bot) and not bot["archived"]
    except Exception:  # noqa: BLE001 - DB tidak boleh menjatuhkan chat
        return False


def _dispatch_propose_bot(args: dict[str, Any]) -> dict[str, Any]:
    context = run_context.current()
    # taint diperiksa lagi di sini: bisa muncul di tengah giliran, setelah tool ditawarkan
    if not _offered_here() or run_context.tainted_by() or not context.conversation_id:
        return {"error": "not_available", "message": "A new bot can only be suggested in the bot's desktop chat, on the owner's own request without outside content."}
    try:
        row = propose_new_bot(context.bot_id, context.conversation_id, args if isinstance(args, dict) else {})
    except ProposalError as exc:
        _audit("blocked", exc.code, {"bot_id": context.bot_id}, NEW_BOT_TOOL_NAME)
        return {"error": exc.code, "message": exc.message}
    _audit("asked", "suggested a new bot", {"bot_id": context.bot_id, "proposal_id": row["id"]}, NEW_BOT_TOOL_NAME)
    return {"status": "pending_owner_decision", "proposal_id": row["id"], "note": "A card is now shown to the owner. No bot exists yet. Do not claim it was created."}


def dispatch_propose_bot_config_call(name: str, args: dict[str, Any]) -> tuple[dict[str, Any], None]:
    context = run_context.current()
    if name == NEW_BOT_TOOL_NAME:
        return _dispatch_propose_bot(args), None
    if name != TOOL_NAME or not _offered_here() or not context.conversation_id:
        return {"error": "not_available", "message": "A bot setup can only be suggested by the bot itself in its desktop chat."}, None
    try:
        row = propose(context.bot_id, context.conversation_id, args if isinstance(args, dict) else {})
    except ProposalError as exc:
        _audit("blocked", exc.code, {"bot_id": context.bot_id})
        return {"error": exc.code, "message": exc.message}, None
    _audit("asked", "suggested a bot setup", {"bot_id": context.bot_id, "proposal_id": row["id"], "fields": sorted(row["payload"]["changes"])})
    return {
        "status": "pending_owner_decision",
        "proposal_id": row["id"],
        "note": "A card is now shown to the owner. Nothing changed. Do not claim it is applied and do not call this again for the same change.",
    }, None


def _audit(decision: str, summary: str, detail: dict[str, Any], tool: str = TOOL_NAME) -> None:
    context = run_context.current()
    try:
        audit.record(tool, "write", decision, summary=summary, detail=detail, channel=context.channel, task_id=context.task_id, conversation_id=context.conversation_id, actor="agent")
    except Exception:  # noqa: BLE001 - audit gagal tidak boleh menutupi hasil tool
        pass
