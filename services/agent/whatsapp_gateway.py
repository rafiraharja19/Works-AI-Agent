"""Kanal WhatsApp Web (19.9, ADR-19.6b). Mati bawaan; protokolnya TIDAK resmi, jadi nomor bisa diblokir: gunakan nomor kedua.

Pustaka ``neonize`` tidak pernah dimuat di proses agent: ``whatsapp_sidecar/sidecar.py`` berjalan sebagai proses anak (JSON-lines lewat stdin/stdout, tanpa port).

Jaminan yang ditegakkan KODE:

* Hanya pesan pribadi (DM) dari nomor E.164 yang ada PERSIS di daftar nomor. Grup, pesan dari akun sendiri, dan pengirim lain diabaikan tanpa balasan.
* Balasan hanya ke chat tempat pesan terverifikasi itu datang. Model tidak punya tool kirim WhatsApp ke nomor lain.
* Persetujuan lewat balasan ANGKA (21.8, 27.2): kartu dikirim dengan dua pilihan, "1" Allow once dan "2" Deny; hanya balasan angka sah dari chat yang sama, untuk ``pending_id`` yang
  masih terbuka dan belum lewat ``APPROVAL_TTL_SECONDS`` (2 menit), yang diterima memakai pola claim → finalize (validasi sebelum pop, lewati item ``active``/sedang diklaim).
  Balasan tak dikenal tidak membatalkan kartu (dibalas petunjuk angka yang sah); kartu kedaluwarsa dibersihkan dengan pesan jelas tanpa deny diam-diam. Pilihan "izinkan sesi" tidak pernah ditawarkan.
* Kanal jauh: tanpa Auto, percakapan selalu Manual; shell boleh tetapi SELALU lewat kartu persetujuan per aksi (21.8). Lampiran dan media tidak diteruskan (hanya teks).
* Sesi (SQLite whatsmeow) disegel terenkripsi (``secret_store``) saat kanal berhenti dengan bersih; batas 30 pesan masuk per nomor per jam.
"""

from __future__ import annotations

import asyncio
import base64
import json
import logging
import re
import sys
import time
import uuid
from pathlib import Path
from typing import Any, Awaitable, Callable, Optional

from fastapi import HTTPException

import automation_pause
import channel_screening
import mcp_oauth
import secret_store
import team_runtime
import whatsapp_install
from channel_progress import ProgressBubble, ProgressState, full_access_prefix, render as render_progress
from channels import CHANNEL_WHATSAPP, Principal, layer as default_layer
from cli_engine import live_cards
from store import audit, db
from store import whatsapp as wa_store

logger = logging.getLogger(__name__)

SIDECAR_SCRIPT = Path(__file__).resolve().parent / "whatsapp_sidecar" / "sidecar.py"
HOURLY_LIMIT = 30
MAX_MESSAGE_CHARS = 3500
MAX_PARTS = 3
PART_DELAY_SECONDS = 1.5
UNKNOWN_AUDIT_INTERVAL_SECONDS = 600
RESTART_WINDOW_SECONDS = 600
MAX_RESTARTS = 5
STOP_GRACE_SECONDS = 8
PROGRESS_INTERVAL_SECONDS = 3.0  # 14c-7b: protokol tidak resmi dan tanpa batas laju terdokumentasi; lebih pelan dari Telegram (1 dtk) agar nomor tidak diblokir
PROGRESS_WINDOW_SECONDS = 14 * 60  # WhatsApp hanya mengizinkan sunting 15 menit setelah kirim
TYPING_INTERVAL_SECONDS = 8.0  # indikator "mengetik" kedaluwarsa sendiri sekitar 10 dtk
SENT_TIMEOUT_SECONDS = 15.0
SEALED_NAME = "session.enc"
PLAIN_NAME = "session.sqlite3"
DM_SERVERS = frozenset({"s.whatsapp.net", "lid"})
REPLY_PATTERN = re.compile(r"^\s*([1-4])\s*$")
APPROVAL_TTL_SECONDS = 120  # angka hanya berlaku sebentar; setelah itu kartu kedaluwarsa dan tidak dijawab diam-diam (21.8, 27.2)
HELP_TEXT = "Works is ready. Send a message to chat with the agent.\n/new - start a new conversation\n/stop - stop the running task\n/tim <name> - switch active team"
DESKTOP_ONLY = "This question needs the desktop app."


# --- sesi terenkripsi saat tidak berjalan --------------------------------------------------------------------------------------


