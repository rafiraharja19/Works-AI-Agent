"""Sakelar dan pengukuran kompresi hasil tool, MODE BAYANGAN (15.10-b).

Tiga nilai: ``off`` (bawaan; tidak ada pengukuran), ``shadow`` (hasil tool setiap panggilan DIUKUR pada salinan: berapa karakter/token yang akan dihemat
oleh ``tool_compress``; teks yang dikirim ke model tidak pernah berubah, byte demi byte), dan ``on`` (kompresi sungguhan; BELUM tersedia: ditolak sampai pemilik
meninjau data bayangan dan memutuskan, lihat PLAN 15.10). Pengukuran tidak pernah melempar galat dan tidak pernah mengubah ``result``.

Pencatatan: ``tool_compression_stats`` (per hari dan jenis tool: panggilan, karakter teramati, karakter terhemat) dan ``model_usage.saved_tokens`` (estimasi token
terhemat per hari/provider/model; chars / 4, kasar tetapi cukup untuk memutuskan apakah angkanya berarti).
"""

from __future__ import annotations

import json
import logging
import time
from typing import Any, Optional

import tool_compress
from store import db

logger = logging.getLogger(__name__)

SETTING_KEY = "tool_compression_mode"
MODES = ("off", "shadow", "on")
SELECTABLE_MODES = ("off", "shadow")  # ``on`` ditolak sampai ada keputusan pemilik
DEFAULT_MODE = "off"
CHARS_PER_TOKEN = 4
DECISION_TOOL_RESULT_PCT = 10.0  # usul gerbang keputusan: hemat < 10% token hasil tool ...
DECISION_INPUT_PCT = 3.0  # ... atau < 3% total token masukan = tidak layak dipakai


_mode_cache: dict[str, Any] = {}
MODE_CACHE_SECONDS = 5.0  # mode dibaca pada setiap panggilan tool; cache pendek menghindari kueri DB berulang (21.7-2, E-22)


def get_mode() -> str:
    key = id(db.connection())
    cached = _mode_cache.get("v")
    if cached and cached[0] == key and time.monotonic() < cached[2]:
        return cached[1]
    value = _read_mode()
    _mode_cache["v"] = (key, value, time.monotonic() + MODE_CACHE_SECONDS)
    return value


def _read_mode() -> str:
    try:
        row = db.row("SELECT value FROM app_settings WHERE key = ?", (SETTING_KEY,))
        value = json.loads(row["value"]) if row and isinstance(row["value"], str) else (row or {}).get("value")
    except Exception:  # noqa: BLE001 - DB belum siap: anggap mati
        return DEFAULT_MODE
    return value if value in MODES else DEFAULT_MODE


def set_mode(mode: str) -> str:
    if mode not in MODES:
        raise ValueError(f"mode must be one of: {', '.join(MODES)}")
    if mode not in SELECTABLE_MODES:
        raise ValueError("Compression is not available yet. Review the shadow numbers in Usage first; only 'off' and 'shadow' can be selected.")
    db.execute(
        "INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
        (SETTING_KEY, json.dumps(mode), db.now_iso()),
    )
    _mode_cache.clear()
    return mode


def _provider_of(model_id: str) -> str:
    row = db.row("SELECT provider_id FROM provider_models WHERE model_id = ?", (model_id,))
    if row:
        return row["provider_id"]
    import provider_router

    return provider_router.DEFAULT_PROVIDER_ID  # model Gemini bawaan tidak terdaftar


