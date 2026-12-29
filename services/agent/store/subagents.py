"""Profil, pengaturan, dan riwayat subagent (tabel ``subagent_*``). Validasi nilai ada di sini; katalog tool ada di ``subagents.py``."""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any, Optional

from store import db

PROFILE_FIELDS = ("name", "description", "instruction", "model", "tools", "skills", "max_seconds", "max_steps", "max_result_chars", "icon", "tint")
UPDATABLE_FIELDS = (*PROFILE_FIELDS, "enabled")  # ``enabled`` (sakelar per profil, 20.3) tidak ikut disalin saat duplikasi: salinan selalu aktif
_ID = re.compile(r"^[a-z0-9][a-z0-9-]{0,31}$")
_MODEL = re.compile(r"^[A-Za-z0-9._:/@-]{1,100}$")

DEFAULT_SETTINGS: dict[str, Any] = {
    "enabled": True,
    "max_parallel": 3,
    "max_per_task": 6,
    "max_items_per_call": 5,
    "default_profile": "peneliti",
    "max_tokens_per_subagent": 0,  # 0 = tanpa batas (default untuk pengujian; diatur pengguna di GUI)
    "max_tokens_per_task": 0,  # total semua subagent dalam satu tugas induk; 0 = tanpa batas
    "skill_char_budget": 0,  # total karakter skill yang dimuat ke prompt satu subagent; 0 = tanpa batas (19.11)
}
SETTING_LIMITS = {
    "max_parallel": (1, 5),
    "max_per_task": (1, 20),
    "max_items_per_call": (1, 10),
    "max_tokens_per_subagent": (0, 50_000_000),
    "max_tokens_per_task": (0, 50_000_000),
    "skill_char_budget": (0, 5_000_000),
}

# Identitas visual profil (14b.B3e, L1.1): daftar 50 ikon + 5 tint ada di satu berkas JSON bersama UI. Di app terpasang berkas itu disalin
# ke folder agent oleh ``extraResources`` (electron-builder.yml); di repo dibaca langsung dari ``apps/ui``.
_ICON_FILES = (Path(__file__).resolve().parents[1] / "subagent-icons.json", Path(__file__).resolve().parents[3] / "apps" / "ui" / "src" / "lib" / "subagent-icons.json")
_ICON_DATA = json.loads(next(f for f in _ICON_FILES if f.exists()).read_text(encoding="utf-8"))
DEFAULT_ICON, DEFAULT_TINT = _ICON_DATA["default_icon"], _ICON_DATA["default_tint"]
# Nilai lama (sebelum L1.1) tetap sah agar profil yang sudah ada bisa diduplikasi/disimpan ulang.
_LEGACY_ICONS = ("bot", "pen-line", "eye", "list-checks", "globe", "sparkles")
PROFILE_ICONS = (*_ICON_DATA["icons"], *(i for i in _LEGACY_ICONS if i not in _ICON_DATA["icons"]))
PROFILE_TINTS = tuple(_ICON_DATA["tints"])

# Pemetaan peran → (ikon, tint) untuk 30 profil bawaan pemilik; hanya diterapkan bila profil masih bot/neutral (pilihan pemilik tidak ditimpa).
ROLE_IDENTITY: dict[str, tuple[str, str]] = {
    "peneliti": ("search", "blue"), "analis-kode": ("code", "violet"), "perencana": ("checklist", "blue"),
    "penulis-dokumen": ("writing", "amber"), "analis-data": ("chart-bar", "green"), "asisten-google": ("cloud", "blue"),
    "asisten-produktivitas": ("bolt", "amber"), "peringkas": ("file-text", "green"), "pemeriksa-fakta": ("shield-check", "green"),
    "perancang-tes": ("flask", "violet"), "analis-log": ("terminal-2", "amber"), "editor-bahasa": ("language", "blue"),
    "pencari-berkas": ("folder", "neutral"), "asisten-jadwal": ("calendar", "blue"), "kurator-memori": ("brain", "violet"),
    "peninjau-diff": ("git-branch", "violet"), "pemindai-rahasia": ("key", "amber"), "penulis-adr": ("bookmark", "violet"),
    "pemeriksa-dependensi": ("package", "amber"), "penjelas-kode": ("bulb", "blue"), "perangkum-rapat": ("message", "green"),
    "pembanding-dokumen": ("book", "neutral"), "pengekstrak-tabel": ("database", "green"), "penulis-email": ("mail", "blue"),
    "peneliti-pustaka": ("microscope", "blue"), "peneliti-api": ("world", "violet"), "pembanding-produk": ("shopping-cart", "amber"),
    "peneliti-lokal": ("folder", "blue"), "penyiap-rapat": ("clock", "blue"), "triase-inbox": ("bell", "amber"), "review-mingguan": ("star", "green"),
}