def session_dir() -> Path:
    return db.data_dir() / "whatsapp" / "session"


def unseal_session() -> None:
    """Buka segel sesi (jika ada) menjadi berkas kerja. Berkas kerja yang sudah ada (mis. setelah proses mati mendadak) dipakai apa adanya."""
    folder = session_dir()
    folder.mkdir(parents=True, exist_ok=True)
    plain, sealed = folder / PLAIN_NAME, folder / SEALED_NAME
    if plain.exists() or not sealed.exists():
        return
    text = secret_store.decrypt_text(sealed.read_text(encoding="ascii"))
    if text is None:
        raise RuntimeError("session_unreadable")
    plain.write_bytes(base64.b64decode(text))


def seal_session() -> bool:
    """Enkripsi berkas kerja lalu hapus yang polos. Bila masih ada berkas -wal/-shm berisi data (proses belum bersih), dibiarkan polos supaya tidak ada yang hilang."""
    folder = session_dir()
    plain, sealed = folder / PLAIN_NAME, folder / SEALED_NAME
    if not plain.exists():
        return sealed.exists()
    for suffix in ("-wal", "-shm", "-journal"):
        leftover = folder / (PLAIN_NAME + suffix)
        if leftover.exists() and leftover.stat().st_size > 0:
            return False
    try:
        token = secret_store.encrypt_text(base64.b64encode(plain.read_bytes()).decode("ascii"))
    except secret_store.SecretError:
        logger.warning("sesi WhatsApp tidak bisa disegel: kunci utama tidak tersedia")
        return False
    sealed.write_text(token, encoding="ascii")
    for suffix in ("", "-wal", "-shm", "-journal"):
        (folder / (PLAIN_NAME + suffix)).unlink(missing_ok=True)
    return True


def wipe_session() -> None:
    for name in (PLAIN_NAME, PLAIN_NAME + "-wal", PLAIN_NAME + "-shm", PLAIN_NAME + "-journal", SEALED_NAME):
        (session_dir() / name).unlink(missing_ok=True)


# --- proses anak ---------------------------------------------------------------------------------------------------------------

EventHandler = Callable[[dict[str, Any]], Awaitable[None]]


class SidecarProcess:
    """Menjalankan sidecar dan menyalurkan baris protokolnya. ``argv`` hanya diubah oleh uji."""

    def __init__(self, on_event: EventHandler, *, argv: Optional[list[str]] = None) -> None:
        self.on_event = on_event
        self.argv = argv
        self.process: Optional[asyncio.subprocess.Process] = None
        self.reader: Optional[asyncio.Task] = None
        self.stderr_reader: Optional[asyncio.Task] = None

    @property
    def alive(self) -> bool:
        return self.process is not None and self.process.returncode is None

    def command(self) -> list[str]:
        return self.argv or [sys.executable, "-I", str(SIDECAR_SCRIPT), "--session-dir", str(session_dir()), "--packages", str(whatsapp_install.packages_dir())]

    async def start(self) -> None:
        import executor

        self.process = await asyncio.create_subprocess_exec(
            *self.command(), stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE, env=executor.minimal_env({})
        )
        self.reader = asyncio.create_task(self._read())
        self.stderr_reader = asyncio.create_task(self._drain_stderr())

    async def _read(self) -> None:
        assert self.process is not None and self.process.stdout is not None
        while True:
            line = await self.process.stdout.readline()
            if not line:
                break
            try:
                event = json.loads(line)
            except ValueError:
                continue
            if isinstance(event, dict):
                try:
                    await self.on_event(event)
                except asyncio.CancelledError:
                    raise
                except Exception as exc:  # noqa: BLE001 - satu pesan bermasalah tidak mematikan pembaca
                    logger.warning("galat saat memproses peristiwa WhatsApp: %s", type(exc).__name__)

    async def _drain_stderr(self) -> None:
        assert self.process is not None and self.process.stderr is not None
        while await self.process.stderr.readline():
            pass  # keluaran pustaka tidak dicatat: bisa memuat nomor dan isi pesan

    async def send(self, payload: dict[str, Any]) -> None:
        if not self.alive or self.process is None or self.process.stdin is None:
            raise RuntimeError("sidecar_not_running")
        self.process.stdin.write((json.dumps(payload, ensure_ascii=False) + "\n").encode("utf-8"))
        await self.process.stdin.drain()

    async def stop(self) -> bool:
        """Minta berhenti dengan baik; paksa mati bila tidak patuh. True bila berhenti bersih."""
        clean = True
        if self.alive:
            try:
                await self.send({"cmd": "stop"})
                await asyncio.wait_for(self.process.wait(), STOP_GRACE_SECONDS)  # type: ignore[union-attr]
            except (asyncio.TimeoutError, RuntimeError, ConnectionError, OSError):
                clean = False
                if self.process is not None and self.process.returncode is None:
                    self.process.kill()
                    await self.process.wait()
        for task in (self.reader, self.stderr_reader):
            if task is not None:
                task.cancel()
        await asyncio.gather(*(t for t in (self.reader, self.stderr_reader) if t is not None), return_exceptions=True)
        self.process = self.reader = self.stderr_reader = None
        return clean


