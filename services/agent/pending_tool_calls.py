"""
pending_tool_calls.py

Helper simpan/muat/hapus state Gemini yang dijeda (`resumable_state` dari
generate_agentic_stream/resume_agentic_stream di gemini_client.py) lewat
tabel SQLite `pending_tool_calls` (store/schema.sql); klaim/ganti/lepas/finalisasi
atomik ada di `store.rpc`. Modul ini TIDAK memanggil Gemini
sama sekali -- murni CRUD state, dipakai main.py untuk menjembatani SSE
per-request yang stateless.
"""

import json
import logging
import os
from datetime import datetime, timezone
from typing import Any, Dict, Optional

import approval_card
import run_context
import tool_registry
from agent_context import assembler
from store import db, rpc
from ask_user_args import sanitize_ask_args, validate_ask_args
from resume_guard import validate_resumable_state

logger = logging.getLogger(__name__)


def load_conversation_pending_question(conversation_id: str, *, side_chat_id: Optional[str] = None) -> Optional[dict]:
    """Baca checkpoint internal dengan kedua filter pemilik; main chat hanya melihat ``side_chat_id IS NULL``."""
    if side_chat_id is not None:
        return db.row(
            "SELECT id, conversation_id, side_chat_id, tool_name, questions, state, status, lease_expires_at "
            "FROM pending_tool_calls WHERE conversation_id = ? AND side_chat_id = ?",
            (conversation_id, side_chat_id),
        )
    return db.row(
        "SELECT id, conversation_id, side_chat_id, tool_name, questions, state, status, lease_expires_at "
        "FROM pending_tool_calls WHERE conversation_id = ? AND side_chat_id IS NULL",
        (conversation_id,),
    )


def pending_question_matches_path(state: dict, conversation: dict, path: list[dict]) -> bool:
    """Parent user harus di jalur aktif; snapshot path harus berakhir pada daun yang dibaca."""
    parent, expected = state.get("tree_parent_id"), state.get("tree_expected_leaf_id")
    if not all(isinstance(value, str) and 0 < len(value) <= 200 for value in (parent, expected)):
        return False
    if conversation.get("active_leaf_id") != expected or not path or path[-1].get("id") != expected:
        return False
    return any(row.get("id") == parent and row.get("role") == "user"
               and row.get("conversation_id") == conversation.get("id") for row in path)


def public_pending_question(
    pending: Any, conversation: dict, path: list[dict], *, side_chat_id: Optional[str] = None
) -> Optional[dict]:
    """Whitelist kartu pemulihan; state/signature/lease tidak pernah menjadi respons API."""
    if not isinstance(pending, dict) or pending.get("conversation_id") != conversation.get("id"):
        return None
    if pending.get("side_chat_id") != side_chat_id:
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
    if side_chat_id is not None:
        if db.row("SELECT id FROM side_chats WHERE id = ? AND conversation_id = ?", (side_chat_id, conversation["id"])) is None:
            return None
    elif not pending_question_matches_path(state, conversation, path):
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
            if isinstance(option.get("id"), str) and approval_card.clean_id(option["id"]):
                choice["id"] = approval_card.clean_id(option["id"])
            if option.get("tone") in approval_card.TONES:
                choice["tone"] = option["tone"]
            cleaned.append(choice)
        question["options"] = cleaned
        _copy_card_metadata(item, question)
        questions.append(question)
    args = sanitize_ask_args({"questions": questions})
    if validate_ask_args(args) is not None:
        return None
    result = {"id": pending["id"], "conversation_id": conversation["id"], "tool_name": "ask_user_question",
              "questions": args["questions"], "parent_message_id": state.get("tree_parent_id") or "",
              "expected_leaf_id": state.get("tree_expected_leaf_id") or "",
              "partial_text": state["partial_text"] if isinstance(state.get("partial_text"), str) else ""}
    if side_chat_id is not None:
        result["side_chat_id"] = side_chat_id
    return result


_CARD_TEXT_LIMITS = (("summary", 400), ("tool", 100), ("target", 500), ("reason", 300), ("url", 300), ("expires_at", 40))


