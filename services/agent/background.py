"""Tugas latar (Fase 15.5-f): ``/bg <tugas>`` dan ``delegate`` dengan ``background=true``.

* ``/bg``: satu sesi agent penuh di PERCAKAPAN BARU (kanal desktop), berjalan tanpa menahan chat yang sedang dibuka. Persetujuan tool tetap lewat
  kartu di percakapan itu dan muncul di Inbox; tanpa orang, sesi berhenti di ``needs_approval``.
* ``delegate`` latar: subagent (profil, tool, dan batas yang sama seperti ``delegate`` biasa, TANPA persetujuan karena tidak ada induk yang
  menunggu) berjalan paralel di thread; hasilnya ditulis sebagai pesan asisten di percakapan baru "Background: ...". Tindakan yang diusulkan
  subagent tidak dijalankan; hanya dilaporkan.
* Keduanya dibatasi ``MAX_ACTIVE`` sekaligus, tercatat di ``background_runs``, dan hasilnya memicu notifikasi (riwayat + desktop) dan item Inbox
  sampai ditandai dibaca.
"""

from __future__ import annotations

import asyncio
import contextvars
import dataclasses
import logging
import threading
import uuid
from concurrent.futures import ThreadPoolExecutor
from typing import Any, Callable, Optional

import full_speed
from agent_context import handoff
import run_context
import run_status
import team_runtime
import work_mode
from secret_redaction import redact_secrets
from store import audit, db
from store import jobs as job_store

logger = logging.getLogger(__name__)

MAX_ACTIVE = 3
MAX_INSTRUCTION = 4000
BG_SECONDS = 900.0
BG_STEPS = 10
RECENT_DAYS = 3
NOTIFY_CHANNELS = ("history", "desktop")
STATUSES = ("running", "completed", "failed", "needs_approval", "cancelled")

_cancel_events: dict[str, threading.Event] = {}
_watchers: set["asyncio.Task[None]"] = set()


class BackgroundError(Exception):
    def __init__(self, status: int, code: str, message: str) -> None:
        super().__init__(message)
        self.status, self.code, self.message = status, code, message


def _title(text: str) -> str:
    line = " ".join(redact_secrets(text).split())
    return (line[:60] + "…") if len(line) > 60 else line


def get(run_id: str) -> Optional[dict[str, Any]]:
    return db.row("SELECT * FROM background_runs WHERE id = ?", (run_id,))


def list_runs(limit: int = 30) -> list[dict[str, Any]]:
    return db.rows("SELECT * FROM background_runs ORDER BY created_at DESC, id DESC LIMIT ?", (max(1, min(limit, 100)),))


def active_count() -> int:
    return int(db.scalar("SELECT COUNT(*) FROM background_runs WHERE status = 'running'") or 0)


def _create(kind: str, instruction: str, source: Optional[str]) -> dict[str, Any]:
    text = redact_secrets(instruction or "").strip()
    if not text or len(text) > MAX_INSTRUCTION:
        raise BackgroundError(422, "invalid_instruction", f"Describe the task in 1 to {MAX_INSTRUCTION} characters.")
    if active_count() >= MAX_ACTIVE:
        raise BackgroundError(409, "too_many_active", f"At most {MAX_ACTIVE} background tasks can run at once. Wait for one to finish.")
    run_id = str(uuid.uuid4())
    db.execute(
        "INSERT INTO background_runs (id, kind, title, instruction, source_conversation_id, created_at, message_id) VALUES (?, ?, ?, ?, ?, ?, ?)",
        (run_id, kind, _title(text), text, source, db.now_iso(), run_context.turn_message_id()),
    )
    return get(run_id)  # type: ignore[return-value]


def _finish(run_id: str, status: str, *, conversation_id: Optional[str] = None, error: Optional[str] = None, notify_body: str = "") -> None:
    row = get(run_id)
    if row is None or row["status"] != "running":
        return
    db.execute(
        "UPDATE background_runs SET status = ?, finished_at = ?, conversation_id = COALESCE(?, conversation_id), error = ? WHERE id = ?",
        (status, db.now_iso(), conversation_id, (error[:300] if error else None), run_id),
    )
    event = {"completed": "completed", "needs_approval": "needs_approval"}.get(status, "failed")
    title = {"completed": f"Background task finished: {row['title']}", "needs_approval": f"Background task needs approval: {row['title']}"}.get(event, f"Background task {status}: {row['title']}")
    team_id: Optional[str] = None
    bot_id: Optional[str] = None
    conv_id = conversation_id or row.get("source_conversation_id")
    if conv_id:
        conv = db.row("SELECT team_id, bot_id FROM conversations WHERE id = ?", (conv_id,))
        if conv:
            team_id = conv.get("team_id")
            bot_id = conv.get("bot_id")
    for channel in NOTIFY_CHANNELS:
        try:
            job_store.add_notification(
                channel, event, title, redact_secrets(notify_body)[:900],
                dedupe_key=run_status.dedupe_key("background_run", run_id, event),
                team_id=team_id, bot_id=bot_id,
            )
        except Exception as exc:  # noqa: BLE001
            logger.warning("notifikasi tugas latar gagal: %s", type(exc).__name__)
    _cancel_events.pop(run_id, None)