# --- gateway -------------------------------------------------------------------------------------------------------------------


def number_of(jid: str) -> str:
    return jid.partition("@")[0].partition(":")[0]


def split_text(text: str, limit: int = MAX_MESSAGE_CHARS, max_parts: int = MAX_PARTS) -> list[str]:
    text = text.strip() or "…"
    parts = [text[i : i + limit] for i in range(0, len(text), limit)]
    if len(parts) > max_parts:
        parts = parts[:max_parts]
        parts[-1] = parts[-1][: limit - 1] + "…"
    return parts


class WhatsAppGateway:
    def __init__(self, *, channel_layer: Any = default_layer, clock: Callable[[], float] = time.monotonic, sleep: Callable[[float], Awaitable[Any]] = asyncio.sleep) -> None:
        self.layer = channel_layer
        self.clock = clock
        self.sleep = sleep
        self.sidecar: Optional[Any] = None  # SidecarProcess (atau pengganti uji) yang punya ``send``
        self.state = "stopped"
        self.qr: Optional[str] = None
        self.jid = ""
        self.error: Optional[str] = None
        self.active: dict[str, Any] = {}
        self._starting: set[str] = set()  # nomor yang sedang memulai run (menutup celah sebelum `active` terisi; 21.6-8, C-F11)
        self.pending: dict[str, dict[str, Any]] = {}  # nomor -> {pending_id, expires_at, options, question, conversation_id}
        self.chats: dict[str, str] = {}  # nomor -> chat JID terverifikasi terakhir
        self._unknown_audited: dict[str, float] = {}
        self._recent: dict[str, list[float]] = {}
        self._tasks: set[asyncio.Task] = set()
        self._requests: dict[str, asyncio.Future] = {}  # req -> id pesan terkirim (dibalas sidecar dengan "sent")
        self.progress_interval = PROGRESS_INTERVAL_SECONDS
        self.typing_interval = TYPING_INTERVAL_SECONDS
        self.request_timeout = SENT_TIMEOUT_SECONDS

    # status

    def status(self) -> dict[str, Any]:
        return {"state": self.state, "qr": self.qr if self.state == "qr" else None, "jid": self.jid, "error": self.error}

    @staticmethod
    def _audit(action: str, decision: str, summary: str, conversation_id: Optional[str] = None) -> None:
        try:
            audit.record(f"whatsapp_{action}", "admin", decision, summary=summary, channel=CHANNEL_WHATSAPP, conversation_id=conversation_id, actor="user")
        except Exception:  # noqa: BLE001
            pass

    def _spawn(self, coroutine: Awaitable[Any]) -> None:
        task = asyncio.ensure_future(coroutine)
        self._tasks.add(task)
        task.add_done_callback(self._tasks.discard)

    async def shutdown(self) -> None:
        for run in list(self.active.values()):
            self.layer.stop(run.id)
        for task in list(self._tasks):
            task.cancel()
        await asyncio.gather(*self._tasks, return_exceptions=True)

    # peristiwa dari sidecar

    async def handle_event(self, event: dict[str, Any]) -> None:
        kind = event.get("type")
        if kind == "qr" and isinstance(event.get("data"), str):
            self.state, self.qr, self.error = "qr", event["data"], None
        elif kind == "connected":
            self.state, self.qr, self.jid, self.error = "connected", None, str(event.get("jid") or ""), None
            await asyncio.to_thread(self._audit, "connection", "allowed", "WhatsApp tersambung")
        elif kind == "disconnected":
            self.state = "connecting" if self.state == "connected" else self.state
        elif kind == "logged_out":
            self.state, self.qr, self.jid = "logged_out", None, ""
            await asyncio.to_thread(wipe_session)
            await asyncio.to_thread(self._audit, "connection", "blocked", "WhatsApp keluar dari perangkat tertaut; sesi dihapus")
        elif kind == "error":
            self.error = str(event.get("code") or "error")[:120]
        elif kind == "sent":
            future = self._requests.pop(str(event.get("req") or ""), None)
            if future is not None and not future.done():
                future.set_result(str(event.get("id") or ""))
        elif kind == "message":
            self._spawn(self.handle_message(event))

    def sender_number(self, event: dict[str, Any]) -> str:
        """Nomor pengirim yang terverifikasi untuk DM, atau string kosong. Mencoba JID nomor (``s.whatsapp.net``) lebih dulu, lalu JID alternatif bila pengirim memakai LID."""
        for field in ("sender_alt", "sender"):
            jid = str(event.get(field) or "")
            user, _, server = jid.partition("@")
            if server == "s.whatsapp.net" and wa_store.normalize_number(number_of(jid)):
                return number_of(jid)
        return ""

    async def handle_message(self, event: dict[str, Any]) -> None:
        chat = str(event.get("chat") or "")
        server = chat.partition("@")[2]
        if event.get("is_group") or event.get("from_me") or server not in DM_SERVERS:
            return
        number = self.sender_number(event)
        if not number or not await asyncio.to_thread(wa_store.number_allowed, number):
            await self._note_unknown(number or number_of(str(event.get("sender") or "")))
            return
        if self._rate_limited(number):
            await asyncio.to_thread(self._audit, "message", "blocked", f"terlalu banyak pesan dari ...{number[-4:]}")
            return
        self.chats[number] = chat
        text = str(event.get("text") or "").strip()
        if not text:
            return
        command = text.split()[0].lower() if text.startswith("/") else ""
        if command == "/stop" and number in self.active:
            await self._command(number, text)
            return
        if number in self.pending and command not in ("/pause", "/resume", "/new", "/tim", "/team"):  # 27 R1, 35.4: perintah kontrol tidak terhalang kartu izin
            await self._answer_pending(number, text)
            return
        reply = await asyncio.to_thread(automation_pause.command, command, CHANNEL_WHATSAPP)  # hanya setelah lolos daftar izin (22.6-b)
        if reply is not None:
            await self._send(number, reply)
            return
        if command:
            await self._command(number, text)
            return
        if await asyncio.to_thread(automation_pause.paused):
            await self._send(number, automation_pause.PAUSED_REPLY)
            return
        await self._chat(number, text)

    async def _note_unknown(self, number: str) -> None:
        key = number or "?"
        now = self.clock()
        if now - self._unknown_audited.get(key, -1e9) > UNKNOWN_AUDIT_INTERVAL_SECONDS:
            self._unknown_audited[key] = now
            await asyncio.to_thread(self._audit, "message", "blocked", f"pesan dari nomor tidak dikenal (...{key[-4:]})")

    def _rate_limited(self, number: str) -> bool:
        now = self.clock()
        recent = [moment for moment in self._recent.get(number, []) if now - moment < 3600]
        limited = len(recent) >= HOURLY_LIMIT
        if not limited:
            recent.append(now)
        self._recent[number] = recent
        return limited

    # keluar

    async def notify_conversation(self, conversation_id: str, text: str) -> None:
        """Kirim teks ke nomor yang sedang memakai percakapan ini (14c-4); diam bila nomor tidak diketahui atau sidecar mati."""
        for number in list(self.chats):
            if await asyncio.to_thread(wa_store.get_conversation, number) == conversation_id:
                await self._send(number, text)

    async def _send(self, number: str, text: str) -> None:
        chat = self.chats.get(number)
        if not chat or self.sidecar is None:
            return
        parts = split_text(text)
        for index, part in enumerate(parts):
            if index:
                await self.sleep(PART_DELAY_SECONDS)  # jeda antarbagian: lebih ramah terhadap pembatasan WhatsApp
            await self.sidecar.send({"cmd": "send", "to": chat, "text": part})

    # gelembung progres (14c-7b)

    def _progress_bubble(self, number: str) -> ProgressBubble:
        chat = self.chats.get(number)

        async def send(text: str) -> str:
            if not chat or self.sidecar is None:
                raise RuntimeError("no_chat")
            req = uuid.uuid4().hex
            future = asyncio.get_running_loop().create_future()
            self._requests[req] = future
            try:
                await self.sidecar.send({"cmd": "send", "to": chat, "text": text[:MAX_MESSAGE_CHARS], "req": req})
                message_id = await asyncio.wait_for(future, self.request_timeout)
            finally:
                self._requests.pop(req, None)
            if not message_id:
                raise RuntimeError("no_message_id")
            return message_id

        async def edit(message_id: Any, text: str) -> None:
            await self.sidecar.send({"cmd": "edit", "to": chat, "id": message_id, "text": text[:MAX_MESSAGE_CHARS]})

        async def delete(message_id: Any) -> None:
            await self.sidecar.send({"cmd": "revoke", "to": chat, "id": message_id})

        return ProgressBubble(send, edit, delete, interval=self.progress_interval, clock=self.clock, sleep=self.sleep)

    async def _presence(self, number: str, state: str) -> None:
        chat = self.chats.get(number)
        if chat and self.sidecar is not None:
            try:
                await self.sidecar.send({"cmd": "presence", "to": chat, "state": state})
            except Exception:  # noqa: BLE001 - indikator hanya tambahan
                pass

    async def _keep_typing(self, number: str) -> None:
        while True:
            await self._presence(number, "composing")
            await asyncio.sleep(self.typing_interval)

    async def _command(self, number: str, text: str) -> None:
        command = text.split()[0].lower()
        if command in ("/start", "/help"):
            await self._send(number, HELP_TEXT)
        elif command == "/new":
            self.pending.pop(number, None)
            await asyncio.to_thread(wa_store.set_conversation, number, None)
            await self._send(number, "New conversation started.")
        elif command == "/stop":
            run = self.active.get(number)
            if run is not None:
                self.layer.stop(run.id)
                await self._send(number, "Stopped.")
            else:
                await self._send(number, "Nothing is running.")
        elif command in ("/tim", "/team"):
            arg = team_runtime.parse_team_command(text) or ""
            result = await asyncio.to_thread(team_runtime.switch_channel_team, CHANNEL_WHATSAPP, number, arg)
            if result.get("ok") and result.get("changed"):
                self.pending.pop(number, None)
                await asyncio.to_thread(wa_store.set_conversation, number, None)
            await self._send(number, str(result["message"]))
        elif command == "/mode":
            if "full_access" in text.lower() or "full-access" in text.lower():
                await asyncio.to_thread(self._audit, "mode", "denied", "tolak full_access dari WhatsApp")
                await self._send(number, "full_access cannot be enabled from a remote channel. Use the desktop app.")
            else:
                await self._send(number, HELP_TEXT)
        else:
            await self._send(number, HELP_TEXT)

    async def _chat(self, number: str, text: str) -> None:
        if number in self.active or number in self._starting:
            await self._send(number, "Still working on the previous message. Send /stop to cancel it.")
            return
        self._starting.add(number)
        try:
            principal = Principal(CHANNEL_WHATSAPP, number)
            team_id = await asyncio.to_thread(team_runtime.resolve_channel_team, CHANNEL_WHATSAPP, number)
            conversation_id = await asyncio.to_thread(wa_store.get_conversation, number)
            conversation_id = await asyncio.to_thread(team_runtime.scoped_conversation_id, conversation_id, team_id)
            screening: Optional[channel_screening.ScreeningResult] = None
            if await asyncio.to_thread(channel_screening.is_enabled, CHANNEL_WHATSAPP):
                screening = await asyncio.to_thread(channel_screening.screen_message, CHANNEL_WHATSAPP, sender=number, text=text)
                decision = "failed" if screening.status == channel_screening.STATUS_UNRATED else ("asked" if screening.tainted else "allowed")
                await asyncio.to_thread(self._audit, "screening", decision, channel_screening.audit_summary(screening), conversation_id)
            extra: dict[str, Any] = {"team_id": team_id}
            if screening and screening.taint_source:
                extra["tainted_by"] = screening.taint_source
            run = await self.layer.receive_message(principal, text, conversation_id=conversation_id, protocol="1", **extra)
            if run.conversation_id:
                await asyncio.to_thread(wa_store.set_conversation, number, run.conversation_id)
            if screening is not None:
                await asyncio.to_thread(channel_screening.record_label, screening, conversation_id=run.conversation_id)
            self.active[number] = run  # diisi sebelum `_starting` dilepas; `_follow` mengisinya lagi dengan nilai sama
        finally:
            self._starting.discard(number)
        await self._follow(number, run)

    async def _follow(self, number: str, run: Any) -> None:
        from telegram_gateway import parse_frames  # satu pengurai bingkai SSE untuk semua kanal

        self.active[number] = run
        text, question, failure = "", None, ""
        level = (await asyncio.to_thread(wa_store.get_settings))["whatsapp_progress"]
        bubble, state, typing, started = self._progress_bubble(number), ProgressState(), None, self.clock()
        if level != "off":
            typing = asyncio.ensure_future(self._keep_typing(number))
        try:
            buffer = ""
            async for chunk in self.layer.subscribe(run.id, getattr(run, "answered_seq", 0)):
                payloads, buffer = parse_frames(buffer + chunk)
                for payload in payloads:
                    kind = payload.get("type")
                    if level != "off" and kind in ("tool_activity", "tool_output", "status"):
                        state.feed(payload)
                        if self.clock() - started < PROGRESS_WINDOW_SECONDS:
                            prefix = await asyncio.to_thread(full_access_prefix, run, CHANNEL_WHATSAPP)
                            bubble.update(prefix + render_progress(state, level))
                    if kind == "token":
                        text += str(payload.get("text", ""))
                    elif kind == "ask_user_question":
                        question = payload
                    elif kind in ("error", "response_error"):
                        failure = str(payload.get("message") or "").strip()
        finally:
            self.active.pop(number, None)
            if typing is not None:
                typing.cancel()
                await self._presence(number, "paused")
            await bubble.close()  # gelembung dihapus; jawaban dikirim sebagai pesan baru supaya ponsel berbunyi
        prefix = await asyncio.to_thread(full_access_prefix, run, CHANNEL_WHATSAPP)
        if question is not None:
            await self._ask(number, question, preface=(prefix + text.strip()).strip(), prefix=prefix)
        else:
            await self._send(number, prefix + (text.strip() or failure or "I have no answer for that."))

    # persetujuan bernomor

    async def _ask(self, number: str, event: dict[str, Any], *, preface: str = "", prefix: str = "") -> None:
        questions = event.get("questions") or []
        first = questions[0] if questions else {}
        if first.get("kind") == "connect":
            await self._send_connect_question(number, first, preface=preface)
            return
        raw_options = [option for option in first.get("options") or [] if isinstance(option, dict)]
        labels = [str(option.get("label", "")) for option in raw_options]
        is_approval = first.get("kind") == "approval"
        simple = len(questions) == 1 and labels and not first.get("multiSelect") and not first.get("rank") and not first.get("input_type")
        question = str(first.get("question", "The agent needs your decision."))
        if event.get("live_card"):  # kartu mesin CLI: teks mentah (``*_~`` tidak dimakan format) dan tidak pernah dipotong
            if not first.get("channel_deny_only"):
                question = f"```\n{question}\n```"
            if "```" in preface or len(preface) + len(question) > MAX_MESSAGE_CHARS - 150:  # ``` di teks agen membongkar blok mentah
                if preface:
                    await self._send(number, preface)
                preface = prefix.strip()
        body = (preface + "\n\n" if preface else "") + question
        if not (simple and is_approval):
            await self._send(number, split_text(body + "\n\n" + DESKTOP_ONLY)[0])
            return
        offered = [option for option in raw_options if option.get("id") != "approve_session"][:2]  # izin sesi tidak pernah ditawarkan lewat WhatsApp
        if first.get("desktop_only") or first.get("channel_deny_only"):  # paket B: dari kanal hanya bisa menolak
            offered = [option for option in raw_options if option.get("id") == "deny"]
            body = f"Approve this on your computer.\n\n{body}"
        if not offered:
            await self._send(number, split_text(body + "\n\n" + DESKTOP_ONLY)[0])
            return
        options = [str(option.get("label", "")) for option in offered]
        answers = [str(option.get("id") or option.get("label", "")) for option in offered]  # 14b.B2c: dijawab dengan `id`
        denies = [index for index, option in enumerate(offered) if option.get("id") == "deny"]
        conversation_id = await asyncio.to_thread(wa_store.get_conversation, number)
        self.pending[number] = {"pending_id": str(event.get("pending_id", "")), "expires_at": self.clock() + APPROVAL_TTL_SECONDS, "options": options, "answers": answers, "deny_index": denies[0] if denies else len(options) - 1, "question": str(first.get("question", "")), "conversation_id": conversation_id}
        menu = "\n".join(f"{index}. {label}" for index, label in enumerate(options, start=1))
        await self._send(number, f"{split_text(body)[0]}\n\n{menu}\n\nReply with the number within 2 minutes.")

    async def _send_connect_question(self, number: str, first: dict[str, Any], *, preface: str = "") -> None:
        """Kartu Connect di WhatsApp (26c.5): hanya ``sign_in`` yang mengirim tautan OAuth sekali pakai; keadaan lain diarahkan ke PC."""
        state, server_id, name = mcp_oauth.connect_question_target(first)
        conversation_id = await asyncio.to_thread(wa_store.get_conversation, number)
        head = preface.strip()
        if state != "sign_in" or not server_id:
            await asyncio.to_thread(self._audit, "connect", "blocked", f"connect butuh desktop: {server_id or 'unknown'}", conversation_id)
            await self._send(number, (head + "\n\n" if head else "") + mcp_oauth.format_desktop_connect(name))
            return
        try:
            url = await asyncio.to_thread(mcp_oauth.start_channel_sign_in, server_id)
        except mcp_oauth.OAuthError as exc:
            await asyncio.to_thread(self._audit, "connect", "failed", f"tautan sign-in gagal: {server_id}", conversation_id)
            await self._send(number, (head + "\n\n" if head else "") + str(exc))
            return
        line = mcp_oauth.format_channel_sign_in(name, url)
        room = MAX_MESSAGE_CHARS - len(line) - 2
        body = f"{head[:room].rstrip()}\n\n{line}" if head and room > 0 else line
        await asyncio.to_thread(self._audit, "connect", "asked", f"tautan sign-in dikirim: {server_id}", conversation_id)
        await self._send(number, body)

    def _clear_pending(self, number: str, pending: dict[str, Any]) -> None:
        """Hapus kartu menunggu hanya bila entri untuk ``number`` masih kartu yang sama (tidak menimpa kartu baru)."""
        if self.pending.get(number) is pending:
            self.pending.pop(number, None)

    async def _answer_pending(self, number: str, text: str) -> None:
        """Pola claim → finalize (27.2, sejajar Telegram): validasi sebelum pop, lewati item active, tanpa deny diam-diam."""
        if number in self.active or number in self._starting:
            return
        pending = self.pending.get(number)
        if pending is None:
            return
        if self.clock() > pending["expires_at"]:
            self._clear_pending(number, pending)
            card = live_cards.get(pending["pending_id"])
            if card is not None:  # kedaluwarsa = tolak: run mesin CLI tidak dibiarkan menggantung
                live_cards.dismiss(card)
            await asyncio.to_thread(self._audit, "approval", "blocked", "balasan persetujuan kedaluwarsa", pending.get("conversation_id"))
            await self._send(number, "That approval expired. Send your request again if you still need it.")
            return
        options = pending["options"]
        answers = pending.get("answers") or options
        match = REPLY_PATTERN.match(text)
        if not match or not 1 <= int(match.group(1)) <= len(options):
            choices = " or ".join(str(index) for index in range(1, len(options) + 1))
            await self._send(number, f"Unrecognized reply. Reply with {choices}.")
            return
        picked = int(match.group(1)) - 1
        selected = answers[picked]
        deny_index = pending.get("deny_index", len(options) - 1)
        conversation_id = pending["conversation_id"]
        self._starting.add(number)
        run = None
        try:
            current = await self.layer.pending_approval(conversation_id) if conversation_id else None
            if not current or str(current.get("id")) != pending["pending_id"]:
                self._clear_pending(number, pending)
                await self._send(number, "That question is no longer open.")
                return
            try:
                run = await self.layer.answer_approval(
                    Principal(CHANNEL_WHATSAPP, number),
                    pending["pending_id"],
                    [{"question": pending["question"], "selected": [selected]}],
                    protocol="1",
                )
            except HTTPException as exc:
                code = exc.detail.get("code") if isinstance(exc.detail, dict) else ""
                if exc.status_code in (400, 404) or (exc.status_code == 409 and code != "resume_in_progress"):
                    self._clear_pending(number, pending)
                    await self._send(number, "That question is no longer open.")
                elif exc.status_code == 409:
                    await self._send(number, "Your answer is already being processed.")
                else:
                    await self._send(number, "Could not process that approval right now. Please try again.")
                return
            self._clear_pending(number, pending)
            self.active[number] = run  # diisi sebelum `_starting` dilepas agar tidak ada celah balapan
        finally:
            self._starting.discard(number)
        await asyncio.to_thread(
            self._audit,
            "approval",
            "approved" if picked != deny_index else "denied",
            f"jawaban bernomor: {options[picked][:60]}",
            conversation_id,
        )
        await self._follow(number, run)


