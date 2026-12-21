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
TEAM_NOTIFIED_PREFIX = "budget_notified_team:"
WARN_PCT = 80
BUDGET_EXCEEDED = "budget_exceeded"
OWNER_CHAT_TRIGGERS = frozenset({"chat", "owner_chat"})
_logged: set[tuple[str, str, str, Optional[str], Optional[str]]] = set()  # (bulan, pemicu, alasan, team_id, bot_id) yang sudah masuk audit


def _month(now: Optional[datetime] = None) -> str:
    return (now or datetime.now(timezone.utc)).astimezone(timezone.utc).strftime("%Y-%m")


def _clean_limit(value: Any) -> Optional[float]:
    return float(value) if isinstance(value, (int, float)) and not isinstance(value, bool) and value > 0 else None


def limit_usd() -> Optional[float]:
    return _clean_limit(app_settings.get_settings().get("max_usd_per_month"))


def _status_payload(month: str, spent: float, limit: Optional[float], **extra: Any) -> dict[str, Any]:
    spent_rounded = round(float(spent), 6)
    if limit is None:
        return {"month": month, "spent_usd": spent_rounded, "limit_usd": None, "pct": None, "state": "none", **extra}
    pct = int(spent_rounded / limit * 100)
    state = "over" if spent_rounded >= limit else "near" if pct >= WARN_PCT else "under"
    return {"month": month, "spent_usd": spent_rounded, "limit_usd": limit, "pct": pct, "state": state, **extra}


def status(now: Optional[datetime] = None) -> dict[str, Any]:
    """``state``: ``none`` (tanpa batas), ``under``, ``near`` (>= 80%), ``over`` (>= 100%). ``pct`` dibulatkan ke bawah dan tidak dipotong di 100."""
    month = _month(now)
    spent = usage_calls.month_cost(f"{month}-01")
    return _status_payload(month, spent, limit_usd())


def team_status(team_id: str, now: Optional[datetime] = None) -> dict[str, Any]:
    """Status belanja bulanan (UTC) satu Tim Bot terhadap ``bot_teams.max_usd_per_month`` (Fase 35.4)."""
    from store import bot_teams

    month = _month(now)
    team = bot_teams.get_team(team_id)
    limit = _clean_limit(team.get("max_usd_per_month")) if team else None
    spent = usage_calls.team_month_cost(team_id, f"{month}-01")
    return _status_payload(month, spent, limit, team_id=team_id)


