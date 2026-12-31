"""REST percakapan dan pesan untuk UI (Fase 8-API-1): daftar, buat, ubah, arsip, hapus, pesan, jalur aktif."""

import asyncio
import json
from typing import Literal, Optional

from fastapi import APIRouter, HTTPException, Query, Request
from api_errors import api_error
from pydantic import BaseModel, ConfigDict, Field, StrictBool

import compaction
import folder_gate
import conversation_summary
import learning
import learning_turn
import memory_extract
import next_prompt
import provider_router
import tools_todo
import run_context
import work_mode
from channels import principal_for
from cli_engine import live_cards
from cli_engine.registry import registry as engine_registry
from routers.engines import MODEL_ID
from run_manager import manager as run_manager
from store import audit, chat_data, db
from store import chapters as chapters_store

router = APIRouter()

_NOT_FOUND = {"code": "conversation_not_found", "message": "Conversation not found."}


class ConversationPatch(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: Optional[str] = Field(default=None, max_length=1000)
    pinned: Optional[bool] = None
    unread: Optional[bool] = None


class WorkFolderRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    path: str = Field(max_length=2000)
    proof: Optional[dict] = None


class ArchiveRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    archived: bool
    expected_updated_at: Optional[str] = Field(default=None, max_length=64)
    expected_archived: Optional[bool] = None


class ArchiveAllRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    archived: bool


class NextPromptRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    message_id: str = Field(min_length=1, max_length=64)


class CompactRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    focus: Optional[str] = Field(default=None, max_length=compaction.MAX_FOCUS_CHARS)


class ModelBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    model: Optional[str] = Field(default=None, max_length=128)


class EngineBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    engine: Optional[str] = Field(max_length=40)  # wajib: body kosong tidak boleh mengosongkan diam-diam
    model: Optional[str] = Field(default=None, max_length=128)


def _found(row: Optional[dict]) -> dict:
    if row is None:
        raise HTTPException(status_code=404, detail=_NOT_FOUND)
    return row


def _with_shown_mode(rows: list[dict], request: Request) -> None:
    """Chat Bot: tambahkan ``effective_work_mode`` (Web Remote tidak boleh membaca rute Bot maupun `…/mode`)."""
    principal = principal_for(request)
    for row in rows:
        shown = work_mode.shown_mode(row, principal.channel, principal.id)
        if shown:
            row["effective_work_mode"] = shown


# Rute statis dideklarasikan sebelum rute `{conversation_id}`.


@router.get("/api/conversations")
async def list_conversations(
    request: Request,
    archived: bool = False,
    q: str = Query(default="", max_length=200),
    limit: int = Query(default=30, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    channel: Optional[Literal["desktop", "web-remote", "telegram", "whatsapp", "email", "scheduler", "webhook"]] = None,
    include_pinned: bool = False,
) -> dict:
    def work() -> dict:
        page = chat_data.list_conversations(archived=archived, query=q, limit=limit, offset=offset, channel=channel, include_pinned=include_pinned)
        _with_shown_mode(page["conversations"], request)
        return page

    return await asyncio.to_thread(work)


@router.get("/api/conversations/latest")
async def latest_conversation() -> dict:
    return {"conversation": await asyncio.to_thread(chat_data.latest_conversation)}


@router.get("/api/conversations/titles")
async def search_titles(q: str = Query(min_length=1, max_length=200), limit: int = Query(default=20, ge=1, le=100)) -> dict:
    return {"results": await asyncio.to_thread(chat_data.search_titles, q, limit)}


@router.post("/api/conversations/archive-all")
async def archive_all(body: ArchiveAllRequest) -> dict:
    return {"updated": await asyncio.to_thread(chat_data.set_all_archived, body.archived)}


@router.delete("/api/conversations")
async def delete_all(confirm: str = Query(default="")) -> dict:
    if confirm != "all":
        raise HTTPException(status_code=400, detail={"code": "confirm_required", "message": "Add ?confirm=all to delete all conversations."})
    from channels import layer

    layer.runs.stop_all()  # tugas yang masih jalan menulis ke percakapan yang akan hilang (21.7-9, G-08)
    return {"deleted": await asyncio.to_thread(chat_data.delete_all_conversations)}


@router.post("/api/conversations", status_code=201)
async def create_conversation(request: Request) -> dict:
    channel = principal_for(request).channel
    def work() -> dict:
        created = chat_data.create_conversation()
        try:
            work_mode.inherit_for_new(created["id"], channel)  # mode terakhir hanya untuk desktop (Fase 18.1), sama seperti yang dibuat lewat chat
            return {**created, "work_mode": work_mode.get(created["id"])}
        except Exception:  # noqa: BLE001 - pewarisan mode tidak boleh menggagalkan pembuatan percakapan
            return created

    return {"conversation": await asyncio.to_thread(run_context.run_in_channel, channel, work)}


@router.get("/api/conversations/{conversation_id}")
async def read_conversation(conversation_id: str, request: Request) -> dict:
    def work() -> dict:
        row = _found(chat_data.get_conversation(conversation_id))
        _with_shown_mode([row], request)
        row["learned"] = learning.learned_for_conversation(conversation_id)
        return {"conversation": row}

    return await asyncio.to_thread(work)


@router.patch("/api/conversations/{conversation_id}")
async def patch_conversation(conversation_id: str, body: ConversationPatch) -> dict:
    changes = body.model_dump(exclude_unset=True)
    return {"conversation": _found(await asyncio.to_thread(chat_data.update_conversation, conversation_id, changes))}


@router.get("/api/conversations/{conversation_id}/work-folder")
async def get_work_folder(conversation_id: str) -> dict:
    def work() -> dict:
        row = _found(chat_data.get_conversation(conversation_id))
        return {"work_folder": chat_data.get_work_folder(conversation_id), "is_default": not row.get("work_folder")}

    return await asyncio.to_thread(work)


@router.get("/api/conversations/{conversation_id}/git")
async def get_git_info(conversation_id: str) -> dict:
    def work() -> dict:
        _found(chat_data.get_conversation(conversation_id))
        import worktrees

        folder = chat_data.get_work_folder(conversation_id)
        return {"git": worktrees.git_info(folder) if folder else None}

    return await asyncio.to_thread(work)


@router.get("/api/conversations/{conversation_id}/git/pr")
async def get_git_pr(conversation_id: str) -> dict:
    """PR terbuka untuk cabang folder kerja (server MCP GitHub terpasang); cache 60 dtk. Galat -> ``{"github": "error"}``."""

    def work() -> dict:
        _found(chat_data.get_conversation(conversation_id))
        import github_status
        import worktrees

        folder = chat_data.get_work_folder(conversation_id)
        info = worktrees.git_info(folder) if folder else None
        return github_status.pr_status((info or {}).get("repo"), (info or {}).get("branch"))

    return await asyncio.to_thread(work)


class SwitchBranchRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    branch: str = Field(max_length=200)


class SwitchWorktreeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    path: str = Field(max_length=2000)
    proof: Optional[dict] = None


def _git_target(conversation_id: str) -> str:
    """Folder kerja untuk operasi git yang mengubah: 404 bila percakapan tidak ada, 409 bila giliran agen berjalan, 400 bila tanpa folder."""
    from channels import layer

    _found(chat_data.get_conversation(conversation_id))
    if layer.runs.active_for(conversation_id):
        raise api_error(409, "conversation_busy", "Wait for the answer to finish, or stop it, before changing branch or worktree.")
    folder = chat_data.get_work_folder(conversation_id)
    if not folder:
        raise api_error(400, "git_no_folder", "This conversation has no work folder.")
    if layer.runs.busy_in_folder(folder):
        raise api_error(409, "conversation_busy", "Another conversation is still working in this folder. Wait for it to finish before changing branch or worktree.")
    return folder


@router.post("/api/conversations/{conversation_id}/git/switch")
async def switch_git_branch(conversation_id: str, body: SwitchBranchRequest) -> dict:
    """Ganti ke cabang lokal yang ada; ditolak bila pohon kerja kotor atau agen sedang bekerja."""

    def work() -> dict:
        import worktrees

        folder = _git_target(conversation_id)
        try:
            moved = worktrees.switch_branch(folder, body.branch)
        except worktrees.WorktreeError as exc:
            dirty = str(exc) == worktrees.DIRTY_MESSAGE
            raise api_error(409 if dirty else 400, "git_dirty" if dirty else "git_switch_invalid", str(exc)) from None
        audit.record("git:switch", "admin", "executed", summary="ganti cabang git", detail={"folder": folder, **moved}, conversation_id=conversation_id, actor="user")
        return {"git": worktrees.git_info(folder), **moved}

    return await asyncio.to_thread(work)


@router.post("/api/conversations/{conversation_id}/git/worktree")
async def switch_git_worktree(conversation_id: str, body: SwitchWorktreeRequest) -> dict:
    """Pilih worktree dari repo yang sama sebagai folder kerja percakapan (memakai ``set_work_folder``, yang mencatat audit)."""

    def work() -> dict:
        import worktrees

        folder = _git_target(conversation_id)
        try:
            target = worktrees.resolve_worktree(folder, body.path)
            folder_gate.authorize("work", target, "readwrite", body.proof, conversation_id)
            saved = chat_data.set_work_folder(conversation_id, target)
        except worktrees.WorktreeError as exc:
            raise api_error(400, "git_worktree_invalid", str(exc)) from None
        except folder_gate.GateError as exc:
            raise api_error(exc.status, exc.code, exc.message) from None
        except chat_data.WorkFolderError as exc:
            raise api_error(400, "work_folder_invalid", str(exc)) from None
        worktrees.invalidate_info(folder, target)
        return {"work_folder": saved, "is_default": False, "git": worktrees.git_info(saved) if saved else None}

    return await asyncio.to_thread(work)


@router.get("/api/work-folders/recent")
async def recent_work_folders() -> dict:
    """Pilihan "Select project" di chat baru (38.2n). Desktop saja: tidak ada di ``remote_access.ALLOWED``."""
    return {"folders": await asyncio.to_thread(chat_data.recent_work_folders)}


@router.put("/api/conversations/{conversation_id}/work-folder")
async def put_work_folder(conversation_id: str, body: WorkFolderRequest) -> dict:
    def work() -> dict:
        try:
            real = chat_data.check_work_folder_path(body.path)
            _found(chat_data.get_conversation(conversation_id))
            real = folder_gate.authorize("work", real, "readwrite", body.proof, conversation_id)
            saved = chat_data.set_work_folder(conversation_id, real)
        except folder_gate.GateError as exc:
            raise api_error(exc.status, exc.code, exc.message) from None
        except chat_data.WorkFolderError as exc:
            raise api_error(400, "work_folder_invalid", str(exc)) from None
        if saved is None:
            raise HTTPException(status_code=404, detail=_NOT_FOUND)
        return {"work_folder": saved, "is_default": False}

    return await asyncio.to_thread(work)


@router.post("/api/conversations/{conversation_id}/archive")
async def archive_conversation(conversation_id: str, body: ArchiveRequest) -> dict:
    def work() -> dict:
        try:
            return _found(chat_data.set_archived(conversation_id, body.archived, expected_updated_at=body.expected_updated_at, expected_archived=body.expected_archived))
        except chat_data.ConflictError as exc:
            raise HTTPException(status_code=409, detail={"code": "archive_conflict", "message": str(exc)}) from None

    return {"conversation": await asyncio.to_thread(work)}


@router.post("/api/conversations/{conversation_id}/next-prompt")
async def next_prompt_suggestion(conversation_id: str, body: NextPromptRequest) -> dict:
    """38.2q: tebakan pesan berikutnya untuk jawaban ``message_id``; ``null`` bila tidak ada saran."""
    await asyncio.to_thread(lambda: _found(chat_data.get_conversation(conversation_id)))
    return {"suggestion": await next_prompt.suggest(conversation_id, body.message_id)}


@router.post("/api/conversations/{conversation_id}/compact")
async def compact(conversation_id: str, body: CompactRequest) -> dict:
    """``/compact <fokus>`` (15.3-c): ringkas semua pesan kecuali empat terakhir, simpan fakta penting ke memori lebih dulu, dan geser batas riwayat."""

    def work() -> dict:
        from conversations import get_or_create_conversation, get_recent_messages, save_conversation_summary, set_compact_upto

        conversation = get_or_create_conversation(conversation_id)  # 404 bila bukan milik/tidak ada
        return compaction.compact_conversation(
            conversation,
            body.focus,
            fetch_fn=lambda cid, limit: get_recent_messages(conversation_id=cid, limit=limit),
            save_fn=save_conversation_summary,
            set_compact_fn=set_compact_upto,
            generate_fn=conversation_summary.generate_summary_text,
            flush_fn=(lambda pending: len(memory_extract.extract_from_turns(pending, conversation_id=conversation_id))) if memory_extract.enabled() else None,
        )

    result = await asyncio.to_thread(work)
    await asyncio.to_thread(
        audit.record, "conversation:compact", "admin", "approved",
        summary="kompaksi percakapan", detail={"conversation_id": conversation_id, "compacted": result["compacted"], "reason": result.get("reason"), "messages": result.get("messages_summarized")}, actor="user",
    )
    return result


@router.get("/api/conversations/{conversation_id}/model")
async def get_conversation_model(conversation_id: str) -> dict:
    """Model pilihan percakapan ini (``null`` = otomatis) dan daftar yang boleh dipilih (15.3-d)."""

    def work() -> dict:
        from conversations import get_or_create_conversation

        conversation = get_or_create_conversation(conversation_id)
        return {"model": conversation.get("model_override"), "available": provider_router.selectable_models()}

    return await asyncio.to_thread(work)


@router.put("/api/conversations/{conversation_id}/model")
async def put_conversation_model(conversation_id: str, body: ModelBody) -> dict:
    """``/model``: pilih model untuk SATU percakapan atau kembali ke otomatis (``null``). ``cache_reset`` = cache prompt model lama tidak terpakai lagi."""

    def work() -> dict:
        from conversations import get_or_create_conversation, set_model_override

        conversation = get_or_create_conversation(conversation_id)
        model = body.model or None
        if model is not None and not provider_router.is_selectable(model):
            raise HTTPException(status_code=400, detail={"code": "unknown_model", "message": "That model is not available."})
        previous = conversation.get("model_override")
        set_model_override(conversation_id, model)
        return {"model": model, "previous": previous, "cache_reset": model != previous}

    result = await asyncio.to_thread(work)
    await asyncio.to_thread(
        audit.record, "conversation:model", "admin", "approved",
        summary="ganti model percakapan", detail={"conversation_id": conversation_id, "from": result["previous"], "to": result["model"]}, actor="user",
    )
    return {"model": result["model"], "cache_reset": result["cache_reset"]}


@router.get("/api/conversations/{conversation_id}/engine")
async def get_conversation_engine(conversation_id: str) -> dict:
    """Mesin CLI percakapan ini (``null`` = loop Works) dan modelnya (37.2)."""

    def work() -> dict:
        from conversations import get_or_create_conversation

        conversation = get_or_create_conversation(conversation_id)
        return {"engine": conversation.get("engine_id"), "model": conversation.get("engine_model")}

    return await asyncio.to_thread(work)


@router.put("/api/conversations/{conversation_id}/engine")
async def put_conversation_engine(conversation_id: str, body: EngineBody) -> dict:
    """Pilih mesin CLI yang dinyalakan untuk SATU percakapan; ``engine: null`` kembali ke loop Works."""

    def work() -> dict:
        from conversations import get_or_create_conversation, set_engine

        conversation = get_or_create_conversation(conversation_id)
        engine = body.engine or None
        model = (body.model or None) if engine else None
        if engine is not None and not engine_registry.is_enabled(engine):
            raise api_error(400, "engine_unavailable", "That engine is not available.")
        if model is not None and not MODEL_ID.match(model):
            raise api_error(400, "invalid_model", "That model name is not valid.")
        set_engine(conversation_id, engine, model)
        return {"previous": conversation.get("engine_id"), "engine": engine, "model": model}

    if run_manager.active_for(conversation_id):
        raise api_error(409, "run_active", "Stop the run before changing the engine.")
    result = await asyncio.to_thread(work)
    await asyncio.to_thread(
        audit.record, "conversation:engine", "admin", "approved",
        summary="ganti mesin percakapan", detail={"conversation_id": conversation_id, "from": result["previous"], "to": result["engine"], "model": result["model"]}, actor="user",
    )
    return {"engine": result["engine"], "model": result["model"]}


@router.delete("/api/conversations/{conversation_id}")
async def delete_conversation(conversation_id: str) -> dict:
    if not await asyncio.to_thread(chat_data.delete_conversation, conversation_id):
        raise HTTPException(status_code=404, detail=_NOT_FOUND)
    return {"deleted": True}


@router.get("/api/conversations/{conversation_id}/messages")
async def list_messages(conversation_id: str) -> dict:
    _found(await asyncio.to_thread(chat_data.get_conversation, conversation_id))
    return {"messages": await asyncio.to_thread(chat_data.list_messages, conversation_id)}


@router.get("/api/conversations/{conversation_id}/setting-changes")
async def setting_changes(conversation_id: str) -> dict:
    """38.2c: perubahan mode dan model dari audit, hanya ``{kind, value, at}``. Audit yang sudah dipangkas = tidak ada entri."""
    conversation = _found(await asyncio.to_thread(chat_data.get_conversation, conversation_id))
    return {"changes": await asyncio.to_thread(_setting_changes, conversation)}


def _setting_changes(conversation: dict) -> list[dict]:
    rows = db.rows(
        "SELECT tool, detail, created_at FROM audit_log WHERE tool IN ('conversation:mode', 'conversation:model') "
        "AND CASE WHEN json_valid(detail) THEN json_extract(detail, '$.conversation_id') END = ? ORDER BY id",
        (conversation["id"],),
    )
    start: dict[str, dict] = {}  # nilai sebelum perubahan pertama tiap jenis, bertanggal percakapan dibuat
    # Audit hanya milidetik, percakapan mikrodetik: tanggal awal tidak boleh sesudah perubahan pertama.
    born = min([conversation["created_at"], *(row["created_at"] for row in rows[:1])])
    changes = []
    for row in rows:
        kind = row["tool"].split(":")[1]
        detail = json.loads(row["detail"])
        start.setdefault(kind, {"kind": kind, "value": detail.get("from"), "at": born})
        changes.append({"kind": kind, "value": detail.get("to"), "at": row["created_at"]})
    return [*start.values(), *changes]


@router.get("/api/conversations/{conversation_id}/active-path")
async def active_path(conversation_id: str) -> dict:
    conversation = _found(await asyncio.to_thread(chat_data.get_conversation, conversation_id))
    messages = await asyncio.to_thread(chat_data.active_path, conversation_id)
    await asyncio.to_thread(learning_turn.flush_soon, except_conversation=conversation_id)  # 31e.9b: membuka chat = chat lain ditinggalkan
    chapters = await asyncio.to_thread(chapters_store.for_path, conversation_id, [str(message["id"]) for message in messages])  # cabang tidak aktif tidak ikut (14b.B3c)
    learned = await asyncio.to_thread(learning.learned_for_messages, [str(message["id"]) for message in messages if message.get("role") == "assistant"])
    for message in messages:
        if message.get("role") == "assistant":
            message["learned"] = learned.get(str(message["id"]), [])  # 14b.B4f
    return {"active_leaf_id": conversation.get("active_leaf_id"), "messages": messages, "chapters": chapters}


@router.delete("/api/conversations/{conversation_id}/messages")
async def delete_messages_from(conversation_id: str, from_created_at: str = Query(min_length=1, max_length=64)) -> dict:
    conversation = _found(await asyncio.to_thread(chat_data.get_conversation, conversation_id))
    from channels import layer

    if layer.runs.active_for(conversation_id):  # jawaban sedang disusun: menghapus pesan di bawahnya merusak simpan hasilnya (21.7-9, G-08); status "generating" sisa tidak dihitung (21.9-2, R-06)
        raise api_error(409, "conversation_busy", "Wait for the answer to finish, or stop it, before deleting messages.")
    return {"deleted": await asyncio.to_thread(chat_data.delete_messages_from, conversation_id, from_created_at)}


# --- pertanyaan tertunda, catatan penjelasan, keputusan aksi, umpan balik --------------------------------------------


def _message_found(message_id: str) -> None:
    if not chat_data.message_exists(message_id):
        raise api_error(404, "message_not_found", "Message not found.")


@router.get("/api/conversations/{conversation_id}/pending-tool-call")
async def read_pending_tool_call(conversation_id: str) -> dict:
    _found(await asyncio.to_thread(chat_data.get_conversation, conversation_id))
    return {"pending": await asyncio.to_thread(chat_data.pending_tool_call, conversation_id)}


@router.delete("/api/pending-tool-calls/{pending_id}")
async def cancel_pending_tool_call(pending_id: str) -> dict:
    card = live_cards.claim(pending_id, "desktop")  # kartu mesin CLI (37.3): tolak dan hentikan; rute ini tidak dibuka untuk remote
    if card is not None:
        live_cards.dismiss(card)
        return {"deleted": True}
    outcome = await asyncio.to_thread(chat_data.delete_pending_tool_call, pending_id)
    if outcome == "not_found":
        raise api_error(404, "pending_question_not_found", "Pending question not found.")
    if outcome == "running":
        raise HTTPException(status_code=409, detail={"code": "pending_running", "message": "This question is being processed."})
    return {"deleted": True}


@router.get("/api/messages/explain-notes")
async def read_explain_notes(ids: str = Query(min_length=1, max_length=chat_data.MAX_NOTE_IDS * 40)) -> dict:
    return {"notes": await asyncio.to_thread(chat_data.explain_notes, [part.strip() for part in ids.split(",")])}


class ExplainSelectionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    quote: str = Field(max_length=4000)


class ExplainPinRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    pinned: StrictBool


async def _run_explain(fn, *args) -> dict:
    import explain_notes
    from gemini_client import generate_once

    try:
        note = await asyncio.wait_for(
            asyncio.to_thread(lambda: fn(*args, generate_fn=generate_once)), timeout=explain_notes.SELECTION_TIMEOUT_SECONDS
        )
    except asyncio.TimeoutError:
        raise api_error(504, "explain_timeout", "The model took too long to write the note.")
    except explain_notes.ExplainError as exc:
        raise api_error(exc.status, exc.code, exc.message)
    return {"note": note}


@router.post("/api/messages/{message_id}/explain-notes")
async def create_explain_note(message_id: str, body: ExplainSelectionRequest) -> dict:
    import explain_notes

    return await _run_explain(explain_notes.explain_selection, message_id, body.quote)


@router.post("/api/messages/{message_id}/explain-notes/{note_id}/again")
async def explain_note_again(message_id: str, note_id: str) -> dict:
    import explain_notes

    return await _run_explain(explain_notes.explain_again, message_id, note_id)


@router.patch("/api/messages/{message_id}/explain-notes/{note_id}")
async def pin_explain_note(message_id: str, note_id: str, body: ExplainPinRequest) -> dict:
    saved = await asyncio.to_thread(chat_data.set_explain_pinned, message_id, note_id, body.pinned)
    if saved is None:
        raise api_error(404, "explain_note_not_found", "Explain note not found.")
    return saved


@router.delete("/api/messages/{message_id}/explain-notes/{note_id}")
async def delete_explain_note(message_id: str, note_id: str) -> dict:
    if not await asyncio.to_thread(chat_data.delete_explain_note, message_id, note_id):
        raise api_error(404, "explain_note_not_found", "Explain note not found.")
    return {"deleted": True}


@router.get("/api/messages/{message_id}/action-decisions")
async def read_action_decisions(message_id: str) -> dict:
    return {"decisions": await asyncio.to_thread(chat_data.action_decisions, message_id)}



@router.get("/api/conversations/{conversation_id}/todo")
async def get_conversation_todo(conversation_id: str) -> dict:
    """Daftar tugas dari tool `todo` (15.5-a) untuk kartu progres; kosong bila agent belum membuatnya."""
    if await asyncio.to_thread(chat_data.get_conversation, conversation_id) is None:
        raise HTTPException(status_code=404, detail=_NOT_FOUND)
    return await asyncio.to_thread(tools_todo.get, conversation_id)


@router.get("/api/conversations/{conversation_id}/context")
async def get_conversation_context(conversation_id: str) -> dict:
    """Pemakaian konteks percakapan (14b.B3a): perkiraan token jalur aktif, batas konteks model (``null`` bila tidak dikenal), dan modelnya."""

    def work() -> dict:
        import context_usage

        conversation = _found(chat_data.get_conversation(conversation_id))
        return context_usage.usage(conversation, chat_data.active_path(conversation_id))

    return await asyncio.to_thread(work)


class ChapterBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str = Field(min_length=1, max_length=chapters_store.MAX_TITLE_CHARS)


@router.put("/api/messages/{message_id}/chapter")
async def put_chapter(message_id: str, body: ChapterBody) -> dict:
    try:
        chapter = await asyncio.to_thread(chapters_store.put, message_id, body.title)
    except ValueError as exc:
        raise api_error(422, "invalid_chapter", str(exc)) from None
    if chapter is None:
        raise api_error(404, "message_not_found", "Message not found.")
    return {"chapter": chapter}


class ChapterRenameBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str


@router.get("/api/conversations/{conversation_id}/chapters")
async def list_chapters(conversation_id: str) -> dict:
    _found(await asyncio.to_thread(chat_data.get_conversation, conversation_id))
    return {"chapters": await asyncio.to_thread(chapters_store.listing, conversation_id)}


@router.patch("/api/conversations/{conversation_id}/chapters/{message_id}")
async def rename_chapter(conversation_id: str, message_id: str, body: ChapterRenameBody) -> dict:
    _found(await asyncio.to_thread(chat_data.get_conversation, conversation_id))
    try:
        chapter = await asyncio.to_thread(chapters_store.rename, conversation_id, message_id, body.title)
    except ValueError as exc:
        raise api_error(422, "invalid_chapter", str(exc)) from None
    if chapter is None:
        raise api_error(404, "chapter_not_found", "Chapter not found.")
    return {"chapter": chapter}


@router.delete("/api/messages/{message_id}/chapter")
async def delete_chapter(message_id: str) -> dict:
    if not await asyncio.to_thread(chapters_store.remove, message_id):
        raise api_error(404, "chapter_not_found", "Chapter not found.")
    return {"deleted": True}


@router.get("/api/conversations/{conversation_id}/auto-continue")
async def get_conversation_auto_continue(conversation_id: str) -> dict:
    """Tugas auto-continue ``pending`` aktif untuk percakapan ini (31b.6), atau ``{"task": null}``."""
    from store import auto_continue as auto_continue_store

    _found(await asyncio.to_thread(chat_data.get_conversation, conversation_id))
    task = await asyncio.to_thread(auto_continue_store.get_pending_for_conversation, conversation_id)
    return {"task": task}


@router.delete("/api/conversations/{conversation_id}/auto-continue")
async def delete_conversation_auto_continue(conversation_id: str) -> dict:
    """Batalkan tugas auto-continue ``pending`` untuk percakapan ini (tombol Don't continue, 31b.6)."""
    from store import auto_continue as auto_continue_store

    _found(await asyncio.to_thread(chat_data.get_conversation, conversation_id))
    cancelled = await asyncio.to_thread(auto_continue_store.cancel_for_conversation, conversation_id)
    if cancelled is not None:
        await asyncio.to_thread(
            audit.record,
            "auto_continue",
            "admin",
            "approved",
            summary="auto-continue dibatalkan",
            detail={"conversation_id": conversation_id, "task_id": cancelled["id"]},
            actor="user",
        )
    return {"cancelled": cancelled is not None, "task": cancelled}