# --- layanan -------------------------------------------------------------------------------------------------------------------

ACTIVE_SERVICE: Optional["WhatsAppService"] = None


class WhatsAppService:
    """Menyalakan/mematikan sidecar mengikuti pengaturan dan keberadaan komponen."""

    def __init__(self, *, argv: Optional[list[str]] = None) -> None:
        self.argv = argv
        self.gateway: Optional[WhatsAppGateway] = None
        self.sidecar: Optional[SidecarProcess] = None
        self.watch_task: Optional[asyncio.Task] = None
        self.error: Optional[str] = None
        self._starts: list[float] = []

    @property
    def running(self) -> bool:
        return self.sidecar is not None and self.sidecar.alive

    async def notify_conversation(self, conversation_id: str, text: str) -> None:
        if self.gateway is not None and self.running:
            await self.gateway.notify_conversation(conversation_id, text)

    def status(self) -> dict[str, Any]:
        info = self.gateway.status() if self.gateway else {"state": "stopped", "qr": None, "jid": "", "error": None}
        return {"running": self.running, **info, "error": self.error or info["error"]}

    async def apply(self) -> dict[str, Any]:
        settings = await asyncio.to_thread(wa_store.get_settings)
        ok, reason = await asyncio.to_thread(whatsapp_install.supported)
        have = await asyncio.to_thread(whatsapp_install.installed)
        wanted = bool(settings["whatsapp_enabled"] and settings["whatsapp_acknowledged"] and ok and have)
        self.error = None
        if settings["whatsapp_enabled"] and not wanted:
            self.error = reason or ("Install the WhatsApp component first." if not have else "Confirm the risk first.")
        if wanted and not self.running:
            await self.start()
        elif not wanted and (self.sidecar is not None or self.gateway is not None):
            await self.stop()
        return self.status()

    async def start(self) -> None:
        await self.stop()
        global ACTIVE_SERVICE
        try:
            await asyncio.to_thread(unseal_session)
        except Exception:  # noqa: BLE001
            self.error = "The saved WhatsApp session could not be opened. Unlink and link the phone again."
            return
        self.gateway = WhatsAppGateway()
        self.gateway.state = "starting"
        self.sidecar = SidecarProcess(self.gateway.handle_event, argv=self.argv)
        self.gateway.sidecar = self.sidecar
        await self.sidecar.start()
        ACTIVE_SERVICE = self
        self.watch_task = asyncio.create_task(self._watch())

    async def _watch(self) -> None:
        """Mulai ulang sidecar yang mati mendadak, paling banyak ``MAX_RESTARTS`` kali per 10 menit."""
        while self.sidecar is not None and self.sidecar.process is not None:
            await self.sidecar.process.wait()
            if self.sidecar is None or self.gateway is None or self.gateway.state == "logged_out":
                return
            now = time.monotonic()
            self._starts = [moment for moment in self._starts if now - moment < RESTART_WINDOW_SECONDS]
            if len(self._starts) >= MAX_RESTARTS:
                self.error = "The WhatsApp component keeps stopping. Turn the channel off and on again."
                self.gateway.state = "error"
                return
            self._starts.append(now)
            self.gateway.state = "starting"
            await asyncio.sleep(3)
            if self.sidecar is None:
                return
            await self.sidecar.start()

    async def stop(self) -> None:
        global ACTIVE_SERVICE
        if ACTIVE_SERVICE is self:
            ACTIVE_SERVICE = None
        watch, sidecar, gateway = self.watch_task, self.sidecar, self.gateway
        self.watch_task = self.sidecar = self.gateway = None
        if watch is not None:
            watch.cancel()
            await asyncio.gather(watch, return_exceptions=True)
        clean = True
        if sidecar is not None:
            clean = await sidecar.stop()
        if gateway is not None:
            await gateway.shutdown()
        if clean:
            await asyncio.to_thread(seal_session)

    async def unlink(self) -> None:
        """Putuskan perangkat tertaut: minta logout, hentikan, lalu hapus sesi."""
        if self.sidecar is not None and self.sidecar.alive:
            try:
                await self.sidecar.send({"cmd": "logout"})
                await asyncio.sleep(1)
            except RuntimeError:
                pass
        await self.stop()
        await asyncio.to_thread(wipe_session)
