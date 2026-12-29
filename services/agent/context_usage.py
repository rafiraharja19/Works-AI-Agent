"""Pemakaian konteks satu percakapan (14b.B3a): perkiraan token yang dikirim sebagai konteks, batas model, dan modelnya.

Perkiraan, bukan hitungan provider, dengan ``estimate_tokens`` yang sama dengan pemicu ringkasan. 31.1: ``used_tokens`` = jumlah rincian per sumber
(messages = ringkasan berjalan + pesan jalur aktif yang belum terangkum, system_prompt, mcp_tools, skills, memory, system_tools, attachments); sumber selain riwayat adalah baseline
tanpa pesan baru. Batas konteks (31.9i) per model percakapan: kapabilitas model terdaftar (``input_token_limit`` atau ``context_tokens``, termasuk
hasil katalog), lalu tabel ``model_registry``, lalu Ollama lokal (``/api/show``); model yang tidak dikenal = ``null`` (UI tidak menampilkan batang).
``limit_source`` menyebut asal angka.
"""

from __future__ import annotations

import contextvars
import functools
import json
import logging
import time
from urllib.parse import urlparse
from typing import Any, Optional

import bot_memory
import bot_policy
import capabilities
import local_models
import skills_store
import model_registry
import provider_router
import run_context
import tools_memory
from account_memory import AccountMemory, preferences_block_for
from chat_file_memory import OPEN_FILE_TOOL, format_stored_files_block, list_conversation_files
from conversation_summary import estimate_tokens
from prompt_builder import build_prompt, memory_sections
from router import classify_message
from schemas import ContextResult
from store import db
from tools_ask_user_question import ASK_USER_QUESTION_TOOL
from tools_calculator import CALCULATOR_TOOL
from tools_reminders import PERSONAL_REMINDERS_TOOL
from tools_web_search import WEB_SEARCH_TOOL
from web_search import web_search_configured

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


_OLLAMA_PORT = 11434
_PROVIDER_TTL = 60.0  # /api/show per model: GET /context disegarkan tiap 5 dtk selama giliran, jangan membuka soket tiap kali
_provider_cache: dict[str, tuple[float, Optional[tuple[int, str]]]] = {}


def _ollama_name(model: str) -> Optional[str]:
    """Nama model di Ollama lokal bila ``model`` terdaftar pada provider yang menunjuk ke Ollama di loopback (port bawaan), selain itu ``None``."""
    row = db.row("SELECT m.remote_name AS remote_name, p.base_url AS base_url FROM provider_models m JOIN providers p ON p.id = m.provider_id WHERE m.model_id = ?", (model,))
    if row is None or not row["base_url"]:
        return None
    parsed = urlparse(str(row["base_url"]))
    try:
        port = parsed.port
    except ValueError:
        return None
    return (row["remote_name"] or model) if parsed.hostname in ("localhost", "127.0.0.1") and port == _OLLAMA_PORT else None


def _provider_limit(model: str) -> Optional[tuple[int, str]]:
    now = time.monotonic()
    hit = _provider_cache.get(model)
    if hit is not None and now - hit[0] < _PROVIDER_TTL:
        return hit[1]
    name = _ollama_name(model)
    found = local_models.context_window(name) if name else None
    _provider_cache[model] = (now, found)
    return found


def limit_for(model: Optional[str]) -> tuple[Optional[int], str]:
    """``(batas, sumber)``; sumber: ``capability`` (kapabilitas model terdaftar), ``registry`` (tabel ``model_registry``), ``provider`` (Ollama lokal:
    ``num_ctx`` efektif), ``estimate`` (maksimum arsitektur Ollama, bukan batas efektif), ``unknown`` (batas ``None``; tidak pernah dikarang)."""
    if not model:
        return None, "unknown"
    capabilities = provider_router.model_capabilities(model)
    for key in ("input_token_limit", "context_tokens"):
        value = capabilities.get(key)
        if isinstance(value, int) and not isinstance(value, bool) and value > 0:
            return value, "capability"
    spec = model_registry.MODELS.get(model)
    if spec:
        return spec.input_token_limit, "registry"
    found = _provider_limit(model)
    return found if found else (None, "unknown")


def _tool_stats(tools: list[Any]) -> tuple[int, int]:
    """(token, jumlah) definisi tool: nama, deskripsi, skema parameter, yang dikirim ke provider, bukan hasil panggilannya."""
    tokens = count = 0
    for tool in tools:
        for decl in tool.function_declarations or []:
            tokens += estimate_tokens(json.dumps({"name": decl.name, "description": decl.description, "parameters": decl.json_schema}, ensure_ascii=False))
            count += 1
    return tokens, count


