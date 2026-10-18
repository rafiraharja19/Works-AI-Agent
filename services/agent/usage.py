import logging
import threading
import time
from datetime import datetime, timezone
from typing import Dict, Optional

from config import DAILY_TEXT_CALL_LIMIT, DAILY_TTS_CALL_LIMIT, BURST_GUARD_SECONDS, RESEARCH_DAILY_LIMIT_PER_USER
from rag import supabase

logger = logging.getLogger(__name__)

DAILY_LIMITS = {
    "text_calls": DAILY_TEXT_CALL_LIMIT,
    "tts_calls": DAILY_TTS_CALL_LIMIT,
    "research_jobs": RESEARCH_DAILY_LIMIT_PER_USER,
}

# Phase 284 M2 (AUD-006): increment atomik lewat RPC `ai_usage_try_increment` (migrasi 20261008131000). None = belum dicek;
# False = fungsi belum ada di DB -> jalur baca->upsert lama (perilaku sebelum phase ini).
_rpc_supported: Optional[bool] = None


def _missing_rpc(exc: Exception) -> bool:
    text = str(exc)
    return "ai_usage_try_increment" in text and (
        "PGRST202" in text or "42883" in text or "Could not find the function" in text or "does not exist" in text
    )


def _today_utc() -> str:
    return datetime.now(timezone.utc).date().isoformat()


def _get_usage_today(user_id: str) -> dict:
    today = _today_utc()
    result = (
        supabase.table("ai_usage")
        .select("*")
        .eq("user_id", user_id)
        .eq("day", today)
        .limit(1)
        .execute()
    )

    if result.data:
        return result.data[0]

    return {
        "user_id": user_id,
        "day": today,
        "text_calls": 0,
        "image_calls": 0,
        "tts_calls": 0,
    }


def check_and_increment(user_id: str, call_type: str) -> bool:
    """Naikkan pemakaian harian bila belum mencapai batas positif.

    Limit yang tidak ada, None, atau <= 0 berarti tanpa batas; kembalikan
    True tanpa membaca maupun menulis database untuk kategori tersebut.
    """

    limit = DAILY_LIMITS.get(call_type)
    if limit is None or limit <= 0:
        return True

    global _rpc_supported
    if _rpc_supported is not False:
        try:
            result = supabase.rpc(
                "ai_usage_try_increment", {"p_user": user_id, "p_kind": call_type, "p_limit": limit}
            ).execute()
        except Exception as exc:
            if not _missing_rpc(exc):
                raise
            _rpc_supported = False
            logger.warning("RPC ai_usage_try_increment belum ada; memakai jalur kuota lama (%s)", type(exc).__name__)
        else:
            _rpc_supported = True
            return result.data is True

    row = _get_usage_today(user_id)
    current = row.get(call_type, 0) or 0
    if current >= limit:
        return False

    supabase.table("ai_usage").upsert(
        {"user_id": user_id, "day": row["day"], call_type: current + 1},
        on_conflict="user_id,day",
    ).execute()
    return True


_last_request_at: Dict[str, float] = {}
_last_request_lock = threading.Lock()
MAX_TRACKED_USERS = 10_000  # batas memori (Phase 261): entri di luar jendela burst tidak relevan dan dibuang lebih dulu


def check_burst_guard(user_id: str) -> bool:
    """Tolak request yang datang terlalu cepat dari user yang sama."""

    now = time.monotonic()
    with _last_request_lock:
        last = _last_request_at.get(user_id)
        if last is not None and (now - last) < BURST_GUARD_SECONDS:
            return False

        if len(_last_request_at) >= MAX_TRACKED_USERS:
            for key in [k for k, ts in _last_request_at.items() if (now - ts) >= BURST_GUARD_SECONDS]:
                del _last_request_at[key]
            while len(_last_request_at) >= MAX_TRACKED_USERS:
                del _last_request_at[next(iter(_last_request_at))]
        _last_request_at.pop(user_id, None)
        _last_request_at[user_id] = now
        return True