SUMMARIZER_INSTRUCTION = (
    "Kamu subagent peringkas. Ringkas atau tulis ulang teks yang diberikan di instruksi sesuai permintaan, secara padat dan setia pada "
    "isinya. Jangan menambah fakta baru."
)

BUILTIN_PROFILES: list[dict[str, Any]] = [
    {
        "id": "peneliti",
        "icon": "search",
        "tint": "blue",
        "name": "Web researcher",
        "description": "Searches the web and does simple calculations, then reports short findings with sources.",
        "instruction": (
            "You are a web researcher subagent. Do ONE sub-task: search the web, calculate when needed, then report findings as short points "
            "with their sources (URLs). Do not invent anything; if you find nothing, say what was not found. Answer in the language of the instructions."
        ),
        "model": None,
        "tools": ["web_search", "calculate"],
        "skills": [],
        "max_seconds": 120,
        "max_steps": 6,
        "max_result_chars": 2000,
    },
    {
        "id": "peneliti-lokal",
        "icon": "folder",
        "tint": "blue",
        "name": "Local researcher",
        "description": "Reads the files you allowed and searches memory, then reports short findings with file names.",
        "instruction": (
            "You are a local researcher subagent. Do ONE sub-task: look through the allowed files and memory, then report findings as short points "
            "with their sources (file names). Do not invent anything; if you find nothing, say what was not found. Answer in the language of the instructions."
        ),
        "model": None,
        "tools": ["read_file", "list_dir", "memory_search"],
        "skills": [],
        "max_seconds": 120,
        "max_steps": 6,
        "max_result_chars": 2000,
    },
    {
        "id": "peringkas",
        "icon": "file-text",
        "tint": "green",
        "name": "Summarizer",
        "description": "Summarizes or rewrites the text given in the instructions, without tools.",
        "instruction": SUMMARIZER_INSTRUCTION,
        "model": None,
        "tools": [],
        "skills": [],
        "max_seconds": 60,
        "max_steps": 2,
        "max_result_chars": 1500,
    },
]

# Nilai bawaan lama profil ``peneliti`` (sebelum dipecah, 2026-11-19). Hanya baris yang masih sama persis yang dimigrasi (lihat ``_split_researcher``).
_LEGACY_RESEARCHER: dict[str, Any] = {
    "name": "Researcher",
    "description": "Searches and reads sources, does simple calculations, then reports short findings.",
    "instruction": (
        "Kamu subagent peneliti. Kerjakan SATU sub-tugas yang diberikan: cari informasi (web, file yang diizinkan, memori), "
        "hitung bila perlu, lalu laporkan temuan dalam poin ringkas beserta sumbernya (URL atau nama file). "
        "Jangan mengarang; bila tidak ketemu, katakan apa yang tidak ditemukan. Jawab dalam bahasa instruksi."
    ),
    "model": None,
    "tools": ["web_search", "calculate", "read_file", "list_dir", "memory_search"],
    "skills": [],
    "max_seconds": 120,
    "max_steps": 6,
    "max_result_chars": 2000,
    "icon": "search",
    "tint": "blue",
}
_SPLIT_KEY = "researcher_split_done"


class SubagentConfigError(ValueError):
    """Konfigurasi subagent tidak valid (pesan aman ditampilkan ke pengguna)."""


class ProfileInUseError(SubagentConfigError):
    """Profil tidak boleh dimatikan karena sedang menjadi profil default (API: 409)."""


