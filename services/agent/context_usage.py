"""Pemakaian konteks satu percakapan (14b.B3a): perkiraan token yang dikirim sebagai konteks, batas model, dan modelnya.

Perkiraan, bukan hitungan provider, dengan ``estimate_tokens`` yang sama dengan pemicu ringkasan. 31.1: ``used_tokens`` = jumlah rincian per sumber
(messages = ringkasan berjalan + pesan jalur aktif yang belum terangkum, system_prompt, mcp_tools, skills, memory, system_tools, attachments); sumber selain riwayat adalah baseline
tanpa pesan baru. Batas konteks dari kapabilitas model terdaftar (``input_token_limit`` atau ``context_tokens``), lalu tabel
``model_registry``; model yang tidak dikenal = ``null`` (UI tidak menampilkan batang).
"""

from __future__ import annotations

import json
import logging
from typing import Any, Optional

import capabilities
import skills_store
import model_registry
import provider_router
from account_memory import AccountMemory, preferences_block_for
from chat_file_memory import OPEN_FILE_TOOL, format_stored_files_block, list_conversation_files
from conversation_summary import estimate_tokens
from prompt_builder import build_prompt
from router import classify_message
from schemas import ContextResult
from store import db
from tools_ask_user_question import ASK_USER_QUESTION_TOOL
from tools_calculator import CALCULATOR_TOOL
from tools_reminders import PERSONAL_REMINDERS_TOOL
from tools_web_search import WEB_SEARCH_TOOL
from web_search import tavily_configured

logger = logging.getLogger(__name__)

# Angka tampilan kartu Context: belum ada mekanisme auto-compact, jadi buffer ini tidak mengubah perilaku ringkasan/kompaksi.
AUTOCOMPACT_BUFFER_RATIO = 0.20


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


def _tool_stats(tools: list[Any]) -> tuple[int, int]:
    """(token, jumlah) definisi tool: nama, deskripsi, skema parameter, yang dikirim ke provider, bukan hasil panggilannya."""
    tokens = count = 0
    for tool in tools:
        for decl in tool.function_declarations or []:
            tokens += estimate_tokens(json.dumps({"name": decl.name, "description": decl.description, "parameters": decl.json_schema}, ensure_ascii=False))
            count += 1
    return tokens, count


def _baseline_sources(conversation_id: str) -> dict[str, tuple[int, Optional[int]]]:
    """Sumber di luar riwayat sebagai ``{sumber: (token, jumlah item)}``, diukur tanpa pesan baru (``GET /context`` tidak punya pesan): sama dengan
    rakitan ``stream_response`` untuk giliran kosong. Memori relevan per pesan (``caps.memory_block``) baru ada saat ada pesan, jadi memori di sini =
    blok preferensi akun. Jumlah ``None`` = tidak tersedia."""
    caps = capabilities.gather("", True, "")
    files = list_conversation_files(conversation_id) if conversation_id else []
    files_text = format_stored_files_block(files)
    preferences = preferences_block_for()
    prompt = build_prompt(message="", route=classify_message(""), context=ContextResult(recent_history=[]), stored_files_text="",
                          account_preferences_text="", web_search_available=tavily_configured())
    system_text = "\n\n".join(filter(None, (prompt.system_instruction, caps.personal_block, caps.project_block, caps.environment_block)))
    own = [PERSONAL_REMINDERS_TOOL, WEB_SEARCH_TOOL, CALCULATOR_TOOL, ASK_USER_QUESTION_TOOL, *(t for t in caps.tools() if t is not caps.mcp_tool)]
    if files_text:
        own.append(OPEN_FILE_TOOL)
    mcp = _tool_stats([caps.mcp_tool] if caps.mcp_tool is not None else [])
    skills = len(skills_store.model_visible_skills()) if caps.skills_block else 0
    memory = "\n\n".join(filter(None, (preferences, caps.memory_block)))
    return {
        "system_prompt": (estimate_tokens(system_text), None),
        "mcp_tools": mcp,
        "skills": (estimate_tokens(caps.skills_block) if caps.skills_block else 0, skills),
        "memory": (estimate_tokens(memory) if memory else 0, len(AccountMemory().active_values()) if preferences else 0),
        "system_tools": _tool_stats(own),
        "attachments": (estimate_tokens(files_text) if files_text else 0, len(files)),
    }


def usage(conversation: dict[str, Any], path: list[dict[str, Any]]) -> dict[str, Any]:
    """``used_tokens`` = jumlah ``breakdown`` (invarian). ``breakdown`` hanya angka token, jumlah item, dan label sumber: tanpa isi pesan, nama berkas, atau teks memori.
    ``autocompact_buffer`` dan ``free_tokens`` BUKAN bagian ``used_tokens``; ``used + buffer + free == limit`` selama ``used <= limit``."""
    summary = conversation.get("running_summary") or ""
    summarized_upto = conversation.get("summary_upto")
    history = estimate_tokens(summary) if summary else 0
    messages = 0
    for row in path:
        if summarized_upto and summary and str(row.get("created_at") or "") <= str(summarized_upto):
            continue
        history += estimate_tokens(str(row.get("content") or ""))
        messages += 1
    try:
        sources = _baseline_sources(str(conversation.get("id") or ""))
    except Exception as exc:  # perkiraan tidak boleh menggagalkan kartu; sumber hilang dilaporkan lewat breakdown_basis
        logger.warning(f"rincian konteks dilewati: {type(exc).__name__}")
        sources = {}
    zero: tuple[int, Optional[int]] = (0, 0)
    order = ("system_prompt", "mcp_tools", "skills", "memory", "system_tools", "attachments")
    breakdown = [{"source": "messages", "tokens": history, "count": messages}]
    breakdown += [{"source": name, "tokens": sources.get(name, zero)[0], "count": sources.get(name, zero)[1]} for name in order]
    used = sum(row["tokens"] for row in breakdown)
    model = conversation_model(conversation, path)
    limit = limit_for(model)
    buffer = int(limit * AUTOCOMPACT_BUFFER_RATIO) if limit else None
    return {
        "used_tokens": used, "limit_tokens": limit, "model": model, "breakdown": breakdown,
        "breakdown_basis": "baseline" if sources else "messages_only",
        "autocompact_buffer_tokens": buffer,
        "free_tokens": None if limit is None else max(0, limit - used - buffer),
        "tokens_until_autocompact": None if limit is None else max(0, limit - buffer - used),
    }
