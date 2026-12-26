"""Run Manager (Fase 3): jalankan generator tugas agent LEPAS dari koneksi HTTP.

Sebelumnya loop agent hidup di dalam generator SSE milik response, sehingga klien yang putus (mis. HP kehilangan sinyal)
membatalkan giliran. Sekarang:

* ``RunManager.start`` menjalankan generator frame di ``asyncio.Task`` milik manager dan mencatat tiap frame ke log
  (memori; plus tabel ``agent_events`` untuk tugas yang boleh disimpan);
* klien (desktop, browser HP, Telegram) hanya ``subscribe`` ke log itu: putus lalu sambung lagi dengan ``Last-Event-ID``
  menerima semua frame sesudah id tersebut, tanpa kehilangan satu pun;
* ``stop`` membatalkan tugas; ``max_seconds`` adalah anggaran waktu dinding.

Tugas incognito/side chat (``persistent=False``) hanya ada di memori: tidak pernah menyentuh database.
"""

from __future__ import annotations

import activity
import full_speed
import asyncio
import json
import logging
import os
import time
import uuid
from collections.abc import AsyncIterator
from concurrent.futures import ThreadPoolExecutor
from functools import partial
from dataclasses import dataclass, field
from typing import Any, Optional

import threading
from providers.errors import error_frame_code, upstream_diagnostic
import run_context
import steer_inbox
import untrusted
import work_mode
from store import db
from store import tasks as task_store

logger = logging.getLogger(__name__)

DEFAULT_MAX_SECONDS = 900.0
DEFAULT_KEEP_SECONDS = 600.0
FLUSH_INTERVAL_SECONDS = 0.5
KEEPALIVE_SECONDS = 15.0
REPLAY_PAGE = 5000  # event per halaman saat replay dari log (21.6-10, H-19)

STATUS_RUNNING = "running"


def _env_float(name: str, default: float) -> float:
    try:
        value = float(os.getenv(name, default))
    except ValueError:
        return default
    return value if value > 0 else default


def max_seconds() -> float:
    return _env_float("AGENT_TASK_MAX_SECONDS", DEFAULT_MAX_SECONDS)


def task_retention_days() -> int:
    try:
        return int(os.getenv("AGENT_TASK_RETENTION_DAYS", "7"))
    except ValueError:
        return 7


def keep_seconds() -> float:
    return _env_float("AGENT_RUN_KEEP_SECONDS", DEFAULT_KEEP_SECONDS)


def _frame(payload: dict[str, Any]) -> str:
    return f"data: {json.dumps(payload, ensure_ascii=False)}\n\n"


LIVE_CARD_PREFIX = 'data: {"type": "ask_user_question", "live_card": true'  # kartu izin yang hanya hidup di memori (cli_engine.live_cards)
CARD_CLOSED_FRAME = _frame({"type": "card_closed"})  # pengganti frame kartu; klien mengabaikan jenis yang tidak dikenal


def sse_event(seq: int, frame: str) -> str:
    """Frame dengan ``id:`` SSE agar klien bisa menyambung lagi lewat ``Last-Event-ID``."""
    return f"id: {seq}\n{frame}"


