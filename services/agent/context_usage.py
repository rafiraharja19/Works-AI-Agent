"""Pemakaian konteks satu percakapan (14b.B3a): perkiraan token yang dikirim sebagai konteks, batas model, dan modelnya.

Perkiraan, bukan hitungan provider: ringkasan berjalan ditambah pesan jalur aktif yang belum terangkum, dengan ``estimate_tokens`` yang sama
dengan pemicu ringkasan. Batas konteks dari kapabilitas model terdaftar (``input_token_limit`` atau ``context_tokens``), lalu tabel
``model_registry``; model yang tidak dikenal = ``null`` (UI tidak menampilkan batang).
"""

from __future__ import annotations

from typing import Any, Optional

import model_registry
import provider_router
from conversation_summary import estimate_tokens
from store import db


def conversation_model(conversation: dict[str, Any], path: list[dict[str, Any]]) -> Optional[str]:
    """Model pilihan percakapan, atau model jawaban asisten terakhir di jalur aktif."""
    override = conversation.get("model_override")
    if isinstance(override, str) and override:
        return override
    ids = [str(row["id"]) for row in path if row.get("role") == "assistant"]  # jalur aktif tidak membawa kolom model: ambil dari tabel
    if not ids:
        return None
    marks = ",".join("?" * len(ids))
    models = {row["id"]: row["model"] for row in db.rows(f"SELECT id, model FROM messages WHERE id IN ({marks})", tuple(ids))}
    for message_id in reversed(ids):
        if models.get(message_id):
            return models[message_id]
    return None


def limit_for(model: Optional[str]) -> Optional[int]:
    if not model:
        return None
    capabilities = provider_router.model_capabilities(model)
    for key in ("input_token_limit", "context_tokens"):
        value = capabilities.get(key)
        if isinstance(value, int) and not isinstance(value, bool) and value > 0:
            return value
    spec = model_registry.MODELS.get(model)
    return spec.input_token_limit if spec else None


def usage(conversation: dict[str, Any], path: list[dict[str, Any]]) -> dict[str, Any]:
    summary = conversation.get("running_summary") or ""
    summarized_upto = conversation.get("summary_upto")
    used = estimate_tokens(summary) if summary else 0
    for row in path:
        if summarized_upto and summary and str(row.get("created_at") or "") <= str(summarized_upto):
            continue
        used += estimate_tokens(str(row.get("content") or ""))
    model = conversation_model(conversation, path)
    return {"used_tokens": used, "limit_tokens": limit_for(model), "model": model}
