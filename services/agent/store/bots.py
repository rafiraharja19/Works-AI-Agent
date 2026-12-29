"""Store Bot, dokumen SOUL/MEMORY + revisi, antrean proposal bot, dan direktori avatar (Fase 35.1, ADR §18.4–§18.10).

Invarian keamanan yang ditegakkan di lapisan store:
* ``inherit_global`` dikunci ``0`` (KP-6; tidak pernah mewarisi tool/skill/MCP global secara diam-diam).
* Tepat satu Boss aktif per Team; Boss tidak dapat dihapus/diarsipkan selama Team belum diarsipkan dan tidak dapat
  dipindah ke Team lain; duplikasi Boss selalu menghasilkan anggota biasa (``is_boss=0``) tanpa menyalin ``memory``.
* Avatar disimpan sebagai berkas di ``<WORKS_DATA_DIR>/bot-avatars/`` (bukan BLOB SQLite) dengan validasi nama berkas
  anti path-traversal.
"""

from __future__ import annotations

import copy
import json
from pathlib import Path
from typing import Any, Callable, Mapping, Optional

from store import bot_teams, db

DOC_KINDS = ("soul", "memory")
DOC_SOURCES = ("owner", "bot_chat", "upkeep", "import", "undo")
PROPOSAL_KINDS = ("config_diff", "new_bot")
PROPOSAL_STATUSES = ("pending", "approved", "declined", "expired")
DECISION_STATUSES = ("approved", "declined", "expired")

BOT_DOC_MAX_CHARS = 65536
MEMORY_MAX_ENTRIES = 500
MEMORY_ENTRY_MAX_CHARS = 1000
ROLE_TAG_MAX_CHARS = 40
SUMMARY_MAX_CHARS = 500
STALE_AFTER_MIN_HOURS = 1
STALE_AFTER_MAX_HOURS = 720

DEFAULT_WHO_CAN_ASK: dict[str, Any] = {"mode": "owner_only", "allowlist": []}
DEFAULT_NOTIFY_PREFS: dict[str, Any] = {}
NOTIFY_PREF_KEYS = ("muted", "needs_attention", "done", "failed")
# 35.6c-2: ``LOOK_AROUND_SETTINGS`` diatur pemanggil; sisanya keadaan yang hanya ditulis ``bot_look_around``.
LOOK_AROUND_SETTINGS = ("enabled", "frequency", "weekdays_only", "look_for")
LOOK_AROUND_FREQUENCIES = ("daily_8", "twice_daily", "every_4h", "every_2h")
LOOK_FOR_MAX_CHARS = 500
DEFAULT_LOOK_AROUND_CFG: dict[str, Any] = {
    "enabled": False, "frequency": "daily_8", "weekdays_only": True, "look_for": "", "enabled_at": None, "consecutive_failures": 0,
    "last_run_at": None, "last_result": None, "last_error": None, "last_count": 0, "suggestions": [], "dismissed": [],
}
UPKEEP_SCHEDULES = ("weekly", "daily")
# 35.6c-1: ``enabled``/``schedule`` diatur pemanggil; sisanya keadaan yang hanya ditulis ``bot_upkeep``.
DEFAULT_UPKEEP_CFG: dict[str, Any] = {
    "enabled": False, "schedule": "weekly", "consecutive_failures": 0, "last_run_at": None,
    "last_result": None, "last_error": None, "last_changes": None, "last_version": None,
}

_BOT_JSON_OBJECT_FIELDS = ("avatar_meta", "who_can_ask", "notify_prefs", "look_around_cfg", "upkeep_cfg")
_BOT_JSON_ARRAY_OVERRIDE_FIELDS = (
    "allowed_folders_override",
    "allowed_tools_override",
    "allowed_skills_override",
    "allowed_mcp_override",
)
_BOT_BOOL_FIELDS = ("is_boss", "archived", "inherit_global")

UPDATABLE_BOT_FIELDS = frozenset({
    "slug",
    "name",
    "role_tag",
    "description",
    "archived",
    "color_from",
    "color_to",
    "avatar_kind",
    "avatar_ref",
    "avatar_poster_ref",
    "avatar_mime",
    "avatar_meta",
    "engine_override",
    "model_override",
    "style_override",
    "work_mode_override",
    "allowed_folders_override",
    "allowed_tools_override",
    "allowed_skills_override",
    "allowed_mcp_override",
    "max_usd_per_month_override",
    "who_can_ask",
    "notify_prefs",
    "look_around_cfg",
    "upkeep_cfg",
    "stale_after_hours",
})


# --- avatar di disk (bukan BLOB SQLite) ----------------------------------------------------------------------------


def avatar_dir() -> Path:
    """Folder penyimpanan berkas avatar bot & Team di ``<WORKS_DATA_DIR>/bot-avatars/``."""
    return db.data_dir() / "bot-avatars"


def validate_avatar_filename(filename: str) -> str:
    """Validasi nama berkas avatar (tolak ``..``, pemisah path, drive, dan karakter kontrol)."""
    return bot_teams.validate_avatar_filename(filename, "avatar_filename")


def resolve_avatar_path(filename: str) -> Path:
    """Selesaikan jalur absolut berkas avatar di dalam ``avatar_dir()``; gagal tertutup bila keluar folder."""
    clean = validate_avatar_filename(filename)
    base = avatar_dir().resolve()
    target = (base / clean).resolve()
    if target.parent != base:
        raise ValueError("invalid_avatar_filename")
    return target