@dataclass
class Run:
    id: str
    kind: str
    conversation_id: Optional[str]
    persistent: bool
    channel: str = "desktop"
    route: Optional[str] = None
    status: str = STATUS_RUNNING
    events: list[str] = field(default_factory=list)  # frame ke-n punya seq n+1
    subscribers: set[asyncio.Queue] = field(default_factory=set)
    task: Optional[asyncio.Task] = None
    stop_requested: bool = False
    started: bool = False
    max_steps: Optional[int] = None
    work_mode: Optional[str] = None
    envelope: object = None
    task_id: Optional[str] = None  # id tugas untuk penghitung per tugas; resume mewarisi id dari giliran yang dijeda (21.7-7, AB-07-14)
    tainted_by: Optional[str] = None  # sumber taint awal giliran (mis. penyaring kanal 26b.3)
    cancel_event: threading.Event = field(default_factory=threading.Event)
    outcome: dict = field(default_factory=dict)  # diisi pipeline chat lewat RunContext.outcome (partial_message_id; 14b.B4e)
    unflushed: list[tuple[int, str]] = field(default_factory=list)
    side_chat_id: Optional[str] = None  # id tab side_chats aktif bila giliran side chat (Fase 34.1 D-1)
    is_side_chat: bool = False
    team_id: Optional[str] = None  # id Tim Bot aktif (Fase 35.4)
    bot_id: Optional[str] = None  # id Bot aktif (Fase 35.4)
    hard_stop: threading.Event = field(default_factory=threading.Event)
    context: Optional[run_context.RunContext] = None  # diisi _drive; dibaca Hard Stop untuk mode hidup tugas ini
    hard_stops: int = 0  # jumlah Hard Stop saat tugas dibuat
    hold_seq: Optional[int] = None  # frame kartu izin hidup yang belum dijawab (37.3): langganan berhenti sesudahnya
    answered_seq: int = 0  # frame kartu izin hidup terakhir yang dijawab: kanal chat melanjutkan langganan dari sini
    card_lock: asyncio.Lock = field(default_factory=asyncio.Lock)  # satu kartu hidup per run (37.4: tool Works bisa paralel)

    @property
    def finished(self) -> bool:
        return self.status != STATUS_RUNNING


