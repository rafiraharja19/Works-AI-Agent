"""Tool `send_to_main` (Fase 34.2, KS-3): agent side hanya MENGUSULKAN; tidak ada baris masuk ke main tanpa Send dari pemilik.

Hanya ditawarkan di tab side chat (bukan main chat). Dispatch menolak bila Run bukan side chat, sehingga memanggil nama tool ini dari main atau
subagen di luar side chat tidak berefek.
"""

from __future__ import annotations

from typing import Any

import run_context
import side_proposals
from fastapi import HTTPException
from providers.tools import FunctionDeclaration, Tool
from secret_redaction import redact_secrets
from side_chat import MAX_TITLE_CHARS, MAX_TURN_CHARS

TOOL_NAME = "send_to_main"
SIDE_TOOL_NAMES = frozenset({TOOL_NAME})

SEND_TO_MAIN = FunctionDeclaration(
    name=TOOL_NAME,
    description=(
        "Usulkan ringkasan hasil kerja tab side chat ini untuk dikirim ke percakapan utama (main chat). Hanya mengusulkan: pemilik melihat pratinjau "
        "yang dapat disunting dan harus menekan Send; tanpa itu main chat tidak berubah. Panggil hanya bila pemilik meminta atau hasilnya jelas perlu di main."
    ),
    parameters={
        "type": "OBJECT",
        "properties": {
            "title": {"type": "STRING", "description": f"Judul kartu, maksimal {MAX_TITLE_CHARS} karakter."},
            "content": {"type": "STRING", "description": f"Isi ringkas untuk agent main, maksimal {MAX_TURN_CHARS} karakter. Daftar berkas diisi server."},
        },
        "required": ["title", "content"],
    },
)
SEND_TO_MAIN_TOOL = Tool(function_declarations=[SEND_TO_MAIN])


def dispatch(name: str, args: dict) -> tuple[dict[str, Any], None]:
    context = run_context.current()
    if not (context.is_side_chat and context.side_chat_id and context.conversation_id):
        return {"error": "not_available", "message": "send_to_main is only available inside a side chat tab."}, None
    args = args if isinstance(args, dict) else {}
    try:
        proposal = side_proposals.create_proposal(
            context.conversation_id, context.side_chat_id, args.get("title"), redact_secrets(str(args.get("content") or "")),
            origin="tool", tainted_by=run_context.tainted_by(),
        )
    except HTTPException as exc:
        detail = exc.detail if isinstance(exc.detail, dict) else {}
        return {"error": detail.get("code", "invalid_proposal"), "message": detail.get("message", "Proposal rejected.")}, None
    return {
        "status": "proposed",
        "proposal_id": proposal["id"],
        "message": "Preview shown to the owner. Nothing reaches the main chat unless the owner presses Send.",
    }, None
