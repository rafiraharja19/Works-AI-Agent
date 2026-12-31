"""Endpoint chat SSE: `POST /api/chat/stream` (Phase 266)."""

import asyncio
import full_speed
import run_context
import untrusted
from chat_pipeline.stream_response import (
    _cleanup_chat_preparation,
    _prepare_chat_stream,
)
from fastapi import APIRouter
from fastapi import File, Form, Header, Request, UploadFile
from fastapi.responses import StreamingResponse
from api_errors import api_error
from channels import layer, principal_for
from typing import Optional

router = APIRouter()


@router.post("/api/chat/stream")
async def chat_stream(
    request: Request,
    message: str = Form(default=""),
    conversation_id: str = Form(default=None),
    incognito: str = Form(default="false"),
    history: str = Form(default="[]"),
    files: list[UploadFile] = File(default=[]),
    file_url: str = Form(default=None),
    file_references: str = Form(default=None),
    user_name: str = Form(default="Pengguna"),
    repair_hint: str = Form(default=None),
    regenerate_of: str = Form(default=None),
    edit_of: str = Form(default=None),
    side_chat_of: str = Form(default=None),
    side_chat_id: str = Form(default=None),
    side_anchor: str = Form(default=None),
    side_history: str = Form(default=None),
    model: str = Form(default=None),
    web_origin: str = Form(default=None),
    work_folder: str = Form(default=None),
    skills: Optional[list[str]] = Form(default=None),  # 38.1b: skill pilihan pemilik untuk pesan ini
    plugins: Optional[list[str]] = Form(default=None),  # 38.2o: plugin pilihan pemilik untuk pesan ini
    x_response_protocol: Optional[str] = Header(default=None),
) -> StreamingResponse:
    """
    Endpoint chat SSE khusus kontrak FE-2.

    `incognito=true`: sesi ini TIDAK disimpan ke database sama sekali --
    `conversation_id` dari klien diabaikan, dan `history` (JSON array
    [{role, text}], format sama seperti kontrak lama pra-BE-2) dipakai
    sebagai riwayat karena tidak ada baris tersimpan untuk dibaca ulang
    (Full-strict butuh persistensi; mode ini sengaja tidak punya itu).

    `side_chat_of=<conversation_id>` (Phase 303, /btw): giliran sampingan TANPA penulisan apa pun. Konteks =
    percakapan itu sampai `side_anchor` (id jawaban asisten) + `side_history` (JSON [{role,text}] milik side chat).

    `work_folder` (38.2n): folder kerja percakapan BARU, hanya dari desktop; diperiksa di server sebelum percakapan dibuat.
    """

    principal = principal_for(request)
    clean_side_chat_of = side_chat_of if isinstance(side_chat_of, str) and side_chat_of.strip() else None
    clean_side_chat_id = side_chat_id if isinstance(side_chat_id, str) and side_chat_id.strip() else None
    if (clean_side_chat_of or clean_side_chat_id) and principal.channel == "web-remote":
        raise api_error(403, "not_available_remotely", "Side chat is not available remotely.")
    if clean_side_chat_id and layer.runs.active_for_side_chat(clean_side_chat_id):
        raise api_error(409, "side_chat_busy", "This side chat is already running a response. Wait for it to finish, or stop it, before sending another message.")

    # Giliran kedua di percakapan tersimpan yang gilirannya masih hidup (mis. dilepas ke latar) ditolak sebelum pesan ditulis. Kanal lain (Telegram/WhatsApp/email) menjaga dirinya sendiri dan tidak lewat sini.
    is_incognito_req = incognito.strip().lower() in ("true", "1", "yes")
    if conversation_id and not clean_side_chat_of and not clean_side_chat_id and not is_incognito_req and layer.runs.active_for(conversation_id):
        raise api_error(409, "conversation_busy", "The previous answer in this conversation is still running. Wait for it to finish, or stop it, before sending another message.")

    # Menunggu notifikasi hasil menjaga task persiapan tetap hidup saat request dibatalkan.
    full_speed.acquire()  # 31e.1b: persiapan sebelum Run dimulai juga bagian giliran
    preparation: asyncio.Task[dict] = asyncio.create_task(asyncio.to_thread(
        run_context.run_in_channel,
        principal.channel,
        _prepare_chat_stream,
        message=message,
        conversation_id=conversation_id,
        incognito=incognito,
        history=history,
        files=files,
        file_url=file_url,
        file_references=file_references,
        user_name=user_name,
        repair_hint=repair_hint,
        x_response_protocol=x_response_protocol,
        regenerate_of=regenerate_of,
        edit_of=edit_of,
        side_chat_of=clean_side_chat_of,
        side_chat_id=clean_side_chat_id,
        side_anchor=side_anchor,
        side_history=side_history,
        model=model,
        work_folder=work_folder if isinstance(work_folder, str) else None,
        skills=skills if isinstance(skills, list) else None,
        plugins=plugins if isinstance(plugins, list) else None,
    ))
    preparation_ready: asyncio.Event = asyncio.Event()
    preparation.add_done_callback(lambda task: preparation_ready.set())
    try:
        await preparation_ready.wait()
        prepared = preparation.result()
        prepared_conv_id = (prepared.get("conversation") or {}).get("id")
        if prepared_conv_id and not prepared.get("incognito") and not prepared.get("side_chat_mode"):
            from store import auto_continue as auto_continue_store

            await asyncio.to_thread(
                auto_continue_store.supersede_for_conversation,
                prepared_conv_id,
                error_code="user_message",
            )
        # Tugas berjalan di Run Manager (lepas dari koneksi ini); respons hanya berlangganan log event-nya.
        # Generator mengambil alih berkas sementara. Incognito/side chat tidak pernah disimpan.
        run = await layer.start_chat(principal, prepared, tainted_by=untrusted.web_attachment_taint(web_origin, message, getattr(prepared.get("file_context"), "web_tagged", False)))
        return StreamingResponse(
            layer.subscribe(run.id),
            media_type="text/event-stream",
            headers={
                "Cache-Control": "no-cache",
                "X-Accel-Buffering": "no",
                "Connection": "keep-alive",
                "X-Task-Id": run.id,
            },
        )
    except BaseException:
        if preparation.done():
            _cleanup_chat_preparation(preparation)
        else:
            preparation.add_done_callback(_cleanup_chat_preparation)
        raise
    finally:
        full_speed.release()
