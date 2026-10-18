"""Endpoint chat SSE: `POST /api/chat/stream` (Phase 266)."""

import asyncio
from auth import get_current_user
from chat_pipeline.stream_response import (
    _cleanup_chat_preparation,
    _prepare_chat_stream,
    _stream_chat_response,
)
from fastapi import APIRouter
from fastapi import Depends, File, Form, Header, UploadFile
from fastapi.responses import StreamingResponse
from typing import Optional

router = APIRouter()


@router.post("/api/chat/stream")
async def chat_stream(
    message: str = Form(default=""),
    conversation_id: str = Form(default=None),
    incognito: str = Form(default="false"),
    history: str = Form(default="[]"),
    files: list[UploadFile] = File(default=[]),
    file_url: str = Form(default=None),
    file_references: str = Form(default=None),
    user_name: str = Form(default="Mahasiswa"),
    repair_hint: str = Form(default=None),
    regenerate_of: str = Form(default=None),
    edit_of: str = Form(default=None),
    side_chat_of: str = Form(default=None),
    side_anchor: str = Form(default=None),
    side_history: str = Form(default=None),
    x_response_protocol: Optional[str] = Header(default=None),
    current_user: dict = Depends(get_current_user),
) -> StreamingResponse:
    """
    Endpoint chat SSE khusus kontrak FE-2.

    `incognito=true`: sesi ini TIDAK disimpan ke Supabase sama sekali --
    `conversation_id` dari klien diabaikan, dan `history` (JSON array
    [{role, text}], format sama seperti kontrak lama pra-BE-2) dipakai
    sebagai riwayat karena tidak ada baris tersimpan untuk dibaca ulang
    (Full-strict butuh persistensi; mode ini sengaja tidak punya itu).

    `side_chat_of=<conversation_id>` (Phase 303, /btw): giliran sampingan TANPA penulisan apa pun. Konteks =
    percakapan itu sampai `side_anchor` (id jawaban asisten) + `side_history` (JSON [{role,text}] milik side chat).
    """

    # Menunggu notifikasi hasil menjaga task persiapan tetap hidup saat request dibatalkan.
    preparation: asyncio.Task[dict] = asyncio.create_task(asyncio.to_thread(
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
        current_user=current_user,
        regenerate_of=regenerate_of,
        edit_of=edit_of,
        side_chat_of=side_chat_of,
        side_anchor=side_anchor,
        side_history=side_history,
    ))
    preparation_ready: asyncio.Event = asyncio.Event()
    preparation.add_done_callback(lambda task: preparation_ready.set())
    try:
        await preparation_ready.wait()
        prepared = preparation.result()
        # Respons dan frame SSE dibuat di event loop; generator mengambil alih berkas.
        return StreamingResponse(
            _stream_chat_response(**prepared),
            media_type="text/event-stream",
            headers={
                "Cache-Control": "no-cache",
                "X-Accel-Buffering": "no",
                "Connection": "keep-alive",
            },
        )
    except BaseException:
        if preparation.done():
            _cleanup_chat_preparation(preparation)
        else:
            preparation.add_done_callback(_cleanup_chat_preparation)
        raise
