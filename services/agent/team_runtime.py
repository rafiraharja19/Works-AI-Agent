"""Runtime lintas fitur Tim Bot (Fase 35.4, ADR §18.4, §18.5, §18.10).

Satu sumber kebenaran untuk:
* validasi & normalisasi cakupan ``(team_id, bot_id)`` pada jadwal, webhook, workflow, percakapan, dan Inbox;
* aturan bisu (``muted``) & jam tenang (``quiet_hours``) per Team (eskalasi penting tidak dibungkam);
* routing kanal remote (Telegram, WhatsApp, Email) berbasis ``bot_teams.channel_routes`` dan perintah ``/tim <nama>``.
"""

from __future__ import annotations

import json
import re
from datetime import datetime, timezone
from typing import Any, Mapping, Optional
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from store import audit, bot_teams, bots, db

DEFAULT_TEAM_ID = bot_teams.DEFAULT_TEAM_ID
CHANNEL_TEAM_MAP_KEY = "channel_active_teams"

# Eskalasi penting yang tidak pernah ditahan oleh bisu atau jam tenang Team.
ESSENTIAL_EVENTS = frozenset({"needs_approval", "approval_expired", "budget", "escalation"})
PUSH_CHANNELS = frozenset({"desktop", "telegram"})

_TIME_RE = re.compile(r"^([01]\d|2[0-3]):([0-5]\d)$")
_TEAM_CMD_RE = re.compile(r"^/(tim|team)(?:@[A-Za-z0-9_]+)?(?:\s+(.*))?$", re.IGNORECASE)
_REMOTE_FULL_ACCESS_MSG = "full_access cannot be enabled from a remote channel. Use the desktop app."


# --- cakupan team_id + bot_id --------------------------------------------------------------------------------------


def normalize_scope(
    team_id: Optional[str] = None,
    bot_id: Optional[str] = None,
    *,
    require_active: bool = True,
) -> tuple[str, Optional[str]]:
    """Validasi pasangan ``(team_id, bot_id)``; gagal tertutup bila bot/tim hilang, arsip, atau tidak cocok."""
    clean_team = team_id.strip() if isinstance(team_id, str) and team_id.strip() else None
    clean_bot = bot_id.strip() if isinstance(bot_id, str) and bot_id.strip() else None

    if clean_bot is not None:
        bot = bots.get_bot(clean_bot)
        if bot is None:
            raise ValueError("bot_not_found")
        if require_active and bot.get("archived"):
            raise ValueError("bot_archived")
        if clean_team is not None and clean_team != bot["team_id"]:
            raise ValueError("bot_team_mismatch")
        clean_team = str(bot["team_id"])

    resolved_team = clean_team or DEFAULT_TEAM_ID
    team = bot_teams.get_team(resolved_team)
    if team is None:
        raise ValueError("team_not_found")
    if require_active and team.get("archived"):
        raise ValueError("team_archived")
    return str(team["id"]), clean_bot


def scope_error(team_id: Optional[str], bot_id: Optional[str]) -> Optional[str]:
    """Kode alasan pekerjaan otomatis milik ``(team_id, bot_id)`` tidak boleh jalan (arsip, hapus, pindah), atau None (35.9)."""
    if not (team_id or bot_id):
        return None
    try:
        normalize_scope(team_id, bot_id)
    except ValueError as exc:
        return str(exc)
    return None


def team_label_map() -> dict[str, str]:
    """Peta ``team_id -> name`` untuk melengkapi item Inbox."""
    return {str(row["id"]): str(row["name"]) for row in db.rows("SELECT id, name FROM bot_teams")}


def bot_label_map() -> dict[str, str]:
    """Peta ``bot_id -> name`` untuk melengkapi item Inbox."""
    return {str(row["id"]): str(row["name"]) for row in db.rows("SELECT id, name FROM bots")}


# --- bisu & jam tenang per Team ------------------------------------------------------------------------------------


def _parse_hhmm(value: Any) -> Optional[int]:
    if not isinstance(value, str):
        return None
    match = _TIME_RE.match(value.strip())
    if match is None:
        return None
    return int(match.group(1)) * 60 + int(match.group(2))


