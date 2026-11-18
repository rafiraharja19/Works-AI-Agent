"""Retry satu langkah tool (14c-5, AS-41): jalankan ulang langkah yang sama dengan argumen yang sama, lewat kebijakan izin yang sama.

Hanya tool yang dijalankan ulang; loop model TIDAK diputar ulang dan jawaban yang sudah ditulis tidak berubah (keputusan pemilik 2026-11-18,
opsi A). Izin tidak pernah dipakai ulang diam-diam: dispatcher memanggil ``request_approval`` lagi. Bila itu menghasilkan kartu izin baru,
retry berhenti dengan ``approval_required`` (tidak ada kartu di luar loop). Tingkat izin tidak bisa naik: ``TIERS[tool]`` harus sama
dengan yang tercatat. Mesin CLI (coding_agent) tidak termasuk (``store.tool_checkpoints.RETRYABLE``).
"""

import json
import time
from typing import Any, Optional

import run_context
from store import db, tool_checkpoints
from tool_activity import ActivityTracker

_RESET_KEYS = ("error_code", "exit_code", "shell_output_id", "result_preview", "stats", "live_output")


class RetryError(Exception):
    def __init__(self, status: int, code: str, message: str) -> None:
        super().__init__(message)
        self.status, self.code, self.message = status, code, message


def _find_item(conversation_id: str, call_id: str) -> Optional[tuple[str, list, dict]]:
    """(message_id, daftar aktivitas, item) untuk call_id; daftar ``messages.tool_activity`` dibaca dari DB."""
    for row in db.rows(
        "SELECT id, tool_activity FROM messages WHERE conversation_id = ? AND tool_activity LIKE ?", (conversation_id, f"%{call_id}%"),
    ):
        items = row["tool_activity"]
        if isinstance(items, str):
            items = json.loads(items)
        for item in items or []:
            if isinstance(item, dict) and item.get("id") == call_id:
                return row["id"], items, item
    return None


def _run_tool(checkpoint: dict[str, Any]) -> tuple[Any, int]:
    from chat_pipeline import helpers

    outcome = {run_context.TAINT_KEY: checkpoint["tainted"]} if checkpoint.get("tainted") else {}
    run_context.set_current(run_context.RunContext(channel=checkpoint["channel"], conversation_id=checkpoint["conversation_id"], outcome=outcome))
    started = time.monotonic()
    response, _staged = helpers._make_agentic_dispatcher()(checkpoint["tool"], dict(checkpoint["args"]))
    return response, int((time.monotonic() - started) * 1000)


def retry(conversation_id: str, call_id: str) -> dict[str, Any]:
    """Jalankan ulang satu langkah. Mengembalikan ``{"item", "already_done"}`` atau melempar ``RetryError``. Blocking: panggil lewat thread."""
    from tools_local import TIERS

    checkpoint = tool_checkpoints.get(conversation_id, call_id)
    if checkpoint is None:
        raise RetryError(404, "checkpoint_not_found", "This step can no longer be retried.")
    found = _find_item(conversation_id, call_id)
    if found is None:
        raise RetryError(404, "checkpoint_not_found", "This step can no longer be retried.")
    message_id, items, item = found
    if checkpoint["status"] == "done":  # retry ganda sesudah berhasil: hasil tersimpan, tidak dijalankan lagi
        return {"item": item, "already_done": True}
    if checkpoint["tool"] not in tool_checkpoints.RETRYABLE:
        raise RetryError(409, "not_retryable", "This step can't be retried.")
    if TIERS.get(checkpoint["tool"]) != checkpoint["tier"]:  # tingkat izin tidak boleh naik (atau berubah)
        raise RetryError(409, "tier_changed", "The permission level of this step changed, so it can't be retried.")
    if not tool_checkpoints.claim(conversation_id, call_id):
        raise RetryError(409, "retry_in_progress", "This step is already being retried.")
    try:
        response, duration_ms = _run_tool(checkpoint)
    except Exception as exc:  # noqa: BLE001
        tool_checkpoints.release(call_id)
        raise RetryError(500, "retry_failed", f"Retry failed: {type(exc).__name__}") from exc
    if isinstance(response, dict) and "__approval__" in response:
        tool_checkpoints.release(call_id)
        raise RetryError(409, "approval_required", "This step needs your approval again. Allow it for this chat or add an approval rule, then retry.")
    tracker = ActivityTracker()
    for key in _RESET_KEYS:
        item.pop(key, None)
    item.pop("approval", None)
    item.pop("auto", None)
    tracker.items.append(item)
    tracker._by_id[call_id] = item  # noqa: SLF001 - memakai ulang logika hasil yang sama dengan giliran asli
    tracker.result(call_id, response, duration_ms)
    ok = item["status"] == "ok"
    if isinstance(response, dict) and response.get("auto_source"):
        item["auto"] = True
    item["retried"] = int(checkpoint["attempts"]) + 1
    db.execute("UPDATE messages SET tool_activity = ? WHERE id = ?", (items, message_id))
    tool_checkpoints.finish(call_id, ok)
    return {"item": item, "already_done": False}
