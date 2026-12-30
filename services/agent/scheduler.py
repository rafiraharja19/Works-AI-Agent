"""Scheduler tugas terjadwal (Fase 5).

Setiap ``TICK_SECONDS`` scheduler mengambil tugas aktif yang ``next_run_at``-nya sudah lewat dan menjalankannya sebagai giliran chat biasa
lewat channel layer (kanal ``scheduler``), sehingga memakai Run Manager: stop, anggaran waktu/langkah, log event, dan percakapan baru berjudul
nama tugas. Aturan:

* Tugas terjadwal berjalan tanpa pengguna hadir: tindakan berisiko (tulis file/shell/MCP) berhenti di kartu persetujuan dan menunggu pengguna
  (status ``needs_approval``); tidak pernah dieksekusi otomatis.
* Jadwal yang terlewat lebih dari ``LATE_GRACE_SECONDS`` (laptop mati/tidur): ``catch_up=run_once`` menjalankan SATU kali sekarang,
  ``skip`` hanya mencatat ``skipped``; keduanya lalu maju ke jadwal berikutnya tanpa mengejar semua yang terlewat.
* Eksekusi yang masih berjalan saat jadwal berikutnya tiba tidak ditumpuk (dicatat ``skipped``).
* Hasil dan pemberitahuan dikirim ke kanal yang dipilih pengguna per tugas (``notifier``).
"""

from __future__ import annotations

import asyncio
import json
import logging
import os
from collections.abc import Awaitable, Callable
from datetime import datetime, timezone
from typing import Any, Optional

import budget_guard
import notifier
import schedule
import team_runtime
from conversations import set_conversation_title
from channels import Principal
from run_manager import Run
from store import auto_continue as auto_continue_store, db, jobs as job_store
import job_envelope

logger = logging.getLogger(__name__)

TICK_SECONDS = 15.0
LATE_GRACE_SECONDS = 120.0
MAX_PARALLEL_JOBS = 2
STALE_RUN_SECONDS = 3600.0  # baris ``running`` tanpa pengawas hidup yang lebih tua dari ini dianggap terputus (21.6-7, C-F17)

SKIP_REASONS = {
    "bot_archived": "The Bot for this job is archived.",
    "bot_not_found": "The Bot for this job was deleted.",
    "bot_team_mismatch": "The Bot for this job moved to another Team.",
    "team_archived": "The Team for this job is archived.",
    "team_not_found": "The Team for this job no longer exists.",
}


def enabled() -> bool:
    return (os.getenv("AGENT_SCHEDULER") or "on").strip().lower() not in {"off", "0", "false", "no"}


StartRun = Callable[[dict[str, Any]], Awaitable[Run]]
StartAutoContinue = Callable[[dict[str, Any]], Awaitable[Run]]


def _frames(run: Run) -> list[dict[str, Any]]:
    out = []
    for frame in run.events:
        try:
            out.append(json.loads(frame[len("data: "):]))
        except ValueError:
            continue
    return out


def summarize(run: Run) -> tuple[str, Optional[str], Optional[str]]:
    """(status job_runs, teks hasil, galat) dari status dan frame sebuah Run."""
    frames = _frames(run)
    cards = [f for f in frames if f.get("type") == "ask_user_question"]
    if cards:
        plan_text = next((str(q.get("question") or "") for f in cards for q in (f.get("questions") or []) if isinstance(q, dict) and q.get("kind") == "plan"), None)
        return "needs_approval", plan_text, None  # job mode Plan: rencana tersimpan di riwayat run (Fase 18.5)
    errors = [f for f in frames if f.get("type") in ("error", "response_error")]
    text = next((f.get("message") or f.get("content") for f in reversed(frames) if f.get("type") in ("done", "response_done") and (f.get("message") or f.get("content"))), None)
    if errors and not text:
        return "failed", None, str(errors[-1].get("message") or "error")[:500]
    mapping = {"completed": "completed", "failed": "failed", "cancelled": "cancelled", "budget_exceeded": "budget_exceeded", "interrupted": "interrupted"}
    status = mapping.get(run.status, "failed")
    return status, text if isinstance(text, str) else None, None if status == "completed" else status


