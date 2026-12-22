"""Katalog templat Tim dan Bot bawaan (Fase 35.8b): disalin sekali, jadwal selalu mati.

Klien hanya mengirim ID templat; isinya selalu dibaca dari katalog server lalu divalidasi ulang dengan ``sanitize``
(jalur yang sama dengan draf AI). Hasil salinan tidak menyimpan rujukan ke templat.
"""

from __future__ import annotations

from typing import Any, Optional

from pydantic import BaseModel, ConfigDict, Field, ValidationError

import bot_team_drafter as drafter
import schedule
from store import bot_teams, bots, db, jobs

from . import catalog


class TemplateSchedule(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=120)
    instruction: str = Field(min_length=1, max_length=2000)
    kind: str
    spec: dict[str, Any]


class TemplateBot(drafter.DraftBot):
    schedule: Optional[TemplateSchedule] = None
    offers: list[str] = Field(default_factory=list, max_length=8)


def bot_id(entry: dict[str, Any]) -> str:
    return drafter._slug(str(entry.get("name", "")), set())


def _soul(bot: TemplateBot) -> str:
    if not bot.offers:
        return bot.soul
    lines = "\n".join(f"- {item}" for item in bot.offers)
    return f"{bot.soul}\n\n## Offer in your first chat\nSet these up only after the owner agrees:\n{lines}"


def _load(team: dict[str, Any], entries: list[dict[str, Any]]) -> tuple[dict[str, Any], list[TemplateBot], list[dict[str, Any]]]:
    """``(draf_bersih, bot_templat, peringatan)``. Templat rusak ditolak sebelum ada tulisan DB."""
    try:
        parsed = [TemplateBot.model_validate(entry) for entry in entries]
        draft = drafter.Draft(
            team=drafter.DraftTeam(**team),
            bots=[drafter.DraftBot(**{**bot.model_dump(exclude={"schedule", "offers"}), "soul": _soul(bot)}) for bot in parsed],
        )
        for bot in parsed:
            if bot.schedule:
                schedule.validate(bot.schedule.kind, bot.schedule.spec)
    except (ValidationError, schedule.ScheduleError, TypeError):
        raise drafter.DraftError("template_invalid", "This template is damaged and cannot be used.") from None
    clean, dropped, notes = drafter.sanitize(draft)
    return clean, parsed, dropped + notes


def _team_meta(entry: dict[str, Any]) -> dict[str, Any]:
    color = entry.get("color") or ("", "")
    return {"name": entry.get("name"), "description": entry.get("description", ""), "color_from": color[0], "color_to": color[1]}


def _find(entries: list[dict[str, Any]], template_id: str, key) -> dict[str, Any]:
    for entry in entries:
        if key(entry) == template_id:
            return entry
    raise drafter.DraftError("template_not_found", "This template does not exist.", 404)


def _describe(team: dict[str, Any], entries: list[dict[str, Any]]) -> dict[str, Any]:
    clean, parsed, warnings = _load(team, entries)
    return {
        "bots": [
            {**bot, "schedule": source.schedule.model_dump() if source.schedule else None, "offers": source.offers}
            for bot, source in zip(clean["bots"], parsed)
        ],
        "warnings": warnings,
    }


def listing() -> dict[str, Any]:
    """Isi yang akan disalin, sudah disaring terhadap yang terpasang. Templat rusak dilewati."""
    out: dict[str, Any] = {"teams": [], "bots": []}
    for entry in catalog.TEAMS:
        try:
            described = _describe(_team_meta(entry), entry["bots"])
        except drafter.DraftError:
            continue
        out["teams"].append({"id": entry["id"], **_team_meta(entry), **described})
    for entry in catalog.BOTS:
        try:
            described = _describe({"name": "Team"}, [entry])
        except drafter.DraftError:
            continue
        out["bots"].append({"id": bot_id(entry), "bot": described["bots"][0], "warnings": described["warnings"]})
    return out


def _add_schedule(source: TemplateBot, team_id: str, new_bot_id: str) -> None:
    if source.schedule is None:
        return
    job = jobs.create_job(
        source.schedule.name, source.schedule.instruction, source.schedule.kind, source.schedule.spec,
        team_id=team_id, bot_id=new_bot_id,
    )
    jobs.set_status(job["id"], "paused")  # satu transaksi dengan pembuatan: penjadwal tidak pernah melihatnya aktif


def use_team(template_id: str) -> tuple[str, int, list[dict[str, Any]]]:
    """Salin templat menjadi Tim baru secara atomik. ``(team_id, jumlah_bot, peringatan)``."""
    entry = _find(catalog.TEAMS, template_id, lambda item: item.get("id"))
    clean, parsed, warnings = _load(_team_meta(entry), entry["bots"])
    with db.transaction():
        taken = {row["slug"] for row in bot_teams.list_teams(include_archived=True)}
        team_id, bot_ids = drafter.create_team_from_clean(clean, taken)
        for source, new_bot_id in zip(parsed, bot_ids):
            _add_schedule(source, team_id, new_bot_id)
    return team_id, len(bot_ids), warnings


def use_bot(template_id: str, team_id: str) -> tuple[str, list[dict[str, Any]]]:
    """Salin satu Bot templat ke Tim yang ada. Izin tetap dibatasi kebijakan Tim. ``(bot_id, peringatan)``."""
    entry = _find(catalog.BOTS, template_id, bot_id)
    clean, parsed, warnings = _load({"name": "Team"}, [entry])
    bot = clean["bots"][0]
    with db.transaction():
        team = bot_teams.get_team(team_id)
        if team is None or team.get("archived"):
            raise ValueError("team_not_found")
        taken = {"boss"} | {row["slug"] for row in bots.list_bots(team_id=team_id, include_archived=True)}
        new_bot_id = drafter.create_bot_from_clean(team_id, bot, taken)
        _add_schedule(parsed[0], team_id, new_bot_id)
    return new_bot_id, warnings
