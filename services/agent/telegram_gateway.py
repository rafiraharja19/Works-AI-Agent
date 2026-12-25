"""Kanal Telegram (Fase 10): long polling ke api.telegram.org, tanpa webhook dan tanpa port terbuka.

Aturan keamanan (diuji di ``test_telegram_gateway.py``):

* Hanya ID Telegram pada daftar putih yang dilayani, dan hanya di chat pribadi. ID lain **tidak dibalas sama sekali** (tidak ada
  petunjuk bahwa bot ini milik seseorang); satu-satunya jalan masuk adalah ``/pair KODE`` dengan kode sekali pakai yang dibuat
  pemilik di aplikasi desktop.
* Pesan dijalankan lewat channel layer sebagai kanal ``telegram``: izin menulis/shell tetap meminta persetujuan (tombol inline) dan
  shell mati sebagai bawaan untuk kanal ini (``permissions.decide``). Setiap persetujuan tercatat di ``audit_log`` dengan kanalnya.
* Yang dikirim hanya teks jawaban. Lampiran, isi file, dan artifact tidak dikirim; jawaban dipotong agar tidak membanjiri chat.
* Balasan suara (15.6-b, opsional, mati bawaan): setelah jawaban teks terkirim, jawaban pendek dibacakan lewat TTS dan dikirim sebagai pesan suara
  (OGG/Opus bila ffmpeg tersedia di PATH) atau berkas WAV; hanya sebagai tambahan, kegagalan suara tidak pernah menghilangkan teks.
* Pesan masuk (15.6-a): teks, pesan suara/audio, foto, dan dokumen dari ID yang sudah dipasangkan. Berkas diunduh lewat Bot API dengan batas ukuran
  yang sama seperti unggahan di aplikasi (media 25 MB, lainnya 10 MB; diperiksa sebelum dan selama unduhan), nama berkas disanitasi, lalu
  masuk pipeline chat sebagai lampiran biasa. ID yang tidak dikenal tidak pernah memicu unduhan.
* Token bot hanya dibaca dari ``secret_store`` dan tidak pernah ditulis ke log (logger httpx dibisukan karena mencetak URL).
"""

from __future__ import annotations

import asyncio
import io
import json
import logging
import re
import shutil
import subprocess
import time
from datetime import datetime, timezone
from typing import Any, Awaitable, Callable, Optional

import httpx
from fastapi import HTTPException
from starlette.datastructures import Headers, UploadFile

import automation_pause
import channel_screening
import mcp_oauth
import secret_store
import team_runtime
import upload_limits
from channel_progress import ProgressBubble, ProgressState, full_access_prefix, render as render_progress
from channels import CHANNEL_TELEGRAM, Principal, layer as default_layer
from store import audit, remote
from store import jobs as job_store
from store import tasks as task_store

logging.getLogger("httpx").setLevel(logging.WARNING)  # URL berisi token bot
logging.getLogger("httpcore").setLevel(logging.WARNING)
logger = logging.getLogger(__name__)

API_BASE = "https://api.telegram.org"
TOKEN_SECRET = "telegram_bot_token"
POLL_TIMEOUT_SECONDS = 25
NOTIFICATION_INTERVAL_SECONDS = 15
NOTIFICATION_MAX_AGE_SECONDS = 86400  # lebih lama dari ini dianggap basi: ditandai terkirim tanpa dikirim
ACTION_PREVIEW_ITEMS = 5
MAX_MESSAGE_CHARS = 3800
MAX_MESSAGES_PER_ANSWER = 3
UNKNOWN_AUDIT_INTERVAL_SECONDS = 600
TYPING_INTERVAL_SECONDS = 4.0  # indikator "mengetik" Telegram padam sekitar 5 dtk
FILE_PATH_PATTERN = re.compile(r"^[A-Za-z0-9_][A-Za-z0-9_./-]{0,200}$")
VOICE_PROMPT = "The user sent the attached voice message. First write what they said as a one-line transcript starting with 🎤, then answer it."
DEFAULTS_BY_KIND = {"photo": "Look at the attached photo.", "document": "I sent the attached file.", "audio": "I sent the attached audio. Tell me what it contains."}
VOICE_MAX_CHARS = 1200  # jawaban lebih panjang tidak dibacakan (hemat kuota TTS, pesan suara panjang tidak nyaman)
VOICE_MIN_CHARS = 5
FFMPEG_TIMEOUT_SECONDS = 20
UNSUPPORTED_TEXT = "I can read text, voice notes, audio, photos and documents. Send one of those."
HELP_TEXT = "Works is ready. Send a message to chat with the agent.\n/new - start a new conversation\n/stop - stop the running task\n/status - what is running\n/tasks - recent tasks\n/tim <name> - switch active team\n/mode - show or change the work mode (plan, manual or auto)"
AUTO_WARNING = (
    "Turn on Auto mode for this conversation?\n\nIn Auto, Works runs safe file and command actions without asking, inside your allowed folders, and keeps a copy so you can roll back. "
    "It still asks before anything outside your allowed folders, anything that uses the network, secrets, or other apps. Send /mode manual or /stop to take control back."
)
AUTO_RAN_NOTE = "Ran automatically (Auto mode)."
# Paket B: kartu akses di luar folder izin hanya bisa disetujui lewat dialog di komputer.
DESKTOP_APPROVAL = "Approve this on your computer."


class TelegramError(Exception):
    pass


