"""Mode pengerjaan per percakapan: Manual / Plan / Auto (Fase 18.1, rancangan di docs/design/mode-pengerjaan.md).

Fase 18.1 hanya fondasi: penyimpanan, pewarisan mode terakhir, dan API. Penegakannya menyusul (Plan 18.2, Auto 18.4) di ``approval_policy.evaluate``.

* ``manual``: perilaku persetujuan yang sudah ada (bawaan).
* ``plan``: hanya meneliti dan menyusun rencana (penegakan 18.2).
* ``auto``: berjalan sendiri dalam batas yang jelas (penegakan 18.4).

Keputusan pemilik: percakapan baru memakai MODE TERAKHIR yang dipilih. ``auto`` tidak pernah diwarisi oleh kanal jauh (Telegram, web-remote) dan
tidak berlaku untuk incognito (tanpa baris percakapan): jatuh ke ``manual``. Keputusan pemilik 2026-10-29 (Fase 18.9): Telegram boleh MEMASANG Auto,
tetapi hanya lewat ``/mode auto`` yang dikonfirmasi dengan tombol, per percakapan; web-remote dan webhook tetap tidak.
"""

from __future__ import annotations

import json
from contextlib import contextmanager
from contextvars import ContextVar
from typing import Iterator, Optional

import run_context
from store import db, remote

MODES = ("manual", "plan", "auto", "full_access")
DEFAULT_MODE = "manual"
LAST_MODE_KEY = "last_work_mode"
REMOTE_CHANNELS = frozenset({"telegram", "web-remote", "email", "whatsapp", "webhook"})  # kanal jauh: mode Auto/Full access tidak diingat untuk chat baru
AUTO_CHANNELS = frozenset({"desktop", "scheduler", "telegram"})  # desktop, job (dibuat pemilik), dan Telegram (18.9, lewat konfirmasi tombol); web-remote dan webhook tidak


class WorkModeError(ValueError):
    pass


FULL_ACCESS_CHANNELS = frozenset({"desktop", "scheduler", "telegram", "whatsapp", "web-remote"})  # kanal tempat mode yang dipasang pemilik tetap berlaku
OTHERS_CHANNELS = frozenset({"email", "webhook"})  # percakapan yang dibuka orang lain: tidak pernah Full access, juga setelah dilanjutkan di desktop
TURN_MODE_KEY = "turn_work_mode"  # mode saat giliran dimulai (diisi RunManager): menaikkan mode tidak berlaku di giliran berjalan


def valid(mode: object) -> bool:
    return isinstance(mode, str) and mode in MODES


def last_mode() -> str:
    """Mode yang terakhir dipilih pemilik di desktop (bawaan manual)."""
    row = db.row("SELECT value FROM app_settings WHERE key = ?", (LAST_MODE_KEY,))
    if row is None:
        return DEFAULT_MODE
    try:
        value = json.loads(row["value"]) if isinstance(row["value"], str) else row["value"]
    except ValueError:
        return DEFAULT_MODE
    return value if valid(value) and value != "full_access" else DEFAULT_MODE


def set_last_mode(mode: str) -> None:
    if not valid(mode):
        raise WorkModeError("Unknown mode.")
    if mode == "full_access":  # chat baru tidak pernah otomatis Full access
        raise WorkModeError("Full access is never remembered for new chats.")
    db.execute(
        "INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
        (LAST_MODE_KEY, json.dumps(mode), db.now_iso()),
    )


def allowed_for_channel(mode: str, channel: str) -> bool:
    """Auto hanya untuk desktop, job terjadwal, dan Telegram; Full access hanya di kanal pemilik."""
    if mode == "full_access":
        return channel in FULL_ACCESS_CHANNELS
    return not (mode == "auto" and channel not in AUTO_CHANNELS)


def get(conversation_id: Optional[str]) -> str:
    """Mode percakapan ini. Tanpa id (incognito, percakapan belum ada) atau nilai tak dikenal = manual. ``run_context.work_mode`` (jadwal) menimpa.

    Full access dibaca hidup (celah G2): giliran yang dimulai dengan Full access memakai mode yang berlaku SAAT INI."""
    current = run_context.current()
    mode = _resolve(conversation_id, current)
    if mode == "full_access" and current.task_id and conversation_id == current.conversation_id:
        return live_mode(current)
    return mode


