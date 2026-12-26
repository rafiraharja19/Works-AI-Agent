"""Draf Tim Bot dari deskripsi pemilik (Fase 35.6d, TB-9/TB-10, ADR §18.10).

Keluaran model (dan draf yang dikirim balik klien saat Simpan) tidak dipercaya. Satu validator, ``sanitize``, dipakai dua
kali: saat draf, item bermasalah dibuang dan dilaporkan; saat Simpan, satu saja item bermasalah menolak seluruh draf.
``generate_draft`` tidak menulis DB dan tidak menjalankan tool. Isi deskripsi/draf tidak pernah dicatat ke log.
"""

from __future__ import annotations

import hashlib
import json
import logging
import os
import re
import unicodedata
from typing import Any, Optional

from pydantic import BaseModel, ConfigDict, Field, ValidationError

import bot_policy
import permissions
import secret_patterns
import tools_local
from store import audit, bot_teams, bots, db

logger = logging.getLogger(__name__)

MAX_DESCRIPTION_CHARS = 2000
MAX_BOTS = 8
MAX_LIST = 40
MAX_SOUL_CHARS = 8000
MAX_OUTPUT_TOKENS = 8000  # model berpikir memakai anggaran keluaran untuk bernalar
MAX_OUTPUT_CHARS = 100_000
TIMEOUT_SECONDS = 90.0
ENGINES = ("works",)  # satu-satunya mesin bot yang dijalankan saat ini
_COLOR = r"^#[0-9a-fA-F]{6}$"
_PRESET = r"^bot-avatar-[0-9]{2}-[a-z]{1,16}$"


class DraftBot(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=80)
    role_tag: str = Field(default="", max_length=40)
    description: str = Field(default="", max_length=500)
    soul: str = Field(default="", max_length=MAX_SOUL_CHARS)
    color_from: str = Field(default="#636366", pattern=_COLOR)
    color_to: str = Field(default="#aeaeb2", pattern=_COLOR)
    avatar_ref: Optional[str] = Field(default=None, pattern=_PRESET)
    engine: str = Field(default="works", max_length=40)
    style: str = Field(default="balanced", max_length=20)
    work_mode: str = Field(default="manual", max_length=20)
    tools: list[str] = Field(default_factory=list, max_length=MAX_LIST)
    skills: list[str] = Field(default_factory=list, max_length=MAX_LIST)
    mcp: list[str] = Field(default_factory=list, max_length=MAX_LIST)
    folders: list[str] = Field(default_factory=list, max_length=8)


class DraftTeam(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=80)
    description: str = Field(default="", max_length=500)
    color_from: str = Field(default="#636366", pattern=_COLOR)
    color_to: str = Field(default="#aeaeb2", pattern=_COLOR)


class Draft(BaseModel):
    model_config = ConfigDict(extra="forbid")

    team: DraftTeam
    bots: list[DraftBot] = Field(min_length=1, max_length=MAX_BOTS)


class DraftError(Exception):
    """Galat ramah: ``code`` stabil untuk UI, ``message`` bahasa Inggris tanpa isi draf."""

    def __init__(self, code: str, message: str, status_code: int = 400) -> None:
        super().__init__(code)
        self.code = code
        self.message = message
        self.status_code = status_code


def has_secret(text: str) -> bool:
    return bool(text) and bool(secret_patterns.find_secrets(text))


# 35.9 B3: karakter tak terlihat (bidi, zero-width, tag Unicode) membuat yang dilihat pemilik berbeda dari yang disimpan.
# Aksara Arab/Persia dan emoji gabungan memakai ZWNJ, ZWJ, dan penanda arah, jadi itu boleh di isi panjang saja.
_LONG_TEXT_ALLOWED = "\n\r\t\u200c\u200d\u200e\u200f\u061c"


def _is_hidden(char: str, long: bool) -> bool:
    return unicodedata.category(char) in ("Cc", "Cf", "Co", "Cs") and not (long and char in _LONG_TEXT_ALLOWED)


def has_hidden(text: str, long: bool = False) -> bool:
    """``long`` = isi panjang (soul, deskripsi, alasan); nama dan label memakai aturan ketat."""
    return any(_is_hidden(char, long) for char in text)