def _resolve_tz(raw_tz: Any):
    import schedule

    if isinstance(raw_tz, str) and raw_tz.strip():
        name = raw_tz.strip()
        if name.upper() == "UTC":
            return timezone.utc
        try:
            return ZoneInfo(name)
        except (ZoneInfoNotFoundError, ValueError):
            pass
    return schedule.local_tz()


def is_quiet_hours(team: Optional[Mapping[str, Any]], now: Optional[datetime] = None) -> bool:
    """True bila ``now`` jatuh di dalam jendela ``team['quiet_hours']`` (``{"start":"HH:MM","end":"HH:MM"}``)."""
    if not team:
        return False
    cfg = team.get("quiet_hours")
    if not isinstance(cfg, Mapping):
        return False
    if cfg.get("enabled") is False:
        return False
    start_min = _parse_hhmm(cfg.get("start"))
    end_min = _parse_hhmm(cfg.get("end"))
    if start_min is None or end_min is None or start_min == end_min:
        return False
    moment = (now or datetime.now(timezone.utc)).astimezone(_resolve_tz(cfg.get("timezone")))
    cur_min = moment.hour * 60 + moment.minute
    if start_min < end_min:
        return start_min <= cur_min < end_min
    return cur_min >= start_min or cur_min < end_min


def is_team_silenced(team_id: Optional[str], now: Optional[datetime] = None) -> bool:
    """True bila Team sedang dibisukan (``muted``) atau dalam jam tenang (``quiet_hours``)."""
    if not team_id:
        return False
    team = bot_teams.get_team(team_id)
    if team is None:
        return False
    return bool(team.get("muted")) or is_quiet_hours(team, now)


# Peristiwa -> jenis di ``bots.notify_prefs`` (35.7b, K12). Peristiwa lain (anggaran, eskalasi) bukan urusan setelan Bot.
BOT_EVENT_KINDS = {"needs_approval": "needs_attention", "approval_expired": "needs_attention", "completed": "done", "failed": "failed", "missed": "failed"}


def is_bot_silenced(bot_id: Optional[str], event: str) -> bool:
    """True bila Bot dibisukan atau jenis peristiwa ini dimatikan. Data yang hilang = bawaan menyala."""
    kind = BOT_EVENT_KINDS.get(event)
    if not bot_id or kind is None:
        return False
    prefs = (bots.get_bot(bot_id) or {}).get("notify_prefs")
    if not isinstance(prefs, Mapping):
        return False
    return prefs.get("muted") is True or prefs.get(kind) is False


def notification_disposition(
    team_id: Optional[str],
    event: str,
    channel: str,
    *,
    now: Optional[datetime] = None,
    bot_id: Optional[str] = None,
) -> str:
    """Tentukan perlakuan notifikasi Team: ``'send'``, ``'quiet'`` (catat senyap tanpa push), atau ``'suppress'`` (tahan)."""
    if is_bot_silenced(bot_id, event):  # setelan Bot mengalahkan pengecualian "penting" milik Team
        return "suppress" if channel in PUSH_CHANNELS else "quiet"
    if not team_id or event in ESSENTIAL_EVENTS:
        return "send"
    if not is_team_silenced(team_id, now):
        return "send"
    if channel in PUSH_CHANNELS:
        return "suppress"
    return "quiet"


# --- routing kanal remote & /tim -----------------------------------------------------------------------------------


def _session_key(channel: str, sender_id: Any) -> str:
    return f"{str(channel).strip().lower()}:{str(sender_id).strip().lower()}"


def _load_session_map() -> dict[str, str]:
    row = db.row("SELECT value FROM app_settings WHERE key = ?", (CHANNEL_TEAM_MAP_KEY,))
    if row is None:
        return {}
    try:
        parsed = json.loads(row["value"]) if isinstance(row["value"], str) else row["value"]
    except (TypeError, ValueError):
        return {}
    if not isinstance(parsed, dict):
        return {}
    return {str(k): str(v) for k, v in parsed.items() if isinstance(v, str) and v.strip()}


def _save_session_map(mapping: dict[str, str]) -> None:
    db.execute(
        "INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?) "
        "ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
        (CHANNEL_TEAM_MAP_KEY, json.dumps(mapping, ensure_ascii=False), db.now_iso()),
    )