def bot_status(bot_id: str, now: Optional[datetime] = None) -> dict[str, Any]:
    """Status belanja bulanan (UTC) satu Bot terhadap ``bots.max_usd_per_month_override`` (Fase 35.4)."""
    from store import bots

    month = _month(now)
    bot = bots.get_bot(bot_id)
    limit = _clean_limit(bot.get("max_usd_per_month_override")) if bot else None
    spent = usage_calls.bot_month_cost(bot_id, f"{month}-01")
    return _status_payload(month, spent, limit, bot_id=bot_id, team_id=bot["team_id"] if bot else None)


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

    Chat yang diketik pemilik (``chat``, ``owner_chat``) tidak pernah diblokir oleh batas belanja.
    Untuk pemicu otomatis (``schedule``, ``proactive``, ``webhook``, ``workflow``, ``look_around``, ``auto_continue``, ``background``):
    cek pagar berlapis ``global OR team OR bot``, dan **fail-closed** bila pembacaan batas/biaya gagal.
    """
    import automation_pause
    import bot_policy

    paused = respect_pause and automation_pause.paused()
    if trigger in OWNER_CHAT_TRIGGERS:
        return "paused" if paused else None

    eff_team_id = team_id
    eff_bot_id = bot_id
    hit_scope: Optional[str] = None
    try:
        policy = bot_policy.active_policy()
        if bot_id is not None or team_id is not None:
            if bot_id is not None:
                policy = bot_policy.resolve(team_id, bot_id)
                eff_team_id = policy.team_id if policy is not None else team_id
                eff_bot_id = policy.bot_id if policy is not None else bot_id
                check = bot_policy.check_budget(policy, trigger=trigger, now=now)
                over = check.exceeded
                if over:
                    hit_scope = next((layer.scope for layer in check.layers if layer.exceeded), "bot")
            else:
                over = exceeded(now)
                if over:
                    hit_scope = "global"
                elif team_id is not None:
                    t_info = team_status(team_id, now)
                    if t_info["state"] == "over":
                        over = True
                        hit_scope = "team"
        elif policy is not None:
            eff_team_id = policy.team_id
            eff_bot_id = policy.bot_id
            check = bot_policy.check_budget(policy, trigger=trigger, now=now)
            over = check.exceeded
            if over:
                hit_scope = next((layer.scope for layer in check.layers if layer.exceeded), "bot")
        else:
            over = exceeded(now)
            if over:
                hit_scope = "global"
    except bot_policy.BotPolicyError:
        raise
    except Exception:  # noqa: BLE001 - PR 🔒: pemicu otomatis gagal tertutup bila pembacaan biaya/batas rusak
        logger.warning("budget_guard: pembacaan biaya gagal (fail-closed untuk %s)", trigger, exc_info=True)
        over = True
        hit_scope = "error"
    if over:
        _log_once(trigger, BUDGET_EXCEEDED, now, team_id=eff_team_id, bot_id=eff_bot_id, scope=hit_scope)
    return "paused" if paused else BUDGET_EXCEEDED if over else None


def _log_once(
    trigger: str,
    reason: str,
    now: Optional[datetime],
    *,
    team_id: Optional[str] = None,
    bot_id: Optional[str] = None,
    scope: Optional[str] = None,
) -> None:
    key = (_month(now), trigger, reason, team_id, bot_id)
    if key in _logged:
        return
    _logged.add(key)
    detail: dict[str, Any] = {"trigger": trigger, "month": key[0]}
    if team_id is not None:
        detail["team_id"] = team_id
    if bot_id is not None:
        detail["bot_id"] = bot_id
    if scope is not None:
        detail["scope"] = scope
    audit.record_quietly(BUDGET_EXCEEDED, "admin", "blocked", summary=f"{trigger}: batas belanja bulanan tercapai", detail=detail, actor="system")


def _notified_level(key: str, month: str) -> int:
    row = db.row("SELECT value FROM app_settings WHERE key = ?", (key,))
    try:
        data = json.loads(row["value"]) if row else {}
    except (TypeError, ValueError):
        data = {}
    return int(data.get("level", 0)) if data.get("month") == month else 0


def _save_notified_level(key: str, month: str, level: int) -> None:
    db.execute(
        "INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
        (key, json.dumps({"month": month, "level": level}), db.now_iso()),
    )


def check_team_thresholds(team_id: str, now: Optional[datetime] = None) -> Optional[int]:
    """Kirim notifikasi 80% atau 100% per Team bila baru terlampaui bulan ini (deduplikasi per Team per bulan)."""
    try:
        from store import bot_teams

        info = team_status(team_id, now)
        level = 100 if info["state"] == "over" else WARN_PCT if info["state"] == "near" else 0
        key = f"{TEAM_NOTIFIED_PREFIX}{team_id}"
        if not level or level <= _notified_level(key, info["month"]):
            return None
        _save_notified_level(key, info["month"], level)
        team = bot_teams.get_team(team_id)
        team_name = str(team["name"]) if team else team_id
        import notifier

        notifier.notify_team_budget(team_id, team_name, level, info["spent_usd"], info["limit_usd"], info["month"])
        return level
    except Exception:  # noqa: BLE001
        logger.warning("budget_guard: notifikasi batas team gagal", exc_info=True)
        return None


def check_thresholds(now: Optional[datetime] = None, *, team_id: Optional[str] = None) -> Optional[int]:
    """Kirim notifikasi 80% atau 100% global (dan per Team bila aktif) saat baru terlampaui bulan ini. Tidak pernah melempar."""
    global_level: Optional[int] = None
    team_level: Optional[int] = None
    try:
        info = status(now)
        level = 100 if info["state"] == "over" else WARN_PCT if info["state"] == "near" else 0
        if level and level > _notified_level(NOTIFIED_KEY, info["month"]):
            _save_notified_level(NOTIFIED_KEY, info["month"], level)
            import notifier

            notifier.notify_budget(level, info["spent_usd"], info["limit_usd"], info["month"])
            global_level = level
    except Exception:  # noqa: BLE001 - dipanggil dari jalur pencatatan biaya; jawaban tidak boleh gagal karenanya
        logger.warning("budget_guard: notifikasi batas gagal", exc_info=True)

    eff_team = team_id
    if eff_team is None:
        try:
            import run_context

            eff_team = run_context.current().team_id
        except Exception:  # noqa: BLE001
            eff_team = None
    if eff_team:
        team_level = check_team_thresholds(eff_team, now)
    return global_level if global_level is not None else team_level
