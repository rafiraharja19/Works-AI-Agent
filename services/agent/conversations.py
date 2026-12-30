"""Percakapan dan pesan di SQLite lokal (``store``).

Aplikasi satu pengguna: tidak ada kepemilikan per pengguna.
"""

import sqlite3
from typing import Any, Optional

from fastapi import HTTPException

from store import db, rpc

_MESSAGE_FIELDS = (
    "id, conversation_id, parent_id, role, content, artifacts, segments, web_sources, "
    "response_protocol_version, created_at, attachments, model, route, stages, images, sources, model_switches"
)


def get_or_create_conversation(
    conversation_id: Optional[str],
    *,
    team_id: Optional[str] = None,
    bot_id: Optional[str] = None,
    work_folder: Optional[str] = None,
) -> dict:
    """Ambil percakapan milik user atau buat percakapan baru. ``work_folder`` (38.2n) sudah harus lolos gerbang folder."""

    if conversation_id:
        fields = "id, running_summary, summary_upto, compact_upto, model_override, title, archived, team_id, bot_id, engine_id, engine_model"
        from tree_mode import enabled as tree_enabled
        if tree_enabled():
            fields += ", active_leaf_id, summary_leaf_id"
        found = db.row(f"SELECT {fields} FROM conversations WHERE id = ?", (conversation_id,))

        if found is None:
            raise HTTPException(
                status_code=404,
                detail="Conversation not found.",
            )

        return found

    try:
        import run_context

        rc = run_context.current()
        resolved_team = team_id or rc.team_id or "umum"
        resolved_bot = bot_id if bot_id is not None else rc.bot_id
        payload: dict[str, Any] = {"origin_channel": run_context.current_origin_channel(), "team_id": resolved_team}
        if resolved_bot is not None:
            payload["bot_id"] = resolved_bot
        if work_folder:
            payload["work_folder"] = work_folder  # satu baris dengan pembuatan: giliran pertama sudah berjalan di folder itu
        created = db.insert("conversations", payload)  # kanal & tim yang membuka percakapan (14b.B1b, 35.4)
        if work_folder:
            from store import audit

            audit.record("work_folder", "admin", "executed", summary="folder kerja percakapan baru dipilih", detail={"path": work_folder}, conversation_id=created["id"], actor="user")
        try:
            import work_mode

            work_mode.inherit_for_new(created["id"], run_context.current().channel)  # mode terakhir (Fase 18.1); kanal jauh selalu manual
            created = {**created, "work_mode": work_mode.get(created["id"])}
        except Exception:  # noqa: BLE001 - pewarisan mode tidak boleh menggagalkan pembuatan percakapan
            pass
        return created
    except sqlite3.Error as exc:
        raise HTTPException(status_code=500, detail="Could not create a new conversation.") from exc


def get_recent_messages(conversation_id: str, limit: int) -> list:
    """Ambil pesan terbaru dari database lokal dalam urutan kronologis."""

    from tree_mode import enabled as tree_enabled
    if tree_enabled():
        rows = get_active_path(conversation_id)
        rows = rows[-limit:] if limit > 0 else rows
        return [_history_row(row) for row in rows]

    rows = db.rows(
        "SELECT id, role, content, created_at, side_card, route FROM messages WHERE conversation_id = ? "
        "ORDER BY created_at DESC, id DESC LIMIT ?",
        (conversation_id, max(limit, 0)),
    )
    rows.reverse()
    return [_history_row(row) for row in rows]


def _history_row(row: dict) -> dict:
    import side_proposals

    return side_proposals.history_turn(row)  # kartu "From side chat" (D-12) dirender dari side_card


def get_active_path(conversation_id: str) -> list[dict]:
    """Jalur akar→daun aktif; dipakai hanya setelah tree_mode aktif."""

    return rpc.conversation_active_path(conversation_id)


def get_path_to_message(conversation_id: str, message_id: str) -> list[dict]:
    """Bangun jalur akar→message dari parent_id, tanpa memilih berdasarkan waktu."""

    rows = db.rows(f"SELECT {_MESSAGE_FIELDS} FROM messages WHERE conversation_id = ?", (conversation_id,))
    by_id = {str(row["id"]): row for row in rows}
    path: list[dict] = []
    current = by_id.get(str(message_id))
    for _ in range(5000):
        if current is None:
            break
        path.append(current)
        parent_id = current.get("parent_id")
        current = by_id.get(str(parent_id)) if parent_id else None
    if not path or str(path[0].get("id")) != str(message_id):
        raise HTTPException(status_code=404, detail="Conversation or message not found.")
    path.reverse()
    return path