async def default_start_run(job: dict[str, Any]) -> Run:
    """Jalankan instruksi tugas sebagai giliran chat baru (percakapan baru) di kanal ``scheduler``."""
    from channels import layer

    run = await layer.receive_message(
        Principal("scheduler", job["id"]),
        job["instruction"],
        user_name="Jadwal",
        protocol="1",
        seconds=float(job["max_seconds"]),
        max_steps=int(job["max_steps"]),
        work_mode=job.get("mode") or "manual",
        envelope=job_envelope.load_for_run(job),  # izin di depan (18.5b): None bila belum disetujui atau isi job berubah
        team_id=job.get("team_id") or "umum",
        bot_id=job.get("bot_id"),
    )
    if run.conversation_id:
        try:
            await asyncio.to_thread(set_conversation_title, run.conversation_id, f"Schedule: {job['name']}"[:200])
        except Exception as exc:  # noqa: BLE001 - judul hanya kosmetik
            logger.warning("judul percakapan jadwal dilewati: %s", type(exc).__name__)
    return run


async def default_start_auto_continue(task: dict[str, Any]) -> Run:
    """Lanjutkan percakapan yang dijadwalkan ``auto_continue_tasks`` (``retry_turn`` atau ``resume_loop``).

    Selalu memakai ``work_mode`` aktual percakapan (tidak pernah menaikkan hak izin) dan tunduk pada ``approval_policy``.
    """
    from channels import layer
    import run_context
    import untrusted
    import work_mode as work_mode_mod
    from chat_pipeline.stream_response import _prepare_chat_stream
    from chat_pipeline.resume_response import _stream_auto_continue_loop
    from resume_guard import validate_auto_continue_state
    from tree_mode import enabled as tree_mode_enabled

    conversation_id = task["conversation_id"]
    principal = Principal("scheduler", task["id"])
    actual_mode = await asyncio.to_thread(work_mode_mod.get, conversation_id)
    if not work_mode_mod.allowed_for_channel(actual_mode, principal.channel):
        actual_mode = work_mode_mod.DEFAULT_MODE

    raw_state_json = task.get("resume_state_json")
    tainted_by: Optional[str] = None
    if task["mode"] == "resume_loop":
        raw_state = json.loads(raw_state_json or "{}")
        validated_state = validate_auto_continue_state(raw_state)
        raw_tainted = validated_state.get("tainted_by")
        tainted_by = raw_tainted.strip()[:80] if isinstance(raw_tainted, str) and raw_tainted.strip() else None
        return await layer.runs.start(
            "resume",
            _stream_auto_continue_loop(task, protocol_version=2),
            conversation_id=conversation_id,
            persistent=True,
            channel=principal.channel,
            route=principal.id,
            work_mode=actual_mode,
            tainted_by=tainted_by,
        )

    # mode == 'retry_turn': jangan pernah menulis ulang pesan user.
    if raw_state_json:
        raw_state = json.loads(raw_state_json)
        if not isinstance(raw_state, dict):
            raise ValueError("auto_continue metadata invalid")
        raw_tainted = raw_state.get("tainted_by")
        if raw_tainted is not None and (
            not isinstance(raw_tainted, str) or not raw_tainted.strip() or len(raw_tainted) > 80
        ):
            raise ValueError("auto_continue tainted_by invalid")
        tainted_by = raw_tainted.strip()[:80] if isinstance(raw_tainted, str) else None
    user_row = await asyncio.to_thread(
        db.row,
        "SELECT id, content, parent_id, context_log FROM messages WHERE id = ? AND conversation_id = ?",
        (task["user_message_id"], conversation_id),
    )
    if user_row is None:
        raise ValueError("auto_continue user_message missing")
    tainted_by = run_context.strong_taint(tainted_by) or untrusted.web_attachment_taint(None, user_row.get("content")) or tainted_by
    prepared = await asyncio.to_thread(
        run_context.run_in_channel,
        principal.channel,
        _prepare_chat_stream,
        message=str(user_row.get("content") or ""),
        conversation_id=conversation_id,
        incognito="false",
        history="[]",
        files=[],
        file_url=None,
        file_references=None,
        user_name="Pengguna",
        repair_hint=None,
        x_response_protocol="2",
        recorded_message=user_row,
    )
    prepared["skip_user_persist"] = True
    prepared["auto_continue_attempt"] = int(task.get("attempt") or 1)
    prepared["auto_continue_user_message_id"] = task["user_message_id"]
    prepared["auto_continue_task_id"] = task["id"]
    if tree_mode_enabled():
        prepared["tree_parent_id"] = task["user_message_id"]
        prepared["tree_expected_leaf_id"] = task["expected_leaf_id"]
        prepared["tree_context_leaf_id"] = user_row.get("parent_id")
        prepared["tree_context_explicit"] = True
    return await layer.start_chat(principal, prepared, work_mode=actual_mode, tainted_by=tainted_by)


