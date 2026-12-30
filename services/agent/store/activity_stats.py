"""Activity insights (36.5): hitungan dari data yang sudah tersimpan. Hanya angka dan nama Bot/Team; tanpa isi pesan atau judul."""

from __future__ import annotations

from collections import Counter
from datetime import datetime, time, timedelta, timezone
from typing import Any, Optional

from store import activity, db, retention

DEFAULT_TEAM = "umum"
KINDS = ("chat", "scheduled", "background", "subagent", "workflow", "coding")
OUTCOME = {"completed": "done", "done": "done", "failed": "failed", "budget_exceeded": "failed", "timeout": "failed", "cancelled": "stopped", "interrupted": "stopped", "skipped": "stopped", "stopped": "stopped"}
# Bukan pesan pemilik: percakapan yang dibuat jadwal, webhook, atau surel masuk.
_OWNER_CHANNEL = "c.origin_channel NOT IN ('scheduler', 'webhook', 'email')"
# Fork menyalin pesan dengan tanggal baru; salinan (masih ada aslinya) tidak dihitung dua kali.
_NOT_A_COPY = (
    "NOT (c.forked_from_id IS NOT NULL AND m.created_at <= strftime('%Y-%m-%dT%H:%M:%f', c.created_at, '+10 seconds') "
    "AND EXISTS (SELECT 1 FROM messages o WHERE o.conversation_id = c.forked_from_id AND o.role = m.role AND o.content = m.content AND o.created_at < m.created_at))"
)
# Kelompok seperempat jam UTC, lalu dikonversi ke waktu lokal di Python: 'localtime' SQLite per baris terlalu lambat (2,4 dtk / 100k pesan).
_QUARTER = "substr(m.created_at, 1, 14) || printf('%02d', CAST(substr(m.created_at, 15, 2) AS INTEGER) / 15 * 15)"
# Sumber run -> (jenis, FROM). Semua memberi conversation_id, atau team_id/bot_id sendiri.
_RUNS = {
    "job_run": ("scheduled", "SELECT r.status, j.team_id, j.bot_id, r.id FROM job_runs r LEFT JOIN scheduled_jobs j ON j.id = r.job_id"),
    "background_run": ("background", "SELECT r.status, c.team_id, c.bot_id, r.id FROM background_runs r LEFT JOIN conversations c ON c.id = r.conversation_id"),
    "subagent_run": ("subagent", "SELECT r.status, c.team_id, c.bot_id, r.id FROM subagent_runs r LEFT JOIN conversations c ON c.id = r.conversation_id"),
    "workflow_run": ("workflow", "SELECT r.status, r.team_id, r.bot_id, r.id FROM workflow_runs r"),
    "agent_run": ("coding", "SELECT r.status, c.team_id, c.bot_id, r.id FROM agent_runs r LEFT JOIN conversations c ON c.id = r.conversation_id"),
}


def _start(first_day) -> str:
    """Tengah malam lokal ``first_day`` sebagai teks UTC berformat basis data."""
    return datetime.combine(first_day, time()).astimezone().astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f+00:00")


def _named(team_id: str, bot_id: Optional[str], teams: dict, bots: dict) -> dict[str, Any]:
    bot = bots.get(bot_id)
    state = "none" if bot_id is None else "deleted" if bot is None else "archived" if bot["archived"] else "active"
    return {"bot_id": bot_id, "name": bot["name"] if bot else None, "state": state, "team_id": team_id, "team_name": teams.get(team_id)}


def snapshot(days: int, now: Optional[datetime] = None) -> dict[str, Any]:
    now = now or datetime.now(timezone.utc)
    today = now.astimezone().date()
    first = today - timedelta(days=days - 1)
    start = _start(first)
    daily: Counter = Counter()
    hours = [0] * 6
    sources: Counter = Counter()
    tally: dict[tuple[str, Optional[str]], Counter] = {}
    results = {kind: Counter() for kind in KINDS}

    def bot(team_id: Optional[str], bot_id: Optional[str]) -> Counter:
        return tally.setdefault((team_id or DEFAULT_TEAM, bot_id), Counter())

    for row in db.rows(
        f"SELECT {_QUARTER} AS quarter, "
        "c.origin_channel AS channel, c.team_id, c.bot_id, COUNT(*) AS n FROM messages m JOIN conversations c ON c.id = m.conversation_id "
        f"WHERE m.created_at >= ? AND m.role = 'user' AND m.origin = 'owner' AND {_OWNER_CHANNEL} AND {_NOT_A_COPY} GROUP BY 1, 2, 3, 4",
        (start,),
    ):
        local = datetime.fromisoformat(f"{row['quarter']}+00:00").astimezone()
        daily[local.date().isoformat()] += row["n"]
        hours[local.hour // 4] += row["n"]
        sources[row["channel"]] += row["n"]
        bot(row["team_id"], row["bot_id"])["messages"] += row["n"]

    for row in db.rows(
        "SELECT m.final_status, c.team_id, c.bot_id, COUNT(*) AS n FROM messages m JOIN conversations c ON c.id = m.conversation_id "
        f"WHERE m.created_at >= ? AND m.role = 'assistant' AND m.final_status IS NOT NULL AND {_OWNER_CHANNEL} GROUP BY 1, 2, 3",
        (start,),
    ):
        results["chat"][OUTCOME[row["final_status"]]] += row["n"]

    for kind, sql in _RUNS.values():
        for row in db.rows(f"{sql} WHERE r.created_at >= ?", (start,)):
            outcome = OUTCOME.get(row["status"])  # running, waiting, paused: tidak dihitung sebagai hasil
            if outcome:
                results[kind][outcome] += 1
                entry = bot(row["team_id"], row["bot_id"])
                entry["runs"] += 1
                entry["failed"] += outcome == "failed"

    # "Menunggu" = keadaan sekarang, sumber yang sama dengan jendela Activity, tanpa batas periode.
    waiting = activity.collect(status="waiting", limit=activity.PER_SOURCE, now=now)
    for item in waiting["items"]:
        kind, sql = _RUNS.get(item["source"], ("chat", None))
        found = db.row(f"{sql} WHERE r.id = ?", (item["id"],)) if sql else db.row("SELECT team_id, bot_id FROM conversations WHERE id = ?", (item["conversation_id"],))
        results[kind]["waiting"] += 1
        bot(found["team_id"] if found else None, found["bot_id"] if found else None)["waiting"] += 1

    teams = {row["id"]: row["name"] for row in db.rows("SELECT id, name FROM bot_teams")}
    bots = {row["id"]: row for row in db.rows("SELECT id, name, archived FROM bots")}
    rows = [
        {**_named(team_id, bot_id, teams, bots), **{key: int(counts[key]) for key in ("messages", "runs", "failed", "waiting")}}
        for (team_id, bot_id), counts in tally.items()
    ]
    return {
        "days": days,
        "from": first.isoformat(),
        "to": today.isoformat(),
        "log_days": retention.get_settings()["log_days"],
        "messages_sent": sum(daily.values()),
        "active_days": len(daily),
        "daily": [{"day": day, "count": daily[day]} for day in ((first + timedelta(days=i)).isoformat() for i in range(days))],
        "hours": hours,
        "sources": [{"channel": channel, "count": count} for channel, count in sources.most_common()],
        "bots": sorted(rows, key=lambda row: (-row["messages"], -row["runs"], str(row["bot_id"]))),
        "results": [{"kind": kind, **{key: int(results[kind][key]) for key in ("done", "stopped", "failed", "waiting")}} for kind in KINDS],
        "waiting_now": waiting["waiting_count"],
    }
