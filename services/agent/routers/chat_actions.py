"""Endpoint keputusan action artifact: `POST /api/chat/action-response`, idempoten lewat `action_decisions` (Phase 266)."""

from action_decisions import claim_decision, finish_decision, get_decision, release_decision
from app_logging import _log_exception_frames
from conversations import get_owned_message, insert_message, touch_conversation
from fastapi import APIRouter
from api_errors import api_error
from fastapi import HTTPException
from schemas import ActionResponseRequest
from tools_reminders import apply_operation

import logging

from store import audit

logger = logging.getLogger(__name__)

_AUDIT_DECISION = {"applied": "executed", "rejected": "denied", "failed": "failed"}


def _audit_decision(conversation_id: str, message_id: str, operation: dict, decision: str, outcome: dict, channel: str = "desktop") -> None:
    """Catat keputusan pengguna atas operasi action di audit_log (tanpa isi payload; hanya jenis, sumber daya, dan hasil)."""
    try:
        audit.record(
            f"action:{operation.get('resource', '?')}.{operation.get('kind', '?')}",
            "write",
            _AUDIT_DECISION.get(outcome.get("status"), "failed"),
            summary=str(operation.get("summary") or "")[:300],
            detail={"message_id": message_id, "op_id": operation.get("id"), "user_decision": decision, "status": outcome.get("status")},
            conversation_id=conversation_id,
            channel=channel,
            actor="user",
        )
    except Exception as exc:  # noqa: BLE001 - audit tidak boleh menggagalkan keputusan yang sudah dijalankan
        logger.warning("gagal mencatat audit keputusan aksi: %s", type(exc).__name__)


router = APIRouter()


@router.post("/api/chat/action-response")
def chat_action_response(
    body: ActionResponseRequest,
) -> dict:
    """Eksekusi keputusan user atas artifact action tanpa memanggil Gemini."""
    return apply_action_decisions(body)


def apply_action_decisions(body: ActionResponseRequest, channel: str = "desktop") -> dict:
    """Inti keputusan aksi. ``channel`` (desktop/telegram) dicatat di ``audit_log``; idempoten lewat ``action_decisions``."""

    message = get_owned_message(
        conversation_id=body.conversation_id,
        message_id=body.message_id,
    )

    artifacts_list = message.get("artifacts") or []
    artifact = next(
        (item for item in artifacts_list if isinstance(item, dict) and item.get("type") == "action"),
        {},
    )

    if artifact.get("type") != "action":
        raise api_error(400, "no_approvable_action", "This message has no action that can be approved.")

    operations_by_id = {
        operation["id"]: operation
        for operation in artifact.get("operations", [])
        if isinstance(operation, dict) and operation.get("id")  # operasi tanpa id diabaikan, bukan KeyError (21.7-1, G-18)
    }

    results: list[dict] = []
    applied_count = 0
    rejected_count = 0
    failed_count = 0
    has_new_decisions: bool = False

    for decision in body.decisions:
        operation = operations_by_id.get(decision.id)

        if operation is None:
            results.append({
                "id": decision.id,
                "status": "failed",
                "detail": "Operation not found.",
            })
            failed_count += 1
            continue

        # Kunci berasal dari artifact server, bukan ID bebas dari request.
        op_id: str = operation["id"]
        if not claim_decision(body.message_id, op_id, decision.decision):
            stored: dict = get_decision(body.message_id, op_id) or {}
            stored_status: str = stored.get("status", "pending")
            result: dict = {
                "id": op_id,
                "status": "failed" if stored_status == "pending" else stored_status,
                "detail": (
                    "This decision is being processed."
                    if stored_status == "pending"
                    else stored.get("detail") or "Already processed earlier."
                ),
            }
        else:
            has_new_decisions = True
            if decision.decision == "reject":
                outcome: dict = {
                    "status": "rejected",
                    "detail": operation.get("summary"),
                }
            else:
                merged_operation = dict(operation)
                if decision.payload_override is not None:
                    merged_operation["payload"] = {
                        **operation.get("payload", {}),
                        **decision.payload_override.model_dump(exclude_unset=True),
                    }

                try:
                    outcome = apply_operation(merged_operation)
                except Exception:
                    try:
                        release_decision(body.message_id, op_id)
                    except Exception:
                        # Exception pelepasan tidak mengganti exception eksekusi asal.
                        _log_exception_frames()
                    raise

            finish_decision(
                body.message_id, op_id, outcome["status"], outcome.get("detail")
            )
            _audit_decision(body.conversation_id, body.message_id, operation, decision.decision, outcome, channel)
            result = {
                "id": op_id,
                "status": outcome["status"],
                "detail": outcome.get("detail"),
            }

        results.append(result)
        if result["status"] == "applied":
            applied_count += 1
        elif result["status"] == "rejected":
            rejected_count += 1
        else:
            failed_count += 1

    summary_parts = []

    if applied_count:
        summary_parts.append(f"{applied_count} saved")
    if rejected_count:
        summary_parts.append(f"{rejected_count} cancelled")
    if failed_count:
        summary_parts.append(f"{failed_count} failed")

    summary_text = (
        "✅ " + ", ".join(summary_parts) + "."
        if summary_parts
        else "No operations were processed."
    )

    if has_new_decisions:
        # G-07: di mode pohon pesan ringkasan tanpa parent_id menjadi akar yatim; sambungkan ke daun aktif lalu majukan daun.
        from conversations import advance_active_leaf
        from store import db
        from tree_mode import enabled as tree_enabled

        leaf_id = None
        if tree_enabled():
            found = db.row("SELECT active_leaf_id FROM conversations WHERE id = ?", (body.conversation_id,))
            leaf_id = (found or {}).get("active_leaf_id")
        summary_message = insert_message(
            conversation_id=body.conversation_id,
            role="assistant",
            content=summary_text,
            parent_id=leaf_id,
        )
        if tree_enabled() and summary_message.get("id"):
            advance_active_leaf(body.conversation_id, leaf_id, summary_message["id"])
        touch_conversation(body.conversation_id)

    return {"results": results, "summary": summary_text}