def _sent_memory(conversation_id: str) -> list[str]:
    """Memori yang ikut dikirim pada giliran kosong, di lingkup percakapan: profil, catatan Team, MEMORY Bot (31e.9c)."""
    conversation = db.row("SELECT * FROM conversations WHERE id = ?", (conversation_id,)) if conversation_id else None
    try:
        channel = run_context.current().channel
        policy = bot_policy.resolve_for_conversation(conversation, channel)
        team_id, bot_id = (policy.team_id, policy.bot_id) if policy else (None, None)
        can_search = tools_memory.memory_tools_enabled() and (policy is None or policy.allows_tool("memory_search"))
        profile = contextvars.copy_context().run(  # salinan konteks: lingkup Bot tidak bocor ke pemanggil
            run_context.run_in_scope, channel, functools.partial(capabilities.memory_text, "", "", team_id=team_id, bot_id=bot_id), team_id=team_id, bot_id=bot_id
        )
        context = bot_memory.load_prompt_context(team_id=team_id, bot_id=bot_id)
        return memory_sections(profile, context, "", can_search)
    except Exception as exc:  # noqa: BLE001 - Bot yang sudah diarsipkan tidak boleh mengosongkan seluruh rincian
        logger.warning("memori konteks tidak dihitung: %s", type(exc).__name__)
        return []


def _baseline_sources(conversation_id: str) -> dict[str, tuple[int, Optional[int]]]:
    """Sumber di luar riwayat sebagai ``{sumber: (token, jumlah item)}``, diukur tanpa pesan baru (``GET /context`` tidak punya pesan): sama dengan
    rakitan ``stream_response`` untuk giliran kosong. Ingatan yang relevan per pesan baru ada saat ada pesan, jadi memori di sini = preferensi akun,
    profil singkat, catatan Team, dan MEMORY Bot. Jumlah ``None`` = tidak tersedia."""
    caps = capabilities.gather("", True, "")
    files = list_conversation_files(conversation_id) if conversation_id else []
    files_text = format_stored_files_block(files)
    preferences = preferences_block_for()
    own = [PERSONAL_REMINDERS_TOOL, WEB_SEARCH_TOOL, CALCULATOR_TOOL, ASK_USER_QUESTION_TOOL, *(t for t in caps.tools() if t is not caps.mcp_tool)]
    if files_text:
        own.append(OPEN_FILE_TOOL)
    prompt = build_prompt(message="", route=classify_message(""), context=ContextResult(recent_history=[]), stored_files_text="",
                          account_preferences_text="", web_search_available=web_search_configured(),
                          persona_text=caps.persona_block, about_text=caps.about_block, project_text=caps.project_block,
                          tool_names=[d.name for tool in own for d in tool.function_declarations or []])
    system_text = "\n\n".join(filter(None, (prompt.system_instruction, caps.environment_block)))
    mcp = _tool_stats([caps.mcp_tool] if caps.mcp_tool is not None else [])
    skills = len(skills_store.model_visible_skills()) if caps.skills_block else 0
    memory = "\n\n".join(filter(None, (preferences, *_sent_memory(conversation_id))))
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
    ``autocompact_buffer_tokens`` (cadangan tampilan 20% batas) dan ``free_tokens`` BUKAN bagian
    ``used_tokens``. ``used + buffer + free == limit`` hanya bila ``used <= limit - buffer``; bila ``limit - buffer < used`` (termasuk ``used > limit``)
    ``free`` dijepit ke 0 dan jumlahnya ``used + buffer > limit``. ``tokens_until_autocompact`` (nama lama, tetap demi kontrak) = sisa sebelum cadangan, sama dengan
    ``free_tokens``; BUKAN penanda auto-compact (belum ada). ``limit_source``: lihat ``limit_for``."""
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
    limit, limit_source = limit_for(model)
    buffer = int(limit * AUTOCOMPACT_BUFFER_RATIO) if limit else None
    return {
        "used_tokens": used, "limit_tokens": limit, "limit_source": limit_source, "model": model, "breakdown": breakdown,
        "breakdown_basis": "baseline" if sources else "messages_only",
        "autocompact_buffer_tokens": buffer,
        "free_tokens": None if limit is None else max(0, limit - used - buffer),
        "tokens_until_autocompact": None if limit is None else max(0, limit - buffer - used),
    }