def _resolve(conversation_id: Optional[str], current: run_context.RunContext) -> str:
    import bot_policy

    policy = bot_policy.active_policy()
    if policy is not None and (conversation_id is None or conversation_id == current.conversation_id):
        # potret awal giliran dan sumber sekarang, yang paling sempit: menurunkan berlaku pada aksi berikutnya, menaikkan pada giliran berikutnya
        modes = [policy.work_mode, live_mode(current)]
        # mode jadwal ikut membatasi (termasuk sesudah kartu dijawab); lanjutan otomatis chat biasa membawa mode chat tersimpan, yang tidak dipakai Bot
        if valid(current.work_mode) and (current.channel != "scheduler" or _job_limits(current)):
            modes.append(current.work_mode)  # type: ignore[arg-type]
        return min(modes, key=bot_policy.WORK_MODE_ORDER.__getitem__)
    override = current.work_mode
    if valid(override):
        return override  # type: ignore[return-value]
    return _stored(conversation_id)


def _stored(conversation_id: Optional[str]) -> str:
    if not conversation_id:
        return DEFAULT_MODE
    row = db.row("SELECT work_mode FROM conversations WHERE id = ?", (conversation_id,))
    mode = row["work_mode"] if row else None
    return mode if valid(mode) else DEFAULT_MODE


def live_mode(context: run_context.RunContext) -> str:
    """Mode giliran ini dibaca ulang dari sumbernya (Bot: kebijakan Tim/Bot; jadwal: job; selain itu percakapan).

    ``full_access`` hanya keluar untuk pekerjaan pemilik; sisanya turun ke manual. Gagal membaca = manual."""
    import bot_policy

    try:
        if context.bot_id:
            policy = bot_policy.resolve(context.team_id, context.bot_id, context.channel)
        else:  # awal giliran: RunContext belum membawa Bot percakapan ini
            conversation = db.row("SELECT * FROM conversations WHERE id = ?", (context.conversation_id,)) if context.conversation_id else None
            policy = bot_policy.resolve_for_conversation(dict(conversation) if conversation else None, context.channel)
        mode = policy.work_mode if policy is not None else _stored(context.conversation_id)
        if context.channel == "scheduler":  # salinan ``context.work_mode`` tidak dipakai: penurunan harus berlaku pada aksi berikutnya
            mode = min([mode, *_job_limits(context)], key=bot_policy.WORK_MODE_ORDER.__getitem__)
        if mode == "full_access" and (_from_others(context) or _view_only(context)):
            return DEFAULT_MODE
        return mode if valid(mode) else DEFAULT_MODE
    except Exception:  # noqa: BLE001 - ragu = jangan longgarkan
        return DEFAULT_MODE


def _job_limits(context: run_context.RunContext) -> list[str]:
    """Mode job SAAT INI yang membatasi run jadwal dan lanjutan otomatisnya. Percakapan hasil jadwal tanpa job (dihapus) = manual.

    ``route`` hanya id job pada eksekusi pertama; lanjutan memakai id tugas lanjutan, jadi job dicari juga lewat ``job_runs``."""
    jobs = db.rows(
        "SELECT mode FROM scheduled_jobs WHERE id = ? OR id IN (SELECT job_id FROM job_runs WHERE conversation_id = ?)",
        (context.route, context.conversation_id),
    )
    if jobs:
        return [job["mode"] if valid(job["mode"]) else DEFAULT_MODE for job in jobs]
    origin = db.scalar("SELECT origin_channel FROM conversations WHERE id = ?", (context.conversation_id,))
    return [DEFAULT_MODE] if origin == "scheduler" else []


def _view_only(context: run_context.RunContext) -> bool:
    """Permintaan dari perangkat hanya-lihat: perangkatnya sekarang (hak bisa dicabut di tengah giliran) atau pengirim pesan terakhir."""
    if context.channel == "web-remote" and not remote.device_can_approve(context.route or ""):
        return True
    return remote.sent_by_view_only(context.conversation_id or "")


def opened_by_others(context: run_context.RunContext) -> bool:
    """Giliran webhook/email, atau lanjutan percakapan yang asalnya webhook/email (mis. kartunya dijawab dari desktop)."""
    if context.channel in OTHERS_CHANNELS:
        return True
    origin = db.scalar("SELECT origin_channel FROM conversations WHERE id = ?", (context.conversation_id,)) if context.conversation_id else None
    return origin in OTHERS_CHANNELS


OTHERS_REFUSAL = ("Refused: this conversation was started by an email or webhook, so this does not run here, even after a message from the owner. "
                  "Tell the owner why this step did not run; they can ask for it in a new chat.")
# Aksi yang sedang dijalankan karena pemilik menyetujui kartunya: (tool, argumen).
_approved: ContextVar[Optional[tuple[str, dict]]] = ContextVar("approved_action", default=None)


@contextmanager
def approved_action(tool: str, args: dict) -> Iterator[None]:
    token = _approved.set((tool, args))
    try:
        yield
    finally:
        _approved.reset(token)


