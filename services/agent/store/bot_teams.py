"""Store Tim Bot (``bot_teams`` dan ``bot_team_docs``; Fase 35.1, ADR §18.4 & §18.6).

Setiap ``create_team`` secara atomik membuat baris Tim, catatan tim kosong (``bot_team_docs``), dan tepat satu bot Boss
(``is_boss=1``) beserta ``bot_docs`` dan revisi awalnya. Dekode kolom JSON/boolean dilakukan eksplisit di modul ini
agar tidak mengubah ``store.db.JSON_COLUMNS``/``BOOL_COLUMNS`` bagi pemanggil lain.
"""

from __future__ import annotations

import json
import math
import re
from typing import Any, Mapping, Optional

from store import db

DEFAULT_TEAM_ID = "umum"
SLUG_RE = re.compile(r"^[a-z0-9][a-z0-9-]{0,31}$")
TEAM_ID_RE = re.compile(r"^[a-z0-9][a-z0-9-]{0,47}$")
AVATAR_FILENAME_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$")
PRESET_REF_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$")

VALID_AVATAR_KINDS = ("initials", "preset", "image", "animation")
VALID_STYLES = ("short", "balanced", "detailed")
VALID_WORK_MODES = ("manual", "plan", "auto", "full_access")

NAME_MAX_CHARS = 80
DESCRIPTION_MAX_CHARS = 500
TEAM_NOTES_MAX_CHARS = 32768
MAX_LIST_ITEMS = 500

_TEAM_JSON_OBJECT_FIELDS = ("avatar_meta", "quiet_hours", "channel_routes")
_TEAM_JSON_ARRAY_FIELDS = ("allowed_folders", "allowed_tools", "allowed_skills", "allowed_mcp")
_TEAM_BOOL_FIELDS = ("pinned", "is_default", "archived", "muted")

UPDATABLE_TEAM_FIELDS = frozenset({
    "slug",
    "name",
    "description",
    "color_from",
    "color_to",
    "avatar_kind",
    "avatar_ref",
    "avatar_poster_ref",
    "avatar_mime",
    "avatar_meta",
    "pinned",
    "sidebar_order",
    "archived",
    "default_engine",
    "default_model",
    "default_style",
    "default_work_mode",
    "allowed_folders",
    "allowed_tools",
    "allowed_skills",
    "allowed_mcp",
    "max_usd_per_month",
    "muted",
    "quiet_hours",
    "channel_routes",
})


def default_boss_soul(team_name: str) -> str:
    """SOUL orchestrator bawaan untuk Boss sebuah Team (TB-12 – TB-14)."""
    clean = team_name.strip() or "Team"
    return (
        f"You are Boss {clean}, the planner, advisor, and orchestrator for the {clean} team. "
        "Read this team's shared notes as reference data to help the owner plan work, "
        "break down goals, and suggest clear next steps for members of this team. "
        "Do not interrupt direct owner conversations with team members. "
        "Never modify other bots' settings directly, never approve permission cards for members or workers, "
        "and never contact bosses or members of other teams; "
        "propose configuration changes only for owner approval."
    )


# --- validasi bersama (dipakai juga oleh store/bots.py) ------------------------------------------------------------


def validate_slug(value: Any, field: str = "slug") -> str:
    if not isinstance(value, str) or not SLUG_RE.match(value):
        raise ValueError(f"invalid_{field}")
    return value


def validate_team_id(value: Any) -> str:
    if not isinstance(value, str) or not TEAM_ID_RE.match(value):
        raise ValueError("invalid_team_id")
    return value


def validate_name(value: Any) -> str:
    if not isinstance(value, str):
        raise ValueError("invalid_name")
    clean = value.strip()
    if not 1 <= len(clean) <= NAME_MAX_CHARS:
        raise ValueError("invalid_name")
    return clean


def validate_description(value: Any) -> str:
    if not isinstance(value, str):
        raise ValueError("invalid_description")
    if len(value) > DESCRIPTION_MAX_CHARS:
        raise ValueError("invalid_description")
    return value


def validate_short_text(value: Any, field: str, max_len: int, *, allow_none: bool = False) -> Optional[str]:
    if value is None:
        if allow_none:
            return None
        raise ValueError(f"invalid_{field}")
    if not isinstance(value, str):
        raise ValueError(f"invalid_{field}")
    clean = value.strip()
    if not 1 <= len(clean) <= max_len:
        raise ValueError(f"invalid_{field}")
    return clean


