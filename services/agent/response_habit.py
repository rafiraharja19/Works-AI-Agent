"""Kebiasaan jawaban ringkas terpelajar (Phase 145).

Default semua pengguna = jawaban lengkap berlapis. Pengguna yang setelah banyak percakapan terbukti SELALU meminta
jawaban ringkas (kata "singkat"/"ringkas" atau chip "Lebih sederhana") dilayani mode ringkas. Deteksi dihitung dari
pesan user sendiri (tidak ada data baru yang disimpan; hanya cache sementara di memori proses) dan tidak pernah
menggagalkan chat: kegagalan apa pun berarti "tidak ada kebiasaan" (default lengkap berlapis).

Presedensi: permintaan pada pesan sekarang (ditangani planner) > preferensi akun eksplisit > kebiasaan terpelajar > default.
"""

from __future__ import annotations

import os
import threading
import time
from typing import Any, Callable, Optional, Protocol

from response_planner import (
    _BRIEF_TERMS, _DETAILED_TERMS, _contains_any,
    depth_policy_enabled, rich_brief_requested,
)

import logging

logger = logging.getLogger(__name__)

FLAG_ENV = "AI_BRIEF_HABIT"
WINDOW_CONVERSATIONS = 10
WINDOW_MESSAGES = 40
RECENT_WINDOW = 10
MIN_MESSAGES = 8
MIN_BRIEF_MESSAGES = 4
MIN_BRIEF_CONVERSATIONS = 3
MIN_BRIEF_RATIO = 0.4
CACHE_TTL_SECONDS = 600
FAILURE_CACHE_SECONDS = 60

_cache: dict[str, tuple[float, bool]] = {}
_cache_lock = threading.Lock()
MAX_CACHE_ENTRIES = 10_000  # batas memori (Phase 261)


def _cache_put(user_id: str, expires_at: float, value: bool, current: float) -> None:
    with _cache_lock:
        if user_id not in _cache and len(_cache) >= MAX_CACHE_ENTRIES:
            for key in [k for k, (exp, _) in _cache.items() if exp <= current]:
                del _cache[key]
            while len(_cache) >= MAX_CACHE_ENTRIES:
                del _cache[next(iter(_cache))]
        _cache[user_id] = (expires_at, value)


def enabled() -> bool:
    return (os.getenv(FLAG_ENV) or "on").strip().lower() not in {"off", "0", "false", "no", "disabled"}


def brief_habit_from_messages(rows: list[dict]) -> bool:
    """``rows`` = pesan user terbaru-dulu: ``{"conversation_id": str, "text": str}``."""

    messages = [r for r in rows if isinstance(r.get("text"), str) and r["text"].strip()]
    total = len(messages)
    rich = depth_policy_enabled()
    # Rich needs stronger evidence; simple-language requests no longer count as brevity.
    minimum_messages, minimum_brief, minimum_conversations, minimum_ratio = (
        (12, 7, 4, 0.6) if rich else
        (MIN_MESSAGES, MIN_BRIEF_MESSAGES, MIN_BRIEF_CONVERSATIONS, MIN_BRIEF_RATIO)
    )
    def requests_brief(text: str) -> bool:
        return rich_brief_requested(text) if rich else _contains_any(text, _BRIEF_TERMS)

    if total < minimum_messages:
        return False
    brief_rows = [r for r in messages if requests_brief(r["text"])]
    if len(brief_rows) < minimum_brief or len(brief_rows) / total < minimum_ratio:
        return False
    if len({r.get("conversation_id") for r in brief_rows}) < minimum_conversations:
        return False
    recent = messages[:RECENT_WINDOW]
    recent_brief = sum(1 for r in recent if requests_brief(r["text"]))
    recent_detailed = sum(
        1 for r in recent if _contains_any(r["text"], _DETAILED_TERMS) and not requests_brief(r["text"])
    )
    return recent_brief >= (4 if rich else 1) and recent_detailed <= recent_brief


class HabitStore(Protocol):
    def recent_user_messages(self, user_id: str) -> list[dict]: ...


class SupabaseHabitStore:
    def __init__(self, client: Any = None) -> None:
        if client is None:
            from rag import supabase as client  # impor malas agar modul ini dapat dites tanpa konfigurasi
        self.db = client

    def recent_user_messages(self, user_id: str) -> list[dict]:
        convs = (
            self.db.table("conversations")
            .select("id")
            .eq("user_id", user_id)
            .order("last_message_at", desc=True)
            .limit(WINDOW_CONVERSATIONS)
            .execute()
        )
        ids = [row["id"] for row in (convs.data or [])]
        if not ids:
            return []
        rows = (
            self.db.table("messages")
            .select("conversation_id, content, created_at")
            .in_("conversation_id", ids)
            .eq("role", "user")
            .order("created_at", desc=True)
            .limit(WINDOW_MESSAGES)
            .execute()
        )
        return [{"conversation_id": r["conversation_id"], "text": r.get("content") or ""} for r in (rows.data or [])]


def prefers_brief_for_user(
    user_id: Optional[str],
    *,
    memory: Any = None,
    store: Optional[HabitStore] = None,
    now: Callable[[], float] = time.time,
) -> bool:
    if not user_id or not enabled():
        return False
    cache_key = f"rich:{user_id}" if depth_policy_enabled() else user_id
    cached = _cache.get(cache_key)
    if cached and cached[0] > now():
        return cached[1]
    try:
        value = _compute(user_id, memory, store)
    except Exception as exc:  # pragma: no cover - jaringan/DB; tidak boleh menggagalkan chat
        logger.warning(f"dilewati: {type(exc).__name__}")
        _cache_put(cache_key, now() + FAILURE_CACHE_SECONDS, False, now())
        return False
    _cache_put(cache_key, now() + CACHE_TTL_SECONDS, value, now())
    return value


def _compute(user_id: str, memory: Any, store: Optional[HabitStore]) -> bool:
    if memory is None:
        from account_memory import AccountMemory

        memory = AccountMemory()
    explicit = memory.active_values(user_id).get("response_length")
    if explicit == "brief":
        return True
    if explicit in {"detailed", "standard"}:
        return False
    return brief_habit_from_messages((store or SupabaseHabitStore()).recent_user_messages(user_id))


def clear_cache() -> None:
    _cache.clear()