# --- dekode & validasi ---------------------------------------------------------------------------------------------


def _decode_bot(row: Optional[dict[str, Any]]) -> Optional[dict[str, Any]]:
    if row is None:
        return None
    out = dict(row)
    for key in _BOT_JSON_OBJECT_FIELDS:
        val = out.get(key)
        if isinstance(val, str):
            out[key] = json.loads(val)
    for key in _BOT_JSON_ARRAY_OVERRIDE_FIELDS:
        val = out.get(key)
        if isinstance(val, str):
            out[key] = json.loads(val)
    for key in _BOT_BOOL_FIELDS:
        if key in out and out[key] is not None:
            out[key] = bool(out[key])
    if isinstance(out.get("upkeep_cfg"), dict):  # baris lama hanya punya enabled + consecutive_failures
        out["upkeep_cfg"] = {**DEFAULT_UPKEEP_CFG, **out["upkeep_cfg"]}
    if isinstance(out.get("look_around_cfg"), dict):  # baris lama hanya punya enabled
        out["look_around_cfg"] = {**copy.deepcopy(DEFAULT_LOOK_AROUND_CFG), **out["look_around_cfg"]}
    return out


def _decode_proposal(row: Optional[dict[str, Any]]) -> Optional[dict[str, Any]]:
    if row is None:
        return None
    out = dict(row)
    if isinstance(out.get("payload"), str):
        out["payload"] = json.loads(out["payload"])
    return out


def _validate_role_tag(value: Any) -> str:
    if not isinstance(value, str):
        raise ValueError("invalid_role_tag")
    clean = value.strip()
    if len(clean) > ROLE_TAG_MAX_CHARS:
        raise ValueError("invalid_role_tag")
    return clean


def _validate_bot_doc_content(value: Any, field: str = "content") -> str:
    if not isinstance(value, str):
        raise ValueError(f"invalid_{field}")
    normalized = value.replace("\r\n", "\n")
    if len(normalized) > BOT_DOC_MAX_CHARS:
        raise ValueError("bot_doc_too_long")
    return normalized


def _validate_notify_prefs(value: Any) -> dict[str, bool]:
    """Setelan notifikasi per Bot (35.7b): hanya kunci yang dikenal, semuanya boolean. Kunci yang tidak ada berarti bawaan."""
    if not isinstance(value, dict) or any(key not in NOTIFY_PREF_KEYS or not isinstance(item, bool) for key, item in value.items()):
        raise ValueError("invalid_notify_prefs")
    return dict(value)


def _validate_override_style(value: Any) -> Optional[str]:
    if value is None:
        return None
    if value not in bot_teams.VALID_STYLES:
        raise ValueError("invalid_style_override")
    return value


def _validate_override_work_mode(value: Any) -> Optional[str]:
    if value is None:
        return None
    if value not in bot_teams.VALID_WORK_MODES:
        raise ValueError("invalid_work_mode_override")
    return value


def _payload_contains_full_access(obj: Any) -> bool:
    if isinstance(obj, Mapping):
        for key, value in obj.items():
            if key in ("work_mode", "work_mode_override", "default_work_mode") and value == "full_access":
                return True
            if _payload_contains_full_access(value):
                return True
    elif isinstance(obj, list):
        return any(_payload_contains_full_access(item) for item in obj)
    return False


# --- CRUD Bot ------------------------------------------------------------------------------------------------------


def list_bots(team_id: Optional[str] = None, include_archived: bool = False) -> list[dict[str, Any]]:
    clauses: list[str] = []
    params: list[Any] = []
    if team_id is not None:
        clauses.append("team_id = ?")
        params.append(team_id)
    if not include_archived:
        clauses.append("archived = 0")
    where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    rows = db.rows(
        f"SELECT * FROM bots {where} ORDER BY team_id ASC, archived ASC, is_boss DESC, name ASC",
        params,
    )
    return [_decode_bot(row) for row in rows]  # type: ignore[misc]


def get_bot(bot_id: str) -> Optional[dict[str, Any]]:
    if not isinstance(bot_id, str) or not bot_id:
        return None
    return _decode_bot(db.row("SELECT * FROM bots WHERE id = ?", (bot_id,)))


def get_team_boss(team_id: str) -> Optional[dict[str, Any]]:
    if not isinstance(team_id, str) or not team_id:
        return None
    return _decode_bot(
        db.row("SELECT * FROM bots WHERE team_id = ? AND is_boss = 1 AND archived = 0 LIMIT 1", (team_id,))
    )


def _upkeep_settings(value: Any) -> dict[str, Any]:
    """Ambil setelan yang boleh diatur pemanggil; kunci keadaan yang ikut terkirim diabaikan."""
    clean = bot_teams.validate_json_object(value, "upkeep_cfg")
    settings = {key: clean[key] for key in ("enabled", "schedule") if key in clean}
    if "enabled" in settings and not isinstance(settings["enabled"], bool):
        raise ValueError("invalid_upkeep_cfg")
    if "schedule" in settings and settings["schedule"] not in UPKEEP_SCHEDULES:
        raise ValueError("invalid_upkeep_cfg")
    return settings