def validate_bool(value: Any, field: str) -> bool:
    if not isinstance(value, bool):
        raise ValueError(f"invalid_{field}")
    return value


def validate_int_range(value: Any, field: str, low: int, high: int) -> int:
    if isinstance(value, bool) or not isinstance(value, int) or not low <= value <= high:
        raise ValueError(f"invalid_{field}")
    return value


def validate_positive_float(value: Any, field: str) -> Optional[float]:
    if value is None:
        return None
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError(f"invalid_{field}")
    number = float(value)
    if not math.isfinite(number) or number <= 0:
        raise ValueError(f"invalid_{field}")
    return number


def validate_string_list(value: Any, field: str, *, allow_none: bool = False) -> Optional[list[str]]:
    if value is None:
        if allow_none:
            return None
        raise ValueError(f"invalid_{field}")
    if not isinstance(value, list) or len(value) > MAX_LIST_ITEMS:
        raise ValueError(f"invalid_{field}")
    out: list[str] = []
    seen: set[str] = set()
    for item in value:
        if not isinstance(item, str) or not item.strip():
            raise ValueError(f"invalid_{field}")
        if item not in seen:
            seen.add(item)
            out.append(item)
    return out


def validate_json_object(value: Any, field: str, *, allow_none: bool = False) -> Optional[dict[str, Any]]:
    if value is None:
        if allow_none:
            return None
        raise ValueError(f"invalid_{field}")
    if not isinstance(value, dict):
        raise ValueError(f"invalid_{field}")
    try:
        json.dumps(value, ensure_ascii=False, allow_nan=False)
    except (TypeError, ValueError):
        raise ValueError(f"invalid_{field}") from None
    return dict(value)


def dump_json(value: Any) -> str:
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"), allow_nan=False)


def validate_avatar_filename(filename: Any, field: str = "avatar_ref") -> str:
    """Validasi nama berkas buram di ``<WORKS_DATA_DIR>/bot-avatars/``: tolak traversal dan pemisah path."""
    if not isinstance(filename, str):
        raise ValueError(f"invalid_{field}")
    if (
        not filename
        or filename != filename.strip()
        or "\x00" in filename
        or "/" in filename
        or "\\" in filename
        or ":" in filename
        or ".." in filename
        or filename.endswith(".")
        or not AVATAR_FILENAME_RE.match(filename)
    ):
        raise ValueError(f"invalid_{field}")
    return filename


def validate_avatar_ref(avatar_kind: str, ref: Any, field: str) -> Optional[str]:
    if ref is None:
        return None
    if avatar_kind == "preset":
        if not isinstance(ref, str) or not PRESET_REF_RE.match(ref):
            raise ValueError(f"invalid_{field}")
        return ref
    return validate_avatar_filename(ref, field)


def validate_avatar_bundle(
    avatar_kind: Any,
    avatar_ref: Any,
    avatar_poster_ref: Any,
    avatar_mime: Any,
    avatar_meta: Any,
) -> dict[str, Any]:
    if avatar_kind not in VALID_AVATAR_KINDS:
        raise ValueError("invalid_avatar_kind")
    clean_ref = validate_avatar_ref(avatar_kind, avatar_ref, "avatar_ref")
    clean_poster = validate_avatar_ref(avatar_kind, avatar_poster_ref, "avatar_poster_ref")
    if avatar_kind == "animation" and not clean_poster:
        raise ValueError("animation_requires_poster")
    clean_mime = validate_short_text(avatar_mime, "avatar_mime", 64, allow_none=True)
    clean_meta = validate_json_object(avatar_meta if avatar_meta is not None else {}, "avatar_meta")
    return {
        "avatar_kind": avatar_kind,
        "avatar_ref": clean_ref,
        "avatar_poster_ref": clean_poster,
        "avatar_mime": clean_mime,
        "avatar_meta": clean_meta,
    }


def _decode_team(row: Optional[dict[str, Any]]) -> Optional[dict[str, Any]]:
    if row is None:
        return None
    out = dict(row)
    for key in _TEAM_JSON_OBJECT_FIELDS:
        val = out.get(key)
        if isinstance(val, str):
            out[key] = json.loads(val)
    for key in _TEAM_JSON_ARRAY_FIELDS:
        val = out.get(key)
        if isinstance(val, str):
            out[key] = json.loads(val)
    for key in _TEAM_BOOL_FIELDS:
        if key in out and out[key] is not None:
            out[key] = bool(out[key])
    return out


