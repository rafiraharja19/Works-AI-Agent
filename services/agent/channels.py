"""Channel layer (Fase 3): satu antarmuka antara kanal (desktop, web-remote, Telegram) dan Run Manager.

Kanal tidak menyentuh pipeline chat langsung. Mereka memakai tiga hal:

* ``receive_message(principal, text, files)``: mulai satu giliran agent dan dapatkan ``Run``;
* ``subscribe(run_id, after)`` / ``stop(run_id)``: ikuti dan hentikan tugas lewat log event (``Last-Event-ID``);
* ``pending_approval(conversation_id)`` / ``answer_approval(principal, pending_id, answers)``: persetujuan (pertanyaan
  ``ask_user_question``) yang memakai ulang ``pending_tool_calls``, sehingga dapat dijawab dari kanal mana pun.

Kanal ``desktop`` (HTTP/SSE) sudah memakainya; ``web-remote`` dan ``telegram`` ditambahkan di Fase 10 tanpa mengubah inti.
"""

from __future__ import annotations

import asyncio
from collections.abc import AsyncIterator, Sequence
from dataclasses import dataclass
from typing import Any, Optional

import full_speed
import run_context
from run_manager import Run, RunManager, manager as default_manager
from store import remote

CHANNEL_DESKTOP = "desktop"
CHANNEL_WEB_REMOTE = "web-remote"
CHANNEL_TELEGRAM = "telegram"
CHANNEL_SCHEDULER = "scheduler"  # tugas terjadwal (Fase 5)
CHANNEL_WEBHOOK = "webhook"  # webhook masuk (15.5-e)
CHANNEL_WHATSAPP = "whatsapp"  # WhatsApp Web lewat sidecar neonize (19.9)
CHANNEL_EMAIL = "email"  # surat dari pengirim yang dipasangkan lewat Gmail API (19.8)
KNOWN_CHANNELS = (CHANNEL_DESKTOP, CHANNEL_WEB_REMOTE, CHANNEL_TELEGRAM, CHANNEL_SCHEDULER, CHANNEL_WEBHOOK, CHANNEL_EMAIL, CHANNEL_WHATSAPP)

LOCAL_PRINCIPAL_ID = "local"


@dataclass(frozen=True)
class Principal:
    """Siapa yang berbicara dan lewat kanal apa. ``id`` = identitas di kanal itu (``local`` untuk desktop)."""

    channel: str
    id: str = LOCAL_PRINCIPAL_ID

    def __post_init__(self) -> None:
        if self.channel not in KNOWN_CHANNELS:
            raise ValueError(f"kanal tidak dikenal: {self.channel}")


DESKTOP = Principal(CHANNEL_DESKTOP)


def principal_for(request: Any) -> Principal:
    """Principal permintaan HTTP: ``web-remote`` hanya bila gerbang remote yang menandai scope (klien tidak bisa memalsukannya)."""
    scope = getattr(request, "scope", None) or {}
    if scope.get("works_channel") == CHANNEL_WEB_REMOTE:
        return Principal(CHANNEL_WEB_REMOTE, str(scope.get("works_device") or "remote"))
    return DESKTOP


