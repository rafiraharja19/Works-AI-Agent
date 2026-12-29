"""Kompaksi konteks (Fase 15.3-c).

* ``prune_tool_results``: memangkas keluaran tool dan gambar LAMA di dalam satu loop agent bila total melewati anggaran, sambil menjaga
  pasangan panggilan/hasil (nama, id, jumlah). Deterministik dan idempoten, supaya awalan yang sudah dipangkas tidak berubah lagi dan
  cache prompt (15.3-b) tidak terus-menerus tidak berlaku.
* ``compact_conversation``: perintah ``/compact <fokus>``. Meringkas semua pesan kecuali ``KEEP_LAST`` terakhir (memakai ``refresh_summary``
  sehingga aturan retensi keputusan/unknown tetap berlaku), menyimpan fakta penting ke memori lebih dulu (``flush_fn``), lalu menggeser batas
  ``conversations.compact_upto`` supaya pesan yang sudah terangkum tidak lagi dikirim sebagai riwayat. Batas HANYA digeser bila ringkasan lolos
  validasi. Ringkasan berada di awalan stabil prompt, jadi cache prompt direset satu kali setelah kompaksi.
"""

from __future__ import annotations

import json
import logging
from typing import Any, Callable, Optional

import learning_turn
from providers.messages import text_part
from secret_redaction import redact_secrets

logger = logging.getLogger(__name__)

KEEP_LAST = 4
MAX_FOCUS_CHARS = 200
PRUNE_BUDGET_CHARS = 30_000
KEEP_ROUNDS = 2
STUB_THRESHOLD_CHARS = 500
IMAGE_PLACEHOLDER = "[image removed to save context]"


def _size(value: Any) -> int:
    return len(json.dumps(value, ensure_ascii=False, default=str))


def prune_tool_results(messages: list[dict], *, budget_chars: int = PRUNE_BUDGET_CHARS, keep_rounds: int = KEEP_ROUNDS) -> int:
    """Pangkas hasil tool dan gambar di ronde lama (di tempat). Mengembalikan jumlah bagian yang dipangkas."""
    rounds = [
        index
        for index, msg in enumerate(messages)
        if any(isinstance(part, dict) and part.get("type") == "tool_result" for part in msg.get("parts") or [])
    ]
    if len(rounds) <= keep_rounds:
        return 0

    def weight(part: Any) -> int:
        if not isinstance(part, dict):
            return 0
        if part.get("type") == "tool_result":
            return _size(part.get("response"))
        if part.get("type") == "inline":
            return len(str(part.get("data") or ""))
        return 0

    total = sum(weight(part) for index in rounds for part in messages[index].get("parts") or [])
    if total <= budget_chars:
        return 0
    changed = 0
    for index in rounds[: len(rounds) - keep_rounds]:
        if total <= budget_chars:
            break
        parts = messages[index].get("parts") or []
        for position, part in enumerate(parts):
            if not isinstance(part, dict):
                continue
            response = part.get("response")
            if part.get("type") == "tool_result" and response is not None and not (isinstance(response, dict) and response.get("pruned")):  # string/list ikut dipangkas, bukan hanya dict (21.7-4b, E-23)
                size = _size(part["response"])
                if size <= STUB_THRESHOLD_CHARS:
                    continue
                part["response"] = {"pruned": True, "original_chars": size, "note": "Old tool output was removed to save context. Call the tool again if you still need it."}
                total -= size - _size(part["response"])
                changed += 1
            elif part.get("type") == "inline":
                total -= len(str(part.get("data") or ""))
                parts[position] = text_part(IMAGE_PLACEHOLDER)
                changed += 1
    return changed


def effective_boundary(compact_upto: Optional[str], summary_upto: Optional[str]) -> Optional[str]:
    """Batas yang aman untuk menyembunyikan riwayat: min(compact_upto, summary_upto), dan tidak ada batas bila salah satunya kosong.

    Pembaruan ringkasan latar yang selesai sesudah ``/compact`` bisa menulis ``summary_upto`` yang lebih lama; pesan di antara kedua batas
    tidak tercakup ringkasan yang dipakai, jadi harus tetap terlihat."""
    if not compact_upto or not summary_upto:
        return None
    return min(str(compact_upto), str(summary_upto))


def visible_history(history: list[dict], compact_upto: Optional[str], summary_upto: Optional[str] = None) -> list[dict]:
    """Riwayat yang masih dikirim ke model: pesan sesudah batas efektif (yang lebih lama sudah tercakup ringkasan)."""
    boundary = effective_boundary(compact_upto, summary_upto)
    if not boundary:
        return history
    return [turn for turn in history if str(turn.get("created_at") or "") > boundary]


def clean_focus(focus: Optional[str]) -> Optional[str]:
    text = redact_secrets((focus or "").strip())[:MAX_FOCUS_CHARS].strip()
    return text or None


def compact_conversation(
    conversation: dict,
    focus: Optional[str],
    *,
    fetch_fn: Callable[[str, int], list],
    save_fn: Callable[..., None],
    set_compact_fn: Callable[[str, str], None],
    generate_fn: Callable[[str], Optional[str]],
    flush_fn: Optional[Callable[[list], int]] = None,
    redact: Optional[Callable[[str], str]] = redact_secrets,
) -> dict[str, Any]:
    """Jalankan kompaksi; tidak melempar karena model gagal. Hasil: ``{compacted, reason?, messages_summarized, memories_saved, summary_chars}``."""
    import conversation_summary as summary_module

    if not summary_module.enabled():
        return {"compacted": False, "reason": "summary_disabled"}
    learning_turn.flush_soon(conversation_id=conversation["id"])  # 31e.9b: tinjau sesi sebelum dipadatkan (latar, bahannya di antrean)
    try:
        outcome = summary_module.refresh_summary(
            conversation["id"],
            conversation.get("running_summary"),
            conversation.get("summary_upto"),
            conversation.get("summary_leaf_id"),
            fetch_fn=fetch_fn,
            save_fn=save_fn,
            generate_fn=generate_fn,
            redact=redact,
            flush_fn=flush_fn,
            focus=clean_focus(focus),
            keep_last=KEEP_LAST,
            raise_if_busy=True,
        )
    except summary_module.SummaryBusy:  # ringkasan latar sedang berjalan: bukan "tidak ada yang dipadatkan" (21.9-2, R-04)
        return {"compacted": False, "reason": "busy"}
    if outcome is None:
        return {"compacted": False, "reason": "nothing_to_compact"}
    if not outcome.updated or not outcome.upto:
        return {"compacted": False, "reason": "summary_rejected", "memories_saved": outcome.flushed}
    set_compact_fn(conversation["id"], outcome.upto)
    return {"compacted": True, "messages_summarized": outcome.count, "memories_saved": outcome.flushed, "summary_chars": len(outcome.summary or "")}
