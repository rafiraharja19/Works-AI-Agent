"""Keputusan `ActionArtifact` di side chat (Fase 34.2, D-2): sekali-pakai per (tab, pesan JSON tab, op), idempoten saat dicoba ulang.

Eksekusi memakai `tools_reminders.apply_operation` yang sama dengan main chat, jadi side chat tidak mendapat izin lebih dari main.
Tidak ada baris ditulis ke tabel `messages` main; hasil hanya dikembalikan ke klien.
"""

from __future__ import annotations

import json
from typing import Any, Optional

import side_chat
from api_errors import api_error
from schemas import ActionDecision
from store import db


def _claim(side_chat_id: str, message_id: str, op_id: str, decision: str) -> bool:
    now = db.now_iso()
    cursor = db.execute(
        "INSERT OR IGNORE INTO side_action_decisions (side_chat_id, message_id, op_id, decision, status, created_at, updated_at) VALUES (?, ?, ?, ?, 'pending', ?, ?)",
        (side_chat_id, message_id, op_id, decision, now, now),
    )
    return cursor.rowcount > 0


def _get(side_chat_id: str, message_id: str, op_id: str) -> dict[str, Any]:
    return db.row("SELECT * FROM side_action_decisions WHERE side_chat_id = ? AND message_id = ? AND op_id = ?", (side_chat_id, message_id, op_id)) or {}


def _tab_action(conversation_id: str, side_chat_id: str, message_id: str) -> dict:
    """Artifact action dari pesan JSON tab; tab harus milik percakapan ini (anti-IDOR)."""
    tab = side_chat.get_tab(conversation_id, side_chat_id)
    raw = tab.get("messages") if tab else None
    items = json.loads(raw) if isinstance(raw, str) else raw
    for item in items if isinstance(items, list) else []:
        if isinstance(item, dict) and item.get("id") == message_id and item.get("role") == "assistant":
            for artifact in item.get("artifacts") or []:
                if isinstance(artifact, dict) and artifact.get("type") == "action":
                    return artifact
            raise api_error(400, "no_approvable_action", "This message has no action that can be approved.")
    raise api_error(404, "message_not_found", "Message not found.")


def apply_decisions(conversation_id: str, side_chat_id: str, message_id: str, decisions: list[ActionDecision]) -> dict:
    from routers.chat_actions import _audit_decision
    from tools_reminders import apply_operation

    artifact = _tab_action(conversation_id, side_chat_id, message_id)
    operations = {op["id"]: op for op in artifact.get("operations", []) if isinstance(op, dict) and op.get("id")}
    results: list[dict] = []
    for decision in decisions:
        operation: Optional[dict] = operations.get(decision.id)
        if operation is None:
            results.append({"id": decision.id, "status": "failed", "detail": "Operation not found."})
            continue
        op_id = operation["id"]  # kunci dari artifact server, bukan dari request
        if not _claim(side_chat_id, message_id, op_id, decision.decision):
            stored = _get(side_chat_id, message_id, op_id)
            pending = stored.get("status", "pending") == "pending"
            results.append({"id": op_id, "status": "failed" if pending else stored["status"],
                            "detail": "This decision is being processed." if pending else stored.get("detail") or "Already processed earlier."})
            continue
        if decision.decision == "reject":
            outcome: dict = {"status": "rejected", "detail": operation.get("summary")}
        else:
            merged = dict(operation)
            if decision.payload_override is not None:
                merged["payload"] = {**operation.get("payload", {}), **decision.payload_override.model_dump(exclude_unset=True)}
            try:
                outcome = apply_operation(merged)
            except Exception:
                db.execute("DELETE FROM side_action_decisions WHERE side_chat_id = ? AND message_id = ? AND op_id = ? AND status = 'pending'", (side_chat_id, message_id, op_id))
                raise
        db.execute(
            "UPDATE side_action_decisions SET status = ?, detail = ?, updated_at = ? WHERE side_chat_id = ? AND message_id = ? AND op_id = ? AND status = 'pending'",
            (outcome["status"], outcome.get("detail"), db.now_iso(), side_chat_id, message_id, op_id),
        )
        _audit_decision(conversation_id, message_id, operation, decision.decision, outcome)
        results.append({"id": op_id, "status": outcome["status"], "detail": outcome.get("detail")})
    return {"results": results}