def _look_around_settings(value: Any) -> dict[str, Any]:
    """Seperti ``_upkeep_settings``: hanya setelan yang diambil, kunci keadaan diabaikan."""
    clean = bot_teams.validate_json_object(value, "look_around_cfg")
    settings = {key: clean[key] for key in LOOK_AROUND_SETTINGS if key in clean}
    if any(key in settings and not isinstance(settings[key], bool) for key in ("enabled", "weekdays_only")):
        raise ValueError("invalid_look_around_cfg")
    if "frequency" in settings and settings["frequency"] not in LOOK_AROUND_FREQUENCIES:
        raise ValueError("invalid_look_around_cfg")
    if "look_for" in settings:
        if not isinstance(settings["look_for"], str) or len(settings["look_for"].strip()) > LOOK_FOR_MAX_CHARS:
            raise ValueError("invalid_look_around_cfg")
        settings["look_for"] = settings["look_for"].strip()
    return settings


def _merge_look_around(current: dict[str, Any], patch: dict[str, Any]) -> dict[str, Any]:
    if patch.get("enabled") and not current.get("enabled"):
        # ``enabled_at``: slot yang sudah lewat sebelum dinyalakan tidak disusul.
        current = {**current, "consecutive_failures": 0, "last_error": None, "enabled_at": db.now_iso()}
    return {**current, **patch}


def create_bot(
    team_id: str,
    slug: str,
    name: str,
    *,
    bot_id: Optional[str] = None,
    role_tag: str = "umum",
    description: str = "",
    is_boss: bool = False,
    color_from: str = "#636366",
    color_to: str = "#aeaeb2",
    avatar_kind: str = "initials",
    avatar_ref: Optional[str] = None,
    avatar_poster_ref: Optional[str] = None,
    avatar_mime: Optional[str] = None,
    avatar_meta: Optional[dict[str, Any]] = None,
    inherit_global: bool = False,
    engine_override: Optional[str] = None,
    model_override: Optional[str] = None,
    style_override: Optional[str] = None,
    work_mode_override: Optional[str] = None,
    allowed_folders_override: Optional[list[str]] = None,
    allowed_tools_override: Optional[list[str]] = None,
    allowed_skills_override: Optional[list[str]] = None,
    allowed_mcp_override: Optional[list[str]] = None,
    max_usd_per_month_override: Optional[float] = None,
    who_can_ask: Optional[dict[str, Any]] = None,
    notify_prefs: Optional[dict[str, Any]] = None,
    look_around_cfg: Optional[dict[str, Any]] = None,
    upkeep_cfg: Optional[dict[str, Any]] = None,
    stale_after_hours: int = 72,
    soul: str = "",
    memory: str = "",
    doc_source: str = "owner",
) -> dict[str, Any]:
    """Buat bot baru dalam satu transaksi bersama ``bot_docs`` (``soul``, ``memory``) dan revisi v1."""
    if bot_teams.get_team(team_id) is None:
        raise ValueError("team_not_found")
    if inherit_global:
        raise ValueError("inherit_global_forbidden")
    clean_is_boss = bot_teams.validate_bool(is_boss, "is_boss")
    clean_slug = bot_teams.validate_slug(slug)
    clean_name = bot_teams.validate_name(name)
    clean_id = bot_teams.validate_short_text(bot_id, "bot_id", 64) if bot_id is not None else db.new_id()
    clean_role_tag = _validate_role_tag(role_tag)
    clean_desc = bot_teams.validate_description(description)
    clean_color_from = bot_teams.validate_short_text(color_from, "color_from", 32)
    clean_color_to = bot_teams.validate_short_text(color_to, "color_to", 32)
    avatar = bot_teams.validate_avatar_bundle(avatar_kind, avatar_ref, avatar_poster_ref, avatar_mime, avatar_meta)

    clean_engine = bot_teams.validate_short_text(engine_override, "engine_override", 40, allow_none=True)
    clean_model = bot_teams.validate_short_text(model_override, "model_override", 100, allow_none=True)
    clean_style = _validate_override_style(style_override)
    clean_work_mode = _validate_override_work_mode(work_mode_override)
    clean_folders = bot_teams.validate_string_list(allowed_folders_override, "allowed_folders_override", allow_none=True)
    clean_tools = bot_teams.validate_string_list(allowed_tools_override, "allowed_tools_override", allow_none=True)
    clean_skills = bot_teams.validate_string_list(allowed_skills_override, "allowed_skills_override", allow_none=True)
    clean_mcp = bot_teams.validate_string_list(allowed_mcp_override, "allowed_mcp_override", allow_none=True)
    clean_budget = bot_teams.validate_positive_float(max_usd_per_month_override, "max_usd_per_month_override")

    clean_who_can_ask = bot_teams.validate_json_object(
        who_can_ask if who_can_ask is not None else DEFAULT_WHO_CAN_ASK,
        "who_can_ask",
    )
    clean_notify = _validate_notify_prefs(notify_prefs if notify_prefs is not None else DEFAULT_NOTIFY_PREFS)
    clean_look_around = _merge_look_around(
        copy.deepcopy(DEFAULT_LOOK_AROUND_CFG), _look_around_settings(look_around_cfg if look_around_cfg is not None else {})
    )
    clean_upkeep = {**DEFAULT_UPKEEP_CFG, **_upkeep_settings(upkeep_cfg if upkeep_cfg is not None else {})}
    clean_stale = bot_teams.validate_int_range(
        stale_after_hours, "stale_after_hours", STALE_AFTER_MIN_HOURS, STALE_AFTER_MAX_HOURS
    )
    clean_soul = _validate_bot_doc_content(soul, "soul")
    clean_memory = _validate_bot_doc_content(memory, "memory")
    if doc_source not in DOC_SOURCES:
        raise ValueError("invalid_doc_source")

    now = db.now_iso()
    with db.transaction():
        if db.scalar("SELECT 1 FROM bots WHERE id = ?", (clean_id,)) is not None:
            raise ValueError("bot_id_exists")
        if db.scalar("SELECT 1 FROM bots WHERE team_id = ? AND slug = ?", (team_id, clean_slug)) is not None:
            raise ValueError("bot_slug_exists")
        if clean_is_boss and get_team_boss(team_id) is not None:
            raise ValueError("boss_already_exists")

        db.execute(
            """
            INSERT INTO bots (
              id, team_id, slug, name, role_tag, description, is_boss, archived,
              color_from, color_to, avatar_kind, avatar_ref, avatar_poster_ref, avatar_mime, avatar_meta,
              inherit_global, engine_override, model_override, style_override, work_mode_override,
              allowed_folders_override, allowed_tools_override, allowed_skills_override, allowed_mcp_override,
              max_usd_per_month_override, who_can_ask, notify_prefs, look_around_cfg, upkeep_cfg,
              stale_after_hours, created_at, updated_at
            ) VALUES (
              ?, ?, ?, ?, ?, ?, ?, 0,
              ?, ?, ?, ?, ?, ?, ?,
              0, ?, ?, ?, ?,
              ?, ?, ?, ?,
              ?, ?, ?, ?, ?,
              ?, ?, ?
            )
            """,
            (
                clean_id,
                team_id,
                clean_slug,
                clean_name,
                clean_role_tag,
                clean_desc,
                int(clean_is_boss),
                clean_color_from,
                clean_color_to,
                avatar["avatar_kind"],
                avatar["avatar_ref"],
                avatar["avatar_poster_ref"],
                avatar["avatar_mime"],
                bot_teams.dump_json(avatar["avatar_meta"]),
                clean_engine,
                clean_model,
                clean_style,
                clean_work_mode,
                bot_teams.dump_json(clean_folders) if clean_folders is not None else None,
                bot_teams.dump_json(clean_tools) if clean_tools is not None else None,
                bot_teams.dump_json(clean_skills) if clean_skills is not None else None,
                bot_teams.dump_json(clean_mcp) if clean_mcp is not None else None,
                clean_budget,
                bot_teams.dump_json(clean_who_can_ask),
                bot_teams.dump_json(clean_notify),
                bot_teams.dump_json(clean_look_around),
                bot_teams.dump_json(clean_upkeep),
                clean_stale,
                now,
                now,
            ),
        )
        db.execute(
            "INSERT INTO bot_docs (bot_id, doc_kind, content, version, updated_at) VALUES (?, 'soul', ?, 1, ?)",
            (clean_id, clean_soul, now),
        )
        db.execute(
            "INSERT INTO bot_docs (bot_id, doc_kind, content, version, updated_at) VALUES (?, 'memory', ?, 1, ?)",
            (clean_id, clean_memory, now),
        )
        db.execute(
            """
            INSERT INTO bot_doc_revisions (id, bot_id, doc_kind, version, content, source, summary, created_at)
            VALUES (?, ?, 'soul', 1, ?, ?, 'initial', ?)
            """,
            (db.new_id(), clean_id, clean_soul, doc_source, now),
        )
        db.execute(
            """
            INSERT INTO bot_doc_revisions (id, bot_id, doc_kind, version, content, source, summary, created_at)
            VALUES (?, ?, 'memory', 1, ?, ?, 'initial', ?)
            """,
            (db.new_id(), clean_id, clean_memory, doc_source, now),
        )

    return get_bot(clean_id)  # type: ignore[return-value]