def approved_args(tool: str) -> Optional[dict]:
    approved = _approved.get()
    return approved[1] if approved and approved[0] == tool else None


def origin_refusal(tool: str, args: dict, schedule_message: Optional[str] = None) -> Optional[str]:
    """Pesan tolak untuk tool ``owner_only``/``no_inbound``; None = boleh. ``schedule_message`` kosong = jadwal pemilik boleh."""
    if approved_args(tool) == args:
        return None
    if opened_by_others(run_context.current()):
        return OTHERS_REFUSAL
    return schedule_message if run_context.current_origin() != run_context.ORIGIN_OWNER else None


def _from_others(context: run_context.RunContext) -> bool:
    return context.channel not in FULL_ACCESS_CHANNELS or opened_by_others(context)


def shown_mode(conversation: dict, channel: str, device: str = "") -> Optional[str]:
    """Mode yang berlaku di chat Bot bila pemilik mengirim pesan dari ``channel``; None = bukan chat Bot (mode tersimpan yang berlaku).

    Hanya untuk tampilan (penegakan tetap ``live_mode``). Tanda pengirim hanya-lihat terakhir sengaja diabaikan: pesan berikutnya menghapusnya."""
    if not conversation.get("bot_id"):
        return None
    import bot_policy

    try:
        mode = bot_policy.resolve_for_conversation(conversation, channel).work_mode
        context = run_context.RunContext(channel=channel, conversation_id=conversation["id"])
        if mode == "full_access" and (_from_others(context) or (channel == "web-remote" and not remote.device_can_approve(device))):
            return DEFAULT_MODE
        return mode if valid(mode) else DEFAULT_MODE
    except Exception:  # noqa: BLE001 - sama dengan ``live_mode``: gagal membaca = manual
        return DEFAULT_MODE


def full_access_active() -> bool:
    """Satu-satunya jawaban "apakah aksi ini boleh jalan tanpa kartu karena Full access"."""
    try:
        context = run_context.current()
        if not context.task_id or context.is_side_chat or context.side_chat_id:
            return False
        if context.outcome.get(TURN_MODE_KEY) != "full_access" or run_context.tainted_by() == run_context.WEBHOOK_TAINT:
            return False
        import bot_policy

        if bot_policy.active_policy() is not None and get(context.conversation_id) != "full_access":
            return False  # giliran Bot: mode jadwal dan potret awal giliran juga membatasi
        return live_mode(context) == "full_access"
    except Exception:  # noqa: BLE001
        return False


def set_mode(conversation_id: str, mode: str, *, channel: str = "desktop", remember: bool = True) -> Optional[str]:
    """Pasang mode percakapan. Mengembalikan mode sebelumnya (None bila percakapan tidak ada). ``remember`` = jadi mode terakhir untuk percakapan baru."""
    if not valid(mode):
        raise WorkModeError("Unknown mode.")
    if mode == "full_access" and channel != "desktop":
        raise WorkModeError("Full access can only be turned on in the desktop app.")
    if not allowed_for_channel(mode, channel):
        raise WorkModeError("Auto cannot be turned on from this channel. Use the desktop app or Telegram.")
    row = db.row("SELECT work_mode FROM conversations WHERE id = ?", (conversation_id,))
    if row is None:
        return None
    db.execute("UPDATE conversations SET work_mode = ? WHERE id = ?", (mode, conversation_id))
    if remember and channel not in REMOTE_CHANNELS and mode != "full_access":
        set_last_mode(mode)
    return row["work_mode"] if valid(row["work_mode"]) else DEFAULT_MODE


def apply_channel_policy(conversation_id: str, channel: str, mode: Optional[str] = None) -> str:
    """Mode percakapan baru menurut kanal: desktop mewarisi mode terakhir; job terjadwal memakai mode job; kanal lain selalu manual (Fase 18.5)."""
    if channel == "scheduler":
        chosen = mode if valid(mode) else DEFAULT_MODE
    elif channel == "desktop":
        chosen = mode if valid(mode) else last_mode()
    else:
        chosen = DEFAULT_MODE
    db.execute("UPDATE conversations SET work_mode = ? WHERE id = ?", (chosen, conversation_id))
    return chosen


def inherit_for_new(conversation_id: str, channel: str = "desktop") -> str:
    """Percakapan baru mewarisi mode terakhir. Kanal selain desktop selalu manual (Auto tidak diwarisi)."""
    if channel != "desktop":
        return DEFAULT_MODE
    mode = last_mode()
    if mode != DEFAULT_MODE:
        db.execute("UPDATE conversations SET work_mode = ? WHERE id = ?", (mode, conversation_id))
    return mode
