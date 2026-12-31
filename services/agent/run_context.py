"""Konteks tugas yang sedang berjalan (kanal, id tugas, percakapan) untuk log audit dan kebijakan izin.

Diisi oleh ``RunManager._drive`` pada ``ContextVar``; thread yang dibuat ``aiter_in_thread`` menyalin konteks itu, sehingga tool
yang berjalan di dalam generator dapat membacanya tanpa parameter tambahan.
"""

from __future__ import annotations

import threading
from contextvars import ContextVar
from dataclasses import dataclass, field, replace
from typing import Optional


@dataclass(frozen=True)
class RunContext:
    channel: str = "desktop"
    task_id: Optional[str] = None
    conversation_id: Optional[str] = None
    max_steps: Optional[int] = None  # anggaran langkah tool khusus tugas ini (menimpa AGENT_MAX_TOOL_STEPS)
    cancel_event: Optional[threading.Event] = None  # diset Run Manager saat tugas dihentikan/habis waktu; subagent berhenti
    subagent: bool = False  # True di dalam eksekusi subagent (tidak boleh mendelegasikan lagi)
    envelope: object = None  # job_envelope.RunEnvelope: izin di depan untuk run jadwal ini (Fase 18.5b)
    work_mode: Optional[str] = None  # mode untuk SELURUH run ini (jadwal: mode job); menimpa mode percakapan (Fase 18.5)
    outcome: dict = field(default_factory=dict)  # diisi pipeline chat saat giliran berhenti di tengah (mis. partial_message_id), dibaca Run Manager (14b.B4e)
    route: Optional[str] = None  # id rute yang mengawali percakapan di kanalnya (mis. chat Telegram); dasar tool send_message (15.6-c)
    artifact_sources: list = field(default_factory=list)  # (type, nama) skill/plugin yang dimuat di run ini; artifact web-app berikutnya membawanya sebagai `source` (14b.B3f)
    side_chat_id: Optional[str] = None  # id tab side_chats aktif bila giliran berjalan di side chat (Fase 34.1 D-1)
    is_side_chat: bool = False  # True untuk semua run side chat (bertahan walau incognito / tanpa tab id)
    team_id: Optional[str] = None  # id Tim Bot aktif (Fase 35.2); None = chat biasa
    bot_id: Optional[str] = None  # id Bot aktif (Fase 35.2); None = chat biasa (jalur kebijakan global)
    bot_policy: object = None  # bot_policy.EffectiveBotPolicy aktif; None = chat biasa
    hard_stop: Optional[threading.Event] = None  # diset Hard Stop seketika (cancel_event menunggu loop); dibaca process_manager.start
    features: dict = field(default_factory=dict)  # fitur yang boleh dibuka tool ``open`` pada giliran ini (31e.7a, tools_open.bind)
    offered: tuple = ()  # Tool yang ditawarkan giliran ini: sumber katalog ``find`` (31e.8b)


TURN_MESSAGE_KEY = "turn_user_message_id"


def turn_message_id() -> Optional[str]:
    """Id pesan pengguna giliran yang sedang berjalan (L5.2b); None di luar giliran chat atau tanpa pesan tersimpan (incognito)."""
    context = current()
    return context.outcome.get(TURN_MESSAGE_KEY) if context.task_id else None


_current: ContextVar[RunContext] = ContextVar("works_run_context", default=RunContext())


# Provenance pesan (AB-07-01, migrasi 0061 `messages.origin`): isi kanal ini ditulis pihak ketiga atau mesin, bukan pemilik di aplikasi.
# Pesan seperti itu tidak boleh menjadi preferensi/fakta/skill tentang pemilik lewat jalur belajar otomatis.
ORIGIN_OWNER = "owner"
ORIGIN_UNTRUSTED = "channel_untrusted"
UNTRUSTED_CHANNELS = frozenset({"webhook", "email", "scheduler"})


def origin_for(channel: Optional[str]) -> str:
    return ORIGIN_UNTRUSTED if channel in UNTRUSTED_CHANNELS else ORIGIN_OWNER


def current_origin() -> str:
    return origin_for(current().channel)


# Kanal asal percakapan (14b.B1, migrasi 0063 `conversations.origin_channel`): kanal yang membuka percakapan, bukan provenance pesan.
# Harus sama dengan `channels.KNOWN_CHANNELS` (dijaga tes); ditulis di sini agar `conversations`/`store` tidak mengimpor `channels`.
ORIGIN_CHANNELS = ("desktop", "web-remote", "telegram", "whatsapp", "email", "scheduler", "webhook")


LOCAL_SENDER = "local"  # id principal desktop (`channels.LOCAL_PRINCIPAL_ID`)


def origin_channel_for(channel: Optional[str]) -> str:
    return channel if channel in ORIGIN_CHANNELS else "desktop"