def _copy_card_metadata(item: dict, question: dict) -> None:
    """Metadata kartu 14b.B2a yang ikut pulih saat dimuat ulang: ``kind``, teks pendek, ``detail`` dan ``diff`` utuh (N14b-1)."""
    if item.get("kind") in approval_card.KINDS:
        question["kind"] = item["kind"]
    if item.get("desktop_only") is True:
        question["desktop_only"] = True
    for key, limit in _CARD_TEXT_LIMITS + (("tainted_by", 200),):  # badge "untrusted" (34.15) bertahan setelah muat ulang
        if isinstance(item.get(key), str) and item[key].strip():
            question[key] = item[key].strip()[:limit]
    detail = item.get("detail")
    if isinstance(detail, dict) and detail.get("type") in approval_card.DETAIL_TYPES and isinstance(detail.get("text"), str):
        question["detail"] = {"type": detail["type"], "text": detail["text"][:approval_card.DETAIL_MAX_CHARS]}
        if isinstance(detail.get("language"), str):
            question["detail"]["language"] = detail["language"][:20]
    if isinstance(item.get("diff"), str) and item["diff"]:
        question["diff"] = item["diff"][:approval_card.DETAIL_MAX_CHARS]
    connect = item.get("connect")
    if item.get("kind") == approval_card.KIND_CONNECT and isinstance(connect, dict):
        question["connect"] = {
            key: connect[key]
            for key in ("server", "name", "host", "state", "missing_env", "transport", "command", "auth", "env", "api_hosts", "source", "reapproval")
            if key in connect
        }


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
            if call is None and isinstance(part, dict) and part.get("type") == "tool_call":
                call = part  # bentuk netral antar-provider: {"type": "tool_call", "name", "args"}
            args = call.get("args") if isinstance(call, dict) else None
            if isinstance(args, dict) and "questions" in args and isinstance(args["questions"], list):
                return args["questions"]
    return None


def save_pending_tool_call(
    conversation_id: str,
    tool_name: str,
    state: Dict[str, Any],
    *,
    expected_pending_id: Optional[str] = None,
    attempt_id: Optional[str] = None,
    questions: Optional[list] = None,
    side_chat_id: Optional[str] = None,
) -> str:
    """Buat generation checkpoint baru atau re-pause attempt yang masih berpagar.

    Identity kartu publik adalah ``id`` checkpoint. RPC selalu merotasinya,
    sehingga kartu yang tercache tidak dapat melanjutkan state baru pada binding
    conversation/parent/leaf yang sama.
    """

    expected_leaf = state.get("tree_expected_leaf_id")
    task_id = run_context.current().task_id
    if task_id:  # lanjutan memakai profil giliran ini, bukan pilihan saat kartu dijawab
        state[assembler.PROFILE_KEY] = assembler.context_profile()
    if (shown := run_context.current().outcome.get(tool_registry.SHOWN_KEY)) is not None:
        state[tool_registry.SHOWN_KEY] = shown  # lanjutan mendeklarasikan daftar yang sama (31e.8c2)
    if (chosen_tools := run_context.current().outcome.get(tool_registry.PLUGIN_TOOLS_KEY)) is not None:
        state[tool_registry.PLUGIN_TOOLS_KEY] = chosen_tools
    if task_id and not state.get("task_id"):
        state = {**state, "task_id": task_id}  # resume memakai id tugas yang sama (21.7-7, AB-07-14)
    tainted_by = run_context.turn_taint()
    held = state.get("tainted_by")
    weak = not (isinstance(held, str) and held.strip()) or held.startswith(run_context.EXTERNAL_TAINT)  # nilai kuat tidak pernah ditimpa
    if tainted_by and weak:
        state = {**state, "tainted_by": tainted_by}  # taint giliran (web/penyaring kanal) bertahan lewat jeda & resume (26b.9b S1)
    try:
        row = rpc.pending_tool_call_replace(
            conversation_id, tool_name, state, questions if questions is not None else extract_questions(state),
            expected_pending_id=expected_pending_id, attempt_id=attempt_id, expected_leaf=expected_leaf,
            side_chat_id=side_chat_id,
        )
    except Exception as exc:
        raise PendingResumeCapabilityUnavailable("pending_resume_generation_unavailable") from exc
    if row.get("outcome") != "replaced" or not row.get("id"):
        raise PendingGenerationChanged(str(row.get("outcome") or "unknown"))
    return str(row["id"])


def load_pending_tool_call(
    pending_id: str
) -> Optional[Dict[str, Any]]:
    """Ambil satu pending tool call; None kalau tidak ada."""

    return db.row("SELECT id, conversation_id, side_chat_id, tool_name, state FROM pending_tool_calls WHERE id = ?", (pending_id,))


