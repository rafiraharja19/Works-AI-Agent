"""Pengganti RPC Postgres sebagai fungsi Python bertransaksi di atas SQLite.

Tiap fungsi berjalan dalam satu ``store.db.transaction()`` (``BEGIN IMMEDIATE`` = penulis serial, setara ``FOR UPDATE``
pada versi Postgres). Tidak ada ``user_id``: aplikasi satu pengguna. Hasil berbentuk dict seperti baris RPC aslinya.
"""

from __future__ import annotations

from typing import Any, Optional, Sequence

from store import db

CHECKPOINT_STATUSES = (
    "planning", "searching", "reading", "noting", "reconciling", "synthesizing", "quality", "persisting",
)


class PendingFinalizeLeafChanged(RuntimeError):
    """Daun aktif berubah di tengah finalisasi; seluruh transaksi dibatalkan (setara RAISE P0001)."""


# --- pohon percakapan ----------------------------------------------------------------------------------------------


def conversation_active_path(conversation_id: str) -> list[dict[str, Any]]:
    """Jalur akar -> daun aktif, dengan ``sibling_index``/``sibling_count`` dari SEMUA pesan percakapan."""
    return db.rows(
        """
        WITH RECURSIVE path AS (
          SELECT m.*, 1 AS depth
            FROM messages AS m JOIN conversations AS c ON c.id = m.conversation_id AND c.active_leaf_id = m.id
           WHERE c.id = :cid
          UNION ALL
          SELECT parent.*, path.depth + 1
            FROM messages AS parent JOIN path ON parent.id = path.parent_id AND parent.conversation_id = path.conversation_id
           WHERE path.depth < 5000
        )
        SELECT path.id, path.conversation_id, path.parent_id, path.role, path.content, path.artifacts, path.segments, path.tool_activity, path.reasoning,
               path.web_sources, path.response_protocol_version, path.created_at, path.side_card, path.route,
               path.input_tokens, path.output_tokens, path.cost_usd, path.fallback_from, path.duration_ms, path.final_status, path.error_code, path.model_switches, path.context_log,
               (SELECT count(*) FROM messages AS s
                 WHERE s.conversation_id = path.conversation_id AND s.parent_id IS path.parent_id
                   AND (s.created_at, s.id) <= (path.created_at, path.id)) AS sibling_index,
               (SELECT count(*) FROM messages AS s
                 WHERE s.conversation_id = path.conversation_id AND s.parent_id IS path.parent_id) AS sibling_count
          FROM path ORDER BY path.depth DESC
        """,
        {"cid": conversation_id},
    )


def advance_active_leaf(conversation_id: str, expected: Optional[str], new: str) -> bool:
    """CAS daun aktif: berhasil hanya bila daun saat ini == ``expected`` (None = belum ada) dan ``new`` ada di percakapan."""
    with db.transaction() as conn:
        cursor = conn.execute(
            "UPDATE conversations SET active_leaf_id = ? WHERE id = ? AND active_leaf_id IS ? "
            "AND EXISTS (SELECT 1 FROM messages WHERE id = ? AND conversation_id = ?)",
            (new, conversation_id, expected, new, conversation_id),
        )
        return cursor.rowcount > 0


def set_active_branch(conversation_id: str, message_id: str) -> Optional[str]:
    """Pindah ke cabang di bawah ``message_id``: daun terbaru di subpohonnya. None bila percakapan/pesan tidak ada."""
    with db.transaction() as conn:
        if conn.execute("SELECT 1 FROM conversations WHERE id = ?", (conversation_id,)).fetchone() is None:
            return None
        if conn.execute(
            "SELECT 1 FROM messages WHERE id = ? AND conversation_id = ?", (message_id, conversation_id)
        ).fetchone() is None:
            return None
        found = conn.execute(
            """
            WITH RECURSIVE subtree AS (
              SELECT m.id, m.conversation_id, m.created_at FROM messages AS m
               WHERE m.id = :mid AND m.conversation_id = :cid
              UNION ALL
              SELECT child.id, child.conversation_id, child.created_at
                FROM messages AS child
                JOIN subtree ON child.parent_id = subtree.id AND child.conversation_id = subtree.conversation_id
            )
            SELECT s.id FROM subtree AS s
             WHERE NOT EXISTS (
               SELECT 1 FROM messages AS child WHERE child.conversation_id = s.conversation_id AND child.parent_id = s.id)
             ORDER BY s.created_at DESC, s.id DESC LIMIT 1
            """,
            {"mid": message_id, "cid": conversation_id},
        ).fetchone()
        leaf = found["id"] if found else None
        conn.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (leaf, conversation_id))
        return leaf


