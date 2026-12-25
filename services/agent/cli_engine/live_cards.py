"""Kartu izin untuk run mesin CLI yang masih hidup (37.3 sesi 2b-1).

Hanya di memori, tanpa baris ``pending_tool_calls``: proses mati = kartu mati, gagal tertutup. Semua fungsi dipanggil di event loop
tanpa ``await`` di antara periksa dan klaim, jadi satu kartu hanya punya satu pemenang.
"""

from __future__ import annotations

import asyncio
import uuid
from collections import deque
from dataclasses import dataclass
from typing import Any, Optional

from fastapi import HTTPException

import bot_policy
import run_context
from run_manager import CARD_CLOSED_FRAME, Run, _frame, manager

CHANNELS = ("desktop", "web-remote")  # kanal lain belum punya jalur jawab (sesi 2b-2): tanpa kartu = tolak


@dataclass(eq=False)
class Card:
    id: str
    run: Run
    approval: dict
    answers: asyncio.Future
    card_seq: int = 0


_cards: dict[str, Card] = {}
_spent: deque[str] = deque(maxlen=500)  # id yang sudah ditutup: jawaban kedua mendapat 409, bukan "tidak ditemukan"


def get(pending_id: str) -> Optional[Card]:
    return _cards.get(pending_id)


async def ask(approval: dict) -> Any:
    """``AskCard`` untuk ``permissions.make_handler``: tampilkan kartu di run giliran ini dan tunggu jawabannya."""
    context = run_context.current()
    run = next((run for run in manager.runs.values() if run.context is context), None)
    if run is None or run.finished or not run.conversation_id or run.channel not in CHANNELS:
        raise RuntimeError("no live run can show an approval card")
    card = Card(f"live-{uuid.uuid4().hex}", run, approval, asyncio.get_running_loop().create_future())
    _cards[card.id] = card
    try:
        card.card_seq = await manager.hold(run, _frame({  # urutan kunci dipakai penyaring replay (``LIVE_CARD_PREFIX``)
            "type": "ask_user_question", "live_card": True, "pending_id": card.id,
            "conversation_id": run.conversation_id, "questions": approval["question"]["questions"],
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


def answer(card: Card, answers: list[dict]) -> None:
    """Penangan izin yang menilai isinya: di luar opsi yang ditawarkan = tolak dan hentikan."""
    _close(card)  # sebelum pemanggil berlangganan lagi: replay tidak boleh berhenti di kartu ini
    if not card.answers.done():
        card.answers.set_result(answers)


def dismiss(card: Card) -> None:
    """Kartu ditutup pemilik tanpa jawaban: tolak dan hentikan run."""
    _close(card)
    manager.stop(card.run.id)
