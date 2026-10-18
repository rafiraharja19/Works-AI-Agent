"""Jendela waktu RAG dan aturan visibilitas agenda (Phase 259). Modul murni: tanpa jaringan, tanpa impor config.

Semantik jendela (keputusan K11, default rekomendasi): zona `APP_TIMEZONE` (default `Asia/Jakarta`); "hari ini/besok/lusa" per hari
kalender; "minggu ini/depan" Senin–Minggu; selain itu (termasuk "deadline"/pertanyaan umum) = sekarang sampai 7 hari ke depan.
Aturan visibilitas SAMA dengan `isReminderVisible` di frontend (`tasku-buddy-frontend/src/lib/reminders.ts`).
"""

from __future__ import annotations

import os
import re
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone, tzinfo
from typing import Any, Optional

DEFAULT_TIMEZONE = "Asia/Jakarta"
GENERAL_WINDOW_DAYS = 7

_DAY_OFFSETS = {"hari ini": 0, "besok": 1, "lusa": 2}
_WEEK_OFFSETS = {"minggu ini": 0, "minggu depan": 1}


@dataclass(frozen=True)
class TimeWindow:
    start: datetime  # UTC, inklusif
    end: datetime  # UTC, eksklusif
    label: str


def app_timezone() -> tzinfo:
    """Zona aplikasi dari env `APP_TIMEZONE`; zona tidak dikenal → Asia/Jakarta → UTC+7 tetap."""
    from zoneinfo import ZoneInfo

    for name in (os.getenv("APP_TIMEZONE", "").strip(), DEFAULT_TIMEZONE):
        if not name:
            continue
        try:
            return ZoneInfo(name)
        except Exception:  # noqa: BLE001 - zona tidak ada / tzdata tidak terpasang
            continue
    return timezone(timedelta(hours=7))


def _contains(text: str, phrase: str) -> bool:
    return re.search(rf"(?<!\w){re.escape(phrase)}(?!\w)", text) is not None


def resolve_time_window(message: Optional[str], now: Optional[datetime] = None) -> TimeWindow:
    """Jendela waktu dari pesan pengguna. Hari spesifik menang atas minggu, minggu atas umum."""
    current = (now or datetime.now(timezone.utc)).astimezone(timezone.utc)
    zone = app_timezone()
    local = current.astimezone(zone)
    today = datetime(local.year, local.month, local.day, tzinfo=zone)
    text = " ".join((message or "").lower().split())

    days = sorted(offset for phrase, offset in _DAY_OFFSETS.items() if _contains(text, phrase))
    if days:
        start = today + timedelta(days=days[0])
        end = today + timedelta(days=days[-1] + 1)
        label = ", ".join(phrase for phrase, offset in _DAY_OFFSETS.items() if offset in days)
        return TimeWindow(start.astimezone(timezone.utc), end.astimezone(timezone.utc), label)

    weeks = sorted(offset for phrase, offset in _WEEK_OFFSETS.items() if _contains(text, phrase))
    if weeks:
        monday = today - timedelta(days=today.weekday())
        start = monday + timedelta(weeks=weeks[0])
        end = monday + timedelta(weeks=weeks[-1] + 1)
        label = ", ".join(phrase for phrase, offset in _WEEK_OFFSETS.items() if offset in weeks)
        return TimeWindow(start.astimezone(timezone.utc), end.astimezone(timezone.utc), label)

    return TimeWindow(current, current + timedelta(days=GENERAL_WINDOW_DAYS), f"{GENERAL_WINDOW_DAYS} hari ke depan")


def _parse(value: Any) -> Optional[datetime]:
    if not isinstance(value, str) or not value:
        return None
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)


def is_reminder_visible(row: dict, now: Optional[datetime] = None) -> bool:
    """Aturan visibilitas siswa: identik dengan `isReminderVisible` frontend (kecuali baris tanpa `at` terbaca: dianggap terlihat)."""
    ts = (now or datetime.now(timezone.utc)).astimezone(timezone.utc)

    visibility_start = row.get("visibility_start")
    if visibility_start:
        start = _parse(visibility_start)
        if start is not None and ts < start:
            return False

    visibility_end = row.get("visibility_end")
    if visibility_end:
        end = _parse(visibility_end)
        return end is not None and ts <= end

    republish_until = _parse(row.get("republish_until"))
    if republish_until is not None and ts <= republish_until:
        return True

    deadline = _parse(row.get("at"))
    # `at` NOT NULL di database; baris tanpa `at` terbaca tidak dapat dinilai → dipertahankan (jangan membuang data diam-diam).
    return deadline is None or ts <= deadline