class RunManager:
    def __init__(self) -> None:
        self.runs: dict[str, Run] = {}
        self._flusher: Optional[asyncio.Task] = None
        self._flusher_loop: Optional[asyncio.AbstractEventLoop] = None
        self._hard_stops = 0
        # Satu thread tetap untuk semua I/O log tugas: membuat thread baru per panggilan (asyncio.to_thread) saat beberapa
        # stream mulai bersamaan bisa menahan event loop ratusan ms oleh kontensi GIL.
        self._io = ThreadPoolExecutor(max_workers=1, thread_name_prefix="run-io")

    async def _run_io(self, fn, *args):
        return await asyncio.get_running_loop().run_in_executor(self._io, partial(fn, *args))

    # --- memulai ---------------------------------------------------------------------------------------------------

    async def start(
        self,
        kind: str,
        stream: AsyncIterator[str],
        *,
        conversation_id: Optional[str] = None,
        persistent: bool = True,
        channel: str = "desktop",
        seconds: Optional[float] = None,
        max_steps: Optional[int] = None,
        route: Optional[str] = None,
        work_mode: Optional[str] = None,
        envelope: object = None,
        task_id: Optional[str] = None,
        tainted_by: Optional[str] = None,
        side_chat_id: Optional[str] = None,
        is_side_chat: bool = False,
        team_id: Optional[str] = None,
        bot_id: Optional[str] = None,
    ) -> Run:
        run = Run(
            id=str(uuid.uuid4()),
            kind=kind,
            conversation_id=conversation_id,
            persistent=persistent,
            channel=channel,
            route=route,
            max_steps=max_steps,
            work_mode=work_mode,
            envelope=envelope,
            task_id=task_id,
            tainted_by=tainted_by,
            side_chat_id=side_chat_id,
            is_side_chat=is_side_chat or bool(side_chat_id),
            team_id=team_id,
            bot_id=bot_id,
            hard_stops=self._hard_stops,
        )
        if persistent:
            await self._run_io(task_store.create, run.id, kind, conversation_id, channel)
        self.runs[run.id] = run
        activity.touch()  # curator memori hanya jalan saat idle (15.4-c)
        self._ensure_flusher()
        run.task = asyncio.create_task(self._drive(run, stream, seconds if seconds is not None else max_seconds()))
        full_speed.acquire()  # 31e.1b: done callback juga terpanggil bila dibatalkan sebelum sempat berjalan
        run.task.add_done_callback(lambda _task: full_speed.release())
        return run

    def _ensure_flusher(self) -> None:
        loop = asyncio.get_running_loop()
        if self._flusher is None or self._flusher.done() or self._flusher_loop is not loop:
            self._flusher_loop = loop
            self._flusher = loop.create_task(self._flush_loop())

    async def _flush_loop(self) -> None:
        while True:
            await asyncio.sleep(FLUSH_INTERVAL_SECONDS)
            for run in list(self.runs.values()):
                await self._flush(run)

    async def _flush(self, run: Run) -> None:
        if not run.persistent or not run.unflushed:
            return
        batch, run.unflushed = run.unflushed, []
        try:
            await self._run_io(task_store.append_events, run.id, batch)
        except Exception as exc:  # event log gagal tidak boleh menjatuhkan tugas; frame tetap ada di memori
            batch = [(seq, run.events[seq - 1]) for seq, _ in batch]  # frame kartu bisa diganti selagi ditulis (37.3)
            run.unflushed = batch + run.unflushed  # kembalikan ke antrean: dicoba lagi pada siklus berikutnya (21.6-9, H-18)
            logger.warning("gagal menyimpan event tugas: %s", type(exc).__name__)

    # --- menjalankan -----------------------------------------------------------------------------------------------

    async def _emit(self, run: Run, frame: str) -> None:
        run.events.append(frame)
        seq = len(run.events)
        if run.persistent:
            run.unflushed.append((seq, frame))
        for queue in run.subscribers:
            queue.put_nowait((seq, frame))

    async def hold(self, run: Run, frame: str) -> int:
        """Kirim frame kartu izin hidup; aliran klien berhenti sesudahnya sementara tugas tetap menunggu."""
        seq = run.hold_seq = len(run.events) + 1
        await self._emit(run, frame)
        return seq

    def release(self, run: Run, seq: int, frame: str) -> None:
        """Ganti frame kartu ``seq`` di memori supaya replay tidak menampilkan kartu mati."""
        run.events[seq - 1] = frame
        run.unflushed = [(n, frame if n == seq else old) for n, old in run.unflushed]
        if run.hold_seq == seq:
            run.hold_seq = None

    async def persist_frame(self, run: Run, seq: int) -> None:
        if not run.persistent or not seq:
            return
        try:
            await self._run_io(task_store.replace_event, run.id, seq, run.events[seq - 1])
        except Exception as exc:  # noqa: BLE001 - replay dari log tetap menyaring frame kartu hidup
            logger.warning("gagal mengganti frame kartu: %s", type(exc).__name__)

    async def _mark_partial(self, run: Run, final_status: str) -> None:
        message_id = run.outcome.get("partial_message_id")
        if not message_id:
            return
        try:
            await self._run_io(lambda: db.execute("UPDATE messages SET final_status = ? WHERE id = ?", (final_status, message_id)))
        except Exception as exc:  # noqa: BLE001
            logger.warning("status akhir pesan tidak diperbarui: %s", type(exc).__name__)

    async def _drive(self, run: Run, stream: AsyncIterator[str], seconds: float) -> None:
        status, error = "completed", None
        saw_error = False
        budget = None
        run_context.set_current(run_context.RunContext(channel=run.channel, task_id=run.task_id or run.id, conversation_id=run.conversation_id, max_steps=run.max_steps, cancel_event=run.cancel_event, hard_stop=run.hard_stop, route=run.route, work_mode=run.work_mode, envelope=run.envelope, outcome=run.outcome, side_chat_id=run.side_chat_id, is_side_chat=run.is_side_chat, team_id=run.team_id, bot_id=run.bot_id))
        if run.tainted_by:
            untrusted.mark_tainted(run.tainted_by)
        started = run.context = run_context.current()
        run.outcome[work_mode.TURN_MODE_KEY] = run.work_mode if work_mode.valid(run.work_mode) else await asyncio.to_thread(work_mode.live_mode, started)
        if run.hard_stops != self._hard_stops and run.outcome[work_mode.TURN_MODE_KEY] == "full_access":
            run.stop_requested = True  # Hard Stop ditekan selagi tugas masih menyiapkan diri
        try:
            run.started = True
            if run.stop_requested:  # stop datang sebelum tugas sempat berjalan: jangan jalankan generatornya
                raise asyncio.CancelledError()
            async with asyncio.timeout(seconds) as budget:
                async for frame in stream:
                    if frame.startswith(('data: {"type": "error"', 'data: {"type": "response_error"')):  # protokol 2 memakai response_error (21.6-8, C-F16)
                        saw_error = True  # pipeline chat mengubah galat provider menjadi frame error lalu selesai normal
                    await self._emit(run, frame)
            if saw_error:
                status, error = "failed", "stream_error"  # B2: tugas yang berakhir dengan frame error tidak boleh tercatat "completed"
        except TimeoutError as exc:
            run.cancel_event.set()
            if budget is not None and budget.expired():
                status, error = "budget_exceeded", "max_seconds"
                await self._mark_partial(run, "timeout")  # 14b.B4e: jawaban parsial yang tersimpan Stop-nya diganti "timeout"
                await self._emit(run, _frame({"type": "task_status", "status": "budget_exceeded", "code": "budget_exceeded", "message": "The task hit its time limit."}))
            else:  # TimeoutError dari dalam stream (mis. provider), bukan anggaran waktu tugas (21.6-10, H-20)
                status, error = "failed", type(exc).__name__
                logger.error("tugas %s gagal: %s", run.id, type(exc).__name__)
                await self._emit(run, _frame({"type": "task_status", "status": "failed", "code": "timeout", "message": "Sorry, something went wrong while processing your message."}))
        except asyncio.CancelledError:
            run.cancel_event.set()
            if run.stop_requested:
                status = "cancelled"
                await self._emit(run, _frame({"type": "task_status", "status": "cancelled", "code": "cancelled", "message": "The task was stopped."}))
            else:  # shutdown aplikasi
                status, error = "interrupted", "shutdown"
                await self._emit(run, _frame({"type": "task_status", "status": "interrupted", "code": "interrupted", "message": "The task was interrupted."}))
        except Exception as exc:
            status, error = "failed", type(exc).__name__
            diag = upstream_diagnostic(exc)
            logger.error("tugas %s gagal: %s%s", run.id, type(exc).__name__, f" ({diag})" if diag else "")
            await self._emit(run, _frame({"type": "task_status", "status": "failed", "code": await asyncio.to_thread(error_frame_code, exc), "message": "Sorry, something went wrong while processing your message."}))
        finally:
            activity.touch()
            if status != "completed" and run.conversation_id and not run.is_side_chat and not run.side_chat_id:
                steer_inbox.clear(run.conversation_id)  # 14c-6: Stop/galat membuang catatan yang belum disisipkan (hanya main chat)
            run.cancel_event.set()  # menghentikan pekerjaan turunan (subagent) yang mungkin masih berjalan di thread
            await self._close_stream(stream)
            run.status = status
            await self._flush(run)
            if run.persistent:
                try:
                    await self._run_io(task_store.finish, run.id, status, error)
                except Exception as exc:
                    logger.warning("gagal menutup catatan tugas: %s", type(exc).__name__)
            if run.conversation_id and not run.is_side_chat and run.side_chat_id is None:
                try:  # Fase 34.2 D-6: antrean "From side chat" disisipkan server setelah Run main selesai (tetap diantre bila main menunggu kartu)
                    import side_proposals  # impor lokal: hindari siklus impor saat startup
                    await asyncio.to_thread(side_proposals.flush_queue, run.conversation_id)
                except Exception as exc:  # noqa: BLE001 - kegagalan flush tidak boleh mengubah status Run; antrean tetap `queued`
                    logger.warning("flush antrean side chat gagal: %s", type(exc).__name__)
                if run.outcome.get(run_context.TAINT_KEY):
                    try:  # ADR 31d: isi luar di percakapan workflow mewarisi ke langkah berikutnya
                        import workflows  # impor lokal: hindari siklus impor saat startup

                        await asyncio.to_thread(workflows.note_taint, run.conversation_id)
                    except Exception as exc:  # noqa: BLE001
                        logger.warning("tanda isi luar workflow tidak tersimpan: %s", type(exc).__name__)
            for queue in run.subscribers:
                queue.put_nowait(None)
            asyncio.get_running_loop().call_later(keep_seconds(), self.runs.pop, run.id, None)

    @staticmethod
    async def _close_stream(stream: AsyncIterator[str]) -> None:
        close = getattr(stream, "aclose", None)
        if close is None:
            return
        try:
            await asyncio.shield(close())
        except BaseException as exc:  # noqa: BLE001 - penutupan best-effort
            if isinstance(exc, (KeyboardInterrupt, SystemExit)):
                raise

    # --- kontrol ---------------------------------------------------------------------------------------------------

    def get(self, run_id: str) -> Optional[Run]:
        return self.runs.get(run_id)

    def stop(self, run_id: str) -> bool:
        """Minta tugas berhenti. False bila tidak ada tugas hidup dengan id itu."""
        run = self.runs.get(run_id)
        if run is None or run.finished or run.task is None:
            return False
        run.stop_requested = True
        if run.started:  # belum mulai: _drive melihat stop_requested di langkah pertamanya (cancel() sekarang akan membuangnya tanpa finalisasi)
            run.task.cancel()
        return True

    def active_for(self, conversation_id: str) -> bool:
        """Ada tugas hidup main chat untuk percakapan ini yang belum diminta berhenti (21.9-2, R-06; 34.1 abaikan side chat)."""
        return any(
            run.conversation_id == conversation_id
            and not run.is_side_chat
            and run.side_chat_id is None
            and not run.finished
            and not run.stop_requested
            for run in self.runs.values()
        )

    def active_for_side_chat(self, side_chat_id: str) -> bool:
        """Ada tugas hidup untuk tab side chat ini yang belum diminta berhenti (Fase 34.1 D-1)."""
        return any(
            run.side_chat_id == side_chat_id and not run.finished and not run.stop_requested
            for run in self.runs.values()
        )

    def stop_side_chat(self, side_chat_id: str) -> int:
        """Hentikan semua tugas hidup milik tab side chat tertentu (Fase 34.1 D-8)."""
        return sum(1 for run_id, run in list(self.runs.items()) if run.side_chat_id == side_chat_id and self.stop(run_id))

    def busy_in_folder(self, folder: str, *, include_side_chats: bool = True) -> bool:
        """Ada tugas yang belum ``finished`` (termasuk ``stop_requested``: stop belum membunuh proses shell) di percakapan mana pun yang folder kerjanya sama.

        shortcut: hanya folder yang sama (setelah normalize), bukan repo git yang sama; naikkan bila worktree lain dari repo sama perlu ikut dijaga.
        """
        from store import audit, chat_data

        target = audit.normalize(folder)
        live = {
            run.conversation_id
            for run in self.runs.values()
            if run.conversation_id and not run.finished and (include_side_chats or (not run.is_side_chat and run.side_chat_id is None))
        }
        for cid in live:
            other = chat_data.get_work_folder(cid)
            if other and audit.normalize(other) == target:
                return True
        return False

    def main_busy_in_folder(self, folder: str, *, earlier_than: Optional[str] = None) -> bool:
        """Penjaga KS-4 (Fase 34.1 D-5): cek hanya Run main chat (bukan side chat) yang belum finished.

        ``earlier_than`` (34.17e O-A): main chat ``cid`` hanya ditolak oleh main chat LAIN yang mulai lebih dulu
        (urutan ``runs`` = urutan mulai), jadi dua main chat tidak saling menolak.
        """
        if not folder or not str(folder).strip():
            return False
        import permissions
        from store import audit, chat_data

        target = audit.normalize(str(folder))
        live: set[str] = set()
        for run in self.runs.values():
            if run.is_side_chat or run.side_chat_id is not None:
                continue
            if earlier_than is not None and run.conversation_id == earlier_than and not run.finished:
                break
            if run.conversation_id and not run.finished and run.conversation_id != earlier_than:
                live.add(run.conversation_id)
        for cid in live:
            other = chat_data.get_work_folder(cid)
            if not other:
                continue
            other_norm = audit.normalize(other)
            if other_norm == target or permissions._is_within(target, other_norm) or permissions._is_within(other_norm, target):
                return True
        return False

    def stop_all(self) -> int:
        """Minta semua tugas yang masih hidup berhenti; mengembalikan jumlahnya."""
        return sum(1 for run_id in list(self.runs) if self.stop(run_id))

    def stop_full_access(self) -> None:
        """Hard Stop (31d.1, pengecualian K-14): hentikan tugas yang sekarang boleh bertindak tanpa kartu. Aman dari thread lain."""
        self._hard_stops += 1
        for run in list(self.runs.values()):
            run.hard_stop.set()  # juga untuk tugas selesai: thread tool-nya bisa masih memulai proses
            if run.finished or run.task is None or run.context is None:
                continue
            try:
                token = run_context.set_current(run.context)
                try:
                    active = work_mode.full_access_active()
                finally:
                    run_context._current.reset(token)
                if active:  # ``stop`` menyentuh asyncio.Task, jadi harus jalan di loop milik tugas
                    run.task.get_loop().call_soon_threadsafe(self.stop, run.id)
            except Exception as exc:  # noqa: BLE001 - satu tugas gagal tidak boleh membatalkan penghentian yang lain
                logger.warning("Hard Stop gagal menghentikan tugas %s: %s", run.id, type(exc).__name__)

    async def shutdown(self) -> None:
        for run in list(self.runs.values()):
            if run.task is not None and not run.task.done():
                run.task.cancel()
        for run in list(self.runs.values()):
            if run.task is not None:
                try:
                    await run.task
                except BaseException:  # noqa: BLE001
                    pass
        if self._flusher is not None and not self._flusher.done():
            self._flusher.cancel()

    # --- langganan -------------------------------------------------------------------------------------------------

    async def subscribe(self, run_id: str, last_event_id: int = 0) -> AsyncIterator[str]:
        """Frame SSE (dengan ``id:``) sesudah ``last_event_id``. Tugas hidup: replay lalu ikuti; selesai/lama: replay dari log."""
        run = self.runs.get(run_id)
        if run is None:
            async for item in self._replay_from_store(run_id, last_event_id):
                yield item
            return
        if run.hold_seq is not None and last_event_id >= run.hold_seq:
            return
        queue: asyncio.Queue = asyncio.Queue()
        backlog = range(last_event_id + 1, len(run.events) + 1)
        finished = run.finished
        if not finished:
            run.subscribers.add(queue)  # tanpa await antara snapshot dan pendaftaran: tidak ada frame yang terlewat/ganda
        try:
            for seq in backlog:  # isi dibaca saat dikirim: frame kartu yang sudah dijawab tidak ikut
                held = seq == run.hold_seq
                yield sse_event(seq, run.events[seq - 1])
                if held:
                    return
            if finished:
                return
            while True:
                try:
                    item = await asyncio.wait_for(queue.get(), KEEPALIVE_SECONDS)
                except TimeoutError:
                    yield ": keepalive\n\n"
                    continue
                if item is None:
                    return
                seq = item[0]
                held = seq == run.hold_seq
                yield sse_event(seq, run.events[seq - 1])
                if held:
                    return
        finally:
            run.subscribers.discard(queue)

    async def _replay_from_store(self, run_id: str, last_event_id: int) -> AsyncIterator[str]:
        row = await asyncio.to_thread(task_store.get, run_id)
        if row is None:
            return
        cursor = last_event_id
        while True:  # halaman demi halaman: tugas panjang punya lebih dari satu halaman event (21.6-10, H-19)
            page = await asyncio.to_thread(task_store.events_after, run_id, cursor, REPLAY_PAGE)
            for seq, frame in page:  # kartu hidup tidak pernah berlaku di luar proses yang membuatnya
                yield sse_event(seq, CARD_CLOSED_FRAME if frame.startswith(LIVE_CARD_PREFIX) else frame)
            if len(page) < REPLAY_PAGE:
                break
            cursor = page[-1][0]
        if row["status"] == "running":  # tercatat berjalan tetapi tidak hidup di proses ini: sisa proses lama
            await asyncio.to_thread(task_store.mark_interrupted, run_id)
            row = await asyncio.to_thread(task_store.get, run_id)
        if row["status"] == "interrupted" and int(row["last_seq"]) >= last_event_id:
            yield sse_event(int(row["last_seq"]) + 1, _frame({"type": "task_status", "status": "interrupted", "code": "interrupted", "message": "The task was interrupted because the app restarted."}))


manager = RunManager()