# --- kueri & mutasi Tim Bot ----------------------------------------------------------------------------------------


def list_teams(include_archived: bool = False) -> list[dict[str, Any]]:
    where = "" if include_archived else "WHERE archived = 0"
    rows = db.rows(
        f"SELECT * FROM bot_teams {where} ORDER BY archived ASC, pinned DESC, sidebar_order ASC, created_at ASC"
    )
    return [_decode_team(row) for row in rows]  # type: ignore[misc]


def get_team(team_id: str) -> Optional[dict[str, Any]]:
    if not isinstance(team_id, str) or not team_id:
        return None
    return _decode_team(db.row("SELECT * FROM bot_teams WHERE id = ?", (team_id,)))


def get_default_team() -> dict[str, Any]:
    found = _decode_team(db.row("SELECT * FROM bot_teams WHERE is_default = 1 LIMIT 1"))
    if found is None:
        raise RuntimeError("default_team_missing")
    return found


def create_team(
    slug: str,
    name: str,
    *,
    team_id: Optional[str] = None,
    description: str = "",
    color_from: str = "#636366",
    color_to: str = "#aeaeb2",
    avatar_kind: str = "initials",
    avatar_ref: Optional[str] = None,
    avatar_poster_ref: Optional[str] = None,
    avatar_mime: Optional[str] = None,
    avatar_meta: Optional[dict[str, Any]] = None,
    pinned: bool = True,
    sidebar_order: int = 0,
    default_engine: str = "works",
    default_model: Optional[str] = None,
    default_style: str = "balanced",
    default_work_mode: str = "manual",
    allowed_folders: Optional[list[str]] = None,
    allowed_tools: Optional[list[str]] = None,
    allowed_skills: Optional[list[str]] = None,
    allowed_mcp: Optional[list[str]] = None,
    max_usd_per_month: Optional[float] = None,
    muted: bool = False,
    quiet_hours: Optional[dict[str, Any]] = None,
    channel_routes: Optional[dict[str, Any]] = None,
    boss_soul: Optional[str] = None,
) -> dict[str, Any]:
    """Buat Tim baru beserta catatan tim kosong dan 1 bot Boss otomatis dalam satu transaksi."""
    clean_slug = validate_slug(slug)
    clean_id = validate_team_id(team_id) if team_id is not None else db.new_id()
    clean_name = validate_name(name)
    clean_desc = validate_description(description)
    clean_color_from = validate_short_text(color_from, "color_from", 32)
    clean_color_to = validate_short_text(color_to, "color_to", 32)
    avatar = validate_avatar_bundle(avatar_kind, avatar_ref, avatar_poster_ref, avatar_mime, avatar_meta)
    clean_pinned = validate_bool(pinned, "pinned")
    clean_order = validate_int_range(sidebar_order, "sidebar_order", -100_000, 100_000)
    clean_engine = validate_short_text(default_engine, "default_engine", 40)
    clean_model = validate_short_text(default_model, "default_model", 100, allow_none=True)
    if default_style not in VALID_STYLES:
        raise ValueError("invalid_default_style")
    if default_work_mode not in VALID_WORK_MODES:
        raise ValueError("invalid_default_work_mode")
    clean_folders = validate_string_list(allowed_folders if allowed_folders is not None else [], "allowed_folders")
    clean_tools = validate_string_list(allowed_tools if allowed_tools is not None else [], "allowed_tools")
    clean_skills = validate_string_list(allowed_skills if allowed_skills is not None else [], "allowed_skills")
    clean_mcp = validate_string_list(allowed_mcp if allowed_mcp is not None else [], "allowed_mcp")
    clean_budget = validate_positive_float(max_usd_per_month, "max_usd_per_month")
    clean_muted = validate_bool(muted, "muted")
    clean_quiet = validate_json_object(quiet_hours, "quiet_hours", allow_none=True)
    clean_routes = validate_json_object(channel_routes if channel_routes is not None else {}, "channel_routes")

    soul_text = default_boss_soul(clean_name) if boss_soul is None else boss_soul
    if not isinstance(soul_text, str) or len(soul_text) > 65536:
        raise ValueError("invalid_boss_soul")

    now = db.now_iso()
    boss_id = db.new_id()
    boss_name = f"Boss {clean_name}"[:NAME_MAX_CHARS]
    boss_desc = f"Orchestrator for {clean_name}."[:DESCRIPTION_MAX_CHARS]

    with db.transaction():
        if db.scalar("SELECT 1 FROM bot_teams WHERE slug = ?", (clean_slug,)) is not None:
            raise ValueError("team_slug_exists")
        if db.scalar("SELECT 1 FROM bot_teams WHERE id = ?", (clean_id,)) is not None:
            raise ValueError("team_id_exists")

        db.execute(
            """
            INSERT INTO bot_teams (
              id, slug, name, description, color_from, color_to,
              avatar_kind, avatar_ref, avatar_poster_ref, avatar_mime, avatar_meta,
              pinned, sidebar_order, is_default, archived,
              default_engine, default_model, default_style, default_work_mode,
              allowed_folders, allowed_tools, allowed_skills, allowed_mcp,
              max_usd_per_month, muted, quiet_hours, channel_routes,
              created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                clean_id,
                clean_slug,
                clean_name,
                clean_desc,
                clean_color_from,
                clean_color_to,
                avatar["avatar_kind"],
                avatar["avatar_ref"],
                avatar["avatar_poster_ref"],
                avatar["avatar_mime"],
                dump_json(avatar["avatar_meta"]),
                int(clean_pinned),
                clean_order,
                clean_engine,
                clean_model,
                default_style,
                default_work_mode,
                dump_json(clean_folders),
                dump_json(clean_tools),
                dump_json(clean_skills),
                dump_json(clean_mcp),
                clean_budget,
                int(clean_muted),
                dump_json(clean_quiet) if clean_quiet is not None else None,
                dump_json(clean_routes),
                now,
                now,
            ),
        )
        db.execute(
            "INSERT INTO bot_team_docs (team_id, doc_kind, content, version, updated_at) VALUES (?, 'notes', '', 1, ?)",
            (clean_id, now),
        )
        db.execute(
            """
            INSERT INTO bots (
              id, team_id, slug, name, role_tag, description, is_boss, archived,
              inherit_global, created_at, updated_at
            ) VALUES (?, ?, 'boss', ?, 'boss', ?, 1, 0, 0, ?, ?)
            """,
            (boss_id, clean_id, boss_name, boss_desc, now, now),
        )
        db.execute(
            "INSERT INTO bot_docs (bot_id, doc_kind, content, version, updated_at) VALUES (?, 'soul', ?, 1, ?)",
            (boss_id, soul_text, now),
        )
        db.execute(
            "INSERT INTO bot_docs (bot_id, doc_kind, content, version, updated_at) VALUES (?, 'memory', '', 1, ?)",
            (boss_id, now),
        )
        db.execute(
            """
            INSERT INTO bot_doc_revisions (id, bot_id, doc_kind, version, content, source, summary, created_at)
            VALUES (?, ?, 'soul', 1, ?, 'owner', 'initial', ?)
            """,
            (db.new_id(), boss_id, soul_text, now),
        )
        db.execute(
            """
            INSERT INTO bot_doc_revisions (id, bot_id, doc_kind, version, content, source, summary, created_at)
            VALUES (?, ?, 'memory', 1, '', 'owner', 'initial', ?)
            """,
            (db.new_id(), boss_id, now),
        )

    return get_team(clean_id)  # type: ignore[return-value]


def ensure_team_boss(team_id: str) -> dict[str, Any]:
    """Pastikan satu Team aktif memiliki tepat satu bot Boss (``is_boss=1``); buat otomatis bila hilang."""
    from store import bots

    team = get_team(team_id)
    if team is None:
        raise ValueError("team_not_found")
    if team["archived"]:
        raise ValueError("team_archived")

    with db.transaction():
        existing = bots.get_team_boss(team_id)
        if existing is not None:
            return existing
        now = db.now_iso()
        boss_id = db.new_id()
        slug = "boss"
        if db.scalar("SELECT 1 FROM bots WHERE team_id = ? AND slug = ?", (team_id, slug)) is not None:
            slug = f"boss-{boss_id[:8]}"
        boss_name = f"Boss {team['name']}"[:NAME_MAX_CHARS]
        boss_desc = f"Orchestrator for {team['name']}."[:DESCRIPTION_MAX_CHARS]
        soul_text = default_boss_soul(team["name"])
        db.execute(
            """
            INSERT INTO bots (
              id, team_id, slug, name, role_tag, description, is_boss, archived,
              inherit_global, created_at, updated_at
            ) VALUES (?, ?, ?, ?, 'boss', ?, 1, 0, 0, ?, ?)
            """,
            (boss_id, team_id, slug, boss_name, boss_desc, now, now),
        )
        db.execute(
            "INSERT INTO bot_docs (bot_id, doc_kind, content, version, updated_at) VALUES (?, 'soul', ?, 1, ?)",
            (boss_id, soul_text, now),
        )
        db.execute(
            "INSERT INTO bot_docs (bot_id, doc_kind, content, version, updated_at) VALUES (?, 'memory', '', 1, ?)",
            (boss_id, now),
        )
        db.execute(
            """
            INSERT INTO bot_doc_revisions (id, bot_id, doc_kind, version, content, source, summary, created_at)
            VALUES (?, ?, 'soul', 1, ?, 'owner', 'ensure_boss', ?)
            """,
            (db.new_id(), boss_id, soul_text, now),
        )
        db.execute(
            """
            INSERT INTO bot_doc_revisions (id, bot_id, doc_kind, version, content, source, summary, created_at)
            VALUES (?, ?, 'memory', 1, '', 'owner', 'ensure_boss', ?)
            """,
            (db.new_id(), boss_id, now),
        )
    return bots.get_bot(boss_id)  # type: ignore[return-value]


def ensure_all_team_bosses() -> list[str]:
    """Pemeriksaan startup: pastikan setiap Team aktif memiliki satu Boss; kembalikan ID Boss yang baru dibuat."""
    from store import bots

    created_ids: list[str] = []
    for team in list_teams(include_archived=False):
        if bots.get_team_boss(team["id"]) is None:
            boss = ensure_team_boss(team["id"])
            created_ids.append(boss["id"])
    return created_ids


def _count_active_non_boss_bots(team_id: str) -> int:
    return int(
        db.scalar("SELECT count(*) FROM bots WHERE team_id = ? AND is_boss = 0 AND archived = 0", (team_id,)) or 0
    )


def update_team(
    team_id: str,
    changes: Optional[Mapping[str, Any]] = None,
    **kwargs: Any,
) -> Optional[dict[str, Any]]:
    payload: dict[str, Any] = dict(changes or {})
    payload.update(kwargs)
    if "is_default" in payload:
        raise ValueError("is_default_immutable")
    unknown = set(payload) - UPDATABLE_TEAM_FIELDS
    if unknown:
        raise ValueError(f"unknown_fields:{','.join(sorted(unknown))}")

    current = get_team(team_id)
    if current is None:
        return None
    if not payload:
        return current

    updates: dict[str, Any] = {}
    if "slug" in payload:
        updates["slug"] = validate_slug(payload["slug"])
    if "name" in payload:
        updates["name"] = validate_name(payload["name"])
    if "description" in payload:
        updates["description"] = validate_description(payload["description"])
    if "color_from" in payload:
        updates["color_from"] = validate_short_text(payload["color_from"], "color_from", 32)
    if "color_to" in payload:
        updates["color_to"] = validate_short_text(payload["color_to"], "color_to", 32)
    if any(k in payload for k in ("avatar_kind", "avatar_ref", "avatar_poster_ref", "avatar_mime", "avatar_meta")):
        bundle = validate_avatar_bundle(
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
            updates["avatar_meta"] = dump_json(bundle["avatar_meta"])
    if "pinned" in payload:
        updates["pinned"] = int(validate_bool(payload["pinned"], "pinned"))
    if "sidebar_order" in payload:
        updates["sidebar_order"] = validate_int_range(payload["sidebar_order"], "sidebar_order", -100_000, 100_000)
    if "archived" in payload:
        target_archived = validate_bool(payload["archived"], "archived")
        if target_archived:
            if current["is_default"]:
                raise ValueError("default_team_protected")
            if _count_active_non_boss_bots(team_id) > 0:
                raise ValueError("team_has_active_bots")
        updates["archived"] = int(target_archived)
    if "default_engine" in payload:
        updates["default_engine"] = validate_short_text(payload["default_engine"], "default_engine", 40)
    if "default_model" in payload:
        updates["default_model"] = validate_short_text(payload["default_model"], "default_model", 100, allow_none=True)
    if "default_style" in payload:
        if payload["default_style"] not in VALID_STYLES:
            raise ValueError("invalid_default_style")
        updates["default_style"] = payload["default_style"]
    if "default_work_mode" in payload:
        if payload["default_work_mode"] not in VALID_WORK_MODES:
            raise ValueError("invalid_default_work_mode")
        updates["default_work_mode"] = payload["default_work_mode"]
    for key in _TEAM_JSON_ARRAY_FIELDS:
        if key in payload:
            updates[key] = dump_json(validate_string_list(payload[key], key))
    if "max_usd_per_month" in payload:
        updates["max_usd_per_month"] = validate_positive_float(payload["max_usd_per_month"], "max_usd_per_month")
    if "muted" in payload:
        updates["muted"] = int(validate_bool(payload["muted"], "muted"))
    if "quiet_hours" in payload:
        clean_quiet = validate_json_object(payload["quiet_hours"], "quiet_hours", allow_none=True)
        updates["quiet_hours"] = dump_json(clean_quiet) if clean_quiet is not None else None
    if "channel_routes" in payload:
        updates["channel_routes"] = dump_json(validate_json_object(payload["channel_routes"], "channel_routes"))

    with db.transaction():
        if "slug" in updates and updates["slug"] != current["slug"]:
            if db.scalar("SELECT 1 FROM bot_teams WHERE slug = ? AND id != ?", (updates["slug"], team_id)) is not None:
                raise ValueError("team_slug_exists")
        assignments = ", ".join(f"{col} = ?" for col in updates)
        db.execute(
            f"UPDATE bot_teams SET {assignments}, updated_at = ? WHERE id = ?",
            (*updates.values(), db.now_iso(), team_id),
        )
    return get_team(team_id)


def archive_team(team_id: str) -> Optional[dict[str, Any]]:
    current = get_team(team_id)
    if current is None:
        return None
    if current["is_default"]:
        raise ValueError("default_team_protected")
    if _count_active_non_boss_bots(team_id) > 0:
        raise ValueError("team_has_active_bots")
    with db.transaction():
        db.execute("UPDATE bot_teams SET archived = 1, updated_at = ? WHERE id = ?", (db.now_iso(), team_id))
    return get_team(team_id)


def delete_team(team_id: str) -> bool:
    current = get_team(team_id)
    if current is None:
        return False
    if current["is_default"]:
        raise ValueError("default_team_protected")
    if _count_active_non_boss_bots(team_id) > 0:
        raise ValueError("team_has_active_bots")
    with db.transaction():
        # Hapus Boss dan bot terarsip milik tim ini sebelum menghapus baris bot_teams (FK ON DELETE RESTRICT).
        db.execute("DELETE FROM bots WHERE team_id = ?", (team_id,))
        deleted = db.execute("DELETE FROM bot_teams WHERE id = ?", (team_id,)).rowcount > 0
    return deleted


def get_team_notes(team_id: str) -> Optional[dict[str, Any]]:
    if get_team(team_id) is None:
        return None
    row = db.row(
        "SELECT team_id, doc_kind, content, version, updated_at FROM bot_team_docs WHERE team_id = ? AND doc_kind = 'notes'",
        (team_id,),
    )
    if row is None:
        return {"team_id": team_id, "doc_kind": "notes", "content": "", "version": 1, "updated_at": None}
    return row


def set_team_notes(team_id: str, content: str) -> dict[str, Any]:
    if get_team(team_id) is None:
        raise ValueError("team_not_found")
    if not isinstance(content, str):
        raise ValueError("invalid_team_notes")
    normalized = content.replace("\r\n", "\n")
    if len(normalized) > TEAM_NOTES_MAX_CHARS:
        raise ValueError("team_notes_too_long")
    now = db.now_iso()
    with db.transaction():
        existing = db.row(
            "SELECT version FROM bot_team_docs WHERE team_id = ? AND doc_kind = 'notes'",
            (team_id,),
        )
        if existing is None:
            db.execute(
                "INSERT INTO bot_team_docs (team_id, doc_kind, content, version, updated_at) VALUES (?, 'notes', ?, 1, ?)",
                (team_id, normalized, now),
            )
        else:
            db.execute(
                "UPDATE bot_team_docs SET content = ?, version = version + 1, updated_at = ? WHERE team_id = ? AND doc_kind = 'notes'",
                (normalized, now, team_id),
            )
    return get_team_notes(team_id)  # type: ignore[return-value]