# --- /bg: sesi agent penuh --------------------------------------------------------------------------------------------


def _source_scope(conversation_id: Optional[str]) -> tuple[Optional[str], Optional[str]]:
    """Team dan Bot percakapan sumber; (None, None) untuk chat biasa (35.9 C5/C6)."""
    row = db.row("SELECT team_id, bot_id FROM conversations WHERE id = ?", (conversation_id,)) if conversation_id else None
    if row is None or (row["bot_id"] is None and row["team_id"] in (None, "umum")):
        return None, None
    return row["team_id"], row["bot_id"]


def _check_budget(team_id: Optional[str] = None, bot_id: Optional[str] = None) -> None:
    """22.6-d: tugas latar baru tidak dimulai saat batas belanja bulanan tercapai (``adopt`` memindahkan giliran yang sudah berjalan, jadi tidak diperiksa)."""
    import budget_guard

    ctx = run_context.current()
    team_id, bot_id = team_id or ctx.team_id, bot_id or ctx.bot_id
    if budget_guard.block_reason("background", respect_pause=False, team_id=team_id, bot_id=bot_id):
        raise BackgroundError(409, "budget_exceeded", "The monthly budget is reached. Raise the limit in Settings › Usage & budget to start background tasks.")


async def start_bg(instruction: str, source_conversation_id: Optional[str] = None, *, skills: Optional[list[str]] = None, plugins: Optional[list[str]] = None, start_run: Optional[Callable[..., Any]] = None) -> dict[str, Any]:
    team_id, bot_id = await asyncio.to_thread(_source_scope, source_conversation_id)
    gone = await asyncio.to_thread(team_runtime.scope_error, team_id, bot_id)
    if gone:
        raise BackgroundError(409, gone, "This chat's Team or Bot is not available.")
    await asyncio.to_thread(_check_budget, team_id, bot_id)
    row = await asyncio.to_thread(_create, "bg", instruction, source_conversation_id)
    try:
        run = await (start_run or _default_start)(row["instruction"], team_id=team_id, bot_id=bot_id, **({"skills": skills} if skills else {}), **({"plugins": plugins} if plugins else {}))
    except Exception as exc:  # noqa: BLE001
        logger.warning("tugas latar gagal dimulai: %s", type(exc).__name__)
        await asyncio.to_thread(_finish, row["id"], "failed", error="start_failed")
        raise BackgroundError(502, "start_failed", "The background task could not be started.") from None
    await asyncio.to_thread(
        db.execute, "UPDATE background_runs SET task_id = ?, conversation_id = ? WHERE id = ?", (run.id, run.conversation_id, row["id"])
    )
    _spawn_watch(row["id"], run)
    return get(row["id"])  # type: ignore[return-value]


def _spawn_watch(run_id: str, run: Any) -> None:
    watcher = asyncio.create_task(_watch(run_id, run))
    _watchers.add(watcher)
    watcher.add_done_callback(_watchers.discard)


def adopt(task_id: str, conversation_id: str) -> dict[str, Any]:
    """Daftarkan giliran chat yang SUDAH berjalan sebagai tugas latar (5.7c S1): eksekusinya tidak berpindah, hanya dicatat + diawasi.

    Sinkron di event loop (tanpa await di antara cek dan INSERT) supaya dua adopsi serentak tidak lolos bersamaan.
    """
    from run_manager import manager
    from store import chat_data

    run = manager.get(task_id)
    if run is None or run.conversation_id != conversation_id:
        raise BackgroundError(404, "not_found", "That chat turn was not found.")
    if run.kind not in ("chat", "resume") or not run.persistent:
        raise BackgroundError(422, "not_adoptable", "Only a saved chat turn can move to the background.")
    if run.finished:
        raise BackgroundError(409, "not_running", "That chat turn has already finished.")
    if db.scalar("SELECT 1 FROM background_runs WHERE task_id = ? AND status = 'running'", (task_id,)):
        raise BackgroundError(409, "already_background", "That chat turn is already running in the background.")
    last_user = next((m["content"] for m in reversed(chat_data.list_messages(conversation_id)) if m["role"] == "user" and m.get("content")), "")
    row = _create("bg", (last_user or "Chat turn moved to the background")[:MAX_INSTRUCTION], conversation_id)
    db.execute("UPDATE background_runs SET task_id = ?, conversation_id = ? WHERE id = ?", (task_id, conversation_id, row["id"]))
    _spawn_watch(row["id"], run)
    return get(row["id"])  # type: ignore[return-value]