# --- pengaturan ----------------------------------------------------------------------------------------------------


def _check_setting(key: str, value: Any) -> Any:
    if key == "enabled":
        if not isinstance(value, bool):
            raise SubagentConfigError("'enabled' must be true or false.")
        return value
    if key in SETTING_LIMITS:
        low, high = SETTING_LIMITS[key]
        if isinstance(value, bool) or not isinstance(value, int) or not low <= value <= high:
            raise SubagentConfigError(f"'{key}' must be an integer from {low} to {high}.")
        return value
    if key == "default_profile":
        profile = get_profile(value) if isinstance(value, str) else None
        if profile is None:
            raise SubagentConfigError("'default_profile' must be the id of an existing profile.")
        if not profile["enabled"]:
            raise SubagentConfigError("'default_profile' must be a profile that is turned on.")
        return value
    raise SubagentConfigError(f"Unknown setting: {key}")


def get_settings() -> dict[str, Any]:
    stored = {row["key"]: row["value"] for row in db.rows("SELECT key, value FROM subagent_settings")}
    settings = dict(DEFAULT_SETTINGS)
    for key in DEFAULT_SETTINGS:
        if key in stored:
            value = stored[key]
            settings[key] = json.loads(value) if isinstance(value, str) else value
    return settings


def update_settings(changes: dict[str, Any]) -> dict[str, Any]:
    clean = {key: _check_setting(key, value) for key, value in changes.items()}
    with db.transaction():
        for key, value in clean.items():
            db.execute(
                "INSERT INTO subagent_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
                (key, json.dumps(value), db.now_iso()),
            )
    return get_settings()


# --- profil --------------------------------------------------------------------------------------------------------


def _decode(row: Optional[dict[str, Any]]) -> Optional[dict[str, Any]]:
    if row is None:
        return None
    row = dict(row)
    for key in ("tools", "skills"):
        if isinstance(row.get(key), str):
            row[key] = json.loads(row[key])
    row["builtin"] = bool(row.get("builtin"))
    row["enabled"] = bool(row.get("enabled", 1))
    return row


def _validated(fields: dict[str, Any], valid_tools: Optional[set[str]] = None) -> dict[str, Any]:
    out: dict[str, Any] = {}
    if "name" in fields:
        name = str(fields["name"] or "").strip()
        if not 1 <= len(name) <= 80:
            raise SubagentConfigError("The name must be 1-80 characters.")
        out["name"] = name
    if "description" in fields:
        text = str(fields["description"] or "").strip()
        if len(text) > 300:
            raise SubagentConfigError("The description can be at most 300 characters.")
        out["description"] = text
    if "instruction" in fields:
        text = str(fields["instruction"] or "").strip()
        if not 1 <= len(text) <= 4000:
            raise SubagentConfigError("The instructions must be 1-4000 characters.")
        out["instruction"] = text
    if "model" in fields:
        model = fields["model"]
        if model in (None, ""):
            out["model"] = None
        elif isinstance(model, str) and _MODEL.match(model):
            out["model"] = model
        else:
            raise SubagentConfigError("The model name is not valid.")
    for key in ("tools", "skills"):
        if key in fields:
            value = fields[key]
            if not isinstance(value, list) or any(not isinstance(item, str) or not item for item in value) or len(value) > 100:
                raise SubagentConfigError(f"'{key}' must be a list of names (at most 100).")
            value = list(dict.fromkeys(value))
            if key == "tools" and valid_tools is not None:
                unknown = [item for item in value if item not in valid_tools]
                if unknown:
                    raise SubagentConfigError(f"These tools cannot be used by a subagent: {', '.join(unknown)}")
            out[key] = value
    for key, low, high in (("max_seconds", 10, 900), ("max_steps", 1, 20), ("max_result_chars", 200, 8000)):
        if key in fields:
            value = fields[key]
            if isinstance(value, bool) or not isinstance(value, int) or not low <= value <= high:
                raise SubagentConfigError(f"{key} must be an integer from {low} to {high}.")
            out[key] = value
    if "icon" in fields:
        if fields["icon"] not in PROFILE_ICONS:
            raise SubagentConfigError("The icon must be one of: " + ", ".join(PROFILE_ICONS) + ".")
        out["icon"] = fields["icon"]
    if "tint" in fields:
        if fields["tint"] not in PROFILE_TINTS:
            raise SubagentConfigError("The tint must be one of: " + ", ".join(PROFILE_TINTS) + ".")
        out["tint"] = fields["tint"]
    if "enabled" in fields:
        if not isinstance(fields["enabled"], bool):
            raise SubagentConfigError("'enabled' must be true or false.")
        out["enabled"] = int(fields["enabled"])
    return out


