"""Tool ``bot_item`` (35.5b, disetujui pemilik 2026-12-22): Bot menulis item papan miliknya sendiri.

Bot, Team, dan percakapan diambil dari konteks run di server, tidak pernah dari argumen model. Tool tidak bisa
menjawab pertanyaan atas nama pemilik dan tidak menyentuh izin apa pun.
"""

from __future__ import annotations

from typing import Any

from google.genai.types import FunctionDeclaration, Tool

import channels
import run_context
from store import audit, bot_items, bots

TOOL_NAME = "bot_item"
TOOL_NAMES = {TOOL_NAME}
ACTIONS = {
    "create": {"title", "links"},
    "ask": {"item_id", "title", "question", "options", "links"},
    "done": {"item_id", "links"},
}

_STRING_LIST = {"type": "ARRAY", "items": {"type": "STRING"}}
BOT_ITEM = FunctionDeclaration(
    name=TOOL_NAME,
    description=(
        "Keep your card on the owner's team board. create: you start longer work (needs title). ask: you need the owner's decision "
        "(question, up to 4 options; pass item_id, or a title for a new card); the answer arrives later as a normal message, so stop and wait. "
        "done: the work is finished (item_id). links must be https."
    ),
    parameters={
        "type": "OBJECT",
        "properties": {
            "action": {"type": "STRING", "description": "create, ask, or done."},
            "item_id": {"type": "STRING", "description": "Card id returned by create or ask."},
            "title": {"type": "STRING", "description": "Card title (max 120)."},
            "question": {"type": "STRING", "description": "The question for the owner (max 500)."},
            "options": {**_STRING_LIST, "description": "Up to 4 short answers (max 80 each)."},
            "links": {**_STRING_LIST, "description": "Up to 5 https links, for example a pull request."},
        },
        "required": ["action"],
    },
)
BOT_ITEM_TOOL = Tool(function_declarations=[BOT_ITEM])


def _offered_here() -> bool:
    context = run_context.current()
    return bool(context.bot_id) and not context.subagent and context.channel == channels.CHANNEL_DESKTOP and context.envelope is None and context.work_mode is None


def available() -> bool:
    """Hanya model utama di chat desktop milik Bot (bukan subagen, jadwal, atau kanal jauh)."""
    if not _offered_here():
        return False
    try:
        bot = bots.get_bot(run_context.current().bot_id)
        return bool(bot) and not bot["archived"]
    except Exception:  # noqa: BLE001 - DB tidak boleh menjatuhkan chat
        return False


def dispatch_bot_item_call(name: str, args: dict[str, Any]) -> tuple[dict[str, Any], None]:
    context = run_context.current()
    if name != TOOL_NAME or not _offered_here() or not context.conversation_id:
        return {"error": "not_available", "message": "Board items can only be written by the bot itself in its desktop chat."}, None
    args = dict(args) if isinstance(args, dict) else {}
    action = args.pop("action", None)
    allowed = ACTIONS.get(action) if isinstance(action, str) else None
    if allowed is None:
        return {"error": "invalid_action", "message": "action must be create, ask, or done."}, None
    unknown = sorted(set(args) - allowed)
    if unknown:
        return {"error": "unknown_field", "message": f"Unknown field for {action}: {', '.join(unknown)[:200]}"}, None
    bot_id, conversation_id = context.bot_id, context.conversation_id
    try:
        if action == "create":
            item_id = bot_items.bot_create(bot_id, conversation_id, args.get("title"), args.get("links"))
        elif action == "ask":
            item_id = bot_items.bot_ask(bot_id, conversation_id, args.get("question"), args.get("options"), args.get("item_id"), args.get("title"), args.get("links"))
        else:
            item_id = bot_items.bot_done(bot_id, args.get("item_id"), args.get("links"))
    except bot_items.ItemError as exc:
        _audit("blocked", exc.code, {"bot_id": bot_id, "action": action})
        return {"error": exc.code, "message": exc.message}, None
    _audit("approved", "board item", {"bot_id": bot_id, "item_id": item_id, "action": action})
    result: dict[str, Any] = {"status": "ok", "item_id": item_id}
    if action == "ask":
        result["note"] = "The owner sees the question on the board. Do not answer it yourself; wait for the reply."
    return result, None


def _audit(decision: str, summary: str, detail: dict[str, Any]) -> None:
    context = run_context.current()
    try:
        audit.record(TOOL_NAME, "write", decision, summary=summary, detail=detail, channel=context.channel, task_id=context.task_id, conversation_id=context.conversation_id, actor="agent")
    except Exception:  # noqa: BLE001 - audit gagal tidak boleh menutupi hasil tool
        pass