class Scheduler:
    def __init__(
        self,
        start_run: Optional[StartRun] = None,
        tick_seconds: float = TICK_SECONDS,
        grace_seconds: float = LATE_GRACE_SECONDS,
        start_auto_continue: Optional[StartAutoContinue] = None,
    ) -> None:
        self._start_run = start_run or default_start_run
        self._start_auto_continue = start_auto_continue or default_start_auto_continue
        self.tick_seconds = tick_seconds
        self.grace_seconds = grace_seconds
        self._watchers: set[asyncio.Task] = set()
        self._live: set[str] = set()  # id job_runs yang pengawasnya hidup di proses ini
        self._deferred: set[str] = set()  # tugas yang menunggu giliran karena batas paralel (bukan "terlewat")
        self._loop: Optional[asyncio.AbstractEventLoop] = None

    # --- siklus ----------------------------------------------------------------------------------------------------

    def bind_loop(self, loop: asyncio.AbstractEventLoop) -> None:
        """Loop utama, agar tool agent (thread pekerja) bisa menjalankan ``run_now`` (15.5-c)."""
        self._loop = loop

    def loop_ref(self) -> Optional[asyncio.AbstractEventLoop]:
        return self._loop

    async def loop(self) -> None:
        self._loop = asyncio.get_running_loop()
        await asyncio.to_thread(job_store.mark_interrupted_runs)
        await asyncio.to_thread(auto_continue_store.mark_orphaned_running_failed)
        while True:
            try:
                await self.tick()
            except asyncio.CancelledError:
                raise
            except Exception as exc:  # noqa: BLE001 - scheduler tidak boleh mati
                logger.warning("tick scheduler gagal: %s", type(exc).__name__)
            await asyncio.sleep(self.tick_seconds)

    async def shutdown(self) -> None:
        for watcher in list(self._watchers):
            watcher.cancel()
        await asyncio.gather(*self._watchers, return_exceptions=True)

    async def wait_idle(self) -> None:
        """Tunggu semua eksekusi yang sedang diawasi selesai (untuk test dan shutdown rapi)."""
        while self._watchers:
            await asyncio.gather(*list(self._watchers), return_exceptions=True)

    # --- tick ------------------------------------------------------------------------------------------------------

    async def tick(self, now: Optional[datetime] = None) -> list[str]:
        """Proses semua tugas yang jatuh tempo. Mengembalikan id ``job_runs`` yang dibuat."""
        moment = now or datetime.now(timezone.utc)
        created: list[str] = []
        if not await asyncio.to_thread(budget_guard.block_reason, "schedule", now=moment):
            due = await asyncio.to_thread(job_store.due_jobs, schedule.iso(moment))
            for job in due:
                try:  # satu jadwal yang galat tidak boleh menahan jadwal lain atau auto-continue (35.9 D1)
                    run_id = await self._fire_due(job, moment)
                except Exception as exc:  # noqa: BLE001
                    code = str(getattr(exc, "code", None) or type(exc).__name__)
                    logger.warning("jadwal dilewati karena galat: %s", code)
                    try:
                        run_id = await self._skip(job, code, moment)
                    except Exception as inner:  # noqa: BLE001
                        logger.warning("mencatat jadwal yang dilewati juga gagal: %s", type(inner).__name__)
                        continue
                if run_id:
                    created.append(run_id)
        await self._tick_auto_continue(moment)
        return created

    async def _fire_due(self, job: dict[str, Any], moment: datetime) -> Optional[str]:
        reason = await asyncio.to_thread(team_runtime.scope_error, job.get("team_id"), job.get("bot_id"))
        if reason:
            return await self._skip(job, reason, moment)
        if job.get("team_id") or job.get("bot_id"):
            blocked = await asyncio.to_thread(
                budget_guard.block_reason, "schedule", now=moment, team_id=job.get("team_id"), bot_id=job.get("bot_id"),
            )
            if blocked:
                return None  # batas belanja Team/Bot ini habis: tahan job ini tanpa menahan Team lain (35.4)
        return await self._fire(job, moment)

    async def _skip(self, job: dict[str, Any], code: str, now: datetime, *, trigger: str = "schedule") -> str:
        """Catat run ``skipped`` yang terbaca pemilik dan beri tahu sekali per alasan; jadwal maju tanpa mengejar yang terlewat (35.9)."""
        message = SKIP_REASONS.get(code, f"The job could not be run ({code}).")
        previous = await asyncio.to_thread(job_store.list_runs, job["id"], 1)
        manual = trigger == "manual"
        run = await asyncio.to_thread(job_store.create_run, job["id"], trigger, None if manual else job["next_run_at"], "skipped", message)
        if not manual:
            self._deferred.discard(job["id"])
            await asyncio.to_thread(job_store.advance, job["id"], await asyncio.to_thread(self._next_after, job, now))
        if not previous or previous[0]["error"] != message:
            await asyncio.to_thread(notifier.notify, job, run, "failed", f"{job['name']}: skipped", message)
        return run["id"]

    async def _tick_auto_continue(self, moment: datetime) -> list[str]:
        """Proses tugas ``auto_continue_tasks`` yang sudah jatuh tempo (Fase 31b.6)."""
        await asyncio.to_thread(auto_continue_store.expire_stale, moment)
        if await asyncio.to_thread(budget_guard.block_reason, "auto_continue"):
            return []
        claimed = await asyncio.to_thread(auto_continue_store.claim_due_tasks, moment)
        started: list[str] = []
        for task in claimed:
            try:
                if await self._continue_task(task, moment):
                    started.append(task["id"])
            except Exception as exc:  # noqa: BLE001 - satu tugas galat tidak menahan tugas lain (35.9)
                logger.warning("auto-continue dilewati karena galat: %s", type(exc).__name__)
                await asyncio.to_thread(auto_continue_store.mark_failed, task["id"], error_code=f"start_failed_{type(exc).__name__.lower()}"[:64], now=moment)
        return started

    async def _continue_task(self, task: dict[str, Any], moment: datetime) -> bool:
        from channels import layer
        from chat_pipeline.stream_response import _current_leaf_id

        task_id = task["id"]
        conv_id = task["conversation_id"]
        if layer.runs.active_for(conv_id):
            await asyncio.to_thread(auto_continue_store.release_to_pending, task_id)
            return False
        conv = await asyncio.to_thread(
            db.row,
            "SELECT id, archived, team_id, bot_id FROM conversations WHERE id = ?",
            (conv_id,),
        )
        if conv is None or conv.get("archived"):
            await asyncio.to_thread(auto_continue_store.mark_superseded, task_id, error_code="conversation_archived", now=moment)
            return False
        scope = {"team_id": conv.get("team_id"), "bot_id": conv.get("bot_id")}
        reason = await asyncio.to_thread(team_runtime.scope_error, scope["team_id"], scope["bot_id"])
        if reason:
            await asyncio.to_thread(auto_continue_store.mark_superseded, task_id, error_code=reason, now=moment)
            return False
        # shortcut: tugas yang ditahan anggaran tetap menempati slot klaim; perluas klaim bila >10 tertahan sekaligus.
        if await asyncio.to_thread(budget_guard.block_reason, "auto_continue", now=moment, **scope):
            await asyncio.to_thread(auto_continue_store.release_to_pending, task_id)
            return False
        current_leaf = await asyncio.to_thread(_current_leaf_id, conv_id)
        if current_leaf != task["expected_leaf_id"]:
            await asyncio.to_thread(auto_continue_store.mark_superseded, task_id, error_code="conversation_changed", now=moment)
            return False
        try:
            run = await self._start_auto_continue(task)
        except Exception as exc:  # noqa: BLE001 - satu tugas gagal tidak mematikan scheduler
            logger.warning("auto-continue gagal dimulai: %s", type(exc).__name__)
            await asyncio.to_thread(
                auto_continue_store.mark_failed,
                task_id,
                error_code=f"start_failed_{type(exc).__name__.lower()}"[:64],
                now=moment,
            )
            return False
        await asyncio.to_thread(auto_continue_store.attach_run_id, task_id, run.id)
        watcher = asyncio.create_task(self._watch_auto_continue(task_id, run))
        self._watchers.add(watcher)
        watcher.add_done_callback(self._watchers.discard)
        return True

    async def _watch_auto_continue(self, task_id: str, run: Run) -> None:
        try:
            if run.task is not None:
                await asyncio.shield(run.task)
        except asyncio.CancelledError:
            raise
        except Exception:  # noqa: BLE001
            pass
        status, _text, error = summarize(run)
        if status in ("completed", "needs_approval"):
            await asyncio.to_thread(auto_continue_store.mark_completed, task_id, run_id=run.id)
        else:
            await asyncio.to_thread(
                auto_continue_store.mark_failed,
                task_id,
                error_code=error or status,
                run_id=run.id,
            )

    async def _fire(self, job: dict[str, Any], now: datetime) -> Optional[str]:
        scheduled_for = job["next_run_at"]
        due_at = schedule.parse_iso(scheduled_for)
        late = (now - due_at).total_seconds() if due_at else 0.0
        trigger = "schedule"
        next_run = await asyncio.to_thread(self._next_after, job, now)
        if await asyncio.to_thread(self._active_run, job["id"], now):
            run = await asyncio.to_thread(job_store.create_run, job["id"], trigger, scheduled_for, "skipped", "overlap")
            await asyncio.to_thread(job_store.advance, job["id"], next_run)
            return run["id"]
        if len(self._live) >= MAX_PARALLEL_JOBS:
            self._deferred.add(job["id"])  # tetap jatuh tempo; dicoba lagi pada tick berikutnya (21.6-7, C-F18)
            return None
        deferred = job["id"] in self._deferred
        self._deferred.discard(job["id"])
        if late > self.grace_seconds and not deferred:
            if job["catch_up"] == "skip":
                run = await asyncio.to_thread(job_store.create_run, job["id"], "catch_up", scheduled_for, "skipped", "missed")
                await asyncio.to_thread(job_store.advance, job["id"], next_run)
                await asyncio.to_thread(notifier.notify, job, run, "missed", f"{job['name']}: missed", "The schedule was missed because the app was not running; skipped.")
                return run["id"]
            trigger = "catch_up"
        run_id = await self._launch(job, trigger, scheduled_for)
        await asyncio.to_thread(job_store.advance, job["id"], next_run, schedule.iso(now))
        return run_id

    @staticmethod
    def _next_after(job: dict[str, Any], now: datetime) -> Optional[str]:
        try:
            return schedule.iso(schedule.next_run(job["schedule_kind"], job["schedule_spec"], now))
        except Exception:  # noqa: BLE001 - spek rusak tidak boleh membuat jadwal macet di antrean (35.9 D1)
            return None

    async def run_now(self, job_id: str) -> Optional[str]:
        """Jalankan segera (tombol "Jalankan sekarang"); tidak menggeser jadwal. None bila tugas tidak ada."""
        job = await asyncio.to_thread(job_store.get_job, job_id)
        if job is None:
            return None
        now = datetime.now(timezone.utc)
        if await asyncio.to_thread(self._active_run, job_id, now):
            return ""
        reason = await asyncio.to_thread(team_runtime.scope_error, job.get("team_id"), job.get("bot_id"))
        if reason:
            return await self._skip(job, reason, now, trigger="manual")
        return await self._launch(job, "manual", None)

    def _active_run(self, job_id: str, now: datetime) -> Optional[dict[str, Any]]:
        """Eksekusi ``running`` milik tugas ini yang masih sah. Baris tanpa pengawas hidup dan lebih tua dari ``STALE_RUN_SECONDS`` ditandai ``interrupted`` (21.6-7, C-F17)."""
        row = job_store.running_run(job_id)
        if row is None or row["id"] in self._live:
            return row
        created = None
        try:
            created = schedule.parse_iso(row.get("created_at"))
        except ValueError:
            pass
        if created is not None and (now - created).total_seconds() > STALE_RUN_SECONDS:
            job_store.finish_run(row["id"], "interrupted", error="stale_no_watcher")
            return None
        return row

    # --- eksekusi --------------------------------------------------------------------------------------------------

    async def _launch(self, job: dict[str, Any], trigger: str, scheduled_for: Optional[str]) -> str:
        run_row = await asyncio.to_thread(job_store.create_run, job["id"], trigger, scheduled_for)
        try:
            run = await self._start_run(job)
        except Exception as exc:  # noqa: BLE001
            logger.warning("tugas terjadwal gagal dimulai: %s", type(exc).__name__)
            await asyncio.to_thread(job_store.finish_run, run_row["id"], "failed", error=f"start_failed:{type(exc).__name__}")
            await asyncio.to_thread(notifier.notify, job, run_row, "failed", f"{job['name']}: failed to start", "The job could not be started.")
            return run_row["id"]
        await asyncio.to_thread(job_store.attach_task, run_row["id"], run.id)
        self._live.add(run_row["id"])
        watcher = asyncio.create_task(self._watch(job, run_row["id"], run))
        self._watchers.add(watcher)
        watcher.add_done_callback(self._watchers.discard)
        return run_row["id"]

    async def _watch(self, job: dict[str, Any], run_id: str, run: Run) -> None:
        try:
            await self._watch_inner(job, run_id, run)
        except asyncio.CancelledError:
            raise
        except Exception as exc:  # noqa: BLE001 - run tidak boleh tertinggal 'running' sampai backend restart (21.6-7, C-F17)
            logger.warning("pengawas tugas terjadwal gagal: %s", type(exc).__name__)
            try:
                row = await asyncio.to_thread(job_store.get_run, run_id)
                if row is not None and row["status"] == "running":
                    await asyncio.to_thread(job_store.finish_run, run_id, "failed", error=f"watch_failed:{type(exc).__name__}")
            except Exception as inner:  # noqa: BLE001
                logger.warning("menutup run yang gagal diawasi juga gagal: %s", type(inner).__name__)
        finally:
            self._live.discard(run_id)

    async def _watch_inner(self, job: dict[str, Any], run_id: str, run: Run) -> None:
        try:
            if run.task is not None:
                await asyncio.shield(run.task)
        except asyncio.CancelledError:
            raise
        except Exception:  # noqa: BLE001 - kegagalan sudah tercermin di run.status
            pass
        status, text, error = summarize(run)
        await asyncio.to_thread(job_store.finish_run, run_id, status, result_text=text, error=error, conversation_id=run.conversation_id)
        row = await asyncio.to_thread(job_store.get_run, run_id)
        event = {"completed": "completed", "needs_approval": "needs_approval"}.get(status, "failed")
        title = {"completed": f"{job['name']}: finished", "needs_approval": f"{job['name']}: needs approval"}.get(event, f"{job['name']}: failed ({status})")
        body = (text or error or "Open the conversation to continue.") if event == "needs_approval" else (text or error or "")
        await asyncio.to_thread(notifier.notify, job, row or {"id": run_id}, event, title, body)


scheduler = Scheduler()