def installed_capabilities() -> dict[str, frozenset[str]]:
    return {
        "tools": bot_policy.global_enabled_tools(),
        "skills": bot_policy.global_enabled_skills(),
        "mcp": bot_policy.global_enabled_mcp(),
    }


def check_folder(raw: str) -> Optional[str]:
    """Jalur nyata folder yang boleh diusulkan, atau None. Symlink/junction diresolusi dulu baru diperiksa."""
    if not raw or "\x00" in raw or len(raw) > 512:
        return None
    unified = raw.replace("\\", "/")
    # UNC/device ditolak SEBELUM menyentuh disk: jalur dari model tidak boleh memicu akses jaringan (SMB).
    if unified.startswith("//") or ".." in unified.split("/") or not os.path.isabs(raw):
        return None
    real = os.path.realpath(raw)
    canonical = audit.normalize(real)
    if canonical.startswith(("\\\\", "//")):
        return None
    if permissions.forbidden_reason(canonical) is not None or permissions.is_protected(canonical):
        return None
    return real if os.path.isdir(real) else None


def _short(value: str) -> str:
    return value if len(value) <= 80 else value[:79] + "…"


def sanitize(draft: Draft) -> tuple[dict[str, Any], list[dict[str, Any]], list[dict[str, Any]]]:
    """``(draf_bersih, dibuang, catatan)``. ``dibuang`` menolak Simpan; ``catatan`` hanya informasi."""
    available = installed_capabilities()
    allowed_roots = [audit.normalize(str(row["path"])) for row in audit.list_folders()]
    dropped: list[dict[str, Any]] = []
    notes: list[dict[str, Any]] = []
    clean = draft.model_dump()

    for index, bot in enumerate(clean["bots"]):

        def warn(bucket: list, code: str, message: str) -> None:
            bucket.append({"bot": index, "code": code, "message": message})

        for key, label in (("tools", "Tool"), ("skills", "Skill"), ("mcp", "MCP entry")):
            kept: list[str] = []
            needs_folder: list[str] = []
            for item in bot[key]:
                if item in available[key]:
                    if item not in kept:
                        kept.append(item)
                elif key == "tools" and item in tools_local.LOCAL_TOOL_NAMES and not tools_local.local_tools_available():
                    needs_folder.append(f'"{item}"')
                else:
                    warn(dropped, "not_installed", f'{label} "{_short(item)}" is not installed, so it was left out.')
            bot[key] = kept
            if needs_folder:
                warn(
                    dropped,
                    "needs_folder",
                    f"These tools need an allowed folder, so they were left out: {', '.join(needs_folder)}. To use them, choose "
                    "a folder in Settings > Access, then add them to the team and this bot in Settings > Teams & bots.",
                )

        folders: list[str] = []
        for raw in bot["folders"]:
            real = check_folder(raw)
            if real is None:
                warn(dropped, "folder_rejected", f'Folder "{_short(raw)}" is missing or protected, so it was left out.')
                continue
            if real in folders:
                continue
            folders.append(real)
            if not any(permissions._is_within(audit.normalize(real), root) for root in allowed_roots):
                warn(notes, "folder_not_allowed_yet", f'"{_short(real)}" is not one of your allowed folders. Add it in Settings before this bot can use it.')
        bot["folders"] = folders

        mode = bot["work_mode"].strip().lower().replace(" ", "_").replace("-", "_")
        if mode == "full_access":
            warn(dropped, "mode_lowered", "The draft asked for more access than a draft can set, so this bot starts in Auto.")
            mode = "auto"
        elif mode not in bot_policy.WORK_MODE_ORDER:
            warn(dropped, "mode_unknown", "The permission mode was not recognized, so this bot starts in Manual.")
            mode = "manual"
        bot["work_mode"] = mode

        if bot["style"] not in bot_teams.VALID_STYLES:
            warn(dropped, "style_unknown", "The answer style was not recognized, so Balanced is used.")
            bot["style"] = "balanced"
        if bot["engine"] not in ENGINES:
            warn(dropped, "engine_unavailable", f'Engine "{_short(bot["engine"])}" is not available, so Works is used.')
            bot["engine"] = "works"
        for key in ("name", "role_tag", "description", "soul"):
            long = key in ("description", "soul")
            if has_hidden(bot[key], long):
                bot[key] = "".join(char for char in bot[key] if not _is_hidden(char, long))
                warn(dropped, "hidden_characters", f"Hidden or control characters were removed from the bot's {key.replace('_', ' ')}.")
        bot["name"] = bot["name"].strip() or "Bot"
        bot["role_tag"] = bot["role_tag"].strip()

    for key in ("name", "description"):
        value, long = clean["team"][key], key == "description"
        if has_hidden(value, long):
            clean["team"][key] = "".join(char for char in value if not _is_hidden(char, long))
            dropped.append({"bot": -1, "code": "hidden_characters", "message": f"Hidden or control characters were removed from the team {key}."})
    clean["team"]["name"] = clean["team"]["name"].strip() or "Team"
    return clean, dropped, notes