def get_session_team(channel: str, sender_id: Any) -> Optional[str]:
    """Team aktif hasil ``/tim`` untuk sesi pengirim ini (diabaikan bila hilang atau diarsipkan)."""
    team_id = _load_session_map().get(_session_key(channel, sender_id))
    if not team_id:
        return None
    team = bot_teams.get_team(team_id)
    if team is None or team.get("archived"):
        return None
    return str(team["id"])


def scoped_conversation_id(conversation_id: Optional[str], team_id: str) -> Optional[str]:
    """Kembalikan ``None`` bila percakapan yang ada di DB tercatat milik Team berbeda (cegah bocor lintas Team)."""
    if not conversation_id:
        return None
    row = db.row("SELECT team_id FROM conversations WHERE id = ?", (conversation_id,))
    if row is None:
        return conversation_id
    return conversation_id if (row.get("team_id") or DEFAULT_TEAM_ID) == team_id else None


def set_session_team(channel: str, sender_id: Any, team_id: Optional[str]) -> None:
    mapping = _load_session_map()
    key = _session_key(channel, sender_id)
    if team_id:
        mapping[key] = str(team_id)
    else:
        mapping.pop(key, None)
    _save_session_map(mapping)


def _sender_in_list(values: Any, sender_norm: str) -> bool:
    if isinstance(values, (str, int)) and not isinstance(values, bool):
        return str(values).strip().lower() == sender_norm
    if not isinstance(values, list):
        return False
    return any(
        not isinstance(item, bool) and isinstance(item, (str, int)) and str(item).strip().lower() == sender_norm
        for item in values
    )


def _route_priority(team: Mapping[str, Any], channel: str, sender_norm: str) -> int:
    """Prioritas kecocokan ``channel_routes``: ``2`` = cocok pengirim spesifik, ``1`` = bawaan kanal, ``0`` = tidak cocok."""
    routes = team.get("channel_routes")
    if not isinstance(routes, Mapping):
        return 0
    entry = routes.get(channel)
    if entry is None or entry is False:
        return 0
    if entry is True:
        return 1
    if isinstance(entry, list):
        return 2 if _sender_in_list(entry, sender_norm) else 0
    if isinstance(entry, (str, int)):
        return 2 if _sender_in_list(entry, sender_norm) else 0
    if isinstance(entry, Mapping):
        matched_list = False
        has_list = False
        for key in ("senders", "chat_ids", "numbers", "allowlist"):
            if key in entry and entry[key] is not None:
                has_list = True
                if _sender_in_list(entry[key], sender_norm):
                    matched_list = True
        if matched_list:
            return 2
        if has_list:
            return 0
        if entry.get("enabled") is True:
            return 1
    return 0


def resolve_channel_team(channel: str, sender_id: Any) -> str:
    """Tentukan Team aktif untuk pesan masuk kanal remote.

    Urutan: (1) pilihan ``/tim`` pengirim bila masih aktif, (2) ``bot_teams.channel_routes`` (pengirim spesifik
    mengalahkan bawaan kanal; Team arsip selalu dilewati), (3) bawaan ``"umum"``.
    """
    ch = str(channel or "").strip().lower()
    session_team = get_session_team(ch, sender_id)
    if session_team is not None:
        return session_team

    sender_norm = str(sender_id or "").strip().lower()
    best_priority = 0
    best_team: Optional[str] = None
    for team in bot_teams.list_teams(include_archived=False):
        prio = _route_priority(team, ch, sender_norm)
        if prio > best_priority:
            best_priority = prio
            best_team = str(team["id"])
            if prio == 2:
                break
    return best_team or DEFAULT_TEAM_ID


def find_team_by_query(query: str) -> tuple[Optional[dict[str, Any]], str]:
    """Cari Team berdasarkan ``id``, ``slug``, atau ``name`` (case-insensitive).

    Mengembalikan ``(team, "ok")``, ``(None, "archived")``, atau ``(None, "not_found")``.
    """
    raw = str(query or "").strip()
    if not raw:
        return None, "not_found"
    low = raw.lower()
    slug_like = re.sub(r"[\s_]+", "-", low).strip("-")

    all_teams = bot_teams.list_teams(include_archived=True)
    matched: Optional[dict[str, Any]] = None
    for team in all_teams:
        tid = str(team["id"]).lower()
        slug = str(team["slug"]).lower()
        name = str(team["name"]).strip().lower()
        name_slug = re.sub(r"[\s_]+", "-", name).strip("-")
        if low in (tid, slug, name) or (slug_like and slug_like in (slug, name_slug)):
            matched = team
            if not team.get("archived"):
                break
    if matched is None:
        return None, "not_found"
    if matched.get("archived"):
        return None, "archived"
    return matched, "ok"


