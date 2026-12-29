"""Fungsi bantu jalur chat: dispatcher tool agentik, sumber RAG untuk UI, judul otomatis (Phase 266)."""

import asyncio
import contextlib
import logging
import re
import time
from chat_file_memory import dispatch_open_file_tool_call
from conversations import set_conversation_title
from gemini_client import generate
from request_context import provider_call_purpose
from secret_redaction import redact_secrets
from calc_tool import CALC_TOOL_NAMES, CalcSession
from tools_calculator import dispatch_calculator_tool_call
from tools_local import dispatch_local_tool_call
import mcp_manager
import run_context
import subagents
from store import audit, db
import tool_hooks
import tool_registry
import tools_local
from tools_memory import dispatch_memory_tool_call
from tools_schedule import dispatch_schedule_tool_call
from tools_coding_agent import dispatch_coding_agent_tool_call
from tools_send import dispatch_send_tool_call
from tools_browser import dispatch_browser_tool_call
from tools_capabilities import dispatch_capabilities_tool_call
from tools_plugins import dispatch_plugins_tool_call
from bot_kickoff import dispatch_propose_bot_config_call
from tools_bot_items import dispatch_bot_item_call
from tools_subagent_profiles import dispatch_propose_subagent_profile_call
from tools_execute_code import dispatch_execute_code_tool_call
from tools_vault import dispatch_vault_tool_call
from tools_todo import dispatch_todo_tool_call
from tools_open import dispatch as dispatch_open_tool_call
from agent_context import lookup
from agent_context.lookup import dispatch as dispatch_find_tool_call
from tools_plan import dispatch as dispatch_plan_tool_call
from tools_side_chat import dispatch as dispatch_side_tool_call
from tools_secret import dispatch as dispatch_secret_tool_call
from tools_connect import dispatch as dispatch_connect_tool_call
from tools_skills import dispatch_skill_tool_call
import untrusted
from tools_reminders import dispatch_tool_call
from tools_web_search import WebSearchSession, dispatch_web_search_tool_call
from typing import Optional

logger = logging.getLogger(__name__)


WEB_SEARCH_TOOL_NAMES = {tool.name for tool in tool_registry.TOOLS.values() if tool.handler == "web_search"}


def _make_agentic_dispatcher(user_message: str = "", risk: str = "low", calc_session: Optional[CalcSession] = None):
    """Dispatcher per permintaan: web_search dibatasi dua panggilan dan diberi petunjuk bila hasil pertama buruk."""

    session = WebSearchSession(user_message=user_message, risk=risk)

    def dispatch(name: str, args: dict):
        if name in WEB_SEARCH_TOOL_NAMES or name in CALC_TOOL_NAMES:  # jalur sesi ini melewati _dispatch_any_tool_call
            denied = _bot_policy_denied(name, args)
            if denied is not None:
                return denied, None
        if name in WEB_SEARCH_TOOL_NAMES:
            response, staged = session.dispatch(name, args)
            return untrusted.mark(response, "web_search"), staged
        if name in CALC_TOOL_NAMES:
            # Tool define_calculation (Calc v2): sesi dibagi antar pass (repair gate) agar model valid tidak hilang.
            return (calc_session or CalcSession()).dispatch(name, args)
        return _dispatch_any_tool_call(name, args)

    def dispatch_with_hooks(name: str, args: dict):
        """Hooks pre/post tool (15.5-h): hanya memperketat (blok / paksa kartu) dan mencatat; mati bawaan."""
        if name == "use_tool":  # 31e.8c1: diurai sebelum semua pemeriksaan (loop sudah mengurainya; ini untuk pemanggil lain)
            name, args, refusal = lookup.resolve(args, run_context.current().offered)
            if refusal is not None:
                return refusal, None
        if name == "dispatch_action" and isinstance(args, dict) and isinstance(args.get("name"), str) and args["name"] in mcp_manager.manager.tool_names() - mcp_manager.META_TOOL_NAMES:
            name, args = args["name"], (args.get("arguments") if isinstance(args.get("arguments"), dict) else {})  # katalog malas: hook, izin, dan kartu bekerja pada tool aslinya (15.8-b)
        verdict, reason = tool_hooks.before(name, args)
        if verdict == "block":
            return {"error": "blocked_by_hook", "message": reason}, None
        if verdict == "ask":
            if tool_has_own_approval(name, args):
                with tool_hooks.forcing_approval():  # kartu bawaan tool, tanpa jalan pintas aturan allow/izin sesi/smart approval
                    result = dispatch(name, args)
            else:
                with tool_hooks.forcing_approval() if tools_local.card_required() else contextlib.nullcontext():
                    return tools_local.request_gate(name, args, reason), None
        elif tools_local.card_required() and not tool_has_own_approval(name, args):  # 37.4: tool berefek tanpa kartu sendiri, dari mesin CLI
            return tools_local.request_gate(name, args, "This engine needs your approval before Works runs a tool that can change something.", summary=f"Run tool {name}"), None
        else:
            result = dispatch(name, args)
        if isinstance(result, tuple) and result and isinstance(result[0], dict) and "__approval__" not in result[0]:
            tool_hooks.after(name, args, result[0])
        return result

    return dispatch_with_hooks


