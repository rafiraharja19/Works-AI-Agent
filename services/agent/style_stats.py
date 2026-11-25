"""Statistik gaya jawaban (25.7, asal 22.3-d): level Answer length dan Coding rules per panggilan (`usage_call_style`) dan rata-rata token keluaran per giliran.

Hanya baris `level_known=1` dihitung. Perkiraan hemat selalu `estimated`: Terse memakai rasio ukur 22.3-c di ``catalog/style_ratio.json``
(null = belum diukur, perkiraan null; tidak ada angka karangan), Coding rules memakai selisih terhadap rata-rata level ``off`` pada jendela yang sama.
Tanpa teks UI.
"""

from __future__ import annotations

import json
import logging
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any, Optional

from store import db

logger = logging.getLogger(__name__)

RATIO_FILE = Path(__file__).resolve().parent / "catalog" / "style_ratio.json"
ANSWER_LEVELS = ("terse", "brief", "standard", "detailed")
CODING_LEVELS = ("off", "lite", "full", "ultra")
WINDOW_DAYS = 7

# Level Answer efektif: Terse yang blok gayanya dilewati (risiko tinggi) bukan sampel Terse dan dikeluarkan.
_ANSWER_LEVEL = "s.response_length"
_ANSWER_WHERE = "NOT (s.response_length = 'terse' AND s.high_risk_skipped = 1)"
# Harga keluaran terdaftar (sama dengan provider_router.cost_usd: baris pertama per model_id); NULL = tanpa harga.
_PRICE = "(SELECT output_usd_per_mtok FROM provider_models WHERE model_id = u.model_id LIMIT 1)"
_CODING_LEVEL = "CASE WHEN s.rules_applied = 1 THEN s.coding_rules ELSE 'off' END"


def note_turn(*, terse_text: str, rules_applied: bool) -> None:
    """Catat level gaya giliran ini ke konteks biaya; panggilan provider berikutnya membawanya. Tidak pernah melempar."""
    try:
        import coding_rules
        from account_memory import AccountMemory, enabled
        from request_context import set_usage_style

        length = (AccountMemory().active_values().get("response_length") if enabled() else None) or "standard"
        if length not in ANSWER_LEVELS:
            length = "standard"
        set_usage_style({
            "response_length": length,
            "coding_rules": coding_rules.level(),
            "high_risk_skipped": int(length == "terse" and not terse_text),
            "rules_applied": int(rules_applied),
        })
    except Exception:  # noqa: BLE001 - statistik hanya tambahan; chat tidak boleh jatuh karenanya
        logger.warning("style_stats: gagal mencatat level gaya", exc_info=True)


def terse_vs_brief() -> Optional[float]:
    """Rasio hemat Terse terhadap Brief dari berkas data; ``None`` bila belum diukur atau berkas tidak sah."""
    try:
        value = json.loads(RATIO_FILE.read_text(encoding="utf-8")).get("terse_vs_brief")
    except (OSError, ValueError):
        return None
    return float(value) if isinstance(value, (int, float)) and not isinstance(value, bool) and 0 <= value < 1 else None


def _levels(level_sql: str, where: str, first_day: str, conversation_id: Optional[str]) -> dict[str, dict[str, Any]]:
    params: list[Any] = [first_day]
    scope = ""
    if conversation_id is not None:
        scope = " AND u.conversation_id = ?"
        params.append(conversation_id)
    rows = db.rows(
        f"SELECT {level_sql} AS level, COUNT(DISTINCT u.conversation_id || ':' || u.turn_no) AS turns, SUM(u.output_tokens) AS output_tokens, "
        f"SUM(CASE WHEN u.engine = 'works' AND {_PRICE} IS NOT NULL THEN u.output_tokens END) AS priced_tokens, "
        f"SUM(CASE WHEN u.engine = 'works' AND {_PRICE} IS NOT NULL THEN u.output_tokens * {_PRICE} END) AS priced_usd_x_mtok "
        "FROM usage_calls u JOIN usage_call_style s ON s.usage_call_id = u.id "
        f"WHERE s.level_known = 1 AND u.day >= ? AND u.conversation_id IS NOT NULL AND u.turn_no IS NOT NULL AND u.output_tokens IS NOT NULL AND {where}{scope} "
        "GROUP BY level", params)
    return {row["level"]: dict(row) for row in rows}


def _entry(level: str, found: Optional[dict[str, Any]], baseline_level: Optional[str], saved_per_turn: Optional[float]) -> dict[str, Any]:
    turns = int(found["turns"]) if found else 0
    tokens = int(found["output_tokens"] or 0) if found else 0
    saved = round(saved_per_turn * turns) if saved_per_turn is not None and turns else None
    usd = None
    if saved is not None and found and found["priced_tokens"]:
        usd = round(saved * (found["priced_usd_x_mtok"] / found["priced_tokens"]) / 1_000_000, 6)
    return {
        "level": level, "turns": turns, "output_tokens": tokens,
        "avg_output_tokens_per_turn": round(tokens / turns, 2) if turns else None,
        "baseline_level": baseline_level, "estimated": saved is not None,
        "estimated_saved_tokens": saved, "estimated_saved_usd": usd,
    }


def _window(first_day: str, conversation_id: Optional[str], ratio: Optional[float]) -> dict[str, list[dict[str, Any]]]:
    answer = _levels(_ANSWER_LEVEL, _ANSWER_WHERE, first_day, conversation_id)
    coding = _levels(_CODING_LEVEL, "1 = 1", first_day, conversation_id)
    answer_rows = []
    for level in ANSWER_LEVELS:
        found = answer.get(level)
        per_turn = None
        if level == "terse" and found and ratio is not None:
            per_turn = (found["output_tokens"] / found["turns"]) * ratio / (1 - ratio)  # baseline Brief = rata-rata Terse / (1 - rasio)
        answer_rows.append(_entry(level, found, "brief" if level == "terse" else None, per_turn))
    off = coding.get("off")
    off_avg = off["output_tokens"] / off["turns"] if off else None
    coding_rows = []
    for level in CODING_LEVELS:
        found = coding.get(level)
        per_turn = off_avg - found["output_tokens"] / found["turns"] if level != "off" and found and off_avg is not None else None
        coding_rows.append(_entry(level, found, "off" if level != "off" else None, per_turn))
    return {"answer": answer_rows, "coding_rules": coding_rows}


def stats(conversation_id: Optional[str] = None) -> dict[str, Any]:
    """Rata-rata token keluaran per giliran per level: percakapan ini (bila ada) dan ``WINDOW_DAYS`` hari UTC terakhir."""
    import provider_router

    first = (datetime.strptime(provider_router.today(), "%Y-%m-%d") - timedelta(days=WINDOW_DAYS - 1)).strftime("%Y-%m-%d")
    ratio = terse_vs_brief()
    return {
        "terse_vs_brief_ratio": ratio,
        "conversation": _window("0000-00-00", conversation_id, ratio) if conversation_id else None,
        "week": _window(first, None, ratio),
    }