def save_conversation_summary(conversation_id: str, summary: str, summary_upto: str, summary_leaf_id: Optional[str] = None) -> None:
    """Simpan ringkasan ke kolom existing ``running_summary``/``summary_upto`` (hanya untuk percakapan milik user)."""

    payload: dict[str, Any] = {"running_summary": summary, "summary_upto": summary_upto}
    if summary_leaf_id is not None:
        payload["summary_leaf_id"] = summary_leaf_id
    assignments = ", ".join(f"{column} = ?" for column in payload)
    db.execute(f"UPDATE conversations SET {assignments} WHERE id = ?", (*payload.values(), conversation_id))


def set_engine(conversation_id: str, engine_id: Optional[str], model: Optional[str]) -> None:
    db.execute("UPDATE conversations SET engine_id = ?, engine_model = ? WHERE id = ?", (engine_id, model, conversation_id))


def set_model_override(conversation_id: str, model: Optional[str]) -> None:
    """Simpan model pilihan untuk percakapan ini (None = otomatis)."""

    db.execute("UPDATE conversations SET model_override = ? WHERE id = ?", (model, conversation_id))


def set_compact_upto(conversation_id: str, compact_upto: str) -> None:
    """Geser batas kompaksi (15.3-c): pesan dengan ``created_at`` <= batas ini tercakup ringkasan dan tidak lagi dikirim sebagai riwayat."""

    db.execute("UPDATE conversations SET compact_upto = ? WHERE id = ?", (compact_upto, conversation_id))


def get_owned_message(
    conversation_id: str,
    message_id: str,
) -> dict:
    """Ambil pesan dari percakapan milik user tanpa membocorkan keberadaan data."""

    not_found_detail = "Conversation or message not found."
    if db.row("SELECT id FROM conversations WHERE id = ?", (conversation_id,)) is None:
        raise HTTPException(status_code=404, detail=not_found_detail)

    message = db.row(
        f"SELECT {_MESSAGE_FIELDS} FROM messages WHERE id = ? AND conversation_id = ?",
        (message_id, conversation_id),
    )

    if message is None:
        raise HTTPException(status_code=404, detail=not_found_detail)

    return message


USAGE_COLUMNS = ("input_tokens", "output_tokens", "cost_usd", "fallback_from", "duration_ms", "final_status", "error_code", "model_switches", "context_log")


def insert_message(
    conversation_id: str,
    role: str,
    content: str,
    model: Optional[str] = None,
    route: Optional[str] = None,
    stages: Optional[list] = None,
    artifacts: Optional[list] = None,
    sources: Optional[list] = None,
    web_sources: Optional[list] = None,
    images: Optional[list] = None,
    attachments: Optional[list] = None,
    segments: Optional[list] = None,
    response_protocol_version: Optional[int] = None,
    parent_id: Optional[str] = None,
    origin: Optional[str] = None,
    usage: Optional[dict] = None,
    tool_activity: Optional[list] = None,
    reasoning: Optional[str] = None,
    reasoning_duration_ms: Optional[int] = None,
    reasoning_text_offset: Optional[int] = None,
) -> dict:
    payload = {"conversation_id": conversation_id, "role": role, "content": content}
    if usage:  # 14b.B3g: pemakaian dan hasil akhir giliran (input_tokens, output_tokens, cost_usd, fallback_from, duration_ms, final_status, error_code)
        payload.update({key: value for key, value in usage.items() if key in USAGE_COLUMNS and value is not None})
    if reasoning:  # 14b.B4c
        payload["reasoning"] = db.pack_reasoning(reasoning, reasoning_duration_ms, reasoning_text_offset)  # R4a: durasi dan posisi ikut di kolom yang sama
    if tool_activity:  # 14b.B4a
        payload["tool_activity"] = tool_activity
    if origin is not None:
        payload["origin"] = origin

    if model is not None:
        payload["model"] = model
    if route is not None:
        payload["route"] = route
    if stages is not None:
        payload["stages"] = stages
    if artifacts is not None:
        payload["artifacts"] = artifacts
    if sources is not None:
        payload["sources"] = sources
    if web_sources is not None:
        payload["web_sources"] = web_sources
    if images is not None:
        payload["images"] = images
    if attachments is not None:
        payload["attachments"] = attachments
    # Protokol v2 (Phase 10): dual-write; baris v1 tidak mengirim kolom ini sehingga default DB (versi 1, segments NULL) berlaku.
    if segments is not None:
        payload["segments"] = segments
    if response_protocol_version is not None:
        payload["response_protocol_version"] = response_protocol_version
    if parent_id is not None:
        payload["parent_id"] = parent_id

    return db.insert("messages", payload)