def create_profile(profile_id: str, fields: dict[str, Any], valid_tools: Optional[set[str]] = None, builtin: bool = False) -> dict[str, Any]:
    if not _ID.match(profile_id or ""):
        raise SubagentConfigError("The profile id must use lowercase letters, digits, or hyphens, at most 32 characters.")
    if get_profile(profile_id) is not None:
        raise SubagentConfigError("A profile with that id already exists.")
    for required in ("name", "instruction"):
        if required not in fields:
            raise SubagentConfigError(f"'{required}' is required.")
    values = _validated(fields, valid_tools)
    if values.get("enabled") == 0 and get_settings()["default_profile"] == profile_id:
        raise ProfileInUseError("The default profile cannot be turned off. Choose another default first.")
    db.insert(
        "subagent_profiles",
        {
            "id": profile_id,
            "builtin": int(builtin),
            **{k: v for k, v in values.items() if k not in ("tools", "skills")},
            "tools": json.dumps(values.get("tools", [])),
            "skills": json.dumps(values.get("skills", [])),
        },
    )
    return get_profile(profile_id)  # type: ignore[return-value]


def get_profile(profile_id: str) -> Optional[dict[str, Any]]:
    return _decode(db.row("SELECT * FROM subagent_profiles WHERE id = ?", (profile_id,)))


def list_profiles() -> list[dict[str, Any]]:
    return [_decode(row) for row in db.rows("SELECT * FROM subagent_profiles ORDER BY builtin DESC, name, id")]  # type: ignore[misc]


def list_enabled_profiles() -> list[dict[str, Any]]:
    return [profile for profile in list_profiles() if profile["enabled"]]


def update_profile(profile_id: str, changes: dict[str, Any], valid_tools: Optional[set[str]] = None) -> Optional[dict[str, Any]]:
    if get_profile(profile_id) is None:
        return None
    unknown = set(changes) - set(UPDATABLE_FIELDS)
    if unknown:
        raise SubagentConfigError(f"Unknown fields: {', '.join(sorted(unknown))}")
    values = _validated(changes, valid_tools)
    if values.get("enabled") == 0 and get_settings()["default_profile"] == profile_id:
        raise ProfileInUseError("The default profile cannot be turned off. Choose another default first.")
    for key in ("tools", "skills"):
        if key in values:
            values[key] = json.dumps(values[key])
    if values:
        assignments = ", ".join(f"{column} = ?" for column in values)
        db.execute(f"UPDATE subagent_profiles SET {assignments}, updated_at = ? WHERE id = ?", (*values.values(), db.now_iso(), profile_id))
    return get_profile(profile_id)


def delete_profile(profile_id: str) -> bool:
    # Bila profil default terhapus, pengaturan tetap menunjuk id itu; ``subagents.resolve_profile`` jatuh ke profil pertama yang ada.
    return db.execute("DELETE FROM subagent_profiles WHERE id = ?", (profile_id,)).rowcount > 0


def duplicate_profile(profile_id: str, new_id: str, new_name: Optional[str] = None) -> dict[str, Any]:
    source = get_profile(profile_id)
    if source is None:
        raise SubagentConfigError("The source profile does not exist.")
    fields = {k: source[k] for k in PROFILE_FIELDS}
    fields["name"] = (new_name or f"{source['name']} (copy)")[:80]
    return create_profile(new_id, fields)