class TelegramClient:
    """Pembungkus tipis Bot API. ``transport`` hanya untuk uji."""

    def __init__(self, token: str, *, transport: Optional[httpx.AsyncBaseTransport] = None) -> None:
        self._token = token
        self._http = httpx.AsyncClient(base_url=f"{API_BASE}/bot{token}/", timeout=POLL_TIMEOUT_SECONDS + 15, transport=transport)

    async def call(self, method: str, **params: Any) -> Any:
        try:
            response = await self._http.post(method, json=params)
            data = response.json()
        except (httpx.HTTPError, ValueError) as exc:
            raise TelegramError(type(exc).__name__) from None  # tanpa pesan asli: bisa memuat URL bertoken
        if not data.get("ok"):
            raise TelegramError(str(data.get("description", "error"))[:200])
        return data.get("result")

    async def download(self, file_path: str, max_bytes: int) -> bytes:
        """Unduh berkas hasil ``getFile`` dengan batas ukuran selama aliran. Pesan galat tidak memuat URL (berisi token)."""
        if not FILE_PATH_PATTERN.match(file_path) or ".." in file_path.split("/"):
            raise TelegramError("invalid_file_path")
        data = bytearray()
        try:
            async with self._http.stream("GET", f"{API_BASE}/file/bot{self._token}/{file_path}") as response:
                if response.status_code != 200:
                    raise TelegramError(f"download_{response.status_code}")
                async for chunk in response.aiter_bytes():
                    data.extend(chunk)
                    if len(data) > max_bytes:
                        raise TelegramError("too_large")
        except httpx.HTTPError as exc:
            raise TelegramError(type(exc).__name__) from None
        return bytes(data)

    async def upload(self, method: str, field: str, filename: str, data: bytes, content_type: str, **params: Any) -> Any:
        """Kirim berkas (multipart) ke metode Bot API seperti ``sendVoice``/``sendDocument``. Pesan galat tidak memuat URL."""
        try:
            response = await self._http.post(method, data={key: str(value) for key, value in params.items()}, files={field: (filename, data, content_type)})
            payload = response.json()
        except (httpx.HTTPError, ValueError) as exc:
            raise TelegramError(type(exc).__name__) from None
        if not payload.get("ok"):
            raise TelegramError(str(payload.get("description", "error"))[:200])
        return payload.get("result")

    async def close(self) -> None:
        await self._http.aclose()


MIME_PATTERN = re.compile(r"^[a-z0-9][a-z0-9!#$&^_.+-]{0,60}/[a-z0-9][a-z0-9!#$&^_.+-]{0,100}$")


def _clean_mime(value: Any, fallback: str) -> str:
    """Tipe MIME dari pengirim hanya diterima bila bentuknya wajar (tanpa spasi, parameter, atau karakter kontrol); selain itu pakai bawaan."""
    text = str(value or "").strip().lower()
    return text if MIME_PATTERN.match(text) else fallback


def _clean_name(name: Any, fallback: str) -> str:
    """Nama berkas dari pengirim: hanya nama dasar, tanpa karakter kontrol atau pemisah jalur, maks 100 karakter."""
    base = re.split(r"[\\/]", str(name or ""))[-1]
    base = "".join(ch for ch in base if ch.isprintable() and ch not in '<>:"|?*').strip(" .")
    return base[:100] or fallback


def attachment_of(message: dict[str, Any]) -> Optional[dict[str, Any]]:
    """Lampiran yang didukung dalam pesan Telegram: ``{kind, file_id, size, name, mime}``, atau None."""
    voice, audio, photo, document = message.get("voice"), message.get("audio"), message.get("photo"), message.get("document")
    if isinstance(voice, dict) and voice.get("file_id"):
        return {"kind": "voice", "file_id": str(voice["file_id"]), "size": voice.get("file_size"), "name": "voice-message.ogg", "mime": _clean_mime(voice.get("mime_type"), "audio/ogg")}
    if isinstance(audio, dict) and audio.get("file_id"):
        return {"kind": "audio", "file_id": str(audio["file_id"]), "size": audio.get("file_size"), "name": _clean_name(audio.get("file_name"), "audio.mp3"), "mime": _clean_mime(audio.get("mime_type"), "audio/mpeg")}
    if isinstance(photo, list) and photo:
        sizes = [item for item in photo if isinstance(item, dict) and item.get("file_id")]
        if sizes:
            best = max(sizes, key=lambda item: (item.get("file_size") or 0, item.get("width") or 0))
            return {"kind": "photo", "file_id": str(best["file_id"]), "size": best.get("file_size"), "name": "photo.jpg", "mime": "image/jpeg"}
    if isinstance(document, dict) and document.get("file_id"):
        return {"kind": "document", "file_id": str(document["file_id"]), "size": document.get("file_size"), "name": _clean_name(document.get("file_name"), "document"), "mime": _clean_mime(document.get("mime_type"), "application/octet-stream")}
    return None


def speakable(text: str) -> str:
    """Teks jawaban yang layak dibacakan: blok kode diganti penanda, tautan jadi teksnya, tanda markdown dibuang."""
    cleaned = re.sub(r"```.*?```", " (code omitted) ", text, flags=re.DOTALL)
    cleaned = re.sub(r"!?\[([^\]]*)\]\([^)]*\)", r"\1", cleaned)
    cleaned = re.sub(r"https?://\S+", " ", cleaned)
    cleaned = re.sub(r"[`*_#>~|]+", " ", cleaned)
    return re.sub(r"\s+", " ", cleaned).strip()


def to_opus(wav: bytes) -> Optional[bytes]:
    """WAV ke OGG/Opus lewat ffmpeg bila ada di PATH (tanpa shell, lewat pipa); None bila tidak ada atau gagal."""
    exe = shutil.which("ffmpeg")
    if not exe:
        return None
    try:
        done = subprocess.run(
            [exe, "-hide_banner", "-loglevel", "error", "-f", "wav", "-i", "pipe:0", "-c:a", "libopus", "-b:a", "32k", "-f", "ogg", "pipe:1"],
            input=wav, capture_output=True, timeout=FFMPEG_TIMEOUT_SECONDS, shell=False,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0) if __import__("os").name == "nt" else 0,
        )
    except (OSError, subprocess.SubprocessError):
        return None
    return done.stdout if done.returncode == 0 and done.stdout.startswith(b"OggS") else None


def compose_text(kind: str, caption: str) -> str:
    """Teks pesan untuk agent: pesan suara selalu diberi instruksi transkrip (keterangan ditambahkan); jenis lain memakai keterangan atau kalimat bawaan."""
    if kind == "voice":
        return VOICE_PROMPT + (f"\nCaption: {caption}" if caption else "")
    return caption or DEFAULTS_BY_KIND.get(kind, "I sent the attached file.")


def split_text(text: str, limit: int = MAX_MESSAGE_CHARS, max_parts: int = MAX_MESSAGES_PER_ANSWER) -> list[str]:
    """Potong jawaban panjang di batas baris/spasi; sisanya diganti catatan agar chat tidak dibanjiri."""
    text = text.strip() or "(empty answer)"
    parts: list[str] = []
    while text and len(parts) < max_parts:
        if len(text) <= limit:
            parts.append(text)
            text = ""
            break
        cut = max(text.rfind("\n", 0, limit), text.rfind(" ", 0, limit))
        cut = cut if cut > limit // 2 else limit
        parts.append(text[:cut].rstrip())
        text = text[cut:].lstrip()
    if text:
        parts[-1] = parts[-1][: limit - 80].rstrip() + "\n\n(Answer shortened. Open Works on your computer for the full text.)"
    return parts


