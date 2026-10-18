"""Percakapan dan pesan di SQLite lokal (``store``).

Parameter ``user_id`` dipertahankan agar pemanggil tidak berubah, tetapi tidak dipakai: aplikasi satu pengguna
dan Fase 1b menghapus auth.
"""

import sqlite3
from typing import Any, Optional

from fastapi import HTTPException

from store import db, rpc

_MESSAGE_FIELDS = (
    "id, conversation_id, parent_id, role, content, artifacts, segments, web_sources, "
    "response_protocol_version, created_at, attachments, model, route, stages, images, sources"
)


def get_or_create_conversation(
    conversation_id: Optional[str],
    user_id: str,
) -> dict:
    """Ambil percakapan milik user atau buat percakapan baru."""

    if conversation_id:
        fields = "id, running_summary, summary_upto, title, archived"
        from tree_mode import enabled as tree_enabled
        if tree_enabled():
            fields += ", active_leaf_id, summary_leaf_id"
        found = db.row(f"SELECT {fields} FROM conversations WHERE id = ?", (conversation_id,))

        if found is None:
            raise HTTPException(
                status_code=404,
                detail="Percakapan tidak ditemukan.",
            )

        return found

    try:
        return db.insert("conversations", {})
    except sqlite3.Error as exc:
        raise HTTPException(status_code=500, detail="Gagal membuat percakapan baru.") from exc


def get_recent_messages(conversation_id: str, limit: int) -> list:
    """Ambil pesan terbaru dari database lokal dalam urutan kronologis."""

    from tree_mode import enabled as tree_enabled
    if tree_enabled():
        rows = get_active_path(conversation_id)
        rows = rows[-limit:] if limit > 0 else rows
        return [_history_row(row) for row in rows]

    rows = db.rows(
        "SELECT id, role, content, created_at FROM messages WHERE conversation_id = ? "
        "ORDER BY created_at DESC, id DESC LIMIT ?",
        (conversation_id, max(limit, 0)),
    )
    rows.reverse()
    return [_history_row(row) for row in rows]


def _history_row(row: dict) -> dict:
    return {"role": row["role"], "text": row["content"], "created_at": row.get("created_at"), "id": row.get("id")}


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
        raise HTTPException(status_code=404, detail="Percakapan atau pesan tidak ditemukan.")
    path.reverse()
    return path


def save_conversation_summary(conversation_id: str, user_id: str, summary: str, summary_upto: str, summary_leaf_id: Optional[str] = None) -> None:
    """Simpan ringkasan ke kolom existing ``running_summary``/``summary_upto`` (hanya untuk percakapan milik user)."""

    payload: dict[str, Any] = {"running_summary": summary, "summary_upto": summary_upto}
    if summary_leaf_id is not None:
        payload["summary_leaf_id"] = summary_leaf_id
    assignments = ", ".join(f"{column} = ?" for column in payload)
    db.execute(f"UPDATE conversations SET {assignments} WHERE id = ?", (*payload.values(), conversation_id))


def get_owned_message(
    conversation_id: str,
    message_id: str,
    user_id: str,
) -> dict:
    """Ambil pesan dari percakapan milik user tanpa membocorkan keberadaan data."""

    not_found_detail = "Percakapan atau pesan tidak ditemukan."
    if db.row("SELECT id FROM conversations WHERE id = ?", (conversation_id,)) is None:
        raise HTTPException(status_code=404, detail=not_found_detail)

    message = db.row(
        f"SELECT {_MESSAGE_FIELDS} FROM messages WHERE id = ? AND conversation_id = ?",
        (message_id, conversation_id),
    )

    if message is None:
        raise HTTPException(status_code=404, detail=not_found_detail)

    return message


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
) -> dict:
    payload = {"conversation_id": conversation_id, "role": role, "content": content}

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


def find_research_result_message(conversation_id: str, research_job_id: str) -> Optional[dict]:
    """Temukan hasil riset yang mungkin sudah tersimpan sebelum crash checkpoint.

    Tidak mengandalkan kolom DB baru: marker job berada di ``stages`` dan
    fence worker memastikan hanya satu pemilik lease yang dapat menulisnya.
    """

    rows = db.rows("SELECT id, stages FROM messages WHERE conversation_id = ?", (conversation_id,))
    for row in rows:
        for stage in row.get("stages") or []:
            if isinstance(stage, dict) and stage.get("name") == "deep_research" and str(stage.get("job_id")) == str(research_job_id):
                return row
    return None