def reset_stale_ai_status(max_age_minutes: float = 15) -> int:
    """Kembalikan ``generating`` yang basi ke ``idle`` (``awaiting_input`` sengaja tidak disapu); mengembalikan jumlah baris."""
    with db.transaction() as conn:
        return conn.execute(
            "UPDATE conversations SET ai_status = 'idle' WHERE ai_status = 'generating' AND ai_status_at < ?",
            (db.now_iso(-float(max_age_minutes) * 60),),
        ).rowcount


# --- pending tool call (checkpoint ask_user) -----------------------------------------------------------------------


def _text(value: Any) -> Optional[str]:
    return None if value is None else str(value)


def _claim_row(outcome: str, pending: Optional[dict] = None, *, conversation_id: Optional[str] = None,
               receipt: Any = None) -> dict[str, Any]:
    pending = pending or {}
    return {
        "outcome": outcome,
        "id": pending.get("id"),
        "conversation_id": pending.get("conversation_id") or conversation_id,
        "side_chat_id": pending.get("side_chat_id"),
        "tool_name": pending.get("tool_name"),
        "state": pending.get("state"),
        "attempt_id": pending.get("attempt_id"),
        "lease_expires_at": pending.get("lease_expires_at"),
        "receipt": receipt,
    }


def pending_tool_call_claim(
    conversation_id: str, pending_id: str, expected_parent: Optional[str] = None,
    expected_leaf: Optional[str] = None, lease_seconds: int = 300,
    *, side_chat_id: Optional[str] = None,
) -> dict[str, Any]:
    """Klaim atomik pending -> running dengan ``attempt_id`` + lease. Klaim ganda saat lease aktif -> ``running``."""
    with db.transaction() as conn:
        receipt = db.row(
            "SELECT response FROM pending_tool_call_receipts WHERE pending_id = ? AND conversation_id = ? "
            "ORDER BY created_at DESC LIMIT 1", (pending_id, conversation_id))
        if receipt is not None:
            return _claim_row("finalized", conversation_id=conversation_id, receipt=receipt["response"])
        conversation = db.row("SELECT active_leaf_id FROM conversations WHERE id = ?", (conversation_id,))
        if conversation is None:
            return _claim_row("not_found")
        pending = db.row("SELECT * FROM pending_tool_calls WHERE id = ? AND conversation_id = ?", (pending_id, conversation_id))
        if pending is None:
            if expected_leaf is not None and conversation["active_leaf_id"] != expected_leaf:
                return _claim_row("branch_changed", conversation_id=conversation_id)
            return _claim_row("not_found")
        pending_side_chat_id = pending.get("side_chat_id")
        if side_chat_id is not None and pending_side_chat_id != side_chat_id:
            return _claim_row("not_found")
        if pending_side_chat_id is not None:
            if db.row("SELECT id FROM side_chats WHERE id = ? AND conversation_id = ?", (pending_side_chat_id, conversation_id)) is None:
                return _claim_row("not_found")
        else:
            if expected_leaf is not None and conversation["active_leaf_id"] != expected_leaf:
                return _claim_row("branch_changed", conversation_id=conversation_id)
            state = pending["state"] if isinstance(pending["state"], dict) else {}
            if expected_parent is not None and (
                _text(state.get("tree_parent_id")) != _text(expected_parent)
                or _text(state.get("tree_expected_leaf_id")) != _text(expected_leaf)
            ):
                return _claim_row("branch_changed", pending)
        if pending["status"] == "running" and pending["lease_expires_at"] and pending["lease_expires_at"] >= db.now_iso():
            return _claim_row("running", pending)
        lease = max(30, min(int(lease_seconds), 3600))
        conn.execute(
            "UPDATE pending_tool_calls SET status = 'running', attempt_id = ?, lease_expires_at = ? WHERE id = ?",
            (db.new_id(), db.now_iso(lease), pending["id"]),
        )
        return _claim_row("claimed", db.row("SELECT * FROM pending_tool_calls WHERE id = ?", (pending["id"],)))