def measure(tool_name: str, result: Any, model_id: Optional[str] = None) -> None:
    """Mode ``shadow`` saja: ukur potensi hemat pada SALINAN dan catat. Tidak mengubah ``result``, tidak pernah melempar."""
    try:
        if get_mode() != "shadow":
            return
        observed = len(json.dumps(result, ensure_ascii=False, default=str))
        _, stats = tool_compress.compress_result(tool_name, result)
        saved = int(stats["saved_chars"]) if stats.get("applied") else 0
        capped = int(stats.get("capped_chars", 0)) if saved else 0
        day = _today()
        db.execute(
            "INSERT INTO tool_compression_stats (day, tool, calls, observed_chars, saved_chars, capped_chars) VALUES (?, ?, 1, ?, ?, ?) "
            "ON CONFLICT (day, tool) DO UPDATE SET calls = calls + 1, observed_chars = observed_chars + excluded.observed_chars, "
            "saved_chars = saved_chars + excluded.saved_chars, capped_chars = capped_chars + excluded.capped_chars",
            (day, _tool_key(tool_name), observed, saved, capped),
        )
        if saved > 0 and model_id:
            db.execute(
                "INSERT INTO model_usage (day, provider_id, model_id, saved_tokens) VALUES (?, ?, ?, ?) "
                "ON CONFLICT (day, provider_id, model_id) DO UPDATE SET saved_tokens = saved_tokens + excluded.saved_tokens",
                (day, _provider_of(model_id), model_id, saved // CHARS_PER_TOKEN),
            )
    except Exception as exc:  # noqa: BLE001 - pengukuran tidak boleh mengganggu giliran chat
        logger.debug("pengukuran kompresi bayangan dilewati: %s", type(exc).__name__)


def _today() -> str:
    import provider_router

    return provider_router.today()


def _tool_key(tool_name: str) -> str:
    """Tool MCP (``server__tool``) dikelompokkan per server supaya jumlah barisnya terbatas dan tidak membocorkan nama tool pihak ketiga ke statistik."""
    return tool_name.split("__", 1)[0] + "__*" if "__" in tool_name else tool_name[:64]


def snapshot(first_day: str, last_day: str) -> dict[str, Any]:
    """Ringkasan untuk Usage: per jenis tool dan total, dengan persen terhadap token hasil tool dan terhadap total token masukan, plus anjuran gerbang."""
    rows = db.rows(
        "SELECT tool, SUM(calls) AS calls, SUM(observed_chars) AS observed_chars, SUM(saved_chars) AS saved_chars, SUM(capped_chars) AS capped_chars FROM tool_compression_stats "
        "WHERE day >= ? AND day <= ? GROUP BY tool ORDER BY saved_chars DESC, tool",
        (first_day, last_day),
    )
    tools = []
    for row in rows:
        observed, saved = int(row["observed_chars"]), int(row["saved_chars"])
        tools.append({
            "tool": row["tool"],
            "calls": int(row["calls"]),
            "observed_tokens": observed // CHARS_PER_TOKEN,
            "saved_tokens": saved // CHARS_PER_TOKEN,
            "capped_tokens": int(row["capped_chars"]) // CHARS_PER_TOKEN,
            "saved_pct": round(100 * saved / observed, 1) if observed else 0.0,
        })
    observed_total = sum(int(r["observed_chars"]) for r in rows)
    saved_total = sum(int(r["saved_chars"]) for r in rows)
    capped_total = sum(int(r["capped_chars"]) for r in rows)
    input_tokens = int((db.row("SELECT COALESCE(SUM(input_tokens), 0) AS n FROM model_usage WHERE day >= ? AND day <= ?", (first_day, last_day)) or {"n": 0})["n"])
    saved_tokens = saved_total // CHARS_PER_TOKEN
    pct_results = round(100 * saved_total / observed_total, 1) if observed_total else 0.0
    pct_input = round(100 * saved_tokens / input_tokens, 2) if input_tokens else 0.0
    enough = bool(observed_total) and bool(input_tokens)
    return {
        "mode": get_mode(),
        "tools": tools,
        "totals": {"calls": sum(t["calls"] for t in tools), "observed_tokens": observed_total // CHARS_PER_TOKEN, "saved_tokens": saved_tokens, "capped_tokens": capped_total // CHARS_PER_TOKEN, "lossless_saved_tokens": (saved_total - capped_total) // CHARS_PER_TOKEN, "saved_pct_of_tool_results": pct_results, "saved_pct_of_input": pct_input, "input_tokens": input_tokens},
        # Anjuran, bukan keputusan: kecil di kedua ukuran = a+b tidak layak dipakai. Data kurang = belum bisa dinilai.
        "verdict": "not_enough_data" if not enough else ("small" if pct_results < DECISION_TOOL_RESULT_PCT or pct_input < DECISION_INPUT_PCT else "worth_reviewing"),
    }
