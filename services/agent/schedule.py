"""Mesin jadwal murni (Fase 5): hitung kapan sebuah tugas terjadwal berjalan berikutnya.

Jenis jadwal (``schedule_kind`` + ``schedule_spec``), semua dalam zona waktu lokal:

| Jenis | Spec | Contoh |
|---|---|---|
| ``once`` | ``{"at": "2026-10-22T07:00"}`` | sekali pada waktu itu |
| ``interval`` | ``{"every_minutes": 90, "start": "2026-10-22T08:00"?}`` | tiap 90 menit (``start`` = jangkar, opsional) |
| ``daily`` | ``{"time": "07:00"}`` | tiap hari jam 07.00 |
| ``weekly`` | ``{"days": [0, 4], "time": "17:30"}`` | Senin dan Jumat 17.30 (0 = Senin ... 6 = Minggu) |
| ``cron`` | ``{"expr": "0 7 * * 1-5"}`` | cron 5 field: menit jam tgl bulan hari-minggu (0/7 = Minggu) |

Tanpa dependensi: parser cron ditulis di sini (``*``, daftar, rentang, langkah ``*/n`` dan ``a-b/n``).
"""

from __future__ import annotations

import os
import re
from datetime import date, datetime, time, timedelta, timezone, tzinfo
from typing import Any, Iterator, Optional

KINDS = ("once", "interval", "daily", "weekly", "cron")
MAX_INTERVAL_MINUTES = 525_600  # 1 tahun
MAX_SEARCH_DAYS = 366 * 5
_TIME = re.compile(r"^([01]?\d|2[0-3]):([0-5]\d)$")


class ScheduleError(ValueError):
    """Jadwal tidak valid (pesan aman ditampilkan ke pengguna)."""


def local_tz() -> tzinfo:
    """Zona waktu jadwal: ``WORKS_TIMEZONE`` (nama IANA) bila diset, selain itu zona lokal mesin."""
    name = (os.getenv("WORKS_TIMEZONE") or "").strip()
    if name:
        try:
            from zoneinfo import ZoneInfo

            return ZoneInfo(name)
        except Exception as exc:  # noqa: BLE001
            raise ScheduleError(f"Unknown WORKS_TIMEZONE: {name}") from exc
    return datetime.now().astimezone().tzinfo or timezone.utc


def _parse_local(value: Any, tz: tzinfo, field: str) -> datetime:
    if not isinstance(value, str) or not value.strip():
        raise ScheduleError(f"'{field}' must be an ISO date-time (for example 2026-10-22T07:00).")
    try:
        parsed = datetime.fromisoformat(value.strip())
    except ValueError as exc:
        raise ScheduleError(f"'{field}' is not a valid ISO date-time.") from exc
    return parsed.replace(tzinfo=tz) if parsed.tzinfo is None else parsed


def _parse_time(value: Any) -> time:
    match = _TIME.match(value.strip()) if isinstance(value, str) else None
    if not match:
        raise ScheduleError("'time' must be formatted HH:MM (00:00-23:59).")
    return time(int(match.group(1)), int(match.group(2)))


# --- cron ----------------------------------------------------------------------------------------------------------


def _parse_field(text: str, low: int, high: int, name: str, *, sunday_alias: bool = False) -> frozenset[int]:
    values: set[int] = set()
    for part in text.split(","):
        step = 1
        if "/" in part:
            part, step_text = part.split("/", 1)
            if not step_text.isdigit() or int(step_text) < 1:
                raise ScheduleError(f"The cron step is not valid in {name}.")
            step = int(step_text)
        if part in ("*", ""):
            start, end = low, high
        elif "-" in part:
            a, b = part.split("-", 1)
            if not (a.isdigit() and b.isdigit()):
                raise ScheduleError(f"The cron range is not valid in {name}.")
            start, end = int(a), int(b)
        elif part.isdigit():
            start = int(part)
            end = high if step > 1 else start
        else:
            raise ScheduleError(f"The cron value is not valid in {name}: {part}")
        upper = 7 if sunday_alias else high
        if start < low or end > upper or start > end:
            raise ScheduleError(f"The cron value is out of range in {name}.")
        values.update(range(start, end + 1, step))
    if sunday_alias and 7 in values:
        values.discard(7)
        values.add(0)
    return frozenset(values)


def parse_cron(expr: Any) -> dict[str, Any]:
    if not isinstance(expr, str):
        raise ScheduleError("'expr' must be a 5-field cron string.")
    fields = expr.split()
    if len(fields) != 5:
        raise ScheduleError("Cron needs 5 fields: minute hour day month weekday.")
    minute = _parse_field(fields[0], 0, 59, "menit")
    hour = _parse_field(fields[1], 0, 23, "jam")
    dom = _parse_field(fields[2], 1, 31, "tanggal")
    month = _parse_field(fields[3], 1, 12, "bulan")
    dow = _parse_field(fields[4], 0, 6, "hari-minggu", sunday_alias=True)
    return {"minute": minute, "hour": hour, "dom": dom, "month": month, "dow": dow, "dom_any": fields[2].startswith("*"), "dow_any": fields[4].startswith("*")}