async def _default_start(instruction: str, *, team_id: Optional[str] = None, bot_id: Optional[str] = None, skills: Optional[list[str]] = None, plugins: Optional[list[str]] = None) -> Any:
    from channels import DESKTOP, layer
    from conversations import set_conversation_title

    run = await layer.receive_message(DESKTOP, instruction, user_name="Pengguna", protocol="1", seconds=BG_SECONDS, max_steps=BG_STEPS, team_id=team_id, bot_id=bot_id, skills=skills, plugins=plugins)
    if run.conversation_id:
        try:
            await asyncio.to_thread(set_conversation_title, run.conversation_id, f"Background: {_title(instruction)}"[:200])
        except Exception as exc:  # noqa: BLE001 - judul hanya kosmetik
            logger.warning("judul percakapan latar dilewati: %s", type(exc).__name__)
    return run


async def _watch(run_id: str, run: Any) -> None:
    from scheduler import summarize

    try:
        if run.task is not None:
            await asyncio.shield(run.task)
    except asyncio.CancelledError:
        raise
    except Exception:  # noqa: BLE001 - kegagalan sudah tercermin di run.status
        pass
    status, text, error = summarize(run)
    mapped = {"completed": "completed", "needs_approval": "needs_approval", "cancelled": "cancelled"}.get(status, "failed")
    body = (text or error or "Open the conversation to continue.") if mapped == "needs_approval" else (text or error or "")
    await asyncio.to_thread(_finish, run_id, mapped, conversation_id=run.conversation_id, error=error, notify_body=body)


# --- delegate di latar ------------------------------------------------------------------------------------------------


def _format_results(title: str, items: list[tuple[str, dict[str, Any]]]) -> str:
    parts = [f"## Background research: {title}", ""]
    for index, (instruction, outcome) in enumerate(items, start=1):
        heading = " ".join(handoff.goal_of(instruction).split())
        parts.append(f"### {index}. {heading[:100]}{'…' if len(heading) > 100 else ''}")
        status = outcome.get("status")
        if status == "completed" and outcome.get("result"):
            parts.append(handoff.owner_view(outcome))
        elif status == "needs_approval":
            parts.append(f"_The helper wanted to do something that needs your approval, so it did not run:_ {outcome.get('request') or ''}".strip())
            if outcome.get("result"):
                parts.append(handoff.owner_view(outcome))
        elif status == "needs_connection":
            servers = ", ".join(sorted({item["server"] for item in outcome.get("needs_connection") or []}))
            parts.append(f"_The helper needs a connector that is not connected: {servers}._")
            if outcome.get("result"):
                parts.append(handoff.owner_view(outcome))
        elif outcome.get("error") == "dependency_failed":
            parts.append("_Skipped: the helper it was waiting for did not finish._")
        else:
            parts.append(f"_No result ({status or 'failed'}{': ' + str(outcome['error']) if outcome.get('error') else ''})._")
        parts.append("")
    return "\n".join(parts).strip()