def validate_answers(pending_id: str, answers: list) -> Optional[str]:
    """14b.B2g: pesan galat bila jawaban tidak cocok dengan kartu yang tersimpan, atau None bila layak diteruskan.

    Aturan: tidak lebih banyak jawaban daripada pertanyaan; tiap pilihan harus ``id`` atau label salah satu opsi; pertanyaan jawaban-bebas
    (``input_type``) tidak menerima pilihan. Kartu tersimpan tanpa daftar pertanyaan (versi lama) tidak divalidasi."""
    try:
        row = db.row("SELECT questions FROM pending_tool_calls WHERE id = ?", (pending_id,))
    except Exception:  # noqa: BLE001 - validasi tambahan tidak boleh menggagalkan jawaban yang sah
        return None
    questions = row.get("questions") if row else None
    if isinstance(questions, str):
        try:
            questions = json.loads(questions)
        except ValueError:
            return None
    if not isinstance(questions, list) or not questions:
        return None
    if len(answers) > len(questions):
        return "There are more answers than questions on this card."
    for index, answer in enumerate(answers):
        question = questions[index] if isinstance(questions[index], dict) else {}
        selected = answer.get("selected") if isinstance(answer, dict) else None
        selected = selected if isinstance(selected, list) else []
        if question.get("input_type") and selected:
            return "This question takes a typed answer, not a choice."
        options = [option for option in question.get("options") or [] if isinstance(option, dict)]
        if not selected or not options:
            continue
        valid = {str(option.get("id")) for option in options if option.get("id")} | {str(option.get("label")) for option in options}
        unknown = [value for value in selected if value not in valid]
        if unknown:
            return "That choice is not one of the options on this card."
        if not question.get("multiSelect") and not question.get("rank") and len(selected) > 1:
            return "Choose only one option."
    return None


def load_pending_receipt(pending_id: str) -> Optional[dict]:
    """Ambil hasil kanonik untuk retry HTTP setelah finalisasi sudah commit."""
    try:
        found = db.row(
            "SELECT response FROM pending_tool_call_receipts WHERE pending_id = ? ORDER BY created_at DESC LIMIT 1",
            (pending_id,))
    except Exception as exc:
        raise PendingResumeCapabilityUnavailable("pending_resume_generation_unavailable") from exc
    if not found:
        return None
    response = found.get("response")
    return response if isinstance(response, dict) else None


_ACTION_RESULT_TTL = "-2 days"


def load_action_result(pending_id: Optional[str]) -> Optional[Dict[str, Any]]:
    """Hasil tindakan yang SUDAH dijalankan untuk checkpoint ini (AB-02-01), atau None. Tidak pernah melempar: galat = None (tindakan dijalankan seperti biasa)."""
    if not pending_id:
        return None
    try:
        found = db.row("SELECT result FROM pending_action_results WHERE pending_id = ?", (pending_id,))
        value = json.loads(found["result"]) if found else None
    except Exception as exc:  # noqa: BLE001
        logger.warning("hasil tindakan tersimpan tidak terbaca (%s)", type(exc).__name__)
        return None
    return value if isinstance(value, dict) else None


def save_action_result(pending_id: Optional[str], conversation_id: Optional[str], tool: str, result: Dict[str, Any]) -> None:
    """Catat hasil tindakan segera setelah dijalankan, sebelum model dipanggil lagi. Gagal = dicatat saja (jangan menggagalkan giliran)."""
    if not pending_id or not conversation_id:
        return
    try:
        db.execute("DELETE FROM pending_action_results WHERE created_at < strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now', ?)", (_ACTION_RESULT_TTL,))
        db.execute(
            "INSERT OR IGNORE INTO pending_action_results (pending_id, conversation_id, tool, result) VALUES (?, ?, ?, ?)",
            (pending_id, conversation_id, tool, json.dumps(result, default=str)),
        )
    except Exception as exc:  # noqa: BLE001
        logger.warning("hasil tindakan tidak tersimpan (%s)", type(exc).__name__)


def mark_action_started(pending_id: Optional[str], conversation_id: Optional[str], tool: str) -> bool:
    """11.2zc write-ahead: catat SEBELUM tool dijalankan. False = gagal menulis (tool TIDAK boleh dijalankan). Tanpa pending_id: True (tak ada Retry)."""
    if not pending_id or not conversation_id:
        return True
    try:
        db.execute("DELETE FROM pending_action_starts WHERE created_at < strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now', ?)", (_ACTION_RESULT_TTL,))
        db.execute("INSERT OR IGNORE INTO pending_action_starts (pending_id, conversation_id, tool) VALUES (?, ?, ?)", (pending_id, conversation_id, tool))
        return True
    except Exception as exc:  # noqa: BLE001
        logger.warning("penanda eksekusi tidak tersimpan (%s)", type(exc).__name__)
        return False