def persist_research_report(job: dict, material: dict) -> Optional[str]:
    """Simpan laporan v2 sekali saja, sebagai child pesan permintaan riset."""

    conversation_id = str(job.get("conversation_id") or "")
    request_message_id = str(job.get("request_message_id") or "")
    if not conversation_id or not request_message_id:
        return None
    existing = find_research_result_message(conversation_id, str(job.get("id") or ""))
    if existing:
        return str(existing["id"])
    from conversation_status import STATUS_IDLE, set_ai_status
    from response_segments import build_segments
    from tree_mode import enabled as tree_enabled

    content = str(material.get("report") or "").strip()
    if not content:
        return None
    segment_result = build_segments(content)
    web_sources = [
        {
            **{key: source.get(key) for key in ("n", "title", "url", "domain", "source_tier", "retrieved_at", "published_at", "content_hash", "reason")},
            "snippet": str(source.get("excerpt") or "")[:400],
        }
        for source in material.get("read_sources") or [] if source.get("included")
    ]
    inserted = insert_message(
        conversation_id=conversation_id,
        role="assistant",
        content=segment_result.content,
        route="deep_research",
        stages=[{"name": "deep_research", "job_id": str(job.get("id") or "")}],
        web_sources=web_sources,
        segments=segment_result.segments,
        response_protocol_version=2,
        parent_id=request_message_id,
    )
    if tree_enabled():
        advance_active_leaf(conversation_id, request_message_id, str(inserted["id"]))
    touch_conversation(conversation_id)
    # Worker tidak dapat mengetahui tab aktif saat selesai; klien boleh memberi
    # acknowledgement ``conversation_open`` agar hasil langsung terbaca.
    set_ai_status(conversation_id, "", STATUS_IDLE, unread=not bool((job.get("options") or {}).get("conversation_open")))
    return str(inserted["id"])


def set_active_branch(conversation_id: str, message_id: str) -> Optional[str]:
    leaf = rpc.set_active_branch(conversation_id, message_id)
    return str(leaf) if leaf else None


def fork_conversation_from_message(conversation: dict, message_id: str, user_id: str, *, max_messages: int = 500) -> dict:
    """Salin jalur akar→message sebagai percakapan baru milik user yang sama.

    Payload message (artifact, segmen, sumber web, protocol version dan
    attachments JSON) dipertahankan. Metadata ``chat_files`` sengaja tidak
    diduplikasi: satu blob terikat lifecycle source dan menyalin referensi
    tanpa FK baru akan membuat retensi source dapat menghapus blob fork.
    """

    if conversation.get("archived"):
        raise HTTPException(status_code=409, detail={"code": "conversation_archived", "message": "Percakapan terarsip tidak dapat di-fork."})
    source_path = get_path_to_message(conversation["id"], message_id)
    if len(source_path) > max_messages:
        raise HTTPException(status_code=413, detail={"code": "fork_path_too_long", "message": f"Jalur fork melebihi batas {max_messages} pesan."})
    title = f"Cabang dari {conversation.get('title') or 'percakapan'}"
    target = db.insert("conversations", {"title": title})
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


def unarchive_conversation(conversation_id: str, user_id: str) -> None:
    """Phase 284 M5: pesan PENGGUNA baru di percakapan terarsip memulihkannya (jawaban asisten/status/judul tidak)."""

    db.execute("UPDATE conversations SET archived = 0 WHERE id = ? AND archived = 1", (conversation_id,))


def touch_conversation(conversation_id: str) -> None:
    """Update last_message_at (trigger DB mengurus updated_at)."""

    db.execute("UPDATE conversations SET last_message_at = ? WHERE id = ?", (db.now_iso(), conversation_id))


def set_conversation_title(conversation_id: str, title: str) -> None:
    """Simpan judul percakapan hasil auto-title (best-effort, dipanggil
    setelah giliran pertama selesai)."""

    db.execute("UPDATE conversations SET title = ? WHERE id = ?", (title, conversation_id))