def current_origin_channel() -> str:
    return origin_channel_for(current().channel)


def bot_can_reach(team_id: Optional[str], bot_id: Optional[str]) -> bool:
    """Giliran Bot hanya menjangkau milik Team-nya, dan milik Bot itu atau tanpa Bot; chat biasa menjangkau semua."""
    context = current()
    return not context.bot_id or (team_id == context.team_id and bot_id in (None, context.bot_id))


def run_in_channel(channel: str, fn, /, *args, **kwargs):
    """Jalankan ``fn`` dengan ``channel`` sebagai kanal run. Untuk ``asyncio.to_thread``: persiapan chat membuat percakapan
    SEBELUM ``RunManager._drive`` mengisi konteks, sehingga tanpa ini percakapan baru dari gateway tercatat ``desktop``."""
    set_current(replace(current(), channel=channel))  # thread to_thread memegang salinan konteks, jadi tidak bocor ke pemanggil
    return fn(*args, **kwargs)


def run_in_scope(channel: str, fn, /, *args, team_id: Optional[str] = None, bot_id: Optional[str] = None, **kwargs):
    """Jalankan ``fn`` dengan ``channel``, ``team_id``, dan ``bot_id`` pada konteks thread (Fase 35.4)."""
    cur = current()
    set_current(replace(
        cur,
        channel=channel,
        team_id=team_id if team_id is not None else cur.team_id,
        bot_id=bot_id if bot_id is not None else cur.bot_id,
    ))
    return fn(*args, **kwargs)


# Taint per giliran (14b 10.1, 15.7c): hasil browser/web menandai run ini "tercemar"; selama itu aksi tulis/exec/kirim selalu kartu.
# Disimpan di `outcome` run (satu RunContext per giliran, jadi reset sendiri di giliran berikutnya). Tanpa task_id (konteks bawaan bersama) tidak dicatat.
TAINT_KEY = "tainted_by"
EXTERNAL_TAINT = "ext:"
WEBHOOK_TAINT = "webhook"  # isi giliran datang dari sistem luar (G1, ADR 31d)
ENGINE_TAINT = "cli_engine"  # teks dan hasil alat milik mesin CLI
BESIDE_ENGINE_KEY = "tainted_beside_engine"


def mark_tainted(source: str) -> None:
    context = current()
    if not context.task_id:
        return
    held = context.outcome.get(TAINT_KEY)
    if held is None or (held.startswith(EXTERNAL_TAINT) and not str(source).startswith(EXTERNAL_TAINT)):  # nilai kuat menimpa "ext:"
        context.outcome[TAINT_KEY] = str(source)[:80]
    # 37.4b: teks mesin CLI menempati TAINT_KEY dan diabaikan gerbang tool bawaan CLI; sumber lain dicatat terpisah supaya tidak hilang di baliknya.
    beside = context.outcome.get(BESIDE_ENGINE_KEY)
    if str(source) != ENGINE_TAINT and (beside is None or (strong_taint(beside) is None and strong_taint(str(source)))):
        context.outcome[BESIDE_ENGINE_KEY] = str(source)[:80]


def outside_beside_engine() -> Optional[str]:
    """Sumber isi luar pertama giliran ini selain teks mesin CLI."""
    return current().outcome.get(BESIDE_ENGINE_KEY)


def merge_taint(outcome: dict, source: str) -> None:
    """35.9 B2: gabungkan tanda subagen ke ``outcome`` induk. Tanda kuat tidak pernah tertimpa yang lebih lemah."""
    if not strong_taint(source):
        outcome.setdefault(TAINT_KEY, source)  # setdefault: aman dipanggil beberapa anak paralel
    elif not strong_taint(outcome.get(TAINT_KEY)):
        outcome[TAINT_KEY] = source


def mark_external(source: str) -> None:
    """Giliran membaca isi dari luar (ADR 31d keputusan 2): hanya gerbang Full access yang melihatnya; Manual/Plan/Auto tidak berubah."""
    mark_tainted(EXTERNAL_TAINT + str(source))


def tainted_by() -> Optional[str]:
    """Taint kuat (web/browser/penyaring kanal/webhook). Nilai lemah ``ext:`` tidak terlihat di sini."""
    return strong_taint(turn_taint())


def strong_taint(value: Optional[str]) -> Optional[str]:
    """``value`` bila taint kuat; ``ext:`` dan kosong menjadi None."""
    return None if not value or value.startswith(EXTERNAL_TAINT) else value


def turn_taint() -> Optional[str]:
    """Taint mentah, kuat maupun lemah: untuk gerbang Full access dan untuk disimpan lintas jeda/resume."""
    return current().outcome.get(TAINT_KEY)


def set_current(context: RunContext):
    return _current.set(context)


def current() -> RunContext:
    return _current.get()