def _check_boss_deletable(bot: Mapping[str, Any]) -> None:
    if bot["is_boss"]:
        team = bot_teams.get_team(bot["team_id"])
        if team is not None and not team["archived"]:
            raise ValueError("boss_cannot_be_deleted")


def update_bot(
    bot_id: str,
    changes: Optional[Mapping[str, Any]] = None,
    **kwargs: Any,
) -> Optional[dict[str, Any]]:
    payload: dict[str, Any] = dict(changes or {})
    payload.update(kwargs)
    if "is_boss" in payload:
        raise ValueError("is_boss_immutable")
    if "inherit_global" in payload:
        raise ValueError("inherit_global_immutable")
    if "team_id" in payload:
        raise ValueError("use_move_bot")
    unknown = set(payload) - UPDATABLE_BOT_FIELDS
    if unknown:
        raise ValueError(f"unknown_fields:{','.join(sorted(unknown))}")

    current = get_bot(bot_id)
    if current is None:
        return None
    if not payload:
        return current

    updates: dict[str, Any] = {}
    if "slug" in payload:
        updates["slug"] = bot_teams.validate_slug(payload["slug"])
    if "name" in payload:
        updates["name"] = bot_teams.validate_name(payload["name"])
    if "role_tag" in payload:
        updates["role_tag"] = _validate_role_tag(payload["role_tag"])
    if "description" in payload:
        updates["description"] = bot_teams.validate_description(payload["description"])
    if "archived" in payload:
        target_archived = bot_teams.validate_bool(payload["archived"], "archived")
        if target_archived:
            _check_boss_deletable(current)
        elif current["is_boss"] and current["archived"] and get_team_boss(current["team_id"]) is not None:
            raise ValueError("boss_already_exists")
        updates["archived"] = int(target_archived)
    if "color_from" in payload:
        updates["color_from"] = bot_teams.validate_short_text(payload["color_from"], "color_from", 32)
    if "color_to" in payload:
        updates["color_to"] = bot_teams.validate_short_text(payload["color_to"], "color_to", 32)
    if any(k in payload for k in ("avatar_kind", "avatar_ref", "avatar_poster_ref", "avatar_mime", "avatar_meta")):
        bundle = bot_teams.validate_avatar_bundle(
            payload.get("avatar_kind", current["avatar_kind"]),
            payload.get("avatar_ref", current["avatar_ref"]),
            payload.get("avatar_poster_ref", current["avatar_poster_ref"]),
            payload.get("avatar_mime", current["avatar_mime"]),
            payload.get("avatar_meta", current["avatar_meta"]),
        )
        for key in ("avatar_kind", "avatar_ref", "avatar_poster_ref", "avatar_mime"):
            if key in payload:
                updates[key] = bundle[key]
        if "avatar_meta" in payload:
            updates["avatar_meta"] = bot_teams.dump_json(bundle["avatar_meta"])
    if "engine_override" in payload:
        updates["engine_override"] = bot_teams.validate_short_text(
            payload["engine_override"], "engine_override", 40, allow_none=True
        )
    if "model_override" in payload:
        updates["model_override"] = bot_teams.validate_short_text(
            payload["model_override"], "model_override", 100, allow_none=True
        )
    if "style_override" in payload:
        updates["style_override"] = _validate_override_style(payload["style_override"])
    if "work_mode_override" in payload:
        updates["work_mode_override"] = _validate_override_work_mode(payload["work_mode_override"])
    for key in _BOT_JSON_ARRAY_OVERRIDE_FIELDS:
        if key in payload:
            clean_list = bot_teams.validate_string_list(payload[key], key, allow_none=True)
            updates[key] = bot_teams.dump_json(clean_list) if clean_list is not None else None
    if "max_usd_per_month_override" in payload:
        updates["max_usd_per_month_override"] = bot_teams.validate_positive_float(
            payload["max_usd_per_month_override"], "max_usd_per_month_override"
        )
    for key in ("who_can_ask", "notify_prefs"):
        if key in payload:
            clean = _validate_notify_prefs(payload[key]) if key == "notify_prefs" else bot_teams.validate_json_object(payload[key], key)
            updates[key] = bot_teams.dump_json(clean)
    upkeep_patch = _upkeep_settings(payload["upkeep_cfg"]) if "upkeep_cfg" in payload else None
    look_around_patch = _look_around_settings(payload["look_around_cfg"]) if "look_around_cfg" in payload else None
    if "stale_after_hours" in payload:
        updates["stale_after_hours"] = bot_teams.validate_int_range(
            payload["stale_after_hours"], "stale_after_hours", STALE_AFTER_MIN_HOURS, STALE_AFTER_MAX_HOURS
        )

    with db.transaction():
        if "slug" in updates and updates["slug"] != current["slug"]:
            exists = db.scalar(
                "SELECT 1 FROM bots WHERE team_id = ? AND slug = ? AND id != ?",
                (current["team_id"], updates["slug"], bot_id),
            )
            if exists is not None:
                raise ValueError("bot_slug_exists")
        if upkeep_patch is not None:  # digabung, bukan diganti: riwayat perapian tidak boleh hilang
            merged = get_bot(bot_id)["upkeep_cfg"]
            if upkeep_patch.get("enabled") and not merged.get("enabled"):
                merged.update(consecutive_failures=0, last_error=None)
            updates["upkeep_cfg"] = bot_teams.dump_json({**merged, **upkeep_patch})
        if look_around_patch is not None:  # digabung juga: saran dan riwayat tidak boleh hilang
            updates["look_around_cfg"] = bot_teams.dump_json(_merge_look_around(get_bot(bot_id)["look_around_cfg"], look_around_patch))
        assignments = ", ".join(f"{col} = ?" for col in updates)
        db.execute(
            f"UPDATE bots SET {assignments}, updated_at = ? WHERE id = ?",
            (*updates.values(), db.now_iso(), bot_id),
        )
    return get_bot(bot_id)