def start_delegate(
    tasks: list[tuple[dict[str, Any], str]],
    parent: Any,
    *,
    max_parallel: int,
    runner: Optional[Callable[..., Any]] = None,
    wait: bool = False,
    afters: Optional[list[Optional[int]]] = None,
) -> dict[str, Any]:
    """Mulai subagent di latar (dipanggil dari thread tool). ``tasks`` = [(profil, instruksi)]; ``afters`` (opsional, sejajar) = posisi tugas yang ditunggu. Mengembalikan baris tugas latar."""
    summary = "; ".join(handoff.goal_of(instruction) for _profile, instruction in tasks)
    _check_budget()
    row = _create("delegate", summary, getattr(parent, "conversation_id", None))
    cancel = threading.Event()
    _cancel_events[row["id"]] = cancel
    # Konteks induk akan dibatalkan begitu giliran induk selesai; tugas latar memakai event pembatalan sendiri.
    # Mode giliran tidak ikut: delegate latar lolos dari Stop chat, jadi tidak boleh bertindak tanpa kartu (31d.1). Tanda isi luar tetap ikut.
    context = dataclasses.replace(parent, cancel_event=cancel, outcome={k: v for k, v in parent.outcome.items() if k != work_mode.TURN_MODE_KEY})
    snapshot = contextvars.copy_context()

    def work() -> None:
        with full_speed.active():
            _delegate()

    def _delegate() -> None:
        import subagents

        outcomes: list[tuple[str, dict[str, Any]]] = []
        try:
            batch = [(profile, instruction, (afters or [None] * len(tasks))[position]) for position, (profile, instruction) in enumerate(tasks)]
            results = subagents.run_batch(batch, context, runner, max_parallel, base_context=snapshot)
            outcomes = [(instruction, result) for (_profile, instruction), result in zip(tasks, results)]
            if cancel.is_set():
                _finish(row["id"], "cancelled")
                return
            text = _format_results(row["title"], outcomes)
            tainted = run_context.strong_taint(context.outcome.get(run_context.TAINT_KEY)) is not None  # 35.9 B2
            conversation_id = _write_conversation(row, text, tainted)
            waiting = ("needs_approval", "needs_connection")  # keduanya menunggu pemilik
            any_waiting = any(outcome.get("status") in waiting for _i, outcome in outcomes)
            all_failed = all(outcome.get("status") not in ("completed", *waiting) for _i, outcome in outcomes)
            status = "failed" if all_failed else ("needs_approval" if any_waiting else "completed")
            _finish(row["id"], status, conversation_id=conversation_id, notify_body=text[:300], error="no_result" if all_failed else None)
        except Exception as exc:  # noqa: BLE001 - tugas latar tidak boleh menjatuhkan aplikasi
            logger.warning("delegate latar gagal: %s", type(exc).__name__)
            _finish(row["id"], "failed", error=type(exc).__name__)

    thread = threading.Thread(target=work, name=f"bg-delegate-{row['id'][:8]}", daemon=True)
    thread.start()
    if wait:
        thread.join(30)
    return get(row["id"])  # type: ignore[return-value]


def _write_conversation(row: dict[str, Any], text: str, tainted: bool = False) -> str:
    import side_proposals
    from conversations import insert_message, set_conversation_title
    from store import chat_data

    source = row.get("source_conversation_id")
    origin = db.scalar("SELECT origin_channel FROM conversations WHERE id = ?", (source,)) if source else None
    # hasil percakapan email/webhook membawa teks orang lain: percakapan barunya berasal sama
    conversation = chat_data.create_conversation(origin if origin in work_mode.OTHERS_CHANNELS else None, **dict(zip(("team_id", "bot_id"), _source_scope(source))))
    set_conversation_title(conversation["id"], f"Background: {row['title']}"[:200])
    insert_message(conversation["id"], "assistant", text, model="subagents", route=side_proposals.UNTRUSTED_ROUTE if tainted else "background")
    return conversation["id"]


# --- pengelolaan -----------------------------------------------------------------------------------------------------


def cancel(run_id: str) -> dict[str, Any]:
    row = get(run_id)
    if row is None:
        raise BackgroundError(404, "not_found", "Background task not found.")
    if row["status"] != "running":
        raise BackgroundError(409, "not_running", "That task is not running.")
    event = _cancel_events.get(run_id)
    if event is not None:
        event.set()
    elif row["task_id"]:
        from run_manager import manager

        manager.stop(row["task_id"])
    _finish(run_id, "cancelled")
    return get(run_id)  # type: ignore[return-value]


def mark_seen(run_id: str) -> dict[str, Any]:
    if get(run_id) is None:
        raise BackgroundError(404, "not_found", "Background task not found.")
    db.execute("UPDATE background_runs SET seen_at = COALESCE(seen_at, ?) WHERE id = ?", (db.now_iso(), run_id))
    return get(run_id)  # type: ignore[return-value]


def mark_interrupted() -> int:
    """Saat backend mulai: tugas 'running' dari proses lama tidak dapat dilanjutkan."""
    return db.execute("UPDATE background_runs SET status = 'failed', error = 'backend_restarted', finished_at = ? WHERE status = 'running'", (db.now_iso(),)).rowcount


async def shutdown() -> None:
    for event in list(_cancel_events.values()):
        event.set()
    for watcher in list(_watchers):
        watcher.cancel()
    await asyncio.gather(*_watchers, return_exceptions=True)
    _cancel_events.clear()


def audit_started(kind: str, row: dict[str, Any], channel: str = "desktop") -> None:
    try:
        audit.record("background", "write", "executed", summary=f"tugas latar ({kind}): {row['title']}"[:200], detail={"id": row["id"]}, channel=channel, conversation_id=row.get("source_conversation_id"))
    except Exception:  # noqa: BLE001
        logger.warning("gagal menulis audit_log untuk tugas latar")