class ChannelLayer:
    def __init__(self, run_manager: Optional[RunManager] = None) -> None:
        self.runs = run_manager or default_manager

    # --- memulai tugas ---------------------------------------------------------------------------------------------

    async def start_chat(self, principal: Principal, prepared: dict[str, Any], *, seconds: Optional[float] = None, max_steps: Optional[int] = None, work_mode: Optional[str] = None, envelope: object = None, tainted_by: Optional[str] = None, team_id: Optional[str] = None, bot_id: Optional[str] = None) -> Run:
        """Mulai giliran chat dari hasil ``_prepare_chat_stream``. Incognito/side chat tidak pernah disimpan."""
        from chat_pipeline.stream_response import _stream_chat_response

        conv = prepared.get("conversation") or {}
        if not tainted_by and prepared.get("file_context"):  # berkas terlampir = isi dari luar (ADR 31d keputusan 2)
            tainted_by = run_context.EXTERNAL_TAINT + "attachment"
        # Lanjutan otomatis (kanal scheduler) bukan pesan baru: catatan pengirim sebelumnya tetap berlaku.
        if conv.get("id") and principal.channel != CHANNEL_SCHEDULER and not (prepared.get("incognito") or prepared.get("side_chat_mode")):
            view_only = principal.channel == CHANNEL_WEB_REMOTE and not await asyncio.to_thread(remote.device_can_approve, principal.id)
            await asyncio.to_thread(remote.note_sender, conv["id"], view_only=view_only)
        eff_team = team_id or conv.get("team_id")
        eff_bot = bot_id if bot_id is not None else conv.get("bot_id")
        return await self.runs.start(
            "chat",
            _stream_chat_response(**prepared),
            conversation_id=conv.get("id"),
            persistent=not (prepared.get("incognito") or prepared.get("side_chat_mode")),
            channel=principal.channel,
            seconds=seconds,
            max_steps=max_steps,
            route=principal.id,
            work_mode=work_mode,
            envelope=envelope,
            tainted_by=tainted_by,
            side_chat_id=prepared.get("side_chat_id"),
            is_side_chat=bool(prepared.get("side_chat_mode")),
            team_id=eff_team,
            bot_id=eff_bot,
        )

    async def receive_message(
        self,
        principal: Principal,
        text: str,
        *,
        files: Sequence[Any] = (),
        conversation_id: Optional[str] = None,
        incognito: bool = False,
        user_name: str = "Pengguna",
        protocol: Optional[str] = "2",
        seconds: Optional[float] = None,
        max_steps: Optional[int] = None,
        work_mode: Optional[str] = None,
        envelope: object = None,
        tainted_by: Optional[str] = None,
        team_id: Optional[str] = None,
        bot_id: Optional[str] = None,
        skills: Optional[Sequence[str]] = None,
        plugins: Optional[Sequence[str]] = None,
    ) -> Run:
        """Pesan masuk dari kanal mana pun (tanpa HTTP): siapkan konteks lalu jalankan sebagai tugas."""
        with full_speed.active():
            from chat_pipeline.stream_response import _prepare_chat_stream

            prepared = await asyncio.to_thread(
                run_context.run_in_scope,
                principal.channel,
                _prepare_chat_stream,
                message=text,
                conversation_id=conversation_id,
                incognito="true" if incognito else "false",
                history="[]",
                files=list(files),
                file_url=None,
                file_references=None,
                user_name=user_name,
                repair_hint=None,
                x_response_protocol=protocol,
                team_id=team_id,
                bot_id=bot_id,
                skills=skills,
                plugins=plugins,
            )
            new_id = (prepared.get("conversation") or {}).get("id")
            if new_id and not conversation_id and not incognito:  # percakapan baru dari kanal ini: kebijakan mode per kanal (Fase 18.5)
                import work_mode as work_mode_module

                await asyncio.to_thread(work_mode_module.apply_channel_policy, new_id, principal.channel, work_mode)
            return await self.start_chat(principal, prepared, seconds=seconds, max_steps=max_steps, work_mode=work_mode, envelope=envelope, tainted_by=tainted_by, team_id=team_id, bot_id=bot_id)

    async def start_resume(self, principal: Principal, pending: dict[str, Any], answers: list[dict], protocol_version: int) -> Run:
        from chat_pipeline.resume_response import _stream_ask_user_response

        state = pending.get("state") if isinstance(pending.get("state"), dict) else {}
        inherited = state.get("task_id")  # penghitung per tugas (memory_save, skill) berlanjut sesudah kartu (21.7-7, AB-07-14)
        raw_tainted = state.get("tainted_by")
        tainted_by = raw_tainted.strip()[:80] if isinstance(raw_tainted, str) and raw_tainted.strip() else None  # taint bertahan lewat jeda & lintas kanal (26b.9b S1)
        side_chat_id = pending.get("side_chat_id")
        is_side_chat = bool(side_chat_id or state.get("side_chat_mode"))
        run_work_mode = state.get("work_mode") if isinstance(state.get("work_mode"), str) else None
        return await self.runs.start(
            "resume",
            _stream_ask_user_response(pending=pending, answers=answers, protocol_version=protocol_version),
            conversation_id=pending.get("conversation_id"),
            persistent=not is_side_chat,
            channel=principal.channel,
            route=principal.id,
            work_mode=run_work_mode,
            task_id=inherited if isinstance(inherited, str) and 0 < len(inherited) <= 64 else None,
            tainted_by=tainted_by,
            side_chat_id=side_chat_id,
            is_side_chat=is_side_chat,
            team_id=state.get("team_id") if isinstance(state.get("team_id"), str) else None,
            bot_id=state.get("bot_id") if isinstance(state.get("bot_id"), str) else None,
        )

    # --- mengikuti dan menghentikan --------------------------------------------------------------------------------

    def subscribe(self, run_id: str, after: int = 0) -> AsyncIterator[str]:
        return self.runs.subscribe(run_id, after)

    def stop(self, run_id: str) -> bool:
        return self.runs.stop(run_id)

    # --- persetujuan -----------------------------------------------------------------------------------------------

    async def pending_approval(self, conversation_id: str) -> Optional[dict[str, Any]]:
        """Pertanyaan/persetujuan yang menunggu di percakapan (bentuk publik, tanpa state privat), atau None."""
        from cli_engine import live_cards
        from routers.chat_resume import _read_pending_question

        card = live_cards.waiting(conversation_id)
        if card is not None:
            return {"id": card.id, "questions": card.questions, "live_card": True}
        result = await asyncio.to_thread(_read_pending_question, conversation_id)
        return result.get("pending_question")

    async def answer_approval(self, principal: Principal, pending_id: str, answers: list[dict], protocol: Optional[str] = "2") -> Run:
        """Jawab persetujuan dari kanal mana pun dan lanjutkan tugas yang dijeda."""
        from chat_pipeline.resume_response import _prepare_ask_user_response
        from cli_engine import live_cards
        from response_segments import negotiate_protocol
        from schemas import AskUserQuestionResponseRequest

        body = AskUserQuestionResponseRequest(pending_id=pending_id, answers=answers)
        card = live_cards.claim(pending_id, principal.channel)  # kartu mesin CLI: run yang sama berlanjut, tanpa baris DB
        if card is not None:
            live_cards.answer(card, [a.model_dump() for a in body.answers], principal)
            return card.run
        pending = await asyncio.to_thread(run_context.run_in_channel, principal.channel, _prepare_ask_user_response, body)
        return await self.start_resume(principal, pending, [a.model_dump() for a in body.answers], negotiate_protocol(protocol))


layer = ChannelLayer()