def parse_draft(data: Any) -> Draft:
    try:
        return Draft.model_validate(data)
    except ValidationError as exc:
        where = ", ".join(sorted({".".join(str(part) for part in err["loc"][:3]) for err in exc.errors()})[:5])
        raise DraftError("draft_invalid", f"The draft is not valid ({where}).") from None


def _prompt(available: dict[str, frozenset[str]]) -> str:
    folders = [str(row["path"]) for row in audit.list_folders()][:30]
    return (
        "You design a team of assistant bots from the owner's goal. Reply with one JSON object only, no prose, no code fence.\n"
        'Shape: {"team":{"name":str,"description":str},"bots":[{"name":str,"role_tag":str,"description":str,"soul":str,'
        '"style":"short|balanced|detailed","work_mode":"plan|manual|auto","engine":"works","tools":[str],"skills":[str],'
        '"mcp":[str],"folders":[str]}]}\n'
        f"Use 1 to {MAX_BOTS} bots. Do not include a Boss or orchestrator; one is added automatically. No other fields.\n"
        "Limits: team name 80 characters, descriptions 500, soul 2000. role_tag is one lowercase English word such as writer, "
        "editor, researcher, reviewer, coder, designer, planner, analyst, marketer, assistant.\n"
        "soul is the bot's standing instructions. Give each bot the least access it needs. Use only names from these lists; "
        "folders must be absolute paths that the owner mentioned or that are listed.\n"
        f"tools: {json.dumps(sorted(available['tools']))}\n"
        f"skills: {json.dumps(sorted(available['skills'])[:100])}\n"
        f"mcp: {json.dumps(sorted(available['mcp'])[:100])}\n"
        f"folders: {json.dumps(folders)}"
    )


def _call_model(system: str, description: str) -> str:
    import learning
    from gemini_client import generate_once
    from providers.messages import message, text_part

    model = learning.light_models()[0]
    result = generate_once(
        model=model,
        messages=[message("user", [text_part(description)])],
        system_instruction=system,
        temperature=0.4,
        max_output_tokens=MAX_OUTPUT_TOKENS,
    )
    return result.text or ""


def check_request(description: str) -> str:
    """Validasi murah sebelum ada panggilan model: ukuran, rahasia, anggaran bulanan."""
    import budget_guard

    text = (description or "").strip()
    if not text:
        raise DraftError("description_required", "Describe what this team should do.")
    if len(text) > MAX_DESCRIPTION_CHARS:
        raise DraftError("description_too_long", f"Keep the description under {MAX_DESCRIPTION_CHARS} characters.")
    if has_secret(text):
        raise DraftError("secret_in_description", "Remove keys or passwords from the description.")
    if budget_guard.exceeded():
        raise DraftError("budget_exceeded", "The monthly budget is used up, so no draft was made.", 409)
    return text