def advance_active_leaf(conversation_id: str, expected_parent_id: Optional[str], new_message_id: str) -> bool:
    """CAS leaf aktif; False berarti pengguna sudah berpindah cabang."""

    return rpc.advance_active_leaf(conversation_id, expected_parent_id, new_message_id)


def set_active_branch(conversation_id: str, message_id: str) -> Optional[str]:
    leaf = rpc.set_active_branch(conversation_id, message_id)
    return str(leaf) if leaf else None


def fork_conversation_from_message(conversation: dict, message_id: str, *, max_messages: int = 500) -> dict:
    """Salin jalur akar→message sebagai percakapan baru milik user yang sama.

    Payload message (artifact, segmen, sumber web, protocol version dan
    attachments JSON) dipertahankan. Metadata ``chat_files`` sengaja tidak
    diduplikasi: satu blob terikat lifecycle source dan menyalin referensi
    tanpa FK baru akan membuat retensi source dapat menghapus blob fork.
    """

    if conversation.get("archived"):
        raise HTTPException(status_code=409, detail={"code": "conversation_archived", "message": "An archived conversation cannot be forked."})
    source_path = get_path_to_message(conversation["id"], message_id)
    if len(source_path) > max_messages:
        raise HTTPException(status_code=413, detail={"code": "fork_path_too_long", "message": f"The fork path exceeds the limit of {max_messages} messages."})
    title = f"Branch of {conversation.get('title') or 'conversation'}"
    target = db.insert(
        "conversations",
        {
            "title": title, "forked_from_id": conversation["id"], "forked_from_title": conversation.get("title"),
            # 31d.1: asal dan ikatan ikut, supaya salinan percakapan dari email/webhook tidak pernah Full access.
            **db.row("SELECT origin_channel, team_id, bot_id FROM conversations WHERE id = ?", (conversation["id"],)),
        },
    )
    id_map: dict[str, str] = {}
    expected: Optional[str] = None
    for source in source_path:
        copied = insert_message(
            conversation_id=target["id"], role=source["role"], content=source.get("content") or "",
            model=source.get("model"), route=source.get("route"), stages=source.get("stages"),
            artifacts=source.get("artifacts"), sources=source.get("sources"), web_sources=source.get("web_sources"),
            images=source.get("images"), attachments=source.get("attachments"), segments=source.get("segments"),
            response_protocol_version=source.get("response_protocol_version"),
            parent_id=id_map.get(str(source.get("parent_id"))),
        )
        id_map[str(source["id"])] = copied["id"]
        advance_active_leaf(target["id"], expected, copied["id"])
        expected = copied["id"]
    touch_conversation(target["id"])
    return {"conversation": target, "path": get_active_path(target["id"]), "attachments_copied": False}


def unarchive_conversation(conversation_id: str) -> None:
    """Phase 284 M5: pesan PENGGUNA baru di percakapan terarsip memulihkannya (jawaban asisten/status/judul tidak)."""

    db.execute("UPDATE conversations SET archived = 0 WHERE id = ? AND archived = 1", (conversation_id,))


def touch_conversation(conversation_id: str) -> None:
    """Update last_message_at (trigger DB mengurus updated_at)."""

    db.execute("UPDATE conversations SET last_message_at = ? WHERE id = ?", (db.now_iso(), conversation_id))


def set_conversation_title(conversation_id: str, title: str) -> None:
    """Simpan judul percakapan hasil auto-title (best-effort, dipanggil
    setelah giliran pertama selesai)."""

    db.execute("UPDATE conversations SET title = ? WHERE id = ?", (title, conversation_id))
