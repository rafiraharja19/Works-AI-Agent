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
from conversations import set_conversation_title
from channels import Principal
from run_manager import Run
from store import jobs as job_store
import job_envelope

logger = logging.getLogger(__name__)

TICK_SECONDS = 15.0
LATE_GRACE_SECONDS = 120.0
MAX_PARALLEL_JOBS = 2
STALE_RUN_SECONDS = 3600.0  # baris ``running`` tanpa pengawas hidup yang lebih tua dari ini dianggap terputus (21.6-7, C-F17)

def enabled() -> bool:
    return (os.getenv("AGENT_SCHEDULER") or "on").strip().lower() not in {"off", "0", "false", "no"}


StartRun = Callable[[dict[str, Any]], Awaitable[Run]]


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


class Scheduler:
    def __init__(self, start_run: Optional[StartRun] = None, tick_seconds: float = TICK_SECONDS, grace_seconds: float = LATE_GRACE_SECONDS) -> None:
        self._start_run = start_run or default_start_run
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
        if await asyncio.to_thread(budget_guard.block_reason, "schedule", now=moment):
            return []  # henti darurat (22.6-b) atau batas belanja global (22.6-d): tetap jatuh tempo
        due = await asyncio.to_thread(job_store.due_jobs, schedule.iso(moment))
        created: list[str] = []
        for job in due:
            if job.get("team_id") or job.get("bot_id"):
                blocked = await asyncio.to_thread(
                    budget_guard.block_reason, "schedule", now=moment, team_id=job.get("team_id"), bot_id=job.get("bot_id"),
                )
                if blocked:
                    continue  # batas belanja Team/Bot ini habis: tahan job ini tanpa menahan Team lain (35.4)
            run_id = await self._fire(job, moment)
            if run_id:
                created.append(run_id)
        return created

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
        except schedule.ScheduleError:
            return None

    async def run_now(self, job_id: str) -> Optional[str]:
        """Jalankan segera (tombol "Jalankan sekarang"); tidak menggeser jadwal. None bila tugas tidak ada."""
        job = await asyncio.to_thread(job_store.get_job, job_id)
        if job is None:
            return None
        if await asyncio.to_thread(self._active_run, job_id, datetime.now(timezone.utc)):
            return ""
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
