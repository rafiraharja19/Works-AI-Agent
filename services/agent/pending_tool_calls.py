"""
pending_tool_calls.py

Helper simpan/muat/hapus state Gemini yang dijeda (`resumable_state` dari
generate_agentic_stream/resume_agentic_stream di gemini_client.py) lewat
tabel Supabase `public.pending_tool_calls` (lihat migrasi
20260916120000_pending_tool_calls.sql). Modul ini TIDAK memanggil Gemini
sama sekali -- murni CRUD state, dipakai main.py untuk menjembatani SSE
per-request yang stateless.
"""

import logging
import os
from datetime import datetime, timezone
from typing import Any, Dict, Optional

from rag import supabase
from ask_user_args import sanitize_ask_args, validate_ask_args
from resume_guard import validate_resumable_state

logger = logging.getLogger(__name__)


def load_conversation_pending_question(user_id: str, conversation_id: str) -> Optional[dict]:
    """Baca checkpoint internal dengan kedua filter pemilik; tidak melakukan klaim/tulis."""
    result = (
        supabase.table("pending_tool_calls")
        .select("id, conversation_id, tool_name, questions, state, status, lease_expires_at")
        .eq("user_id", user_id).eq("conversation_id", conversation_id).limit(1).execute()
    )
    return result.data[0] if result.data else None


def pending_question_matches_path(state: dict, conversation: dict, path: list[dict]) -> bool:
    """Parent user harus di jalur aktif; snapshot path harus berakhir pada daun yang dibaca."""
    parent, expected = state.get("tree_parent_id"), state.get("tree_expected_leaf_id")
    if not all(isinstance(value, str) and 0 < len(value) <= 200 for value in (parent, expected)):
        return False
    if conversation.get("active_leaf_id") != expected or not path or path[-1].get("id") != expected:
        return False
    return any(row.get("id") == parent and row.get("role") == "user"
               and row.get("conversation_id") == conversation.get("id") for row in path)


def public_pending_question(pending: Any, conversation: dict, path: list[dict]) -> Optional[dict]:
    """Whitelist kartu pemulihan; state/signature/lease tidak pernah menjadi respons API."""
    if not isinstance(pending, dict) or pending.get("conversation_id") != conversation.get("id"):
        return None
    if pending.get("tool_name") != "ask_user_question" or not isinstance(pending.get("id"), str) or not pending["id"]:
        return None
    status = pending.get("status")
    if status == "running":
        try:
            lease = datetime.fromisoformat(pending["lease_expires_at"].replace("Z", "+00:00"))
            if lease.tzinfo is None or lease >= datetime.now(timezone.utc):
                return None
        except (KeyError, TypeError, ValueError, AttributeError):
            return None
    elif status != "pending":
        return None
    try:
        state = validate_resumable_state(pending.get("state"))
    except ValueError:
        return None
    if not pending_question_matches_path(state, conversation, path):
        return None
    raw = pending.get("questions")
    if not isinstance(raw, list) or not 1 <= len(raw) <= 4:
        return None
    # Bound plain-text metadata before model validation; ignore all unknown/private fields.
    questions = []
    for item in raw:
        if not isinstance(item, dict) or not isinstance(item.get("question"), str) or not isinstance(item.get("header"), str):
            return None
        question = {"question": item["question"].strip()[:4000], "header": item["header"].strip()[:12]}
        for key in ("multiSelect", "rank"):
            if key in item and not isinstance(item[key], bool):
                return None
            question[key] = item.get(key, False)
        if item.get("input_type") is not None:
            if item["input_type"] not in ("text", "number", "date"):
                return None
            question["input_type"] = item["input_type"]
        options = item.get("options", [])
        if not isinstance(options, list) or len(options) > 100:
            return None
        cleaned = []
        for option in options:
            if not isinstance(option, dict) or not isinstance(option.get("label"), str):
                return None
            choice = {"label": option["label"].strip()[:500]}
            for key, limit in (("description", 2000), ("preview", 4000)):
                if option.get(key) is not None:
                    if not isinstance(option[key], str):
                        return None
                    choice[key] = option[key].strip()[:limit]
            cleaned.append(choice)
        question["options"] = cleaned
        questions.append(question)
    args = sanitize_ask_args({"questions": questions})
    if validate_ask_args(args) is not None:
        return None
    return {"id": pending["id"], "conversation_id": conversation["id"], "tool_name": "ask_user_question",
            "questions": args["questions"], "parent_message_id": state["tree_parent_id"],
            "expected_leaf_id": state["tree_expected_leaf_id"]}