def parse_frames(chunk_buffer: str) -> tuple[list[dict[str, Any]], str]:
    """Pecah teks SSE menjadi payload JSON (``data:``) dan sisa yang belum lengkap."""
    payloads: list[dict[str, Any]] = []
    *complete, rest = chunk_buffer.split("\n\n")
    for block in complete:
        for line in block.split("\n"):
            if line.startswith("data:"):
                try:
                    payload = json.loads(line[5:].strip())
                except ValueError:
                    continue
                if isinstance(payload, dict):
                    payloads.append(payload)
    return payloads, rest


class TelegramGateway:
    def __init__(self, client: TelegramClient, *, channel_layer=default_layer, clock: Callable[[], float] = time.monotonic) -> None:
        self.client = client
        self.layer = channel_layer
        self.clock = clock
        self.active: dict[int, Any] = {}  # chat_id -> Run yang sedang berjalan
        self._starting: set[int] = set()  # chat yang sedang mengunduh lampiran / memulai tugas (menutup celah balapan sebelum `active` terisi)
        self._unknown_audited: dict[int, float] = {}
        self._mode_prompts: dict[int, str] = {}  # chat_id -> id percakapan yang sedang menunggu tombol "Turn on Auto" (hanya di memori, hilang saat restart)
        self._tasks: set[asyncio.Task] = set()
        self.offset = 0
        self.typing_interval = TYPING_INTERVAL_SECONDS
        self.progress_interval = 1.0
        self.sleep: Callable[[float], Awaitable[Any]] = asyncio.sleep

    # --- polling ---------------------------------------------------------------------------------------------------

    async def poll_once(self) -> int:
        updates = await self.client.call("getUpdates", offset=self.offset, timeout=POLL_TIMEOUT_SECONDS, allowed_updates=["message", "callback_query"])
        for update in updates or []:
            self.offset = max(self.offset, int(update.get("update_id", 0)) + 1)
            self._spawn(self.handle_update(update))
        return len(updates or [])

    async def run_forever(self, stop: asyncio.Event) -> None:
        delay = 1.0
        while not stop.is_set():
            try:
                await self.poll_once()
                delay = 1.0
            except TelegramError as exc:
                logger.warning("polling Telegram gagal: %s", exc)
                await _sleep_or_stop(stop, delay)
                delay = min(delay * 2, 60.0)
            except asyncio.CancelledError:
                raise
            except Exception as exc:  # noqa: BLE001
                logger.warning("galat tak terduga di polling Telegram: %s", type(exc).__name__)
                await _sleep_or_stop(stop, delay)
                delay = min(delay * 2, 60.0)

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
        await self.client.close()

    # --- penanganan update -----------------------------------------------------------------------------------------

    async def handle_update(self, update: dict[str, Any]) -> None:
        try:
            if "callback_query" in update:
                await self._handle_callback(update["callback_query"])
            elif "message" in update:
                await self._handle_message(update["message"])
        except asyncio.CancelledError:
            raise
        except TelegramError as exc:
            logger.warning("Telegram menolak permintaan: %s", exc)
        except Exception as exc:  # noqa: BLE001 - satu update bermasalah tidak boleh menghentikan polling
            logger.warning("galat saat memproses update Telegram: %s", type(exc).__name__)

    async def _handle_message(self, message: dict[str, Any]) -> None:
        sender = (message.get("from") or {}).get("id")
        chat = message.get("chat") or {}
        if chat.get("type") != "private" or not isinstance(sender, int) or chat.get("id") != sender:
            return  # grup dan kanal diabaikan sepenuhnya
        text = (message.get("text") or "").strip()
        if not remote.telegram_allowed(sender):
            await self._unknown_sender(sender, text)  # lampiran dari ID tak dikenal tidak pernah diunduh
            return
        command = text.split()[0].lower().split("@")[0] if text.startswith("/") else ""
        reply = await asyncio.to_thread(automation_pause.command, command, CHANNEL_TELEGRAM)  # hanya setelah lolos daftar izin (22.6-b)
        if reply is not None:
            await self._send(sender, reply)
            return
        if not command and await asyncio.to_thread(automation_pause.paused):
            await self._send(sender, automation_pause.PAUSED_REPLY)  # pesan biasa dan lampiran; perintah seperti /stop tetap jalan
            return
        attachment = attachment_of(message)
        if attachment is not None:
            await self._media(sender, attachment, (message.get("caption") or "").strip())
        elif not text:
            await self._send(sender, UNSUPPORTED_TEXT)
        elif text.startswith("/"):
            await self._command(sender, text)
        else:
            await self._chat(sender, text)

    # --- lampiran masuk (15.6-a) -----------------------------------------------------------------------------------

    async def _media(self, chat_id: int, attachment: dict[str, Any], caption: str) -> None:
        if chat_id in self.active or chat_id in self._starting:
            await self._send(chat_id, "Still working on the previous message. Send /stop to cancel it.")
            return
        self._starting.add(chat_id)  # dipegang sejak sebelum unduhan sampai tugas selesai: dua lampiran beruntun tidak berlomba
        try:
            await self._media_claimed(chat_id, attachment, caption)
        finally:
            self._starting.discard(chat_id)

    async def _media_claimed(self, chat_id: int, attachment: dict[str, Any], caption: str) -> None:
        limit = upload_limits.MAX_MEDIA_FILE_BYTES if attachment["kind"] in ("voice", "audio") else upload_limits.MAX_UPLOAD_FILE_BYTES
        if isinstance(attachment.get("size"), int) and attachment["size"] > limit:
            await self._send(chat_id, f"That file is too large. The limit is {limit // upload_limits.MB} MB.")
            return
        try:
            await self.client.call("sendChatAction", chat_id=chat_id, action="typing")
            info = await self.client.call("getFile", file_id=attachment["file_id"])
            size = info.get("file_size") if isinstance(info, dict) else None
            path = info.get("file_path") if isinstance(info, dict) else None
            if isinstance(size, int) and size > limit:
                await self._send(chat_id, f"That file is too large. The limit is {limit // upload_limits.MB} MB.")
                return
            if not isinstance(path, str):
                raise TelegramError("no_file_path")
            data = await self.client.download(path, limit)
        except TelegramError as exc:
            logger.warning("unduhan lampiran Telegram gagal: %s", exc)
            await self._send(chat_id, "I could not download that file from Telegram. Please try again.")
            return
        if not data:
            await self._send(chat_id, "That file is empty.")
            return
        upload = UploadFile(file=io.BytesIO(data), size=len(data), filename=attachment["name"], headers=Headers({"content-type": attachment["mime"]}))
        await asyncio.to_thread(self._audit, "attachment", "allowed", f"lampiran {attachment['kind']} diterima ({len(data)} byte)")
        await self._chat_claimed(chat_id, compose_text(attachment["kind"], caption), [upload], from_voice=attachment["kind"] == "voice", screen_text=caption)

    async def _unknown_sender(self, sender: int, text: str) -> None:
        """ID di luar daftar putih: tidak dibalas, kecuali ``/pair KODE`` yang valid. Kejadian dicatat paling sering sekali per 10 menit per ID."""
        command, _, argument = text.partition(" ")
        if command.lower().split("@")[0] == "/pair" and argument.strip():
            if await asyncio.to_thread(remote.consume_code, argument.strip(), "telegram", f"tg:{sender}"):
                await asyncio.to_thread(remote.allow_telegram_id, sender)
                await asyncio.to_thread(self._audit, "pair", "allowed", f"ID Telegram dipasangkan: {sender}")
                await self._send(sender, "Paired. " + HELP_TEXT)
            return  # kode salah: diam
        now = self.clock()
        if now - self._unknown_audited.get(sender, -1e9) > UNKNOWN_AUDIT_INTERVAL_SECONDS:
            self._unknown_audited[sender] = now
            await asyncio.to_thread(self._audit, "message", "blocked", f"pesan dari ID Telegram tidak dikenal: {sender}")

    @staticmethod
    def _audit(action: str, decision: str, summary: str, conversation_id: Optional[str] = None) -> None:
        try:
            audit.record(f"telegram_{action}", "admin", decision, summary=summary, channel=CHANNEL_TELEGRAM, conversation_id=conversation_id, actor="user")
        except Exception:  # noqa: BLE001
            pass

    async def _send(self, chat_id: int, text: str, *, markup: Optional[dict[str, Any]] = None) -> None:
        params: dict[str, Any] = {"chat_id": chat_id, "text": text, "disable_web_page_preview": True}
        if markup:
            params["reply_markup"] = markup
        await self.client.call("sendMessage", **params)

    # --- perintah --------------------------------------------------------------------------------------------------

    async def _command(self, chat_id: int, text: str) -> None:
        command = text.split()[0].lower().split("@")[0]
        if command in ("/start", "/help"):
            await self._send(chat_id, HELP_TEXT)
        elif command == "/new":
            await asyncio.to_thread(remote.set_chat_conversation, chat_id, None)
            await self._send(chat_id, "New conversation started.")
        elif command == "/stop":
            run = self.active.get(chat_id)
            if run is not None and self.layer.stop(run.id):
                await self._send(chat_id, "Stopping the task.")
            else:
                await self._send(chat_id, "Nothing is running.")
        elif command == "/status":
            rows = await asyncio.to_thread(task_store.list_recent, 50)
            running = [row for row in rows if row.get("status") == "running"]
            await self._send(chat_id, f"{len(running)} task(s) running." if running else "Nothing is running.")
        elif command == "/tasks":
            rows = await asyncio.to_thread(task_store.list_recent, 5)
            lines = [f"{row.get('status')}: {row.get('kind')} via {row.get('channel')}" for row in rows]
            await self._send(chat_id, "\n".join(lines) or "No tasks yet.")
        elif command == "/mode":
            await self._mode_command(chat_id, text)
        elif command in ("/tim", "/team"):
            arg = team_runtime.parse_team_command(text) or ""
            result = await asyncio.to_thread(team_runtime.switch_channel_team, CHANNEL_TELEGRAM, chat_id, arg)
            if result.get("ok") and result.get("changed"):
                await asyncio.to_thread(remote.set_chat_conversation, chat_id, None)
                self._mode_prompts.pop(chat_id, None)
            await self._send(chat_id, str(result["message"]))
        else:
            await self._send(chat_id, "Unknown command.\n" + HELP_TEXT)

    async def _mode_command(self, chat_id: int, text: str) -> None:
        """``/mode`` (Fase 18.6): lihat mode percakapan ini; ``/mode plan|manual`` menggantinya. ``/mode auto`` (18.9) hanya meminta konfirmasi tombol."""
        import work_mode
        from store import db

        parts = text.split()
        wanted = parts[1].lower() if len(parts) > 1 else None
        conversation_id = await asyncio.to_thread(remote.get_chat_conversation, chat_id)
        if wanted is None:
            current = await asyncio.to_thread(work_mode.get, conversation_id)
            await self._send(chat_id, f"Work mode: {current.capitalize()}. Use /mode plan, /mode manual or /mode auto to change it.")
            return
        if wanted not in ("plan", "manual", "auto"):
            if wanted == "full_access":
                await asyncio.to_thread(self._audit, "mode", "denied", "tolak full_access dari Telegram", conversation_id)
                await self._send(chat_id, "full_access cannot be enabled from a remote channel. Use the desktop app.")
                return
            await self._send(chat_id, "Use /mode plan, /mode manual or /mode auto.")
            return
        if not conversation_id:  # belum ada percakapan: buat sekarang supaya mode berlaku untuk pesan berikutnya
            team_id = await asyncio.to_thread(team_runtime.resolve_channel_team, CHANNEL_TELEGRAM, chat_id)
            conversation_id = (await asyncio.to_thread(db.insert, "conversations", {"origin_channel": CHANNEL_TELEGRAM, "team_id": team_id}))["id"]
            await asyncio.to_thread(remote.set_chat_conversation, chat_id, conversation_id)
        if wanted == "auto":
            if await asyncio.to_thread(work_mode.get, conversation_id) == "auto":
                await self._send(chat_id, "Work mode is already Auto.")
                return
            self._mode_prompts[chat_id] = conversation_id
            markup = {"inline_keyboard": [[{"text": "Turn on Auto", "callback_data": "m:y"}, {"text": "Cancel", "callback_data": "m:n"}]]}
            await self._send(chat_id, AUTO_WARNING, markup=markup)
            return
        self._mode_prompts.pop(chat_id, None)
        await asyncio.to_thread(work_mode.set_mode, conversation_id, wanted, channel=CHANNEL_TELEGRAM)
        await asyncio.to_thread(self._audit, "mode", "approved", f"mode {wanted}", conversation_id)
        await self._send(chat_id, f"Work mode is now {wanted.capitalize()}.")

    # --- percakapan ------------------------------------------------------------------------------------------------

    async def _chat(self, chat_id: int, text: str, files: Optional[list[Any]] = None, *, from_voice: bool = False) -> None:
        if chat_id in self.active or chat_id in self._starting:
            await self._send(chat_id, "Still working on the previous message. Send /stop to cancel it.")
            return
        self._starting.add(chat_id)
        try:
            await self._chat_claimed(chat_id, text, files, from_voice=from_voice)
        finally:
            self._starting.discard(chat_id)

    async def _chat_claimed(self, chat_id: int, text: str, files: Optional[list[Any]] = None, *, from_voice: bool = False, screen_text: Optional[str] = None) -> None:
        principal = Principal(CHANNEL_TELEGRAM, str(chat_id))
        team_id = await asyncio.to_thread(team_runtime.resolve_channel_team, CHANNEL_TELEGRAM, chat_id)
        conversation_id = await asyncio.to_thread(remote.get_chat_conversation, chat_id)
        conversation_id = await asyncio.to_thread(team_runtime.scoped_conversation_id, conversation_id, team_id)
        to_screen = text if screen_text is None else screen_text
        screening: Optional[channel_screening.ScreeningResult] = None
        if to_screen and await asyncio.to_thread(channel_screening.is_enabled, CHANNEL_TELEGRAM):
            screening = await asyncio.to_thread(channel_screening.screen_message, CHANNEL_TELEGRAM, sender=str(chat_id), text=to_screen)
            decision = "failed" if screening.status == channel_screening.STATUS_UNRATED else ("asked" if screening.tainted else "allowed")
            await asyncio.to_thread(self._audit, "screening", decision, channel_screening.audit_summary(screening), conversation_id)
        extra: dict[str, Any] = {"team_id": team_id}
        if screening and screening.taint_source:
            extra["tainted_by"] = screening.taint_source
        await self.client.call("sendChatAction", chat_id=chat_id, action="typing")
        try:
            if files:
                run = await self.layer.receive_message(principal, text, conversation_id=conversation_id, protocol="1", files=files, **extra)
            else:
                run = await self.layer.receive_message(principal, text, conversation_id=conversation_id, protocol="1", **extra)
        except HTTPException:
            await self._send(chat_id, "That file can't be used here. Try a smaller file or a different type.")
            return
        if run.conversation_id:
            await asyncio.to_thread(remote.set_chat_conversation, chat_id, run.conversation_id)
        if screening is not None:
            await asyncio.to_thread(channel_screening.record_label, screening, conversation_id=run.conversation_id)
        await self._follow(chat_id, run, from_voice=from_voice)

    def _progress_bubble(self, chat_id: int) -> ProgressBubble:
        async def send(text: str) -> Any:
            result = await self.client.call("sendMessage", chat_id=chat_id, text=text, disable_notification=True)
            return result.get("message_id") if isinstance(result, dict) else None

        async def edit(message_id: Any, text: str) -> None:
            await self.client.call("editMessageText", chat_id=chat_id, message_id=message_id, text=text)

        async def delete(message_id: Any) -> None:
            await self.client.call("deleteMessage", chat_id=chat_id, message_id=message_id)

        return ProgressBubble(send, edit, delete, interval=self.progress_interval, clock=self.clock, sleep=self.sleep)

    async def _keep_typing(self, chat_id: int) -> None:
        while True:
            await self.sleep(self.typing_interval)
            try:
                await self.client.call("sendChatAction", chat_id=chat_id, action="typing")
            except TelegramError:
                pass

    async def _follow(self, chat_id: int, run: Any, *, from_voice: bool = False) -> None:
        """Ikuti satu tugas sampai selesai: kirim jawaban, atau tombol persetujuan bila agent berhenti bertanya."""
        self.active[chat_id] = run
        text, question, status = "", None, None
        actions: Optional[dict[str, Any]] = None
        done: dict[str, Any] = {}
        documents: list[str] = []
        failure = ""
        ran_auto = False
        level = (await asyncio.to_thread(remote.get_settings))["telegram_progress"]
        bubble, state, typing = self._progress_bubble(chat_id), ProgressState(), None
        if level != "off":
            typing = asyncio.ensure_future(self._keep_typing(chat_id))
        try:
            buffer = ""
            async for chunk in self.layer.subscribe(run.id, getattr(run, "answered_seq", 0)):
                payloads, buffer = parse_frames(buffer + chunk)
                for payload in payloads:
                    kind = payload.get("type")
                    if level != "off" and kind in ("tool_activity", "tool_output", "status"):
                        state.feed(payload)
                        prefix = await asyncio.to_thread(full_access_prefix, run, CHANNEL_TELEGRAM)
                        bubble.update(prefix + render_progress(state, level))  # teks sama dengan yang tampil tidak dikirim ulang
                    if kind == "token":
                        text += str(payload.get("text", ""))
                    elif kind == "ask_user_question":
                        question = payload
                    elif kind == "task_status":
                        status = payload
                    elif kind == "status" and payload.get("stage") == "auto_run":
                        ran_auto = True  # 18.8/18.9: pemilik yang jauh dari desktop tetap tahu ada aksi yang jalan tanpa kartu
                    elif kind == "artifacts":
                        for item in payload.get("artifacts") or []:
                            if isinstance(item, dict) and item.get("type") == "action" and item.get("operations"):
                                actions = item
                            elif isinstance(item, dict) and isinstance(item.get("content"), str) and item["content"].strip():
                                documents.append(f"{str(item.get('title') or '').strip()}\n\n{item['content'].strip()}".strip())
                    elif kind in ("error", "response_error"):
                        failure = str(payload.get("message") or "").strip()
                    elif kind in ("done", "response_done"):
                        done = payload
        finally:
            self.active.pop(chat_id, None)
            if typing is not None:
                typing.cancel()
            await bubble.close()  # gelembung dihapus; jawaban/pertanyaan dikirim sebagai pesan baru supaya ponsel berbunyi
        if not text.strip() and not documents and failure:  # galat (mis. gambar gagal, model tak merespons): tampilkan alasannya, bukan jawaban kosong
            text = failure
        if not text.strip() and documents:  # jawaban hanya berupa artefak: Telegram tidak menampilkannya, kirim isinya sebagai teks
            text = "\n\n".join(documents)
        prefix = await asyncio.to_thread(full_access_prefix, run, CHANNEL_TELEGRAM)
        note = f"\n\n{AUTO_RAN_NOTE}" if ran_auto and not prefix else ""
        if question is not None:
            await self._send_question(chat_id, question, preface=(prefix + text).rstrip() + note, prefix=prefix)
        elif status is not None and status.get("status") in ("cancelled", "interrupted", "budget_exceeded", "failed"):
            await self._send(chat_id, prefix + str(status.get("message") or "The task did not finish.") + note)
        else:
            for part in split_text(prefix + text.rstrip() + note if text.strip() else text):
                await self._send(chat_id, part)
            await self._voice_reply(chat_id, text, from_voice)
        if actions is not None and question is None:
            await self._send_actions(chat_id, actions, done)

    # --- pengiriman keluar atas permintaan tool (15.6-c) ---------------------------------------------------------------

    async def send_to_chat(self, chat_id: int, *, text: Optional[str] = None, file: Optional[tuple[str, str, bytes]] = None, speech: Optional[str] = None) -> list[str]:
        """Kirim ke SATU chat yang masih ada di daftar putih. Mengembalikan jenis yang terkirim. Dipanggil ``tools_send`` (tujuan sudah dikunci di sana)."""
        if not await asyncio.to_thread(remote.telegram_allowed, chat_id):
            raise TelegramError("chat_not_allowed")
        sent: list[str] = []
        if text:
            for part in split_text(text):
                await self._send(chat_id, part)
            sent.append("text")
        if file is not None:
            name, mime, data = file
            if mime.startswith("image/") and mime != "image/svg+xml":
                await self.client.upload("sendPhoto", "photo", name, data, mime, chat_id=chat_id)
                sent.append("photo")
            else:
                await self.client.upload("sendDocument", "document", name, data, mime, chat_id=chat_id)
                sent.append("file")
        if speech:
            import gemini_client

            wav = await asyncio.to_thread(gemini_client.generate_speech, speakable(speech) or speech)
            opus = await asyncio.to_thread(to_opus, wav)
            if opus is not None:
                await self.client.upload("sendVoice", "voice", "message.ogg", opus, "audio/ogg", chat_id=chat_id)
            else:
                await self.client.upload("sendDocument", "document", "message.wav", wav, "audio/wav", chat_id=chat_id, caption="🔊")
            sent.append("voice" if opus is not None else "audio file")
        return sent

    # --- balasan suara (15.6-b) --------------------------------------------------------------------------------------

    async def _voice_reply(self, chat_id: int, answer: str, from_voice: bool) -> None:
        """Bacakan jawaban teks yang sudah terkirim bila pengguna menyalakannya. Tidak pernah melempar dan tidak pernah menggantikan teks."""
        try:
            mode = (await asyncio.to_thread(remote.get_settings))["telegram_voice_replies"]
            if mode == "off" or (mode == "voice_notes" and not from_voice):
                return
            speech = speakable(answer.split(chr(10), 1)[1] if from_voice and answer.startswith("🎤") and chr(10) in answer else answer)  # transkrip 🎤 tidak dibacakan kembali
            if len(speech.replace("(code omitted)", "").strip()) < VOICE_MIN_CHARS or len(speech) > VOICE_MAX_CHARS:  # jawaban yang hanya kode tidak dibacakan
                return
            import gemini_client

            await self.client.call("sendChatAction", chat_id=chat_id, action="record_voice")
            wav = await asyncio.to_thread(gemini_client.generate_speech, speech)
            opus = await asyncio.to_thread(to_opus, wav)
            if opus is not None:
                await self.client.upload("sendVoice", "voice", "reply.ogg", opus, "audio/ogg", chat_id=chat_id)
            else:
                await self.client.upload("sendDocument", "document", "reply.wav", wav, "audio/wav", chat_id=chat_id, caption="🔊")
            await asyncio.to_thread(self._audit, "voice_reply", "allowed", f"balasan suara {len(speech)} karakter ({'opus' if opus else 'wav'})")
        except asyncio.CancelledError:
            raise
        except Exception as exc:  # noqa: BLE001 - suara hanya tambahan
            logger.warning("balasan suara Telegram dilewati: %s", type(exc).__name__)
            await asyncio.to_thread(self._audit, "voice_reply", "failed", f"balasan suara gagal ({type(exc).__name__})")

    # --- aksi staged (buat/ubah/hapus pengingat) lewat tombol ------------------------------------------------------

    async def _send_actions(self, chat_id: int, action: dict[str, Any], done: dict[str, Any]) -> None:
        """Agent mengusulkan perubahan: tampilkan ringkasannya dengan tombol Approve all / Reject all. Tanpa id pesan tersimpan (mis. incognito)
        keputusan tidak mungkin dicatat, jadi pengguna diarahkan ke aplikasi desktop."""
        operations = [op for op in action.get("operations") or [] if isinstance(op, dict)]
        message_id, conversation_id = done.get("message_id"), done.get("conversation_id")
        lines = [f"- {str(op.get('summary') or op.get('kind') or 'change')[:120]}" for op in operations[:ACTION_PREVIEW_ITEMS]]
        if len(operations) > ACTION_PREVIEW_ITEMS:
            lines.append(f"(+{len(operations) - ACTION_PREVIEW_ITEMS} more)")
        body = "The agent proposes:\n" + "\n".join(lines)
        if not message_id or not conversation_id:
            await self._send(chat_id, body + "\n\nApprove these in the desktop app.")
            return
        markup = {"inline_keyboard": [[{"text": "Approve all", "callback_data": f"x:{message_id}:y"}, {"text": "Reject all", "callback_data": f"x:{message_id}:n"}]]}
        await self._send(chat_id, split_text(body)[0], markup=markup)

    async def _handle_action_callback(self, chat_id: int, message: dict[str, Any], data: str) -> None:
        from api_errors import detail_message
        from conversations import get_owned_message
        from fastapi import HTTPException
        from routers.chat_actions import apply_action_decisions
        from schemas import ActionDecision, ActionResponseRequest

        parts = data.split(":")
        if len(parts) != 3 or parts[2] not in ("y", "n"):
            return
        message_id, approve = parts[1], parts[2] == "y"
        conversation_id = await asyncio.to_thread(remote.get_chat_conversation, chat_id)
        if not conversation_id:
            await self._send(chat_id, "That request is no longer open.")
            return
        try:
            stored = await asyncio.to_thread(get_owned_message, conversation_id=conversation_id, message_id=message_id)
        except HTTPException as exc:
            await self._send(chat_id, detail_message(exc.detail))
            return
        artifact = next((item for item in (stored.get("artifacts") or []) if isinstance(item, dict) and item.get("type") == "action"), None)
        operations = [op for op in (artifact or {}).get("operations", []) if isinstance(op, dict) and op.get("id")]
        if not operations:
            await self._send(chat_id, "That request is no longer open.")
            return
        await self._edit_buttons_away(chat_id, message.get("message_id"), "approved" if approve else "rejected")
        request = ActionResponseRequest(
            conversation_id=conversation_id,
            message_id=message_id,
            decisions=[ActionDecision(id=str(op["id"]), decision="approve" if approve else "reject") for op in operations],
        )
        await asyncio.to_thread(self._audit, "action", "approved" if approve else "denied", f"{len(operations)} aksi: {'disetujui' if approve else 'ditolak'} lewat tombol", conversation_id)
        result = await asyncio.to_thread(apply_action_decisions, request, CHANNEL_TELEGRAM)
        await self._send(chat_id, str(result.get("summary") or "Done."))

    # --- notifikasi tugas terjadwal --------------------------------------------------------------------------------

    async def deliver_notifications(self) -> int:
        """Kirim notifikasi kanal ``telegram`` yang belum terkirim ke semua ID yang diizinkan. Yang basi (>24 jam) ditandai terkirim tanpa dikirim;
        tanpa ID yang diizinkan atau bila semua pengiriman gagal, baris dibiarkan untuk dicoba lagi."""
        rows = await asyncio.to_thread(job_store.list_undelivered, "telegram", 20)
        if not rows:
            return 0
        allowed = await asyncio.to_thread(lambda: remote.get_settings()["telegram_allowed_ids"])
        now = datetime.now(timezone.utc)
        sent = 0
        for row in rows:
            try:
                age = (now - datetime.fromisoformat(row["created_at"])).total_seconds()
            except (TypeError, ValueError):
                age = 0.0
            if age > NOTIFICATION_MAX_AGE_SECONDS:
                await asyncio.to_thread(job_store.mark_delivered, row["id"])
                continue
            if await asyncio.to_thread(team_runtime.notification_disposition, row.get("team_id"), str(row.get("event") or ""), "telegram", bot_id=row.get("bot_id")) != "send":
                continue  # Team sedang dibisukan atau dalam jam tenang; tahan pengiriman sampai selesai
            text = split_text(f"{row['title']}\n{row['body']}".strip(), max_parts=1)[0]
            delivered = False
            for chat_id in allowed:
                try:
                    await self._send(chat_id, text)
                    delivered = True
                except TelegramError as exc:
                    logger.warning("notifikasi Telegram gagal dikirim: %s", exc)
            if delivered:
                await asyncio.to_thread(job_store.mark_delivered, row["id"])
                sent += 1
        return sent

    async def deliver_forever(self, stop: asyncio.Event) -> None:
        while not stop.is_set():
            try:
                await self.deliver_notifications()
            except asyncio.CancelledError:
                raise
            except Exception as exc:  # noqa: BLE001 - pengiriman notifikasi tidak boleh menghentikan gateway
                logger.warning("pengiriman notifikasi Telegram gagal: %s", type(exc).__name__)
            await _sleep_or_stop(stop, NOTIFICATION_INTERVAL_SECONDS)

    # --- persetujuan lewat tombol ----------------------------------------------------------------------------------

    async def _send_question(self, chat_id: int, event: dict[str, Any], *, preface: str = "", prefix: str = "") -> None:
        questions = event.get("questions") or []
        pending_id = str(event.get("pending_id", ""))
        first = questions[0] if questions else {}
        if first.get("kind") == "connect":
            await self._send_connect_question(chat_id, pending_id, first, preface=preface)
            return
        options = [str(option.get("label", "")) for option in first.get("options") or [] if isinstance(option, dict)]
        simple = len(questions) == 1 and options and not first.get("multiSelect") and not first.get("rank") and not first.get("input_type")
        head, question = preface.strip(), str(first.get("question", "The agent needs your decision."))
        if event.get("live_card") and len(head) + len(question) > MAX_MESSAGE_CHARS - 40:  # kartu mesin CLI tidak pernah dipotong: teks lebih dulu, kartu sendiri
            for part in split_text(head) if head else []:
                await self._send(chat_id, part)
            head = prefix.strip()
        body = (head + "\n\n" if head else "") + question
        if not simple:
            await self._send(chat_id, split_text(body + "\n\nThis question needs the desktop app.")[0])
            return
        buttons = list(enumerate(options[:4]))
        if first.get("desktop_only") or first.get("channel_deny_only"):  # paket B: dari kanal hanya bisa menolak; indeks tombol tetap indeks opsi aslinya
            ids = [option.get("id") for option in first.get("options") or [] if isinstance(option, dict)]
            buttons = [(index, label) for index, label in buttons if ids[index] == "deny"]
            body = f"{DESKTOP_APPROVAL}\n\n{body}"  # di depan agar tidak ikut terpotong
        markup = {"inline_keyboard": [[{"text": label[:60], "callback_data": f"a:{pending_id}:{index}"}] for index, label in buttons]}
        await self._send(chat_id, split_text(body)[0], markup=markup)

    async def _send_connect_question(self, chat_id: int, pending_id: str, first: dict[str, Any], *, preface: str = "") -> None:
        """Kartu Connect di Telegram (26c.5): hanya ``sign_in`` yang mengirim tautan OAuth sekali pakai; keadaan lain diarahkan ke PC."""
        state, server_id, name = mcp_oauth.connect_question_target(first)
        conversation_id = await asyncio.to_thread(remote.get_chat_conversation, chat_id)
        head = preface.strip()
        if state != "sign_in" or not server_id:
            await asyncio.to_thread(self._audit, "connect", "blocked", f"connect butuh desktop: {server_id or 'unknown'}", conversation_id)
            line = mcp_oauth.format_desktop_connect(name)
            await self._send(chat_id, split_text((head + "\n\n" if head else "") + line)[0])
            return
        try:
            url = await asyncio.to_thread(mcp_oauth.start_channel_sign_in, server_id)
        except mcp_oauth.OAuthError as exc:
            await asyncio.to_thread(self._audit, "connect", "failed", f"tautan sign-in gagal: {server_id}", conversation_id)
            await self._send(chat_id, split_text((head + "\n\n" if head else "") + str(exc))[0])
            return
        line = mcp_oauth.format_channel_sign_in(name, url)
        room = MAX_MESSAGE_CHARS - len(line) - 2
        body = f"{head[:room].rstrip()}\n\n{line}" if head and room > 0 else line
        markup = {"inline_keyboard": [[{"text": "Done", "callback_data": f"a:{pending_id}:0"}, {"text": "Cancel", "callback_data": f"a:{pending_id}:1"}]]} if pending_id else None
        await asyncio.to_thread(self._audit, "connect", "asked", f"tautan sign-in dikirim: {server_id}", conversation_id)
        await self._send(chat_id, body, markup=markup)

    async def _handle_callback(self, callback: dict[str, Any]) -> None:
        sender = (callback.get("from") or {}).get("id")
        if not remote.telegram_allowed(sender):
            return  # tidak dijawab sama sekali
        data = str(callback.get("data", ""))
        message = callback.get("message") or {}
        chat_id = (message.get("chat") or {}).get("id")
        if chat_id != sender:
            return
        await self.client.call("answerCallbackQuery", callback_query_id=callback.get("id"))
        if data.startswith("m:"):
            await self._handle_mode_callback(chat_id, message, data)
            return
        if data.startswith("x:"):
            if chat_id not in self.active:
                await self._handle_action_callback(chat_id, message, data)
            return
        try:
            kind, pending_id, index_text = data.split(":")
            index = int(index_text)
        except ValueError:
            return
        if kind != "a" or chat_id in self.active:
            return
        conversation_id = await asyncio.to_thread(remote.get_chat_conversation, chat_id)
        pending = await self.layer.pending_approval(conversation_id) if conversation_id else None
        questions = (pending or {}).get("questions") or []
        options = [option for option in (questions[0].get("options") or []) if isinstance(option, dict)] if questions else []
        if not pending or str(pending.get("id")) != pending_id or not 0 <= index < len(options):
            await self._send(chat_id, "That question is no longer open.")
            return
        if (questions[0].get("desktop_only") or questions[0].get("channel_deny_only")) and options[index].get("id") != "deny":
            await self._send(chat_id, DESKTOP_APPROVAL)
            return
        chosen = str(options[index].get("label", ""))
        answer = str(options[index].get("id") or chosen)  # 14b.B2c: kartu baru dijawab dengan `id` opsi, kartu lama dengan label
        await self._edit_buttons_away(chat_id, message.get("message_id"), chosen)
        try:
            run = await self.layer.answer_approval(Principal(CHANNEL_TELEGRAM, str(chat_id)), pending_id, [{"question": questions[0].get("question", ""), "selected": [answer]}], protocol="1")
        except HTTPException as exc:
            code = exc.detail.get("code") if isinstance(exc.detail, dict) else ""
            await self._send(chat_id, DESKTOP_APPROVAL if code == "desktop_confirmation_required" else "That question is no longer open.")
            return
        await asyncio.to_thread(self._audit, "approval", "denied" if answer == "deny" else "approved", f"jawaban lewat tombol: {chosen[:80]}", conversation_id)
        await self._follow(chat_id, run)

    async def _handle_mode_callback(self, chat_id: int, message: dict[str, Any], data: str) -> None:
        """Tombol konfirmasi ``/mode auto`` (18.9). Berlaku hanya bila percakapan chat ini masih yang diminta dan tidak ada tugas berjalan."""
        import work_mode

        await self._edit_buttons_away(chat_id, message.get("message_id"), data)
        prompted = self._mode_prompts.pop(chat_id, None)
        if data == "m:n":
            await self._send(chat_id, "Work mode unchanged.")
            return
        conversation_id = await asyncio.to_thread(remote.get_chat_conversation, chat_id)
        if data != "m:y" or not prompted or prompted != conversation_id:
            await self._send(chat_id, "That request is no longer open. Send /mode auto again.")
            return
        if chat_id in self.active:
            await self._send(chat_id, "A task is running. Send /stop first, then /mode auto again.")
            return
        await asyncio.to_thread(work_mode.set_mode, conversation_id, "auto", channel=CHANNEL_TELEGRAM)
        await asyncio.to_thread(self._audit, "mode", "approved", "mode auto (tombol konfirmasi)", conversation_id)
        await self._send(chat_id, "Work mode is now Auto.")

    async def _edit_buttons_away(self, chat_id: int, message_id: Any, chosen: str) -> None:
        if message_id is None:
            return
        try:
            await self.client.call("editMessageReplyMarkup", chat_id=chat_id, message_id=message_id, reply_markup={"inline_keyboard": []})
        except TelegramError:
            pass


