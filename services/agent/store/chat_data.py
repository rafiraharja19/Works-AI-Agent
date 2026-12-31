"""Akses data percakapan dan pesan untuk UI (Fase 8-API-1): pengganti akses data langsung ke penyimpanan awan yang dulu dipakai ``apps/ui``.

Semua fungsi sinkron (panggil lewat ``asyncio.to_thread``). Bentuk baris = kolom tabel apa adanya (JSON dan boolean sudah didekode).
"""

from __future__ import annotations

import json
import os
from typing import Any, Optional

import run_status
from store import db
from store import rpc

MAX_LIMIT = 100
MAX_TITLE_CHARS = 300


class ConflictError(Exception):
    """Baris berubah sejak dibaca klien (compare-and-set gagal)."""


def _like(text: str) -> str:
    return "%" + text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"


def _limit(value: int, default: int = 30) -> int:
    return min(max(int(value or default), 1), MAX_LIMIT)


def _with_waiting_kind(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Baris ``awaiting_input`` diberi ``waiting_kind`` dari kartu utamanya (36.0g); tanpa kartu = ``question``."""
    waiting = {row["id"]: row for row in rows if row.get("ai_status") == "awaiting_input"}
    if not waiting:
        return rows
    for row in waiting.values():
        row["waiting_kind"] = "question"
    marks = ",".join("?" for _ in waiting)
    for card in db.rows(f"SELECT conversation_id, questions FROM pending_tool_calls WHERE side_chat_id IS NULL AND conversation_id IN ({marks})", tuple(waiting)):
        try:
            questions = json.loads(card["questions"]) if isinstance(card["questions"], str) else (card["questions"] or [])
        except ValueError:
            questions = []
        waiting[card["conversation_id"]]["waiting_kind"] = run_status.waiting_kind((questions or [{}])[0] or {})
    return rows


def get_conversation(conversation_id: str) -> Optional[dict[str, Any]]:
    row = db.row("SELECT * FROM conversations WHERE id = ?", (conversation_id,))
    return _with_waiting_kind([row])[0] if row else None


def list_conversations(*, archived: bool = False, query: str = "", limit: int = 30, offset: int = 0, channel: Optional[str] = None, include_pinned: bool = False) -> dict[str, Any]:
    """Terbaru dulu (``updated_at``, lalu ``id``). ``has_more`` memakai satu baris cadangan. ``channel`` menyaring ``origin_channel``.

    Percakapan tanpa satu pesan pun disembunyikan (14b.B1e): data 1.9.x bisa memuat baris kosong; barisnya tidak dihapus.

    ``include_pinned`` (sidebar): di halaman pertama daftar aktif, chat berbintang di luar ``limit`` ikut, ditandai ``beyond_recent``."""
    limit = _limit(limit)
    sql = "SELECT * FROM conversations WHERE archived = ? AND EXISTS (SELECT 1 FROM messages m WHERE m.conversation_id = conversations.id)"
    params: list[Any] = [1 if archived else 0]
    if channel:
        sql += " AND origin_channel = ?"
        params.append(channel)
    if query.strip():
        sql += " AND title LIKE ? ESCAPE '\\'"
        params.append(_like(query.strip()))
    order = " ORDER BY updated_at DESC, id DESC"
    rows = db.rows(sql + order + " LIMIT ? OFFSET ?", [*params, limit + 1, max(0, int(offset))])
    page = rows[:limit]
    if include_pinned and not archived and not offset and len(rows) > limit:
        shown = {row["id"] for row in page}
        page += [{**row, "beyond_recent": True} for row in db.rows(sql + " AND pinned = 1" + order, params) if row["id"] not in shown]
    return {"conversations": _with_waiting_kind(page), "has_more": len(rows) > limit}


def latest_conversation() -> Optional[dict[str, Any]]:
    """Percakapan tidak terarsip dengan pesan terbaru (untuk melanjutkan saat aplikasi dibuka)."""
    row = db.row("SELECT * FROM conversations WHERE archived = 0 ORDER BY last_message_at IS NULL, last_message_at DESC, id DESC LIMIT 1")
    return _with_waiting_kind([row])[0] if row else None


def search_titles(query: str, limit: int = 20) -> list[dict[str, Any]]:
    if not query.strip():
        return []
    return db.rows(
        "SELECT id, title, updated_at, archived FROM conversations WHERE title LIKE ? ESCAPE '\\' ORDER BY updated_at DESC LIMIT ?",
        (_like(query.strip()), _limit(limit, 20)),
    )


def create_conversation(origin_channel: Optional[str] = None, *, team_id: Optional[str] = None, bot_id: Optional[str] = None) -> dict[str, Any]:
    """Percakapan kosong. ``origin_channel`` bawaan = kanal run yang sedang berjalan (``desktop`` di luar run)."""
    import run_context

    values = {"origin_channel": run_context.origin_channel_for(origin_channel) if origin_channel else run_context.current_origin_channel()}
    values.update({key: value for key, value in (("team_id", team_id), ("bot_id", bot_id)) if value is not None})
    return db.insert("conversations", values)


class WorkFolderError(ValueError):
    """Folder kerja ditolak; pesan (Inggris) aman ditampilkan di UI."""


DRIVE_FIXED, DRIVE_REMOVABLE = 3, 2


def _drive_type(path: str) -> int:
    """Titik mock untuk tes: tipe drive Windows (``GetDriveTypeW``); non-Windows dianggap lokal."""
    if os.name != "nt":
        return DRIVE_FIXED
    import ctypes

    return int(ctypes.windll.kernel32.GetDriveTypeW(os.path.splitdrive(os.path.abspath(path))[0] + "\\"))


def _check_work_folder(path: str) -> None:
    from store import audit
    import permissions

    if path.startswith("\\\\") or path.startswith("//"):
        raise WorkFolderError("Network (UNC) folders cannot be used as a work folder.")
    if _drive_type(path) not in (DRIVE_FIXED, DRIVE_REMOVABLE):
        raise WorkFolderError("Network or unknown drives cannot be used as a work folder.")
    if not os.path.isdir(path):
        raise WorkFolderError("Folder does not exist.")
    reason = permissions.forbidden_reason(audit.normalize(path))
    if reason:
        raise WorkFolderError("This folder is protected and cannot be a work folder.")


def get_work_folder(conversation_id: str) -> Optional[str]:
    """Folder kerja percakapan; bila belum dipilih, folder izin readwrite pertama; bila tidak ada, ``None``."""
    from store import audit

    found = db.row("SELECT work_folder FROM conversations WHERE id = ?", (conversation_id,))
    if found and found["work_folder"]:
        return found["work_folder"]
    return next((f["path"] for f in audit.list_folders() if f["access"] == "readwrite"), None)


def check_work_folder_path(path: str) -> str:
    """Jalur folder kerja yang sah (huruf asli, symlink diselesaikan); ``WorkFolderError`` bila ditolak."""
    import permissions

    if not isinstance(path, str) or not path.strip() or "\x00" in path:
        raise WorkFolderError("Path is not valid.")
    if not os.path.isabs(path):
        raise WorkFolderError("Path must be absolute.")
    real = permissions._original_case(path)
    _check_work_folder(real)  # tujuan symlink/junction dulu: tautan ke komputer lain ditolak tanpa dihubungi
    _check_work_folder(path)
    return real


def recent_work_folders(limit: int = 20) -> list[dict]:
    """38.2n: folder kerja percakapan (terbaru dulu, tanpa milik Bot) lalu folder izin readwrite, tanpa duplikat."""
    import permissions
    from store import audit

    rows = db.rows("SELECT work_folder FROM conversations WHERE work_folder IS NOT NULL AND bot_id IS NULL ORDER BY updated_at DESC")
    paths = [row["work_folder"] for row in rows] + [f["path"] for f in audit.list_folders() if f["access"] == "readwrite"]
    unique: dict[str, str] = {}
    for path in paths:
        unique.setdefault(os.path.normcase(os.path.normpath(path)), path)
    found: list[dict] = []
    for path in unique.values():
        if len(found) == limit:
            break
        real = permissions._original_case(path)  # ejaan asli (folder izin tersimpan huruf kecil); tidak menghubungi server
        if real.startswith(("\\\\", "//")):  # juga folder lokal yang kini tautan ke komputer lain: jangan disentuh
            continue
        found.append({"path": real, "name": os.path.basename(real.rstrip("\\/")) or real, "missing": not os.path.isdir(real)})
    return found


def set_work_folder(conversation_id: str, path: str) -> Optional[str]:
    """Validasi lalu simpan folder kerja. ``None`` bila percakapan tidak ada. Rute HTTP melewati ``folder_gate`` dulu."""
    from store import audit

    real = check_work_folder_path(path)
    if get_conversation(conversation_id) is None:
        return None
    db.execute("UPDATE conversations SET work_folder = ? WHERE id = ?", (real, conversation_id))
    audit.record("work_folder", "admin", "executed", summary="folder kerja percakapan diubah", detail={"path": real}, conversation_id=conversation_id, actor="user")
    return real


def update_conversation(conversation_id: str, changes: dict[str, Any]) -> Optional[dict[str, Any]]:
    """Ubah ``title`` / ``pinned`` / ``unread`` (kunci lain diabaikan). ``None`` bila percakapan tidak ada."""
    allowed = {key: changes[key] for key in ("title", "pinned", "unread") if key in changes}
    if "title" in allowed and allowed["title"] is not None:
        allowed["title"] = str(allowed["title"]).strip()[:MAX_TITLE_CHARS] or None
    for key in ("pinned", "unread"):
        if key in allowed:
            allowed[key] = 1 if allowed[key] else 0
    if allowed:
        sets = ", ".join(f"{key} = ?" for key in allowed)
        db.execute(f"UPDATE conversations SET {sets} WHERE id = ?", (*allowed.values(), conversation_id))
    return get_conversation(conversation_id)


def set_archived(conversation_id: str, archived: bool, *, expected_updated_at: Optional[str] = None, expected_archived: Optional[bool] = None) -> Optional[dict[str, Any]]:
    """Arsip/pulihkan. Bila ``expected_*`` diberikan: compare-and-set (undo tidak boleh menimpa perubahan yang lebih baru) -> ``ConflictError``."""
    if get_conversation(conversation_id) is None:
        return None
    sql, params = "UPDATE conversations SET archived = ? WHERE id = ?", [1 if archived else 0, conversation_id]
    if expected_updated_at is not None:
        sql += " AND updated_at = ?"
        params.append(expected_updated_at)
    if expected_archived is not None:
        sql += " AND archived = ?"
        params.append(1 if expected_archived else 0)
    if db.execute(sql, params).rowcount == 0:
        raise ConflictError("The conversation changed; reload it before trying again.")
    return get_conversation(conversation_id)


def set_all_archived(archived: bool) -> int:
    """Arsip/pulihkan semua yang berada di keadaan sebaliknya; ``pinned`` tidak berubah."""
    return db.execute("UPDATE conversations SET archived = ? WHERE archived = ?", (1 if archived else 0, 0 if archived else 1)).rowcount


def delete_conversation(conversation_id: str) -> bool:
    return db.execute("DELETE FROM conversations WHERE id = ?", (conversation_id,)).rowcount > 0


def delete_all_conversations() -> int:
    return db.execute("DELETE FROM conversations").rowcount


def list_messages(conversation_id: str) -> list[dict[str, Any]]:
    """Semua pesan (semua cabang), tertua dulu."""
    return db.rows("SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at ASC, id ASC", (conversation_id,))


def active_path(conversation_id: str) -> list[dict[str, Any]]:
    """Pesan pada jalur cabang aktif (akar -> daun aktif)."""
    return rpc.conversation_active_path(conversation_id)


def delete_messages_from(conversation_id: str, from_created_at: str) -> int:
    """Hapus pesan percakapan mulai dari cap waktu ini (inklusif), untuk edit/ulang pesan.

    Daun aktif yang ikut terhapus (pemicu ``messages_clear_active_leaf`` mengosongkannya) dipindah ke pesan terbaru yang tersisa, sehingga
    percakapan tidak kehilangan jalur aktif dan pesan berikutnya tidak menjadi akar yatim (21.7-9, G-08)."""
    with db.transaction() as conn:
        deleted = conn.execute("DELETE FROM messages WHERE conversation_id = ? AND created_at >= ?", (conversation_id, from_created_at)).rowcount
        if deleted:
            conn.execute(
                "UPDATE conversations SET active_leaf_id = (SELECT id FROM messages WHERE conversation_id = ? ORDER BY created_at DESC, id DESC LIMIT 1) "
                "WHERE id = ? AND active_leaf_id IS NULL",
                (conversation_id, conversation_id),
            )
        return deleted


# --- pertanyaan tertunda, catatan penjelasan, keputusan aksi, umpan balik --------------------------------------------

MAX_NOTE_IDS = 200
FINAL_ACTION_STATUSES = ("applied", "rejected", "failed")
MAX_COMMENT_CHARS = 4000


def message_exists(message_id: str) -> bool:
    return db.row("SELECT 1 AS x FROM messages WHERE id = ?", (message_id,)) is not None


def pending_tool_call(conversation_id: str) -> Optional[dict[str, Any]]:
    """Satu pertanyaan tertunda main chat per percakapan (``side_chat_id IS NULL``). ``state`` TIDAK pernah dikembalikan."""
    return db.row("SELECT id, tool_name, questions, status FROM pending_tool_calls WHERE conversation_id = ? AND side_chat_id IS NULL", (conversation_id,))


def delete_pending_tool_call(pending_id: str) -> str:
    """``deleted`` | ``not_found`` | ``running`` (sedang diproses: tidak boleh dibatalkan dari sini)."""
    found = db.row("SELECT status, lease_expires_at FROM pending_tool_calls WHERE id = ?", (pending_id,))
    if found is None:
        return "not_found"
    if found["status"] == "running" and not _lease_expired(found.get("lease_expires_at")):
        return "running"
    # 'running' dengan lease yang sudah lewat = sisa proses mati; boleh dibuang supaya tidak menempel selamanya (21.7-2b, G-19)
    deleted = db.execute("DELETE FROM pending_tool_calls WHERE id = ? AND (status = 'pending' OR ? = 1)", (pending_id, 1 if found["status"] == "running" else 0)).rowcount
    return "deleted" if deleted else "running"


def _lease_expired(value: Any) -> bool:
    from datetime import datetime, timezone

    if not value:
        return False  # tanpa lease: tidak bisa dibuktikan kedaluwarsa, tetap dilindungi
    try:
        moment = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return True
    if moment.tzinfo is None:
        moment = moment.replace(tzinfo=timezone.utc)
    return moment <= datetime.now(timezone.utc)


def explain_notes(message_ids: list[str]) -> dict[str, Any]:
    """Catatan penjelasan per pesan; pesan tanpa catatan tidak muncul."""
    unique = list(dict.fromkeys(i for i in message_ids if i))[:MAX_NOTE_IDS]
    if not unique:
        return {}
    marks = ", ".join("?" for _ in unique)
    rows = db.rows(f"SELECT message_id, notes FROM message_explain_notes WHERE message_id IN ({marks})", unique)
    from explain_notes import normalize_note

    return {row["message_id"]: [normalize_note(n) for n in row["notes"]] for row in rows}


def explain_message(message_id: str) -> Optional[dict[str, Any]]:
    """Isi pesan untuk Explain + model aktif percakapan (pilihan /model, lalu model jawaban ini, lalu model catatan otomatis)."""
    from explain_notes import MODEL

    row = db.row(
        "SELECT m.role, m.content, m.model, c.model_override FROM messages m JOIN conversations c ON c.id = m.conversation_id WHERE m.id = ?",
        (message_id,),
    )
    if row is None:
        return None
    return {"role": row["role"], "content": row["content"], "model_to_use": row["model_override"] or row["model"] or MODEL}


def explain_note_list(message_id: str) -> list[dict[str, Any]]:
    from explain_notes import normalize_note

    row = db.row("SELECT notes FROM message_explain_notes WHERE message_id = ?", (message_id,))
    return [normalize_note(n) for n in (row or {}).get("notes") or []]


def _write_explain_notes(message_id: str, notes: list[dict[str, Any]]) -> None:
    db.execute(
        "INSERT INTO message_explain_notes (message_id, notes, created_at) VALUES (?, ?, ?) ON CONFLICT (message_id) DO UPDATE SET notes = excluded.notes",
        (message_id, db.dumps(notes), db.now_iso()),
    )


def add_explain_note(message_id: str, note: dict[str, Any], limit: int) -> Optional[dict[str, Any]]:
    """Tambah catatan (id baru); None bila sudah `limit`. Baca-tulis ulang tepat sebelum menyimpan (model dipanggil di luar)."""
    notes = explain_note_list(message_id)
    if len(notes) >= limit:
        return None
    used = [int(n["id"][1:]) for n in notes if isinstance(n.get("id"), str) and n["id"][1:].isdigit()]
    saved = {**note, "id": f"n{max(used, default=0) + 1}"}
    _write_explain_notes(message_id, [*notes, saved])
    return saved


def append_explain_version(message_id: str, note_id: str, version: dict[str, Any], max_versions: int) -> Optional[dict[str, Any]]:
    """Tambah versi ke catatan dan jadikan aktif; versi tertua digeser bila melebihi `max_versions`. None bila catatan tidak ada."""
    from explain_notes import normalize_note

    notes = explain_note_list(message_id)
    for index, note in enumerate(notes):
        if note.get("id") == note_id:
            versions = [*note["versions"], version][-max_versions:]
            saved = normalize_note({**note, "versions": versions, "current": len(versions) - 1})
            notes[index] = saved
            _write_explain_notes(message_id, notes)
            return saved
    return None


def set_explain_pinned(message_id: str, note_id: str, pinned: bool) -> Optional[dict[str, Any]]:
    """Atur bendera `pinned` satu catatan (tersimpan di JSON catatan, tanpa kolom baru). None bila catatan tidak ada."""
    notes = explain_note_list(message_id)
    for index, note in enumerate(notes):
        if note.get("id") == note_id:
            notes[index] = {**note, "pinned": pinned}
            _write_explain_notes(message_id, notes)
            return notes[index]
    return None


def delete_explain_note(message_id: str, note_id: str) -> bool:
    """Hapus satu catatan dari baris pesan; baris ikut dihapus bila kosong. False bila catatan tidak ada."""
    row = db.row("SELECT notes FROM message_explain_notes WHERE message_id = ?", (message_id,))
    notes = (row or {}).get("notes") or []
    kept = [n for n in notes if not (isinstance(n, dict) and n.get("id") == note_id)]
    if len(kept) == len(notes):
        return False
    if kept:
        db.execute("UPDATE message_explain_notes SET notes = ? WHERE message_id = ?", (db.dumps(kept), message_id))
    else:
        db.execute("DELETE FROM message_explain_notes WHERE message_id = ?", (message_id,))
    return True


def action_decisions(message_id: str) -> dict[str, dict[str, Any]]:
    """Keputusan akhir per ``op_id``; baris ``pending`` diabaikan agar operasi tetap bisa diklik."""
    marks = ", ".join("?" for _ in FINAL_ACTION_STATUSES)
    rows = db.rows(f"SELECT op_id, status, detail FROM action_decisions WHERE message_id = ? AND status IN ({marks})", (message_id, *FINAL_ACTION_STATUSES))
    return {row["op_id"]: {"status": row["status"], **({"detail": row["detail"]} if row.get("detail") else {})} for row in rows}

