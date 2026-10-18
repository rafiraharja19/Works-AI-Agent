from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from supabase import create_client, Client

from config import (
    SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY,
)

from schemas import RAGResult
from rag_time import is_reminder_visible, resolve_time_window

import logging

logger = logging.getLogger(__name__)


# ============================================================
# Supabase Client
# ============================================================

supabase: Client = create_client(
    SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY,
)


# ============================================================
# Utility
# ============================================================

def _now_utc() -> datetime:
    return datetime.now(timezone.utc)


def _get_personal_completions(
    reminder_ids: list[str],
    user_id: Optional[str],
) -> dict[str, dict]:
    """
    Retrieve completion state for the current user.

    RAG uses a service-role Supabase client, so the user_id
    filter must be explicit.
    """

    if not reminder_ids or not user_id:
        return {}

    try:
        response = (
            supabase
            .table("reminder_completions")
            .select(
                "reminder_id,"
                "user_id,"
                "category,"
                "completed_at"
            )
            .eq(
                "user_id",
                user_id,
            )
            .in_(
                "reminder_id",
                reminder_ids,
            )
            .execute()
        )

        data = response.data or []

        return {
            str(item["reminder_id"]): item
            for item in data
        }

    except Exception as exc:
        logger.warning(f"Personal completion retrieval failed: {type(exc).__name__}")

        return {}


# ============================================================
# Shared helpers (Phase 259)
# ============================================================

_REMINDER_COLUMNS = (
    "id,title,course,category,day_label,date_label,time_label,location,detail,at,is_completed,"
    "visibility_start,visibility_end,republish_until"
)
# Baris diambil lebih banyak dari `limit` karena sebagian dibuang oleh aturan visibilitas / penyelesaian pengguna.
_OVERFETCH_FACTOR = 3
_OVERFETCH_CAP = 50


def _fetch_window_rows(query: Optional[str], limit: int, extra_eq: Optional[dict] = None) -> list[dict]:
    """Ambil reminder pada jendela waktu yang diturunkan dari pesan (zona Asia/Jakarta), urut `at` naik."""
    window = resolve_time_window(query)
    request = (
        supabase
        .table("reminders")
        .select(_REMINDER_COLUMNS)
        .gte("at", window.start.isoformat())
        .lt("at", window.end.isoformat())
        .eq("is_completed", False)
    )
    for column, value in (extra_eq or {}).items():
        request = request.eq(column, value)
    response = (
        request
        .order("at", desc=False)
        .limit(min(max(limit, 1) * _OVERFETCH_FACTOR, _OVERFETCH_CAP))
        .execute()
    )
    return [row for row in (response.data or []) if is_reminder_visible(row)]


def _annotate_personal_completion(data: list[dict], user_id: Optional[str]) -> dict[str, dict]:
    """Tandai tiap baris dengan status selesai milik pengguna (reminder_completions); kembalikan peta penyelesaian."""
    completions = _get_personal_completions(
        reminder_ids=[str(item["id"]) for item in data if item.get("id")],
        user_id=user_id,
    )
    for item in data:
        completion = completions.get(str(item.get("id")))
        item["personal_is_completed"] = completion is not None
        if completion:
            item["personal_completed_at"] = completion.get("completed_at")
    return completions


# ============================================================
# Reminder Retrieval
# ============================================================

def retrieve_reminders(
    query: Optional[str] = None,
    limit: int = 10,
    user_id: Optional[str] = None,
) -> RAGResult:
    """
    Retrieve reminder/agenda information from Supabase.

    Jendela waktu mengikuti pesan ("hari ini", "besok", "minggu ini", ... atau 7 hari ke depan); hanya agenda yang
    terlihat oleh siswa (aturan visibilitas aplikasi). Status selesai milik pengguna ditandai, tidak dibuang.

    This function does NOT act as a generic fallback.
    It is called only when the router determines that
    Works data is required.
    """

    try:
        data = _fetch_window_rows(query, limit)[:limit]
        _annotate_personal_completion(data, user_id)

        return RAGResult(
            source="reminders",
            data=data,
            found=len(data) > 0,
        )

    except Exception as exc:

        logger.warning(f"Reminder retrieval failed: {type(exc).__name__}")

        return RAGResult(
            source="reminders",
            data=[],
            found=False,
            error="retrieval_failed",
        )


# ============================================================
# Task Retrieval
# ============================================================

def retrieve_tasks(
    query: Optional[str] = None,
    limit: int = 10,
    user_id: Optional[str] = None,
) -> RAGResult:
    """
    Retrieve task-related information.

    The current Works schema stores task information
    primarily in the reminders table, where category
    identifies task-like records. Tugas yang sudah diselesaikan
    pengguna ini (reminder_completions) dibuang karena pertanyaannya
    "yang belum selesai".
    """

    try:
        data = _fetch_window_rows(query, limit, {"category": "tugas"})
        completions = _annotate_personal_completion(data, user_id)
        data = [item for item in data if str(item.get("id")) not in completions][:limit]

        return RAGResult(
            source="tasks",
            data=data,
            found=len(data) > 0,
        )

    except Exception as exc:

        logger.warning(f"Task retrieval failed: {type(exc).__name__}")

        return RAGResult(
            source="tasks",
            data=[],
            found=False,
            error="retrieval_failed",
        )


# ============================================================
# Calendar Retrieval
# ============================================================

def retrieve_calendar(
    query: Optional[str] = None,
    limit: int = 10,
    user_id: Optional[str] = None,
) -> RAGResult:
    """
    Retrieve calendar-like event information.

    Works currently stores scheduled events in reminders,
    so this function uses reminders as the underlying source.
    Hanya acara dalam jendela waktu pesan (bukan acara terlama sepanjang masa).
    """

    try:
        data = _fetch_window_rows(query, limit)[:limit]
        _annotate_personal_completion(data, user_id)

        return RAGResult(
            source="calendar",
            data=data,
            found=len(data) > 0,
        )

    except Exception as exc:

        logger.warning(f"Calendar retrieval failed: {type(exc).__name__}")

        return RAGResult(
            source="calendar",
            data=[],
            found=False,
            error="retrieval_failed",
        )


# ============================================================
# Intent-based Retrieval
# ============================================================

def retrieve_for_intent(
    intent: str,
    query: Optional[str] = None,
    limit: int = 10,
    user_id: Optional[str] = None,
) -> RAGResult:
    """
    Select the appropriate retrieval operation based
    on the already-classified intent.

    This function does NOT classify the user's message.
    """

    if intent == "REMINDER_QUERY":

        return retrieve_reminders(
            query=query,
            limit=limit,
            user_id=user_id,
        )

    if intent == "TASK_QUERY":

        return retrieve_tasks(
            query=query,
            limit=limit,
            user_id=user_id,
        )

    if intent == "CALENDAR_QUERY":

        return retrieve_calendar(
            query=query,
            limit=limit,
            user_id=user_id,
        )

    # --------------------------------------------------------
    # Critical safety behavior:
    #
    # Unknown/general intents must NOT automatically
    # retrieve agenda data.
    # --------------------------------------------------------

    return RAGResult(
        source=None,
        data=[],
        found=False,
    )