async def _sleep_or_stop(stop: asyncio.Event, seconds: float) -> None:
    try:
        await asyncio.wait_for(stop.wait(), seconds)
    except asyncio.TimeoutError:
        pass


ACTIVE_SERVICE: Optional["TelegramService"] = None  # dipakai tool send_message (15.6-c) untuk menjangkau gateway yang sedang berjalan


class TelegramService:
    """Menyalakan/mematikan gateway mengikuti pengaturan ``telegram_enabled`` dan keberadaan token bot."""

    def __init__(self, *, client_factory: Callable[[str], TelegramClient] = TelegramClient) -> None:
        self.client_factory = client_factory
        self.gateway: Optional[TelegramGateway] = None
        self.task: Optional[asyncio.Task] = None
        self.delivery_task: Optional[asyncio.Task] = None
        self.stop_event: Optional[asyncio.Event] = None
        self.error: Optional[str] = None
        self.loop: Optional[asyncio.AbstractEventLoop] = None

    @property
    def running(self) -> bool:
        return self.task is not None and not self.task.done()

    def status(self) -> dict[str, Any]:
        return {"running": self.running, "error": self.error}

    async def apply(self) -> dict[str, Any]:
        settings = await asyncio.to_thread(remote.get_settings)
        token = await asyncio.to_thread(secret_store.get, TOKEN_SECRET)
        wanted = bool(settings["telegram_enabled"] and token)
        self.error = None if wanted or not settings["telegram_enabled"] else "Telegram bot token is not set."
        if wanted and not self.running:
            await self.start(token)
        elif not wanted and self.task is not None:
            await self.stop()
        return self.status()

    async def start(self, token: str) -> None:
        await self.stop()
        global ACTIVE_SERVICE
        self.gateway = TelegramGateway(self.client_factory(token))
        self.loop = asyncio.get_running_loop()
        ACTIVE_SERVICE = self
        self.stop_event = asyncio.Event()
        self.task = asyncio.create_task(self.gateway.run_forever(self.stop_event))
        self.delivery_task = asyncio.create_task(self.gateway.deliver_forever(self.stop_event))

    async def stop(self) -> None:
        global ACTIVE_SERVICE
        if ACTIVE_SERVICE is self:
            ACTIVE_SERVICE = None
        gateway, task, delivery, stop = self.gateway, self.task, self.delivery_task, self.stop_event
        self.gateway = self.task = self.delivery_task = self.stop_event = None
        if stop is not None:
            stop.set()
        for running in (task, delivery):
            if running is not None:
                running.cancel()
        await asyncio.gather(*(t for t in (task, delivery) if t is not None), return_exceptions=True)
        if gateway is not None:
            await gateway.shutdown()