def _apply_role_identity() -> None:
    for pid, (icon, tint) in ROLE_IDENTITY.items():
        db.execute("UPDATE subagent_profiles SET icon = ?, tint = ? WHERE id = ? AND icon = ? AND tint = ?", (icon, tint, pid, DEFAULT_ICON, DEFAULT_TINT))


def _split_researcher() -> None:
    """Sekali: ``peneliti`` yang belum disunting jadi Web researcher dan ``peneliti-lokal`` ditambahkan. Tanpa kolom baru: "belum disunting" =
    semua kolom profil sama dengan nilai bawaan lama; penandanya baris ``researcher_split_done`` di ``subagent_settings``."""
    if db.row("SELECT value FROM subagent_settings WHERE key = ?", (_SPLIT_KEY,)) is not None:
        return
    current = get_profile("peneliti")
    pristine = current is not None and all(current[k] == v for k, v in _LEGACY_RESEARCHER.items())
    with db.transaction():
        new = {k: v for k, v in BUILTIN_PROFILES[0].items() if k != "id"}
        if pristine:
            update_profile("peneliti", new)
        local = next(p for p in BUILTIN_PROFILES if p["id"] == "peneliti-lokal")
        if get_profile("peneliti-lokal") is None:
            create_profile("peneliti-lokal", {k: v for k, v in local.items() if k != "id"}, builtin=True)
        db.execute("INSERT INTO subagent_settings (key, value) VALUES (?, 'true') ON CONFLICT (key) DO NOTHING", (_SPLIT_KEY,))


def ensure_defaults() -> None:
    """Buat profil bawaan SEKALI (penanda ``defaults_seeded``). Profil yang kemudian dihapus tidak dibuat ulang otomatis."""
    _apply_role_identity()
    seeded = db.row("SELECT value FROM subagent_settings WHERE key = 'defaults_seeded'")
    if seeded is not None:
        _split_researcher()
        return
    with db.transaction():
        for profile in BUILTIN_PROFILES:
            if get_profile(profile["id"]) is None:
                create_profile(profile["id"], {k: v for k, v in profile.items() if k != "id"}, builtin=True)
        db.execute("INSERT INTO subagent_settings (key, value) VALUES ('defaults_seeded', 'true')")
        db.execute("INSERT INTO subagent_settings (key, value) VALUES (?, 'true') ON CONFLICT (key) DO NOTHING", (_SPLIT_KEY,))


def reset_defaults() -> list[dict[str, Any]]:
    """Kembalikan profil bawaan ke nilai aslinya (membuat ulang yang terhapus). Profil buatan pengguna tidak disentuh."""
    restored = []
    with db.transaction():
        for profile in BUILTIN_PROFILES:
            fields = {k: v for k, v in profile.items() if k != "id"}
            if get_profile(profile["id"]) is None:
                restored.append(create_profile(profile["id"], fields, builtin=True))
            else:
                restored.append(update_profile(profile["id"], fields))  # type: ignore[arg-type]
        db.execute("INSERT INTO subagent_settings (key, value) VALUES ('defaults_seeded', 'true') ON CONFLICT (key) DO NOTHING")
        db.execute("INSERT INTO subagent_settings (key, value) VALUES (?, 'true') ON CONFLICT (key) DO NOTHING", (_SPLIT_KEY,))
    return restored


# --- riwayat -------------------------------------------------------------------------------------------------------


def create_run(
    parent_task_id: Optional[str],
    conversation_id: Optional[str],
    profile: dict[str, Any],
    instruction: str,
    model: Optional[str],
    tools: list[str],
    waiting_for_run_id: Optional[str] = None,
    message_id: Optional[str] = None,
) -> dict[str, Any]:
    """Buat baris run. Dengan ``waiting_for_run_id`` run berstatus ``waiting`` sampai run yang ditunggu selesai (11.1l)."""
    values: dict[str, Any] = {
        "parent_task_id": parent_task_id, "conversation_id": conversation_id, "profile_id": profile["id"], "profile_name": profile["name"],
        "instruction": instruction[:8000], "model": model, "tools": json.dumps(tools), "message_id": message_id,
    }
    if waiting_for_run_id:
        values.update(status="waiting", waiting_for_run_id=waiting_for_run_id)
    return db.insert("subagent_runs", values)