def pending_tool_call_replace(
    conversation_id: str, tool_name: str, state: dict, questions: Optional[list],
    expected_pending_id: Optional[str] = None, attempt_id: Optional[str] = None,
    expected_leaf: Optional[str] = None, *, side_chat_id: Optional[str] = None,
) -> dict[str, Any]:
    """Buat checkpoint baru, atau ganti generation yang sedang ``running`` oleh attempt ini. Selalu id baru."""
    with db.transaction() as conn:
        if side_chat_id is not None:
            if db.row("SELECT id FROM side_chats WHERE id = ? AND conversation_id = ?", (side_chat_id, conversation_id)) is None:
                return {"outcome": "branch_changed", "id": None}
            pending = db.row("SELECT * FROM pending_tool_calls WHERE side_chat_id = ?", (side_chat_id,))
        else:
            conversation = db.row("SELECT active_leaf_id FROM conversations WHERE id = ?", (conversation_id,))
            if conversation is None or (expected_leaf is not None and conversation["active_leaf_id"] != expected_leaf):
                return {"outcome": "branch_changed", "id": None}
            pending = db.row("SELECT * FROM pending_tool_calls WHERE conversation_id = ? AND side_chat_id IS NULL", (conversation_id,))
        new_id = db.new_id()
        questions_json = None if questions is None else db.dumps(questions)
        if expected_pending_id is None:
            if pending is not None:
                return {"outcome": "generation_exists", "id": pending["id"]}
            conn.execute(
                "INSERT INTO pending_tool_calls (id, conversation_id, side_chat_id, tool_name, state, questions, status) "
                "VALUES (?, ?, ?, ?, ?, ?, 'pending')",
                (new_id, conversation_id, side_chat_id, tool_name, db.dumps(state), questions_json),
            )
        else:
            if (
                pending is None or pending["id"] != expected_pending_id or pending["attempt_id"] != attempt_id
                or pending["status"] != "running" or not pending["lease_expires_at"]
                or pending["lease_expires_at"] < db.now_iso()
            ):
                return {"outcome": "stale", "id": None}
            conn.execute(
                "UPDATE pending_tool_calls SET id = ?, tool_name = ?, state = ?, questions = ?, "
                "status = 'pending', attempt_id = NULL, lease_expires_at = NULL WHERE id = ?",
                (new_id, tool_name, db.dumps(state), questions_json, pending["id"]),
            )
        if side_chat_id is None:
            conn.execute("UPDATE conversations SET ai_status = 'awaiting_input', unread = 0 WHERE id = ?", (conversation_id,))
        return {"outcome": "replaced", "id": new_id}


def pending_tool_call_extend(conversation_id: str, pending_id: str, attempt_id: str, lease_seconds: int = 300) -> bool:
    """Perpanjang lease attempt yang masih memegang baris (``running``, ``attempt_id`` sama, lease belum lewat). False bila sudah bukan miliknya."""
    lease = max(30, min(int(lease_seconds), 3600))
    return db.execute(
        "UPDATE pending_tool_calls SET lease_expires_at = ? WHERE id = ? AND conversation_id = ? AND attempt_id = ? AND status = 'running' "
        "AND lease_expires_at IS NOT NULL AND lease_expires_at >= ?",
        (db.now_iso(lease), pending_id, conversation_id, attempt_id, db.now_iso()),
    ).rowcount > 0


def pending_tool_call_release(conversation_id: str, pending_id: str, attempt_id: str) -> bool:
    """Kembalikan baris yang diklaim attempt ini ke ``pending`` (fencing lewat ``attempt_id``)."""
    with db.transaction() as conn:
        pending = db.row("SELECT side_chat_id FROM pending_tool_calls WHERE id = ? AND conversation_id = ?", (pending_id, conversation_id))
        if pending is None or conn.execute("SELECT 1 FROM conversations WHERE id = ?", (conversation_id,)).fetchone() is None:
            return False
        released = conn.execute(
            "UPDATE pending_tool_calls SET status = 'pending', attempt_id = NULL, lease_expires_at = NULL "
            "WHERE id = ? AND conversation_id = ? AND attempt_id = ? AND status = 'running'",
            (pending_id, conversation_id, attempt_id),
        ).rowcount > 0
        if released and pending.get("side_chat_id") is None:
            conn.execute("UPDATE conversations SET ai_status = 'awaiting_input', unread = 0 WHERE id = ?", (conversation_id,))
        return released