def tool_has_own_approval(name: str, args: dict) -> bool:
    """True bila tool ini memang meminta kartu persetujuan sendiri (via ``request_approval``) untuk panggilan ini (kolom ``card`` di ``tool_registry``)."""
    tool = tool_registry.TOOLS.get(name)
    card = tool.card if tool is not None else False
    if card is True:
        return True  # 21.6-1 (B-F9): semua tool yang memang meminta kartu sendiri, supaya hook "ask" tidak mematikannya
    if tools_local.secret_targets(name, args or {}):
        return True  # berkas rahasia: kartunya sendiri, jangan dibungkus kartu hook
    if card:
        return (args or {}).get("action") in card
    if name in mcp_manager.manager.tool_names():
        info = mcp_manager.manager.classify(name)
        return bool(info) and not info.get("auto")
    return False


def _bot_policy_denied(name: str, args: dict) -> Optional[dict]:
    """Galat ``bot_policy_denied`` (sudah diaudit) bila Bot giliran ini tidak boleh memanggil ``name``; selain itu None."""
    import bot_policy

    policy = bot_policy.active_policy()
    if policy is None:
        return None
    denied = bot_policy.check_tool_dispatch(name, args, policy)
    if denied is not None:
        try:
            audit.record(name, "write", "blocked", summary="bot_policy", detail={"bot_id": policy.bot_id, "team_id": policy.team_id}, channel=run_context.current().channel, task_id=run_context.current().task_id, conversation_id=run_context.current().conversation_id)
        except Exception:  # noqa: BLE001 - audit gagal tidak boleh membuka jalan
            pass
    return denied


def _dispatch_any_tool_call(name: str, args: dict):
    import plan_mode
    import tools_local

    denied = plan_mode.blocked(name, args)  # mode Plan (Fase 18.2): tanpa efek samping, juga untuk subagen
    if denied is not None:
        try:
            audit.record(name, "write", "blocked", summary="plan_mode", channel=run_context.current().channel, task_id=run_context.current().task_id, conversation_id=run_context.current().conversation_id)
        except Exception:  # noqa: BLE001 - audit gagal tidak boleh membuka jalan
            pass
        return denied, None
    policy_denied = _bot_policy_denied(name, args)
    if policy_denied is not None:
        return policy_denied, None
    busy = tools_local.side_chat_busy_folder_guard(name, args)
    if busy is not None:
        return busy, None
    tool = tool_registry.TOOLS.get(name)
    if tool is not None and tool.handler not in ("", "reminders"):
        return _HANDLERS[tool.handler](name, args)
    if name in mcp_manager.manager.tool_names():
        return mcp_manager.dispatch_mcp_tool_call(name, args)
    return dispatch_tool_call(name, args)  # pengingat; nama tanpa baris berakhir di sini dan ditolak ("Unknown tool")


