"""Kotak masuk steer (14c-6, AS-42): catatan pengguna untuk giliran yang sedang berjalan.

Loop agen (thread) mengosongkan kotak ini sebelum panggilan model berikutnya; rute ``routers/chat_steer.py`` mengisinya.
Hanya di memori: catatan yang belum disisipkan tidak perlu bertahan melewati restart. Kunci = id percakapan.
Fase 23 menambah pengirim lain (Codex ``turn/steer``, Claude Code antre ke giliran berikut) lewat fungsi yang sama.
"""

from __future__ import annotations

import threading
import uuid
from typing import Optional

MAX_TEXT = 4000
MAX_PENDING = 5

_lock = threading.Lock()
_pending: dict[str, list[dict]] = {}


def add(conversation_id: str, text: str) -> Optional[dict]:
    """Tambah catatan. None bila kosong atau antrean penuh."""
    text = (text or "").strip()[:MAX_TEXT]
    if not text:
        return None
    with _lock:
        queue = _pending.setdefault(conversation_id, [])
        if len(queue) >= MAX_PENDING:
            return None
        item = {"id": uuid.uuid4().hex[:12], "text": text}
        queue.append(item)
        return dict(item)


def remove(conversation_id: str, steer_id: str) -> bool:
    with _lock:
        queue = _pending.get(conversation_id, [])
        for index, item in enumerate(queue):
            if item["id"] == steer_id:
                del queue[index]
                if not queue:
                    _pending.pop(conversation_id, None)
                return True
    return False


def drain(conversation_id: Optional[str]) -> list[dict]:
    """Ambil dan kosongkan semua catatan (urutan masuk)."""
    if not conversation_id:
        return []
    with _lock:
        return _pending.pop(conversation_id, [])


clear = drain  # Stop/galat: buang yang belum disisipkan; nilai kembali = catatan yang dibuang