def extract_questions(state: Any) -> Optional[list]:
    """Argumen `questions` dari function_call ask_user_question terakhir di `state["contents"]` (None bila tidak ada).

    Disimpan di kolom `questions` agar klien tidak perlu membaca `state` (system prompt, riwayat model, thought signature) — Phase 271.
    """
    contents = state.get("contents") if isinstance(state, dict) else None
    if not isinstance(contents, list):
        return None
    for content in reversed(contents):
        parts = content.get("parts") if isinstance(content, dict) else None
        if not isinstance(parts, list):
            continue
        for part in reversed(parts):
            call = part.get("function_call") if isinstance(part, dict) else None
            args = call.get("args") if isinstance(call, dict) else None
            if isinstance(args, dict) and "questions" in args and isinstance(args["questions"], list):
                return args["questions"]
    return None


def save_pending_tool_call(
    user_id: str,
    conversation_id: str,
    tool_name: str,
    state: Dict[str, Any],
    *,
    expected_pending_id: Optional[str] = None,
    attempt_id: Optional[str] = None,
) -> str:
    """Buat generation checkpoint baru atau re-pause attempt yang masih berpagar.

    Identity kartu publik adalah ``id`` checkpoint. RPC selalu merotasinya,
    sehingga kartu yang tercache tidak dapat melanjutkan state baru pada binding
    conversation/parent/leaf yang sama.
    """

    expected_parent = state.get("tree_parent_id")
    expected_leaf = state.get("tree_expected_leaf_id")
    params = {
        "p_user_id": user_id,
        "p_conversation_id": conversation_id,
        "p_tool_name": tool_name,
        "p_state": state,
        "p_questions": extract_questions(state),
        "p_expected_pending_id": expected_pending_id,
        "p_attempt_id": attempt_id,
        "p_expected_parent": expected_parent,
        "p_expected_leaf": expected_leaf,
    }
    try:
        result = supabase.rpc("pending_tool_call_replace", params).execute()
    except Exception as exc:
        raise PendingResumeCapabilityUnavailable("pending_resume_generation_unavailable") from exc
    row = (result.data or [None])[0]
    if not isinstance(row, dict) or row.get("outcome") != "replaced" or not row.get("id"):
        raise PendingGenerationChanged(str(row.get("outcome") if isinstance(row, dict) else "unknown"))
    return str(row["id"])


def load_pending_tool_call(
    user_id: str, pending_id: str
) -> Optional[Dict[str, Any]]:
    """Ambil satu pending tool call MILIK user ini. None kalau tidak ada
    atau bukan miliknya -- filter user_id WAJIB, service_role key
    melewati RLS."""

    result = (
        supabase.table("pending_tool_calls")
        .select("id, conversation_id, tool_name, state")
        .eq("id", pending_id)
        .eq("user_id", user_id)
        .limit(1)
        .execute()
    )
    if not result.data:
        return None
    return result.data[0]


def load_pending_receipt(user_id: str, pending_id: str) -> Optional[dict]:
    """Ambil hasil kanonik untuk retry HTTP setelah finalisasi sudah commit."""
    try:
        result = (
            supabase.table("pending_tool_call_receipts")
            .select("response")
            .eq("user_id", user_id)
            .eq("pending_id", pending_id)
            .order("created_at", desc=True)
            .limit(1)
            .execute()
        )
    except Exception as exc:
        raise PendingResumeCapabilityUnavailable("pending_resume_generation_unavailable") from exc
    if not result.data:
        return None
    response = result.data[0].get("response")
    return response if isinstance(response, dict) else None


class ResumeInProgress(Exception):
    """Baris jeda sedang diproses attempt lain yang lease-nya masih aktif (Phase 284, HTTP 409)."""