def generate_draft(description: str) -> dict[str, Any]:
    """Panggil model sekali dan kembalikan draf tervalidasi. Tidak menulis DB."""
    text = check_request(description)
    try:
        raw = _call_model(_prompt(installed_capabilities()), text)
    except Exception as exc:  # noqa: BLE001 - pesan penyedia bisa memuat isi permintaan: hanya nama kelas yang dicatat
        logger.warning("team draft model call failed: %s", type(exc).__name__)
        raise DraftError("draft_model_unavailable", "The model is not available right now. Try again.", 503) from None

    body = re.sub(r"^```[a-zA-Z]*\s*|\s*```$", "", raw.strip())
    try:
        if len(body) > MAX_OUTPUT_CHARS:
            raise ValueError("too_long")
        data = json.loads(body)
        draft = parse_draft(data)
    except (ValueError, RecursionError, DraftError):
        raise DraftError("draft_unreadable", "The model returned a draft that could not be read. Try again.", 502) from None

    clean, dropped, notes = sanitize(draft)
    return {"draft": clean, "warnings": dropped + notes}


def _slug(name: str, taken: set[str]) -> str:
    base = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")[:28].strip("-")
    if not base:  # nama tanpa huruf Latin: tetap deterministik supaya Simpan ganda ditolak
        base = "x" + hashlib.sha1(name.encode("utf-8")).hexdigest()[:8]
    slug, number = base, 2
    while slug in taken:
        slug, number = f"{base}-{number}", number + 1
    taken.add(slug)
    return slug


def save_draft(data: Any) -> tuple[str, int]:
    """Validasi ulang draf dari klien lalu buat Team + semua bot dalam SATU transaksi. ``(team_id, jumlah_bot)``."""
    clean, dropped, _notes = sanitize(parse_draft(data))
    if dropped:
        raise DraftError("draft_rejected", " ".join(item["message"] for item in dropped[:3]))
    team, members = clean["team"], clean["bots"]
    texts = [team["name"], team["description"], *(bot[key] for bot in members for key in ("name", "role_tag", "description", "soul"))]
    if any(has_secret(text) for text in texts):
        raise DraftError("secret_in_draft", "Remove keys or passwords before saving.")

    with db.transaction():
        # Slug Team unik: klik Simpan kedua gagal ``team_slug_exists`` dan tidak membuat duplikat.
        team_id, _ids = create_team_from_clean(clean, set())
    return team_id, len(members)


def create_team_from_clean(clean: dict[str, Any], taken_team_slugs: set[str]) -> tuple[str, list[str]]:
    """Tulis Team + bot dari isi yang SUDAH lolos ``sanitize``. Pemanggil memegang transaksinya."""
    team, members = clean["team"], clean["bots"]

    def union(key: str) -> list[str]:
        return sorted({item for bot in members for item in bot[key]})

    ceiling = max((bot["work_mode"] for bot in members), key=bot_policy.WORK_MODE_ORDER.__getitem__)
    order = max((row["sidebar_order"] for row in bot_teams.list_teams()), default=0) + 1
    created = bot_teams.create_team(
        _slug(team["name"], taken_team_slugs),
        team["name"],
        description=team["description"],
        color_from=team["color_from"],
        color_to=team["color_to"],
        sidebar_order=order,
        default_work_mode=ceiling,
        allowed_tools=union("tools"),
        allowed_skills=union("skills"),
        allowed_mcp=union("mcp"),
        allowed_folders=union("folders"),
    )
    taken = {"boss"}
    return created["id"], [create_bot_from_clean(created["id"], bot, taken) for bot in members]


def create_bot_from_clean(team_id: str, bot: dict[str, Any], taken_slugs: set[str]) -> str:
    return bots.create_bot(
        team_id,
        _slug(bot["name"], taken_slugs),
        bot["name"],
        role_tag=bot["role_tag"] or "umum",
        description=bot["description"],
        color_from=bot["color_from"],
        color_to=bot["color_to"],
        avatar_kind="preset" if bot["avatar_ref"] else "initials",
        avatar_ref=bot["avatar_ref"],
        style_override=bot["style"],
        work_mode_override=bot["work_mode"],
        allowed_tools_override=bot["tools"],
        allowed_skills_override=bot["skills"],
        allowed_mcp_override=bot["mcp"],
        allowed_folders_override=bot["folders"],
        soul=bot["soul"],
        doc_source="owner",
    )["id"]
