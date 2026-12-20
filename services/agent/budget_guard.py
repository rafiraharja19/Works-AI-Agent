"""Batas belanja bulanan ditegakkan (Fase 22.6-d, M-102, K-17).

Biaya dibaca dari ``usage_calls`` (KI-2, hanya mesin ``works``; panggilan tanpa harga tidak menambah). Bulan = bulan kalender UTC.
``max_usd_per_month`` ``None`` atau ``0`` = tanpa batas. Pada 100% pemicu otomatis (jadwal, proactive, webhook, tugas latar) tidak memulai giliran;
chat yang diketik tidak pernah diperiksa di sini. Notifikasi 80% dan 100% dikirim satu kali per bulan.

Urutan dengan henti darurat (22.6-b), keputusan pemilik 2026-11-19: kedua keadaan dilaporkan. ``block_reason`` mengembalikan ``paused`` bila dijeda
(menang di UI, balasan kanal, dan webhook), tetapi ``budget_exceeded`` tetap dicatat di ``audit_log`` (sekali per bulan per pemicu) bila batas juga terlampaui.
"""

from __future__ import annotations

import json
import logging
from datetime import datetime, timezone
from typing import Any, Optional

from store import app_settings, audit, db
from store import usage_calls

logger = logging.getLogger(__name__)

NOTIFIED_KEY = "budget_notified"
WARN_PCT = 80
BUDGET_EXCEEDED = "budget_exceeded"
_logged: set[tuple[str, str, str]] = set()  # (bulan, pemicu, alasan) yang sudah masuk audit; hilang saat restart (paling banyak satu baris lagi)


def _month(now: Optional[datetime] = None) -> str:
    return (now or datetime.now(timezone.utc)).astimezone(timezone.utc).strftime("%Y-%m")


def limit_usd() -> Optional[float]:
    value = app_settings.get_settings().get("max_usd_per_month")
    return float(value) if isinstance(value, (int, float)) and not isinstance(value, bool) and value > 0 else None


def status(now: Optional[datetime] = None) -> dict[str, Any]:
    """``state``: ``none`` (tanpa batas), ``under``, ``near`` (>= 80%), ``over`` (>= 100%). ``pct`` dibulatkan ke bawah dan tidak dipotong di 100."""
    month = _month(now)
    spent = round(usage_calls.month_cost(f"{month}-01"), 6)
    limit = limit_usd()
    if limit is None:
        return {"month": month, "spent_usd": spent, "limit_usd": None, "pct": None, "state": "none"}
    pct = int(spent / limit * 100)
    return {"month": month, "spent_usd": spent, "limit_usd": limit, "pct": pct, "state": "over" if spent >= limit else "near" if pct >= WARN_PCT else "under"}


def exceeded(now: Optional[datetime] = None) -> bool:
    return status(now)["state"] == "over"


def block_reason(
    trigger: str,
    *,
    respect_pause: bool = True,
    now: Optional[datetime] = None,
    team_id: Optional[str] = None,
    bot_id: Optional[str] = None,
) -> Optional[str]:
    """Alasan pemicu otomatis ``trigger`` tidak boleh memulai giliran: ``paused``, ``budget_exceeded``, atau None.

    Pemeriksaan jeda tidak ditelan galatnya (perilaku 22.6-b tetap: galat membuat pemicu gagal, bukan lolos). Pemeriksaan batas gagal-terbuka:
    galat membaca biaya hanya dicatat, supaya kerusakan tabel biaya tidak mematikan semua otomasi."""
    import automation_pause
    import bot_policy

    paused = respect_pause and automation_pause.paused()
    try:
        policy = bot_policy.active_policy()
        if bot_id is not None or team_id is not None:
            if bot_id is not None:
                policy = bot_policy.resolve(team_id, bot_id)
                over = bot_policy.check_budget(policy, trigger=trigger, now=now).exceeded
            else:
                over = exceeded(now)
                if not over and team_id is not None:
                    from store import bot_teams

                    team = bot_teams.get_team(team_id)
                    limit = team.get("max_usd_per_month") if team else None
                    if isinstance(limit, (int, float)) and not isinstance(limit, bool) and limit > 0:
                        spent = usage_calls.team_month_cost(team_id, f"{_month(now)}-01")
                        over = spent >= float(limit)
        elif policy is not None:
            over = bot_policy.check_budget(policy, trigger=trigger, now=now).exceeded
        else:
            over = exceeded(now)
    except bot_policy.BotPolicyError:
        raise
    except Exception:  # noqa: BLE001
        logger.warning("budget_guard: pembacaan biaya gagal", exc_info=True)
        over = False
    if over:
        _log_once(trigger, BUDGET_EXCEEDED, now)
    return "paused" if paused else BUDGET_EXCEEDED if over else None


def _log_once(trigger: str, reason: str, now: Optional[datetime]) -> None:
    key = (_month(now), trigger, reason)
    if key in _logged:
        return
    _logged.add(key)
    audit.record_quietly(BUDGET_EXCEEDED, "admin", "blocked", summary=f"{trigger}: batas belanja bulanan tercapai", detail={"trigger": trigger, "month": key[0]}, actor="system")


def _notified(month: str) -> int:
    row = db.row("SELECT value FROM app_settings WHERE key = ?", (NOTIFIED_KEY,))
    try:
        data = json.loads(row["value"]) if row else {}
    except (TypeError, ValueError):
        data = {}
    return int(data.get("level", 0)) if data.get("month") == month else 0


def check_thresholds(now: Optional[datetime] = None) -> Optional[int]:
    """Kirim notifikasi 80% atau 100% bila baru terlampaui bulan ini. Mengembalikan tingkat yang dikirim (80 atau 100) atau None. Tidak pernah melempar."""
    try:
        info = status(now)
        level = 100 if info["state"] == "over" else WARN_PCT if info["state"] == "near" else 0
        if not level or level <= _notified(info["month"]):
            return None
        db.execute(
            "INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
            (NOTIFIED_KEY, json.dumps({"month": info["month"], "level": level}), db.now_iso()),
        )
        import notifier

        notifier.notify_budget(level, info["spent_usd"], info["limit_usd"], info["month"])
        return level
    except Exception:  # noqa: BLE001 - dipanggil dari jalur pencatatan biaya; jawaban tidak boleh gagal karenanya
        logger.warning("budget_guard: notifikasi batas gagal", exc_info=True)
        return None
