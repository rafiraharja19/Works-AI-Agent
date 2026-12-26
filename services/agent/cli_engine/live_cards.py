"""Kartu izin untuk run mesin CLI yang masih hidup (37.3 sesi 2b-1).

Hanya di memori, tanpa baris ``pending_tool_calls``: proses mati = kartu mati, gagal tertutup. Semua fungsi dipanggil di event loop
tanpa ``await`` di antara periksa dan klaim, jadi satu kartu hanya punya satu pemenang.
"""

from __future__ import annotations

import asyncio
import unicodedata
import uuid
from collections import deque
from dataclasses import dataclass
from typing import Any, Optional

from fastapi import HTTPException

import bot_policy
import folder_gate
import run_context
import secret_redaction
import tools_local
from run_manager import CARD_CLOSED_FRAME, Run, _frame, manager

CHAT_CHANNELS = ("telegram", "whatsapp")  # hanya pemilik chat asal yang bisa menjawab, dan hanya kartu yang tampil utuh yang bisa disetujui
CHANNELS = ("desktop", "web-remote", *CHAT_CHANNELS)  # email dan kanal otomatis tidak punya jalur jawab: tanpa kartu = tolak
CARD_CHARS = {"telegram": 3760, "whatsapp": 3350}  # satu pesan, masih muat awalan [Full access] dan menu balasan


@dataclass(eq=False)
class Card:
    id: str
    run: Run
    approval: dict
    answers: asyncio.Future
    questions: list
    card_seq: int = 0


_cards: dict[str, Card] = {}
_spent: deque[str] = deque(maxlen=500)  # id yang sudah ditutup: jawaban kedua mendapat 409, bukan "tidak ditemukan"


def get(pending_id: str) -> Optional[Card]:
    return _cards.get(pending_id)


def waiting(conversation_id: str) -> Optional[Card]:
    return next((card for card in _cards.values() if card.run.conversation_id == conversation_id and not card.run.is_side_chat), None)


def _shown_whole(approval: dict, channel: str) -> bool:
    """True bila pesan kanal memuat perintah/jalur persis seperti yang akan dijalankan. Ragu = False (hanya bisa ditolak)."""
    args, tool = approval.get("args") or {}, approval.get("tool")
    if tool == "run_shell":
        values = [args.get("command"), args.get("cwd")]
    elif tool in ("write_file", "read_file", "search_files"):
        values = [args.get("path"), *([args["content"]] if "content" in args else [])]  # isi yang tidak tampil = hanya bisa ditolak
    else:  # data alat lain bisa terpangkas diam-diam di lapisan sesi: tidak pernah dianggap utuh
        return False
    text = str(approval["question"]["questions"][0].get("question", ""))
    seen = text.replace("\r\n", "\n")
    return (
        all(isinstance(value, str) and value in text for value in values)
        and len(text) <= CARD_CHARS[channel]
        and secret_redaction.REDACTED not in text
        and not (channel == "whatsapp" and "```" in text)  # pembungkus teks mentahnya sendiri
        and not any(char not in "\n\t" and unicodedata.category(char) in ("Cc", "Cf", "Zl", "Zp", "Co", "Cn") for char in seen)
    )


async def ask(approval: dict) -> Any:
    """``AskCard`` untuk ``permissions.make_handler``: tampilkan kartu di run giliran ini dan tunggu jawabannya."""
    context = run_context.current()
    # ``outcome`` milik satu run dan ikut lewat ``dataclasses.replace`` (kebijakan Bot mengganti objek konteksnya); subagen dan job latar membuat dict baru.
    run = next((run for run in manager.runs.values() if run.context is not None and run.context.outcome is context.outcome), None)
    if run is None or run.finished or not run.conversation_id or run.channel not in CHANNELS:
        raise RuntimeError("no live run can show an approval card")
    async with run.card_lock:  # ``hold_seq`` satu per run: kartu berikutnya menunggu yang ini ditutup
        if run.finished:
            raise RuntimeError("the run ended before the card could be shown")
        return await _show(run, approval)