def claim_waiting_run(run_id: str) -> bool:
    """``waiting`` -> ``running`` secara atomik. False bila run sudah tidak menunggu (mis. dihentikan pengguna)."""
    return db.execute("UPDATE subagent_runs SET status = 'running' WHERE id = ? AND status = 'waiting'", (run_id,)).rowcount == 1


def finish_waiting_run(run_id: str, status: str, error: Optional[str] = None) -> bool:
    """Akhiri run yang masih ``waiting`` (Stop, induk batal, atau ``dependency_failed``). False bila statusnya sudah berubah."""
    return db.execute(
        "UPDATE subagent_runs SET status = ?, error = ?, finished_at = ? WHERE id = ? AND status = 'waiting'", (status, error, db.now_iso(), run_id)
    ).rowcount == 1


def finish_run(run_id: str, status: str, result_text: Optional[str] = None, error: Optional[str] = None, tokens: Optional[int] = None) -> None:
    db.execute(
        "UPDATE subagent_runs SET status = ?, result_text = ?, error = ?, tokens = ?, finished_at = ? WHERE id = ?",
        (status, (result_text or "")[:8000] or None, error, tokens, db.now_iso(), run_id),
    )


MAX_EVENTS_PER_RUN = 400


def add_event(run_id: str, payload: dict[str, Any]) -> None:
    """Catat satu langkah run subagen (14b.B4b); dibatasi per run supaya run panjang tidak menggelembungkan DB."""
    if int(db.scalar("SELECT count(*) FROM subagent_run_events WHERE run_id = ?", (run_id,)) or 0) >= MAX_EVENTS_PER_RUN:
        return
    db.execute("INSERT INTO subagent_run_events (run_id, payload) VALUES (?, ?)", (run_id, json.dumps(payload, ensure_ascii=False, default=str)))


def list_events(run_id: str, after: int = 0, limit: int = 200) -> list[dict[str, Any]]:
    rows = db.rows("SELECT id, payload, created_at FROM subagent_run_events WHERE run_id = ? AND id > ? ORDER BY id LIMIT ?", (run_id, after, limit))
    return [{"seq": row["id"], "created_at": row["created_at"], **json.loads(row["payload"])} for row in rows]


def get_run(run_id: str) -> Optional[dict[str, Any]]:
    return db.row("SELECT * FROM subagent_runs WHERE id = ?", (run_id,))


def task_tokens(parent_task_id: Optional[str]) -> int:
    """Total token yang sudah dipakai semua subagent pada satu tugas induk."""
    if not parent_task_id:
        return 0
    return int(db.scalar("SELECT coalesce(sum(tokens), 0) FROM subagent_runs WHERE parent_task_id = ?", (parent_task_id,)) or 0)


def list_runs(parent_task_id: Optional[str] = None, limit: int = 100) -> list[dict[str, Any]]:
    select = "SELECT r.*, w.profile_name AS waiting_for_profile FROM subagent_runs r LEFT JOIN subagent_runs w ON w.id = r.waiting_for_run_id"
    if parent_task_id:
        rows = db.rows(f"{select} WHERE r.parent_task_id = ? ORDER BY r.created_at, r.id LIMIT ?", (parent_task_id, limit))
    else:
        rows = db.rows(f"{select} ORDER BY r.created_at DESC, r.id DESC LIMIT ?", (limit,))
    for row in rows:
        if isinstance(row.get("tools"), str):
            row["tools"] = json.loads(row["tools"])
    return rows


def count_runs(parent_task_id: Optional[str]) -> int:
    if not parent_task_id:
        return 0
    return int(db.scalar("SELECT count(*) FROM subagent_runs WHERE parent_task_id = ?", (parent_task_id,)) or 0)


def mark_interrupted_runs() -> int:
    return db.execute("UPDATE subagent_runs SET status = 'cancelled', error = 'backend_restarted', finished_at = ? WHERE status IN ('running', 'waiting')", (db.now_iso(),)).rowcount