def pending_tool_call_finalize(
    conversation_id: str, pending_id: str, attempt_id: str, expected_leaf: Optional[str],
    message: Optional[dict], receipt: dict, unread: bool = True,
    *, side_chat_id: Optional[str] = None,
) -> dict[str, Any]:
    """Simpan pesan asisten, CAS daun, receipt, hapus checkpoint, dan set status ``idle`` dalam satu transaksi.

    Untuk side chat (``side_chat_id`` terisi), jawaban ditulis ke ``side_chats.messages`` dan receipt memakai
    ``side_chat_id`` tanpa menyentuh tabel ``messages`` atau ``ai_status`` percakapan induk (Fase 34.1 D-1).
    Key bernilai JSON null pada ``message`` dibuang sebelum dipetakan ke kolom (constraint array menolak JSON null).
    """
    payload = {key: value for key, value in (message or {}).items() if value is not None}
    with db.transaction() as conn:
        existing = db.row(
            "SELECT response FROM pending_tool_call_receipts WHERE pending_id = ? AND conversation_id = ? "
            "ORDER BY created_at DESC LIMIT 1", (pending_id, conversation_id))
        if existing is not None:
            return {"outcome": "finalized", "message_id": None, "receipt": existing["response"]}
        pending = db.row("SELECT * FROM pending_tool_calls WHERE id = ? AND conversation_id = ?", (pending_id, conversation_id))
        if (
            pending is None or pending["attempt_id"] != attempt_id or pending["status"] != "running"
            or not pending["lease_expires_at"] or pending["lease_expires_at"] < db.now_iso()
        ):
            return {"outcome": "stale", "message_id": None, "receipt": None}
        eff_side_chat_id = side_chat_id or pending.get("side_chat_id")
        if eff_side_chat_id is not None:
            import side_chat

            if db.row("SELECT id FROM side_chats WHERE id = ? AND conversation_id = ?", (eff_side_chat_id, conversation_id)) is None:
                return {"outcome": "stale", "message_id": None, "receipt": None}
            if str(payload.get("content") or "").strip():
                side_chat.append_message_conn(conn, conversation_id, eff_side_chat_id, {"role": "assistant", **payload})
            final_receipt = {**receipt, "message_id": None, "side_chat_id": eff_side_chat_id}
            conn.execute(
                "INSERT INTO pending_tool_call_receipts (pending_id, attempt_id, conversation_id, message_id, side_chat_id, response, created_at) "
                "VALUES (?, ?, ?, NULL, ?, ?, ?)",
                (pending_id, attempt_id, conversation_id, eff_side_chat_id, db.dumps(final_receipt), db.now_iso()),
            )
            conn.execute("DELETE FROM pending_tool_calls WHERE id = ?", (pending_id,))
            return {"outcome": "finalized", "message_id": None, "side_chat_id": eff_side_chat_id, "receipt": final_receipt}
        conversation = db.row("SELECT active_leaf_id FROM conversations WHERE id = ?", (conversation_id,))
        if conversation is None or (expected_leaf is not None and conversation["active_leaf_id"] != expected_leaf):
            return {"outcome": "stale", "message_id": None, "receipt": None}
        optional = {
            key: payload[key]
            for key in ("model", "route", "stages", "artifacts", "sources", "web_sources", "images", "attachments", "segments", "tool_activity", "reasoning", "duration_ms", "fallback_from", "final_status", "model_switches", "context_log")
            if payload.get(key) not in (None, "")
        }
        stored = db.insert("messages", {
            "conversation_id": conversation_id, "role": "assistant", "content": payload.get("content") or "",
            **optional,
            "response_protocol_version": int(payload.get("response_protocol_version") or 1),
            "parent_id": payload.get("parent_id") or None,
            "created_at": db.now_iso(),
        })
        if expected_leaf is not None:
            moved = conn.execute(
                "UPDATE conversations SET active_leaf_id = ? WHERE id = ? AND active_leaf_id IS ?",
                (stored["id"], conversation_id, expected_leaf),
            ).rowcount
            if not moved:
                raise PendingFinalizeLeafChanged("pending finalize leaf changed")
        final_receipt = {**receipt, "message_id": stored["id"]}
        conn.execute(
            "INSERT INTO pending_tool_call_receipts (pending_id, attempt_id, conversation_id, message_id, side_chat_id, response, created_at) "
            "VALUES (?, ?, ?, ?, NULL, ?, ?)",
            (pending_id, attempt_id, conversation_id, stored["id"], db.dumps(final_receipt), db.now_iso()),
        )
        conn.execute("DELETE FROM pending_tool_calls WHERE id = ?", (pending_id,))
        conn.execute(
            "UPDATE conversations SET ai_status = 'idle', unread = ?, last_message_at = ? WHERE id = ?",
            (int(bool(unread)), db.now_iso(), conversation_id),
        )
        return {"outcome": "finalized", "message_id": stored["id"], "receipt": final_receipt}