async def _show(run: Run, approval: dict) -> Any:
    questions = approval["question"]["questions"]
    if run.channel in CHAT_CHANNELS and not _shown_whole(approval, run.channel):
        questions = [{**item, "channel_deny_only": True} for item in questions]
    card = Card(f"live-{uuid.uuid4().hex}", run, approval, asyncio.get_running_loop().create_future(), questions)
    approval["pending_id"] = card.id  # dipakai ``run_approval`` untuk mencocokkan konfirmasi desktop
    _cards[card.id] = card
    try:
        card.card_seq = await manager.hold(run, _frame({  # urutan kunci dipakai penyaring replay (``LIVE_CARD_PREFIX``)
            "type": "ask_user_question", "live_card": True, "pending_id": card.id,
            "conversation_id": run.conversation_id, "questions": card.questions,
        }))
        return await card.answers
    finally:  # dijawab, kedaluwarsa, Stop, atau galat
        _close(card)
        await manager.persist_frame(run, card.card_seq)


def _close(card: Card) -> None:
    if _cards.pop(card.id, None) is None:
        return
    _spent.append(card.id)
    if card.card_seq:
        manager.release(card.run, card.card_seq, CARD_CLOSED_FRAME)


def claim(pending_id: str, channel: str) -> Optional[Card]:
    """Kartu hidup yang boleh diputuskan lewat ``channel``; None = bukan kartu hidup (jalur DB biasa)."""
    card = _cards.get(pending_id)
    if card is None:
        if pending_id in _spent:
            raise HTTPException(status_code=409, detail={"code": "approval_already_answered", "message": "This card was already answered."})
        return None
    try:
        bot_policy.assert_can_decide_approval("user", approval_id=pending_id, channel=channel)
    except bot_policy.BotPolicyError as exc:
        raise HTTPException(status_code=exc.status_code, detail={"code": exc.code, "message": exc.message}) from None
    return card


def _refuse(code: str, message: str) -> HTTPException:
    return HTTPException(status_code=403, detail={"code": code, "message": message})


def answer(card: Card, answers: list[dict], principal: Any) -> None:
    """Penangan izin yang menilai isinya: di luar opsi yang ditawarkan = tolak dan hentikan.

    Penolakan di sini terjadi sebelum kartu ditutup: kartu tetap menunggu pemiliknya."""
    if principal.channel not in CHANNELS:
        raise _refuse("channel_cannot_answer", "This channel cannot answer approvals.")
    if card.answers.done():  # kedaluwarsa atau Stop sudah membatalkan tunggu, kartunya belum sempat ditutup
        raise HTTPException(status_code=409, detail={"code": "approval_already_answered", "message": "This card is no longer open."})
    chat = principal.channel in CHAT_CHANNELS
    if chat and (card.run.channel, card.run.route) != (principal.channel, principal.id):
        raise _refuse("not_your_card", "This card belongs to another chat.")
    choice = tools_local.approval_choice(answers)
    if choice != "deny":
        item = card.questions[0]
        confirm_on_computer = _refuse("desktop_confirmation_required", "Approve this on your computer.")
        if chat and (item.get("desktop_only") or item.get("channel_deny_only")):
            raise confirm_on_computer
        scope = "session" if choice == "session" and card.approval.get("tool") == "outside_access" else "once"
        if item.get("desktop_only") and not folder_gate.card_confirmed(card.id, card.approval, card.run.conversation_id, scope, consume=not card.approval.get("confirm_on_run")):
            raise confirm_on_computer
    card.card_seq = card.card_seq or card.run.hold_seq or 0  # dijawab sebelum ``hold`` sempat kembali
    card.run.answered_seq = card.card_seq  # kanal chat melanjutkan dari sini: teks yang sudah terkirim tidak dikirim ulang
    _close(card)  # sebelum pemanggil berlangganan lagi: replay tidak boleh berhenti di kartu ini
    card.answers.set_result(answers)


def dismiss(card: Card) -> None:
    """Kartu ditutup pemilik tanpa jawaban: tolak dan hentikan run."""
    _close(card)
    manager.stop(card.run.id)