def _dispatch_web_search(name: str, args: dict):
    response, staged = dispatch_web_search_tool_call(name, args)  # B-F20: jalur ini dipakai subagen; hasil web wajib bertanda tidak tepercaya
    return (response if untrusted.is_marked(response) else untrusted.mark(response, "web_search")), staged


# Kunci = ``tool_registry.Tool.handler``. Lambda supaya nama fungsi dicari saat dipanggil (bukan saat impor).
_HANDLERS = {
    "calculator": lambda name, args: dispatch_calculator_tool_call(name, args),
    "web_search": _dispatch_web_search,
    "open_file": lambda name, args: dispatch_open_file_tool_call(args),
    "skills": lambda name, args: dispatch_skill_tool_call(name, args),
    "delegate": lambda name, args: subagents.dispatch_delegate_tool_call(name, args),
    "memory": lambda name, args: dispatch_memory_tool_call(name, args),
    "todo": lambda name, args: dispatch_todo_tool_call(name, args),
    "schedule": lambda name, args: dispatch_schedule_tool_call(name, args),
    "send": lambda name, args: dispatch_send_tool_call(name, args),
    "coding_agent": lambda name, args: dispatch_coding_agent_tool_call(name, args),
    "vault": lambda name, args: dispatch_vault_tool_call(name, args),
    "execute_code": lambda name, args: dispatch_execute_code_tool_call(name, args),
    "plugins": lambda name, args: dispatch_plugins_tool_call(name, args),
    "subagent_profile": lambda name, args: dispatch_propose_subagent_profile_call(name, args),
    "bot_item": lambda name, args: dispatch_bot_item_call(name, args),
    "bot_config": lambda name, args: dispatch_propose_bot_config_call(name, args),
    "capabilities": lambda name, args: dispatch_capabilities_tool_call(name, args),
    "browser": lambda name, args: dispatch_browser_tool_call(name, args),
    "plan": lambda name, args: dispatch_plan_tool_call(name, args),
    "side": lambda name, args: dispatch_side_tool_call(name, args),
    "open": lambda name, args: dispatch_open_tool_call(name, args),
    "find": lambda name, args: dispatch_find_tool_call(name, args),
    "secret": lambda name, args: dispatch_secret_tool_call(name, args),
    "connect": lambda name, args: dispatch_connect_tool_call(name, args),
    "local": lambda name, args: dispatch_local_tool_call(name, args),
}


def _dedupe_by_key(items: list, key: str) -> list:
    """Buang duplikat berdasar nilai field `key` (urutan pertama menang)."""
    seen = set()
    deduped = []
    for item in items:
        value = item.get(key)
        if not value or value in seen:
            continue
        seen.add(value)
        deduped.append(item)
    return deduped


async def wait_briefly(job: "asyncio.Future", seconds: float) -> bool:
    """Tunggu `job` paling lama `seconds`; job TIDAK dibatalkan saat waktu habis. True bila sudah selesai."""

    try:
        await asyncio.wait_for(asyncio.shield(job), seconds)
        return True
    except asyncio.TimeoutError:
        return False


TITLE_MAX_WORDS = 6
TITLE_MAX_CHARS = 80  # judul yang lebih panjang dianggap bukan judul (model menjawab, bukan menamai)
TITLE_DEFAULT_MODEL = "gemini-3.5-flash-lite"
_CHANNEL_LABELS = {
    "desktop": "Desktop", "web-remote": "Remote", "telegram": "Telegram", "whatsapp": "WhatsApp",
    "email": "Email", "scheduler": "Scheduled", "webhook": "Webhook",
}
# Awal kalimat yang menandakan model menolak/meminta maaf, bukan menamai percakapan (Indonesia dan Inggris).
_APOLOGY_START = re.compile(r"^(sorry|apolog|i('m| am)? (sorry|unable)|i (can't|cannot|can not)|as an ai|maaf|mohon maaf|saya (tidak|belum) (dapat|bisa))", re.IGNORECASE)