class PendingBranchChanged(Exception):
    """Checkpoint diganti setelah validasi; klaim tidak menyentuh binding yang baru."""


class PendingGenerationChanged(Exception):
    """Generation lama atau turn normal yang kalah tidak boleh mengganti checkpoint sekarang."""


class PendingResumeCapabilityUnavailable(Exception):
    """Database belum memiliki RPC R02; tidak ada fallback mutasi lama."""


def _lease_seconds() -> int:
    try:
        return max(30, int(os.getenv("PENDING_RESUME_LEASE_SECONDS", "300")))
    except ValueError:
        return 300


def claim_pending_tool_call(
    user_id: str, pending_id: str, *, conversation_id: str, expected_tree: Optional[dict] = None
) -> Optional[Dict[str, Any]]:
    """Klaim melalui RPC R02; tidak pernah kembali ke DELETE/upsert legacy."""

    params = {
        "p_user_id": user_id,
        "p_conversation_id": conversation_id,
        "p_pending_id": pending_id,
        "p_expected_parent": expected_tree.get("tree_parent_id") if expected_tree else None,
        "p_expected_leaf": expected_tree.get("tree_expected_leaf_id") if expected_tree else None,
        "p_lease_seconds": _lease_seconds(),
    }
    try:
        result = supabase.rpc("pending_tool_call_claim", params).execute()
    except Exception as exc:
        raise PendingResumeCapabilityUnavailable("pending_resume_generation_unavailable") from exc
    row = (result.data or [None])[0]
    if not isinstance(row, dict):
        return None
    outcome = row.get("outcome")
    if outcome == "claimed":
        return row
    if outcome == "finalized":
        return {"receipt": row.get("receipt"), "conversation_id": conversation_id}
    if outcome == "running":
        raise ResumeInProgress(pending_id)
    if outcome == "branch_changed":
        raise PendingBranchChanged(pending_id)
    return None


def release_pending_tool_call(user_id: str, conversation_id: str, pending_id: str, attempt_id: Optional[str]) -> bool:
    """Kembalikan baris yang diklaim attempt ini ke `pending` (gagal sebelum jawaban tersimpan). Fencing: hanya attempt yang
    sama yang boleh melepas. Tanpa `attempt_id` (jalur DELETE lama) tidak ada yang bisa dikembalikan."""

    if not attempt_id:
        return False
    try:
        result = supabase.rpc("pending_tool_call_release", {
            "p_user_id": user_id, "p_conversation_id": conversation_id,
            "p_pending_id": pending_id, "p_attempt_id": attempt_id,
        }).execute()
    except Exception as exc:
        raise PendingResumeCapabilityUnavailable("pending_resume_generation_unavailable") from exc
    return bool(result.data)


def finalize_pending_tool_call(
    user_id: str, conversation_id: str, pending_id: str, attempt_id: str,
    expected_leaf_id: Optional[str], message: dict, receipt: dict, *, unread: bool,
) -> dict:
    """Simpan pesan, CAS leaf, receipt, hapus checkpoint dan status dalam satu transaksi RPC."""

    try:
        result = supabase.rpc("pending_tool_call_finalize", {
            "p_user_id": user_id, "p_conversation_id": conversation_id,
            "p_pending_id": pending_id, "p_attempt_id": attempt_id,
            "p_expected_leaf": expected_leaf_id, "p_message": message,
            "p_receipt": receipt, "p_unread": unread,
        }).execute()
    except Exception as exc:
        raise PendingResumeCapabilityUnavailable("pending_resume_generation_unavailable") from exc
    row = (result.data or [None])[0]
    if not isinstance(row, dict):
        raise PendingGenerationChanged("missing_finalize_result")
    return row


def delete_pending_tool_call(user_id: str, pending_id: str) -> None:
    """Hapus satu pending tool call MILIK user ini -- dipanggil setelah
    berhasil di-resume, supaya tidak bisa dipakai ulang/dobel. Filter
    user_id WAJIB, service_role key melewati RLS."""

    supabase.table("pending_tool_calls").delete().eq("id", pending_id).eq(
        "user_id", user_id
    ).execute()