def _cron_day_matches(parsed: dict[str, Any], day: date) -> bool:
    if day.month not in parsed["month"]:
        return False
    dom_ok = day.day in parsed["dom"]
    dow_ok = ((day.weekday() + 1) % 7) in parsed["dow"]  # cron: 0 = Minggu
    if parsed["dom_any"] and parsed["dow_any"]:
        return True
    if parsed["dom_any"]:
        return dow_ok
    if parsed["dow_any"]:
        return dom_ok
    return dom_ok or dow_ok  # keduanya dibatasi: cocok bila salah satu cocok (perilaku cron standar)


# --- validasi dan perhitungan --------------------------------------------------------------------------------------


def validate(kind: str, spec: Any) -> dict[str, Any]:
    """Spec yang sudah dinormalkan; melempar ``ScheduleError`` bila tidak valid."""
    if kind not in KINDS:
        raise ScheduleError(f"Unknown schedule kind: {kind}")
    if not isinstance(spec, dict):
        raise ScheduleError("The schedule spec must be an object.")
    tz = local_tz()
    if kind == "once":
        return {"at": _parse_local(spec.get("at"), tz, "at").isoformat()}
    if kind == "interval":
        minutes = spec.get("every_minutes")
        if isinstance(minutes, bool) or not isinstance(minutes, int) or not 1 <= minutes <= MAX_INTERVAL_MINUTES:
            raise ScheduleError(f"'every_minutes' must be an integer from 1 to {MAX_INTERVAL_MINUTES}.")
        out: dict[str, Any] = {"every_minutes": minutes}
        if spec.get("start") not in (None, ""):
            out["start"] = _parse_local(spec["start"], tz, "start").isoformat()
        return out
    if kind == "daily":
        parsed = _parse_time(spec.get("time"))
        return {"time": f"{parsed.hour:02d}:{parsed.minute:02d}"}
    if kind == "weekly":
        days = spec.get("days")
        if not isinstance(days, list) or not days or any(isinstance(d, bool) or not isinstance(d, int) or not 0 <= d <= 6 for d in days):
            raise ScheduleError("'days' must be a list of weekdays 0-6 (0 = Monday).")
        parsed = _parse_time(spec.get("time"))
        return {"days": sorted(set(days)), "time": f"{parsed.hour:02d}:{parsed.minute:02d}"}
    parse_cron(spec.get("expr"))
    return {"expr": " ".join(str(spec["expr"]).split())}


def _aware_utc(moment: datetime) -> datetime:
    return moment.astimezone(timezone.utc)


def _at_local(day: date, at: time, tz: tzinfo) -> datetime:
    return datetime.combine(day, at, tzinfo=tz)


def next_run(kind: str, spec: dict[str, Any], after: datetime, tz: Optional[tzinfo] = None) -> Optional[datetime]:
    """Waktu eksekusi pertama SESUDAH ``after`` (UTC, aware), atau None bila tidak ada lagi (``once`` yang sudah lewat)."""
    tz = tz or local_tz()
    spec = validate(kind, spec)
    base = after.astimezone(tz)
    if kind == "once":
        at = _parse_local(spec["at"], tz, "at")
        return _aware_utc(at) if _aware_utc(at) > _aware_utc(after) else None
    if kind == "interval":
        step = timedelta(minutes=spec["every_minutes"])
        if "start" not in spec:
            return _aware_utc(base + step)
        start = _parse_local(spec["start"], tz, "start")
        if start > base:
            return _aware_utc(start)
        elapsed = base - start
        return _aware_utc(start + step * (int(elapsed / step) + 1))
    if kind == "daily":
        at = _parse_time(spec["time"])
        for offset in range(0, 3):
            candidate = _at_local(base.date() + timedelta(days=offset), at, tz)
            if _aware_utc(candidate) > _aware_utc(after):
                return _aware_utc(candidate)
    if kind == "weekly":
        at = _parse_time(spec["time"])
        for offset in range(0, 9):
            day = base.date() + timedelta(days=offset)
            if day.weekday() in spec["days"]:
                candidate = _at_local(day, at, tz)
                if _aware_utc(candidate) > _aware_utc(after):
                    return _aware_utc(candidate)
    if kind == "cron":
        parsed = parse_cron(spec["expr"])
        for offset in range(0, MAX_SEARCH_DAYS):
            day = base.date() + timedelta(days=offset)
            if not _cron_day_matches(parsed, day):
                continue
            for hour in sorted(parsed["hour"]):
                for minute in sorted(parsed["minute"]):
                    candidate = _at_local(day, time(hour, minute), tz)
                    if _aware_utc(candidate) > _aware_utc(after):
                        return _aware_utc(candidate)
    return None


def preview(kind: str, spec: dict[str, Any], count: int = 5, after: Optional[datetime] = None, tz: Optional[tzinfo] = None) -> list[datetime]:
    """``count`` waktu eksekusi berikutnya (untuk pratinjau di formulir UI)."""
    moment = after or datetime.now(timezone.utc)
    results: list[datetime] = []
    for _ in range(max(1, min(count, 20))):
        moment = next_run(kind, spec, moment, tz)  # type: ignore[assignment]
        if moment is None:
            break
        results.append(moment)
    return results


def iso(moment: Optional[datetime]) -> Optional[str]:
    return moment.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f+00:00") if moment else None


def parse_iso(value: Optional[str]) -> Optional[datetime]:
    if not value:
        return None
    parsed = datetime.fromisoformat(value)
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)