def archive_bot(bot_id: str) -> Optional[dict[str, Any]]:
    current = get_bot(bot_id)
    if current is None:
        return None
    _check_boss_deletable(current)
    with db.transaction():
        db.execute("UPDATE bots SET archived = 1, updated_at = ? WHERE id = ?", (db.now_iso(), bot_id))
    return get_bot(bot_id)


def delete_bot(bot_id: str) -> bool:
    current = get_bot(bot_id)
    if current is None:
        return False
    _check_boss_deletable(current)
    with db.transaction():
        return db.execute("DELETE FROM bots WHERE id = ?", (bot_id,)).rowcount > 0


def move_bot(bot_id: str, target_team_id: str) -> dict[str, Any]:
    current = get_bot(bot_id)
    if current is None:
        raise ValueError("bot_not_found")
    if current["is_boss"]:
        raise ValueError("boss_cannot_move")
    target = bot_teams.get_team(target_team_id)
    if target is None:
        raise ValueError("team_not_found")
    if target["archived"]:
        raise ValueError("target_team_archived")
    if target_team_id == current["team_id"]:
        return current
    with db.transaction():
        if db.scalar("SELECT 1 FROM bots WHERE team_id = ? AND slug = ?", (target_team_id, current["slug"])) is not None:
            raise ValueError("bot_slug_exists")
        db.execute(
            "UPDATE bots SET team_id = ?, updated_at = ? WHERE id = ?",
            (target_team_id, db.now_iso(), bot_id),
        )
    return get_bot(bot_id)  # type: ignore[return-value]