def action_started(pending_id: Optional[str]) -> bool:
    """True bila penanda write-ahead ada. Galat baca = True (anggap tidak pasti: lebih aman daripada menjalankan ulang)."""
    if not pending_id:
        return False
    try:
        return db.row("SELECT 1 AS x FROM pending_action_starts WHERE pending_id = ?", (pending_id,)) is not None
    except Exception as exc:  # noqa: BLE001
        logger.warning("penanda eksekusi tidak terbaca (%s)", type(exc).__name__)
        return True


class ResumeInProgress(Exception):
    """Baris jeda sedang diproses attempt lain yang lease-nya masih aktif (Phase 284, HTTP 409)."""


class PendingBranchChanged(Exception):
    """Checkpoint diganti setelah validasi; klaim tidak menyentuh binding yang baru."""


class PendingGenerationChanged(Exception):
    """Generation lama atau turn normal yang kalah tidak boleh mengganti checkpoint sekarang."""


class PendingResumeCapabilityUnavailable(Exception):
    """Operasi checkpoint ke database lokal gagal; tidak ada fallback mutasi lama."""


def _lease_seconds() -> int:
    try:
        return max(30, int(os.getenv("PENDING_RESUME_LEASE_SECONDS", "300")))
    except ValueError:
        return 300


def claim_pending_tool_call(
    pending_id: str, *, conversation_id: str, expected_tree: Optional[dict] = None, side_chat_id: Optional[str] = None
) -> Optional[Dict[str, Any]]:
    """Klaim atomik lewat ``store.rpc``; tidak pernah kembali ke DELETE/upsert legacy."""

    try:
        row = rpc.pending_tool_call_claim(
            conversation_id, pending_id,
            expected_parent=expected_tree.get("tree_parent_id") if expected_tree else None,
            expected_leaf=expected_tree.get("tree_expected_leaf_id") if expected_tree else None,
            lease_seconds=_lease_seconds(),
            side_chat_id=side_chat_id,
        )
    except Exception as exc:
        raise PendingResumeCapabilityUnavailable("pending_resume_generation_unavailable") from exc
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


def extend_pending_tool_lease(conversation_id: str, pending_id: str, attempt_id: Optional[str]) -> bool:
    """Heartbeat: jawaban lanjutan yang lebih lama dari lease tidak lagi gagal disimpan sebagai ``stale`` (21.7-9, G-02). Tidak pernah melempar."""
    if not (conversation_id and pending_id and attempt_id):
        return False
    try:
        return rpc.pending_tool_call_extend(conversation_id, pending_id, attempt_id, _lease_seconds())
    except Exception as exc:  # noqa: BLE001
        logger.warning("perpanjangan lease gagal: %s", type(exc).__name__)
        return False


async def lease_heartbeat(conversation_id: str, pending_id: str, attempt_id: Optional[str]) -> None:
    """Perpanjang lease tiap sepertiga masa lease sampai dibatalkan; berhenti sendiri bila lease sudah bukan milik attempt ini."""
    import asyncio

    interval = max(10.0, _lease_seconds() / 3)
    while True:
        await asyncio.sleep(interval)
        if not await asyncio.to_thread(extend_pending_tool_lease, conversation_id, pending_id, attempt_id):
            return


def release_pending_tool_call(conversation_id: str, pending_id: str, attempt_id: Optional[str]) -> bool:
    """Kembalikan baris yang diklaim attempt ini ke `pending` (gagal sebelum jawaban tersimpan). Fencing: hanya attempt yang
    sama yang boleh melepas. Tanpa `attempt_id` (jalur DELETE lama) tidak ada yang bisa dikembalikan."""

    if not attempt_id:
        return False
    try:
        return rpc.pending_tool_call_release(conversation_id, pending_id, attempt_id)
    except Exception as exc:
        raise PendingResumeCapabilityUnavailable("pending_resume_generation_unavailable") from exc


def finalize_pending_tool_call(
    conversation_id: str, pending_id: str, attempt_id: str,
    expected_leaf_id: Optional[str], message: dict, receipt: dict, *, unread: bool,
    side_chat_id: Optional[str] = None,
) -> dict:
    """Simpan pesan, CAS leaf, receipt, hapus checkpoint dan status dalam satu transaksi."""

    try:
        return rpc.pending_tool_call_finalize(
            conversation_id, pending_id, attempt_id, expected_leaf_id, message, receipt,
            unread=unread, side_chat_id=side_chat_id)
    except Exception as exc:
        raise PendingResumeCapabilityUnavailable("pending_resume_generation_unavailable") from exc


def delete_pending_tool_call(pending_id: str) -> None:
    """Hapus satu pending tool call -- dipanggil setelah berhasil di-resume,
    supaya tidak bisa dipakai ulang/dobel."""

    db.execute("DELETE FROM pending_tool_calls WHERE id = ?", (pending_id,))