def parse_team_command(text: str) -> Optional[str]:
    """Bila ``text`` adalah perintah ``/tim`` atau ``/team``, kembalikan argumennya (bisa ``""``); selain itu ``None``."""
    match = _TEAM_CMD_RE.match(str(text or "").strip())
    if match is None:
        return None
    return (match.group(2) or "").strip()


def switch_channel_team(channel: str, sender_id: Any, raw_arg: str) -> dict[str, Any]:
    """Proses perintah ``/tim <nama>`` / ``/team <nama>`` dari kanal remote.

    Menolak Team tak dikenal/arsip dan secara tegas menolak segala upaya mengaktifkan ``full_access`` dari kanal remote.
    """
    ch = str(channel or "").strip().lower()
    arg = str(raw_arg or "").strip()
    current_id = resolve_channel_team(ch, sender_id)

    if not arg:
        current_team = bot_teams.get_team(current_id)
        active = bot_teams.list_teams(include_archived=False)
        names = ", ".join(f"{t['name']} ({t['slug']})" for t in active)
        cur_label = f"{current_team['name']} ({current_team['slug']})" if current_team else current_id
        return {
            "ok": True,
            "action": "show",
            "changed": False,
            "team_id": current_id,
            "message": f"Current team: {cur_label}.\nActive teams: {names}\nUse /tim <name> to switch.",
        }

    # Pagar keras: tidak boleh ada eskalasi mode full_access lewat perintah /tim dari kanal remote.
    if "full_access" in arg.lower() or "full-access" in arg.lower() or "full access" in arg.lower():
        audit.record_quietly(
            f"{ch}_team_switch",
            "admin",
            "denied",
            summary="tolak full_access lewat /tim dari kanal remote",
            detail={"channel": ch, "reason": "remote_full_access_forbidden"},
            channel=ch,
            actor="user",
        )
        return {
            "ok": False,
            "code": "remote_full_access_forbidden",
            "changed": False,
            "team_id": current_id,
            "message": _REMOTE_FULL_ACCESS_MSG,
        }

    team, status = find_team_by_query(arg)
    if status == "archived":
        audit.record_quietly(
            f"{ch}_team_switch",
            "admin",
            "blocked",
            summary="tolak pindah ke team arsip",
            detail={"channel": ch, "reason": "team_archived", "query": arg[:60]},
            channel=ch,
            actor="user",
        )
        return {
            "ok": False,
            "code": "team_archived",
            "changed": False,
            "team_id": current_id,
            "message": f"Team '{arg[:60]}' is archived and cannot be selected.",
        }
    if team is None:
        active = bot_teams.list_teams(include_archived=False)
        names = ", ".join(t["slug"] for t in active[:12])
        audit.record_quietly(
            f"{ch}_team_switch",
            "admin",
            "blocked",
            summary="tolak pindah ke team tak dikenal",
            detail={"channel": ch, "reason": "team_not_found", "query": arg[:60]},
            channel=ch,
            actor="user",
        )
        return {
            "ok": False,
            "code": "team_not_found",
            "changed": False,
            "team_id": current_id,
            "message": f"Team '{arg[:60]}' was not found. Active teams: {names}.",
        }

    changed = current_id != team["id"]
    set_session_team(ch, sender_id, team["id"])
    audit.record_quietly(
        f"{ch}_team_switch",
        "admin",
        "approved",
        summary=f"pindah ke team {team['slug']}",
        detail={"channel": ch, "from_team_id": current_id, "to_team_id": team["id"]},
        channel=ch,
        actor="user",
    )
    return {
        "ok": True,
        "action": "switched",
        "changed": changed,
        "team_id": str(team["id"]),
        "team": team,
        "message": f"Switched to team {team['name']} ({team['slug']}).",
    }