def duplicate_bot(bot_id: str, target_team_id: str, new_slug: str, new_name: str) -> dict[str, Any]:
    """Duplikasi profil bot ke Team tujuan: selalu ``is_boss=0`` dan menyalin ``soul`` saja (bukan ``memory``)."""
    source = get_bot(bot_id)
    if source is None:
        raise ValueError("bot_not_found")
    if bot_teams.get_team(target_team_id) is None:
        raise ValueError("team_not_found")
    soul_doc = get_bot_doc(bot_id, "soul")
    soul_text = soul_doc["content"] if soul_doc is not None else ""
    role_tag = "umum" if source["is_boss"] and source["role_tag"] == "boss" else source["role_tag"]
    return create_bot(
        target_team_id,
        new_slug,
        new_name,
        role_tag=role_tag,
        description=source["description"],
        is_boss=False,
        color_from=source["color_from"],
        color_to=source["color_to"],
        avatar_kind=source["avatar_kind"],
        avatar_ref=source["avatar_ref"],
        avatar_poster_ref=source["avatar_poster_ref"],
        avatar_mime=source["avatar_mime"],
        avatar_meta=dict(source["avatar_meta"]) if isinstance(source.get("avatar_meta"), dict) else {},
        inherit_global=False,
        engine_override=source["engine_override"],
        model_override=source["model_override"],
        style_override=source["style_override"],
        work_mode_override=source["work_mode_override"],
        allowed_folders_override=list(source["allowed_folders_override"])
        if source["allowed_folders_override"] is not None
        else None,
        allowed_tools_override=list(source["allowed_tools_override"])
        if source["allowed_tools_override"] is not None
        else None,
        allowed_skills_override=list(source["allowed_skills_override"])
        if source["allowed_skills_override"] is not None
        else None,
        allowed_mcp_override=list(source["allowed_mcp_override"])
        if source["allowed_mcp_override"] is not None
        else None,
        max_usd_per_month_override=source["max_usd_per_month_override"],
        who_can_ask=dict(source["who_can_ask"]) if isinstance(source.get("who_can_ask"), dict) else None,
        notify_prefs=dict(source["notify_prefs"]) if isinstance(source.get("notify_prefs"), dict) else None,
        look_around_cfg=source["look_around_cfg"],  # create_bot hanya mengambil setelan
        upkeep_cfg=source["upkeep_cfg"],  # create_bot hanya mengambil saklar dan jadwal
        stale_after_hours=source["stale_after_hours"],
        soul=soul_text,
        memory="",
        doc_source="owner",
    )


# --- dokumen SOUL & MEMORY + revisi --------------------------------------------------------------------------------


def get_bot_doc(bot_id: str, kind: str) -> Optional[dict[str, Any]]:
    if kind not in DOC_KINDS:
        raise ValueError("invalid_doc_kind")
    return db.row(
        "SELECT bot_id, doc_kind, content, version, updated_at FROM bot_docs WHERE bot_id = ? AND doc_kind = ?",
        (bot_id, kind),
    )


