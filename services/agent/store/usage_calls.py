"""Biaya per panggilan provider (14c-3, KI-2): satu baris per panggilan, sumber kebenaran biaya. Tanpa isi prompt/argumen/hasil tool."""

import logging
from typing import Optional

from store import db

logger = logging.getLogger(__name__)


def record(
    *, day: str, provider_id: Optional[str], model_id: Optional[str], input_tokens: Optional[int], output_tokens: Optional[int],
    cached: int, written: int, cost_usd: Optional[float], tool: Optional[str] = None, engine: str = "works", turns: int = 1,
    price_source: str = "none", team_id: Optional[str] = None, bot_id: Optional[str] = None,
) -> None:
    """Tulis satu baris. Konteks (origin, run, percakapan, team_id, bot_id) dari ``request_context``/``run_context``; ``call_no`` naik per panggilan dalam run. Tidak pernah melempar."""
    from request_context import next_usage_call

    try:
        ctx = next_usage_call()
        eff_team_id = team_id if team_id is not None else ctx.get("team_id")
        eff_bot_id = bot_id if bot_id is not None else ctx.get("bot_id")
        turn_no = None
        if ctx["conversation_id"]:
            turn_no = int(db.row("SELECT COUNT(*) AS n FROM messages WHERE conversation_id = ? AND role = 'user' AND COALESCE(stages, '') NOT LIKE '%\"steer\"%'", (ctx["conversation_id"],))["n"]) or None
        style = ctx.get("style") if ctx["origin"] == "chat" else None  # panggilan latar (judul, memori) bukan sampel jawaban
        with db.transaction():
            cur = db.execute(
                "INSERT INTO usage_calls (created_at, day, engine, origin, run_id, conversation_id, turn_no, call_no, tool, provider_id, model_id, turns, "
                "input_tokens, output_tokens, cached_tokens, cache_write_tokens, cost_usd, price_source, team_id, bot_id) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (db.now_iso(), day, engine, ctx["origin"], ctx["run_id"], ctx["conversation_id"], turn_no, ctx["call_no"], tool, provider_id, model_id, turns,
                 input_tokens, output_tokens, cached, written, cost_usd, price_source, eff_team_id, eff_bot_id),
            )
            # 25.7: tiap panggilan punya satu baris gaya; tanpa level yang diketahui (di luar jalur chat) level_known=0 dan tidak dihitung.
            known = style is not None
            style = style or {}
            try:
                db.execute(
                    "INSERT INTO usage_call_style (usage_call_id, response_length, coding_rules, high_risk_skipped, rules_applied, level_known) VALUES (?, ?, ?, ?, ?, ?)",
                    (cur.lastrowid, style.get("response_length", "standard"), style.get("coding_rules", "off"),
                     int(style.get("high_risk_skipped", 0)), int(style.get("rules_applied", 0)), int(known)),
                )
            except Exception:  # noqa: BLE001 - gagal baris gaya tidak boleh menghapus baris biaya
                logger.warning("usage_calls: gagal mencatat baris gaya", exc_info=True)
    except Exception:  # noqa: BLE001 - rincian hanya tambahan; jawaban dan agregat tidak boleh gagal karenanya
        logger.warning("usage_calls: gagal mencatat panggilan", exc_info=True)


def calls_for_turn(conversation_id: str, turn_no: int) -> list[dict]:
    rows = db.rows(
        "SELECT call_no, tool, model_id, input_tokens, output_tokens, cached_tokens, cost_usd, engine, turns FROM usage_calls "
        "WHERE conversation_id = ? AND turn_no = ? ORDER BY id", (conversation_id, turn_no))
    return [dict(row) for row in rows]


def by_tool(first_day: str, last_day: str) -> list[dict]:
    """Agregat per tool (NULL = jawaban tanpa tool). Biaya hanya dari panggilan berharga; ``unpriced`` = panggilan works tanpa harga."""
    rows = db.rows(
        "SELECT tool, COUNT(*) AS calls, COALESCE(SUM(input_tokens), 0) AS input_tokens, COALESCE(SUM(output_tokens), 0) AS output_tokens, "
        "COALESCE(SUM(cost_usd), 0) AS cost_usd, SUM(CASE WHEN engine = 'works' AND cost_usd IS NULL THEN 1 ELSE 0 END) AS unpriced "
        "FROM usage_calls WHERE day >= ? AND day <= ? GROUP BY tool ORDER BY cost_usd DESC, calls DESC", (first_day, last_day))
    return [{**dict(row), "cost_usd": round(float(row["cost_usd"]), 6)} for row in rows]


def month_cost(first_day: str) -> float:
    """Biaya mesin works sejak ``first_day`` (dipakai 22.6-d). Panggilan tanpa harga tidak menambah."""
    return float(db.row("SELECT COALESCE(SUM(cost_usd), 0) AS c FROM usage_calls WHERE engine = 'works' AND day >= ?", (first_day,))["c"])


def team_month_cost(team_id: str, first_day: str) -> float:
    """Biaya bulanan mesin works untuk satu Tim Bot sejak ``first_day`` (Fase 35.2)."""
    return float(
        db.row(
            "SELECT COALESCE(SUM(cost_usd), 0) AS c FROM usage_calls WHERE engine = 'works' AND team_id = ? AND day >= ?",
            (team_id, first_day),
        )["c"]
    )


def bot_month_cost(bot_id: str, first_day: str) -> float:
    """Biaya bulanan mesin works untuk satu Bot sejak ``first_day`` (Fase 35.2)."""
    return float(
        db.row(
            "SELECT COALESCE(SUM(cost_usd), 0) AS c FROM usage_calls WHERE engine = 'works' AND bot_id = ? AND day >= ?",
            (bot_id, first_day),
        )["c"]
    )