def title_models() -> list[str]:
    """14b.B1d: model judul = peran ``light`` di registry (urutan = cadangan); bawaan bila registry kosong atau galat."""
    import provider_router

    try:
        models = [m for m in provider_router.models_for_role("light") if isinstance(m, str) and m]
    except Exception:  # noqa: BLE001 - judul best-effort
        models = []
    return models or [TITLE_DEFAULT_MODEL]


def clean_title(raw: object) -> Optional[str]:
    """Judul bersih dari keluaran model, atau ``None`` bila kosong, berupa permintaan maaf, atau terlalu panjang."""
    text = str(raw or "").strip()
    if not text:
        return None
    text = text.splitlines()[0].strip().strip("\"'`*#").strip().rstrip(".:;")
    if not text or len(text) > TITLE_MAX_CHARS or _APOLOGY_START.match(text):
        return None
    return text


def fallback_title(channel: str, user_message: str, sender: Optional[str] = None, today: Optional[str] = None) -> str:
    """Judul cadangan tanpa model: kanal jauh = ``{Kanal} · {pengirim} · {tanggal}``; desktop = enam kata pertama pesan."""
    if channel != "desktop":
        parts = [_CHANNEL_LABELS.get(channel, channel.title())]
        if sender and sender != run_context.LOCAL_SENDER:
            parts.append(sender)
        parts.append(today or time.strftime("%Y-%m-%d"))
        return " · ".join(parts)[:TITLE_MAX_CHARS]
    words = redact_secrets(user_message or "").split()
    return (" ".join(words[:TITLE_MAX_WORDS]) or "New chat")[:TITLE_MAX_CHARS]


def _conversation_channel(conversation_id: str) -> str:
    try:
        return run_context.origin_channel_for(db.scalar("SELECT origin_channel FROM conversations WHERE id = ?", (conversation_id,)))
    except Exception:  # noqa: BLE001
        return "desktop"


def _has_title(conversation_id: str) -> bool:
    try:
        return bool(db.scalar("SELECT title FROM conversations WHERE id = ?", (conversation_id,)))
    except Exception:  # noqa: BLE001
        return False


def _maybe_generate_title(
    conversation_id: str,
    user_message: str,
    assistant_message: str,
) -> None:
    """Best-effort: buat judul singkat dari giliran pertama percakapan. Gagal, kosong, atau berupa permintaan maaf = judul cadangan,
    jadi percakapan baru tidak pernah tanpa judul (14b.B1d). Kegagalan di sini TIDAK BOLEH mengganggu response chat -- sudah
    dipanggil setelah frame `done` terkirim."""

    title: Optional[str] = None
    try:
        with provider_call_purpose("title"):
            title = clean_title(_generate_title_text(user_message, assistant_message))
    except Exception as exc:
        logger.warning(f"AUTO-TITLE WARNING: {type(exc).__name__}")
    try:
        if _has_title(conversation_id):
            return  # pengguna sudah mengganti nama selagi menunggu
        if title is None:
            title = fallback_title(_conversation_channel(conversation_id), user_message, run_context.current().route)
        set_conversation_title(conversation_id, title[:200])
    except Exception as exc:
        logger.warning(f"AUTO-TITLE WARNING: {type(exc).__name__}")


def _generate_title_text(user_message: str, assistant_message: str) -> str:
    models = title_models()
    return generate(
            contents=[
                {
                    "role": "user",
                    "text": (
                        f"Write a short title (at most {TITLE_MAX_WORDS} words, no quotation marks, no trailing punctuation) "
                        "for the conversation below. Write the title in the same language as the user's message. "
                        "Reply with the title only.\n\n"
                        f"User: {redact_secrets(user_message)}\n"
                        f"Assistant: {redact_secrets(assistant_message)}"
                    ),
                }
            ],
            model=models[0],
            temperature=0.3,
            # Phase 260: tanpa model di luar registry dan tanpa teks maaf sebagai judul; cadangan = sisa urutan peran ``light``.
            fallback_models=models[1:],
            raise_on_failure=True,
        )