def set_bot_doc(
    bot_id: str,
    kind: str,
    content: str,
    source: str = "owner",
    summary: str = "",
    expected_version: Optional[int] = None,
) -> dict[str, Any]:
    """``expected_version`` menolak penulis yang berangkat dari versi lama (``doc_version_conflict``, K6)."""
    if kind not in DOC_KINDS:
        raise ValueError("invalid_doc_kind")
    if source not in DOC_SOURCES:
        raise ValueError("invalid_doc_source")
    if get_bot(bot_id) is None:
        raise ValueError("bot_not_found")
    clean_content = _validate_bot_doc_content(content, "content")
    if not isinstance(summary, str):
        raise ValueError("invalid_summary")
    clean_summary = summary.strip()[:SUMMARY_MAX_CHARS]
    now = db.now_iso()

    with db.transaction():
        existing = db.row("SELECT version, content FROM bot_docs WHERE bot_id = ? AND doc_kind = ?", (bot_id, kind))
        if expected_version is not None and expected_version != (int(existing["version"]) if existing else 0):
            raise ValueError("doc_version_conflict")
        if kind == "memory":
            _check_memory_limits(clean_content, existing["content"] if existing else "")
        if existing is None:
            next_version = 1
            db.execute(
                "INSERT INTO bot_docs (bot_id, doc_kind, content, version, updated_at) VALUES (?, ?, ?, 1, ?)",
                (bot_id, kind, clean_content, now),
            )
        else:
            next_version = int(existing["version"]) + 1
            db.execute(
                "UPDATE bot_docs SET content = ?, version = ?, updated_at = ? WHERE bot_id = ? AND doc_kind = ?",
                (clean_content, next_version, now, bot_id, kind),
            )
        db.execute(
            """
            INSERT INTO bot_doc_revisions (id, bot_id, doc_kind, version, content, source, summary, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (db.new_id(), bot_id, kind, next_version, clean_content, source, clean_summary, now),
        )

    return get_bot_doc(bot_id, kind)  # type: ignore[return-value]


def _check_memory_limits(content: str, previous: str) -> None:
    """Hanya menolak yang baru melewati batas, agar memori lama yang terlanjur besar masih bisa dirapikan (Forget)."""
    before = [line for line in previous.split("\n") if line.strip()]
    after = [line for line in content.split("\n") if line.strip()]
    if len(after) > max(MEMORY_MAX_ENTRIES, len(before)):
        raise ValueError("memory_too_many_entries")
    known = set(before)
    if any(len(line) > MEMORY_ENTRY_MAX_CHARS and line not in known for line in after):
        raise ValueError("memory_entry_too_long")


def update_bot_upkeep_state(bot_id: str, change: Callable[[dict[str, Any]], None]) -> dict[str, Any]:
    """Baca-ubah-tulis ``upkeep_cfg`` dalam satu transaksi, agar saklar yang baru diubah pemilik tidak tertimpa."""
    with db.transaction():
        bot = get_bot(bot_id)
        if bot is None:
            raise ValueError("bot_not_found")
        cfg = bot["upkeep_cfg"]
        change(cfg)
        db.execute("UPDATE bots SET upkeep_cfg = ? WHERE id = ?", (bot_teams.dump_json(cfg), bot_id))
    return cfg


def update_bot_look_around_state(bot_id: str, change: Callable[[dict[str, Any]], None]) -> dict[str, Any]:
    """Baca-ubah-tulis ``look_around_cfg`` dalam satu transaksi, seperti ``update_bot_upkeep_state``."""
    with db.transaction():
        bot = get_bot(bot_id)
        if bot is None:
            raise ValueError("bot_not_found")
        cfg = bot["look_around_cfg"]
        change(cfg)
        db.execute("UPDATE bots SET look_around_cfg = ? WHERE id = ?", (bot_teams.dump_json(cfg), bot_id))
    return cfg


def memory_line_origins(bot_id: str) -> tuple[set[str], set[str]]:
    """``(semua baris yang pernah ada, baris yang pernah diperkenalkan pemilik)`` dari seluruh riwayat memori Bot."""
    known: set[str] = set()
    owned: set[str] = set()
    previous: set[str] = set()
    for row in db.rows("SELECT content, source FROM bot_doc_revisions WHERE bot_id = ? AND doc_kind = 'memory' ORDER BY version", (bot_id,)):
        current = {line.strip() for line in row["content"].split("\n") if line.strip()}
        if row["source"] in ("owner", "import"):
            owned |= current - previous
        known |= current
        previous = current
    return known, owned


def keep_current_doc(bot_id: str, kind: str, mine: str, expected_version: int) -> dict[str, Any]:
    """"Use theirs": editan yang kalah dicatat di riwayat, lalu isi tersimpan diberlakukan lagi, dalam satu transaksi."""
    with db.transaction():
        theirs = get_bot_doc(bot_id, kind)
        if theirs is None:
            raise ValueError("bot_not_found")
        source = db.row(
            "SELECT source FROM bot_doc_revisions WHERE bot_id = ? AND doc_kind = ? AND version = ?",
            (bot_id, kind, theirs["version"]),
        )
        set_bot_doc(bot_id, kind, mine, summary="Your edit, not kept", expected_version=expected_version)
        return set_bot_doc(
            bot_id, kind, theirs["content"],
            source=source["source"] if source else "owner", summary="Kept over your edit",
        )


def restore_bot_doc(bot_id: str, kind: str, version: int, expected_version: int) -> dict[str, Any]:
    """Isi revisi lama menjadi revisi baru; riwayat tidak dihapus."""
    if kind not in DOC_KINDS:
        raise ValueError("invalid_doc_kind")
    with db.transaction():
        revision = db.row(
            "SELECT content FROM bot_doc_revisions WHERE bot_id = ? AND doc_kind = ? AND version = ?",
            (bot_id, kind, version),
        )
        if revision is None:
            raise ValueError("revision_not_found")
        return set_bot_doc(
            bot_id, kind, revision["content"],
            source="undo", summary=f"Restored version {version}", expected_version=expected_version,
        )


def bot_doc_history(bot_id: str) -> dict[str, Any]:
    """Metadata revisi kedua dokumen (tanpa isi) dan asal tiap baris memori yang sekarang tersimpan."""
    if get_bot(bot_id) is None:
        raise ValueError("bot_not_found")
    revisions: list[dict[str, Any]] = []
    origins: dict[str, dict[str, Any]] = {}
    for kind in DOC_KINDS:
        # shortcut: 200 revisi terakhir per dokumen; baris yang lebih tua tercatat pada revisi tertua yang terbaca.
        rows = list_bot_doc_revisions(bot_id, kind, limit=200)
        if kind == "memory":
            for row in reversed(rows):
                lines = {line for line in row["content"].split("\n") if line.strip()}
                origins = {
                    line: origins.get(line) or {"source": row["source"], "created_at": row["created_at"]}
                    for line in lines
                }
        revisions.extend({key: row[key] for key in ("doc_kind", "version", "source", "summary", "created_at")} for row in rows)
    revisions.sort(key=lambda row: (row["created_at"], row["version"]), reverse=True)
    current = get_bot_doc(bot_id, "memory")
    entries = [
        {"text": line, **origins.get(line, {"source": "owner", "created_at": None})}
        for line in (current["content"] if current else "").split("\n")
        if line.strip()
    ]
    return {"revisions": revisions, "entries": entries}


def list_bot_doc_revisions(bot_id: str, kind: str, limit: int = 50) -> list[dict[str, Any]]:
    if kind not in DOC_KINDS:
        raise ValueError("invalid_doc_kind")
    clamped = max(1, min(int(limit), 200))
    return db.rows(
        """
        SELECT id, bot_id, doc_kind, version, content, source, summary, created_at
        FROM bot_doc_revisions
        WHERE bot_id = ? AND doc_kind = ?
        ORDER BY version DESC, created_at DESC
        LIMIT ?
        """,
        (bot_id, kind, clamped),
    )


# --- antrean proposal bot ------------------------------------------------------------------------------------------


def create_bot_proposal(
    kind: str,
    team_id: str,
    payload: Mapping[str, Any],
    *,
    target_bot_id: Optional[str] = None,
    proposer_bot_id: Optional[str] = None,
    conversation_id: Optional[str] = None,
) -> dict[str, Any]:
    if kind not in PROPOSAL_KINDS:
        raise ValueError("invalid_proposal_kind")
    if bot_teams.get_team(team_id) is None:
        raise ValueError("team_not_found")
    clean_payload = bot_teams.validate_json_object(dict(payload) if isinstance(payload, Mapping) else payload, "payload")
    if _payload_contains_full_access(clean_payload):
        raise ValueError("full_access_forbidden_in_proposal")
    if kind == "config_diff" and not target_bot_id:
        raise ValueError("target_bot_id_required")
    if kind == "new_bot" and target_bot_id is not None:
        raise ValueError("target_bot_id_forbidden_for_new_bot")
    if target_bot_id is not None:
        target_bot = get_bot(target_bot_id)
        if target_bot is None:
            raise ValueError("target_bot_not_found")
        if target_bot["team_id"] != team_id:
            raise ValueError("target_bot_team_mismatch")
    if proposer_bot_id is not None and get_bot(proposer_bot_id) is None:
        raise ValueError("proposer_bot_not_found")

    proposal_id = db.new_id()
    now = db.now_iso()
    with db.transaction():
        db.execute(
            """
            INSERT INTO bot_proposals (
              id, kind, team_id, target_bot_id, proposer_bot_id, conversation_id, payload, status, created_at, decided_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, NULL)
            """,
            (
                proposal_id,
                kind,
                team_id,
                target_bot_id,
                proposer_bot_id,
                conversation_id,
                bot_teams.dump_json(clean_payload),
                now,
            ),
        )
    return get_bot_proposal(proposal_id)  # type: ignore[return-value]


def get_bot_proposal(proposal_id: str) -> Optional[dict[str, Any]]:
    if not isinstance(proposal_id, str) or not proposal_id:
        return None
    return _decode_proposal(db.row("SELECT * FROM bot_proposals WHERE id = ?", (proposal_id,)))


def list_bot_proposals(
    *,
    team_id: Optional[str] = None,
    status: Optional[str] = None,
    kind: Optional[str] = None,
    target_bot_id: Optional[str] = None,
    proposer_bot_id: Optional[str] = None,
    limit: int = 100,
) -> list[dict[str, Any]]:
    clauses: list[str] = []
    params: list[Any] = []
    if team_id is not None:
        clauses.append("team_id = ?")
        params.append(team_id)
    if status is not None:
        if status not in PROPOSAL_STATUSES:
            raise ValueError("invalid_proposal_status")
        clauses.append("status = ?")
        params.append(status)
    if kind is not None:
        if kind not in PROPOSAL_KINDS:
            raise ValueError("invalid_proposal_kind")
        clauses.append("kind = ?")
        params.append(kind)
    if target_bot_id is not None:
        clauses.append("target_bot_id = ?")
        params.append(target_bot_id)
    if proposer_bot_id is not None:
        clauses.append("proposer_bot_id = ?")
        params.append(proposer_bot_id)
    where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    clamped = max(1, min(int(limit), 500))
    params.append(clamped)
    rows = db.rows(f"SELECT * FROM bot_proposals {where} ORDER BY created_at DESC LIMIT ?", params)
    return [_decode_proposal(row) for row in rows]  # type: ignore[misc]


def decide_bot_proposal(proposal_id: str, status: str) -> Optional[dict[str, Any]]:
    if status not in DECISION_STATUSES:
        raise ValueError("invalid_proposal_decision")
    with db.transaction():
        current = get_bot_proposal(proposal_id)
        if current is None:
            return None
        if current["status"] != "pending":
            raise ValueError("proposal_already_decided")
        db.execute(
            "UPDATE bot_proposals SET status = ?, decided_at = ? WHERE id = ? AND status = 'pending'",
            (status, db.now_iso(), proposal_id),
        )
    return get_bot_proposal(proposal_id)
