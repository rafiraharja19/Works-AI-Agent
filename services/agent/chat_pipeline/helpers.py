"""Fungsi bantu jalur chat: dispatcher tool agentik, sumber RAG untuk UI, judul otomatis (Phase 266)."""

import logging
from chat_file_memory import OPEN_FILE_TOOL_NAMES, dispatch_open_file_tool_call
from conversations import set_conversation_title
from gemini_client import generate
from request_context import provider_call_purpose
from secret_redaction import redact_secrets
from calc_tool import CALC_TOOL_NAMES, CalcSession
from tools_calculator import CALCULATOR_TOOL_NAMES, dispatch_calculator_tool_call
from tools_reminders import dispatch_tool_call
from tools_rooms import dispatch_tool_call as dispatch_room_tool_call
from tools_web_search import WebSearchSession, dispatch_web_search_tool_call
from typing import Optional

logger = logging.getLogger(__name__)


ROOM_TOOL_NAMES = {
    "list_my_rooms",
    "list_room_tasks",
    "list_room_task_progress",
    "list_room_submissions",
}


WEB_SEARCH_TOOL_NAMES = {"web_search"}


def _make_agentic_dispatcher(user_message: str = "", risk: str = "low", calc_session: Optional[CalcSession] = None):
    """Dispatcher per permintaan: web_search dibatasi dua panggilan dan diberi petunjuk bila hasil pertama buruk."""

    session = WebSearchSession(user_message=user_message, risk=risk)

    def dispatch(user_id: str, name: str, args: dict):
        if name in WEB_SEARCH_TOOL_NAMES:
            return session.dispatch(name, args)
        if name in CALC_TOOL_NAMES:
            # Tool define_calculation (Calc v2): sesi dibagi antar pass (repair gate) agar model valid tidak hilang.
            return (calc_session or CalcSession()).dispatch(name, args)
        return _dispatch_any_tool_call(user_id, name, args)

    return dispatch


def _dispatch_any_tool_call(user_id: str, name: str, args: dict):
    if name in CALCULATOR_TOOL_NAMES:
        return dispatch_calculator_tool_call(name, args)
    if name in ROOM_TOOL_NAMES:
        return dispatch_room_tool_call(user_id, name, args)
    if name in WEB_SEARCH_TOOL_NAMES:
        return dispatch_web_search_tool_call(name, args)
    if name in OPEN_FILE_TOOL_NAMES:
        return dispatch_open_file_tool_call(user_id, args)
    return dispatch_tool_call(user_id, name, args)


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


def _build_sources(rag_result) -> Optional[list]:
    """Ringkasan item RAG untuk Panel Sumber di klien (subset field, hindari data internal)."""
    if not rag_result or not getattr(rag_result, "found", False):
        return None
    items = []
    for item in (rag_result.data or []):
        items.append({
            "id": item.get("id"),
            "title": item.get("title"),
            "course": item.get("course"),
            "category": item.get("category"),
            "day_label": item.get("day_label"),
            "date_label": item.get("date_label"),
            "time_label": item.get("time_label"),
            "location": item.get("location"),
        })
    return items or None


def _maybe_generate_title(
    conversation_id: str,
    user_message: str,
    assistant_message: str,
) -> None:
    """Best-effort: buat judul singkat dari giliran pertama percakapan.
    Kegagalan di sini TIDAK BOLEH mengganggu response chat -- sudah
    dipanggil setelah frame `done` terkirim."""

    try:
        with provider_call_purpose("title"):
            title = _generate_title_text(user_message, assistant_message)
        title = title.strip().strip('"').strip("'")
        if title:
            set_conversation_title(conversation_id, title[:200])
    except Exception as exc:
        logger.warning(f"AUTO-TITLE WARNING: {type(exc).__name__}")


def _generate_title_text(user_message: str, assistant_message: str) -> str:
    return generate(
            contents=[
                {
                    "role": "user",
                    "text": (
                        "Buat judul singkat (maksimal 6 kata, tanpa tanda "
                        "kutip) untuk percakapan berikut, dalam Bahasa "
                        "Indonesia jika percakapannya berbahasa Indonesia:\n\n"
                        f"User: {redact_secrets(user_message)}\n"
                        f"Asisten: {redact_secrets(assistant_message)}"
                    ),
                }
            ],
            model="gemini-3.5-flash-lite",
            temperature=0.3,
            # Phase 260: tanpa model di luar registry dan tanpa teks maaf sebagai judul.
            fallback_models=[],
            raise_on_failure=True,
        )
