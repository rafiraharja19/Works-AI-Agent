"""
prompt_builder.py

Responsible for assembling the final prompt that will be sent
to the Gemini generation layer.

This module does NOT:
- classify intent
- select a model
- query the database
- call Gemini
- manage raw conversation history

Those responsibilities belong to:
- router.py
- context_manager.py
- gemini_client.py
"""

import os
import hashlib
import re
import json
from dataclasses import replace
from datetime import datetime

from providers.common import CACHE_BOUNDARY
from typing import Any, Dict, Iterable, List, Mapping, Optional

from schemas import (
    RouteResult,
    ContextResult,
    FileContext,
    PromptResult,
    ResponsePlan,
)
from secret_redaction import redact_secrets
import account_memory
import agent_memory
import bot_memory
import calc_model
import run_context
import schedule
import tool_registry
import tools_open
from prompt_modules import assemble as assemble_dynamic_instruction
from response_outline import build_outline, render_heading_hint
from response_planner import (
    _DERIVATION_STEPS_BRIEF_CHECK, _DERIVATION_STEPS_CHECK, _PHYSICAL_COMPLETION_CHECK,
    _risk_groups,
    RESPONSE_PLAN_INSTRUCTION_TEMPLATE,
    RICH_RESPONSE_PLAN_INSTRUCTION_TEMPLATE,
    build_response_plan,
    depth_policy_enabled,
    render_response_plan,
    response_planner_enabled,
)
from response_profile import resolve_answer_style
from agent_context import assembler, delivery, documents, selector
from agent_context.loader import render as render_rule, text as rule_text


# ============================================================
# BASE SYSTEM PROMPT
# ============================================================

LEGACY_BASE_SYSTEM_PROMPT = rule_text("classic/legacy-base")


BASE_SYSTEM_PROMPT = rule_text("classic/base")


DYNAMIC_SYSTEM_INSTRUCTION = rule_text("classic/dynamic")


_BEGINNER_FOLLOW_UP = (
    "  Then add the closely related information a beginner needs next: prerequisites, key terms,\n"
    "  common mistakes, the next step. Never add unrelated trivia."
)
# 31c.4: profil gaya di lapisan 6. Lengkap tidak punya blok: prompt-nya sama dengan sebelum 31c.4.
_STYLE_FOOTER = (
    " " + rule_text("classic/style-footer")
)
ANSWER_STYLE_BLOCKS = {key: rule_text(f"classic/style-{key}") + _STYLE_FOOTER for key in ("short", "balanced")}


PROMPT_TARGET_VERSION = "phase3-2.8.0"
RICH_PROMPT_TARGET_VERSION = "4.1.0"


def _replace_policy_section(text: str, start: str, end: str, replacement: str) -> str:
    """Replace one bounded legacy policy section without changing rollback bytes."""
    first = text.index(start)
    last = text.index(end, first)
    return text[:first] + replacement.rstrip() + "\n" + text[last:]


def _rich_static_policy() -> tuple[str, str]:
    base = _replace_policy_section(
        BASE_SYSTEM_PROMPT, "- Assume the user is a beginner", "- Start with the direct answer,",
        rule_text("classic/rich-reading-level"),
    )
    base = base.replace("Add one plain-text visual per structured concept", rule_text("classic/rich-visual-per-concept"))
    base = _replace_policy_section(
        base, "- Short answers are the exception:", "- Do not reveal chain-of-thought.",
        rule_text("classic/rich-length"),
    )
    base = _replace_policy_section(
        base, "- Ask at most one clarification question,", "\nCURRENTNESS, RISK, AND CALCULATION",
        rule_text("classic/rich-clarify"),
    )
    base = _replace_policy_section(
        base, "- Use tables, diagrams, charts, callouts, or interactive artifacts only", "\nLANGUAGE AND INTERNAL BOUNDARY",
        rule_text("classic/rich-capabilities"),
    )
    dynamic = _replace_policy_section(
        DYNAMIC_SYSTEM_INSTRUCTION, "- Choose the form: attributes in columns", "- Draw ```text blocks like this:",
        rule_text("classic/rich-visual-form"),
    )
    dynamic = dynamic.replace("casual, the question is a simple definition, the topic is a Works data lookup, the visual", rule_text("classic/rich-visual-exception"))
    dynamic = dynamic.replace("the chat is casual, it is a simple\n  definition,", rule_text("classic/rich-casual-chat"))
    dynamic = _replace_policy_section(
        dynamic, "Kamu BOLEH menyisipkan blok <artifact>", "1. CAROUSEL --",
        rule_text("classic/rich-artifact-intro"),
    )
    dynamic = dynamic.replace("2. TABLE -- data numerik/perbandingan >= 3 variabel x >= 3 kriteria.", rule_text("classic/rich-table"))
    dynamic = _replace_policy_section(
        dynamic, "Pakai tipe DIAGRAM bila ada pemicu yang jelas;", "Format body: panah ASCII",
        rule_text("classic/rich-diagram"),
    )
    dynamic = dynamic.replace('9. FEATURED-CARD -- kalau hasilnya SATU rekomendasi definitif (mis. "yang\nterbaik", "pilihkan satu") atau satu pilihan jelas, tanpa perlu perbandingan.',rule_text("classic/rich-featured-card"))
    dynamic = dynamic.replace("13. CHART -- kalau pengguna meminta atau data jelas butuh VISUALISASI grafik BERDIRI SENDIRI",rule_text("classic/rich-chart"))
    dynamic = _replace_policy_section(
        dynamic, "15. QUIZ -- kalau pengguna minta kuis/latihan soal pilihan ganda utk", "<artifact type=\"quiz\">",
        rule_text("classic/rich-quiz"),
    )
    dynamic = dynamic.replace("Default 5 soal kecuali pengguna minta jumlah lain", rule_text("classic/rich-quiz-count"))
    for option_id in ("a", "b", "c", "d"):
        reason = rule_text("classic/rich-rationale-right") if option_id == "b" else rule_text("classic/rich-rationale-wrong")
        dynamic = dynamic.replace(
            '{"id": "' + option_id + '", "text": "..."}',
            '{"id": "' + option_id + '", "text": "...", "rationale": "' + reason + '"}',
        )
    dynamic = dynamic.replace('"explanation" WAJIB diisi (jelaskan kenapa jawaban benar itu benar).', rule_text("classic/rich-rationale-required"))
    dynamic = _replace_policy_section(
        dynamic, "20. ASK_USER_QUESTION --", "KUALITAS PERTANYAAN",
        rule_text("classic/rich-ask-user"),
    )
    dynamic = _replace_policy_section(
        dynamic, "SETELAH user menjawab (jawaban masuk lewat function response)", "Kalau tidak ada tipe yang cocok",
        rule_text("classic/rich-after-answer"),
    )
    dynamic = dynamic.replace("CODE BLOCKS\n\n", "CODE BLOCKS\n\n" + rule_text("classic/rich-code-examples") + "\n\n", 1)
    return base, dynamic


RICH_BASE_SYSTEM_PROMPT, RICH_DYNAMIC_SYSTEM_INSTRUCTION = _rich_static_policy()


def compute_prompt_target_hash(*, depth_policy: Optional[str] = None) -> str:
    """Hash static policy; konteks/user/time tidak ikut sehingga reproducible."""

    rich = depth_policy == "rich" if depth_policy is not None else depth_policy_enabled()
    static_policy = "\n\n".join(
        (
            RICH_PROMPT_TARGET_VERSION if rich else PROMPT_TARGET_VERSION,
            RICH_BASE_SYSTEM_PROMPT if rich else BASE_SYSTEM_PROMPT,
            RICH_DYNAMIC_SYSTEM_INSTRUCTION if rich else DYNAMIC_SYSTEM_INSTRUCTION,
            RICH_RESPONSE_PLAN_INSTRUCTION_TEMPLATE if rich else RESPONSE_PLAN_INSTRUCTION_TEMPLATE,
            tool_registry.task_table(tool_registry.all_names()),  # 31c.3: templat tabel tool ikut versi aturan
        )
    )
    return hashlib.sha256(static_policy.encode("utf-8")).hexdigest()


# ============================================================
# REPAIR HINT (perbaikan diagram di tempat, Phase 184)
# ============================================================

REPAIR_FAILED_CODE_MAX_CHARS = 8_000
REPAIR_ERROR_MAX_CHARS = 500
_REPAIR_RAW_MAX_CHARS = 20_000
_REPAIR_CLOSING_TAG = "</failed_diagram>"


def parse_repair_hint(raw: Optional[str]) -> Optional[Dict[str, str]]:
    """Parse form `repair_hint` ({"kind":"diagram","failed_code":...,"error":...}). Tidak valid -> None (abaikan, jangan gagalkan request).

    `failed_code` di atas batas = abaikan seluruh hint (kode terpotong tidak bisa diperbaiki dengan benar);
    `error` hanya dipotong.
    """

    if not raw or len(raw) > _REPAIR_RAW_MAX_CHARS:
        return None
    try:
        data = json.loads(raw)
    except (TypeError, ValueError):
        return None
    if not isinstance(data, dict) or data.get("kind") != "diagram":
        return None
    code = data.get("failed_code")
    if not isinstance(code, str) or not code.strip() or len(code) > REPAIR_FAILED_CODE_MAX_CHARS:
        return None
    error = data.get("error")
    error = error.strip()[:REPAIR_ERROR_MAX_CHARS] if isinstance(error, str) else ""
    return {"failed_code": code.strip(), "error": error}


def build_repair_block(hint: Dict[str, str]) -> str:
    """Instruksi giliran ini untuk membuat ulang SATU diagram Mermaid yang valid. Isi hint diperlakukan sebagai DATA."""

    code = hint["failed_code"].replace(_REPAIR_CLOSING_TAG, "")
    error = hint.get("error") or ("(no error message)" if assembler.is_lean() else "(tidak ada pesan galat)")
    return render_rule("classic/diagram-repair", failed_code=code, error=error.replace("</render_error>", ""))


# ============================================================
# USER CONTEXT
# ============================================================

def _format_user_name(user_name: Optional[str]) -> str:
    """Nama pengguna untuk awalan prompt yang stabil antar-giliran (tanpa tanggal/jam, 15.3-a)."""

    if user_name and user_name.strip():
        return f"User name: {user_name.strip()}"
    return "User name: Not available"


def _format_datetime_line() -> str:
    """Tanggal/jam lokal agar model bisa menyelesaikan "besok"/"minggu depan". Berubah tiap menit, jadi SELALU diletakkan paling akhir di prompt."""

    try:
        zone = schedule.local_tz()
    except schedule.ScheduleError:
        zone = None  # WORKS_TIMEZONE salah ketik tidak boleh menggagalkan chat: pakai zona OS.
    now = datetime.now(zone) if zone else datetime.now().astimezone()
    offset = now.strftime("%z")
    name = getattr(zone, "key", None) or now.tzname()  # tanpa WORKS_TIMEZONE: nama zona dari OS
    label = f"UTC{offset[:3]}:{offset[3:5]}"
    label = f"{name} ({label})" if name else label
    return f"Current date/time, {label}: {now.strftime('%A, %d %B %Y %H:%M')}"


def _format_user_context(
    user_name: Optional[str],
) -> str:
    """Nama + tanggal/jam (gabungan, untuk pemanggil lama). build_prompt memisahkan keduanya demi cache prefiks."""

    return f"{_format_user_name(user_name)}\n{_format_datetime_line()}"


# ============================================================
# RESPONSE INSTRUCTIONS
# ============================================================

def _format_summary(
    summary: Optional[str],
) -> str:
    if not summary or not summary.strip():
        return "No summary available yet."

    return (
        rule_text("classic/summary-frame") + "\n"
        + redact_secrets(summary.strip())
    )


def _build_contents_payload(
    history: List[Dict[str, Any]],
    message: str,
) -> list:
    contents = []
    cards: list[str] = []  # kartu "From side chat" (D-12): digabung ke giliran user berikutnya, tidak memicu jawaban sendiri

    for item in history:
        role = str(item.get("role", "user")).strip().lower()
        raw_text = item.get("text")
        text = redact_secrets(str(raw_text).strip()) if raw_text is not None else ""  # None bukan kata "None" (21.7-5, D3-27)

        if not text:
            continue

        if item.get("side_card") is True:
            cards.append(text)
            continue
        is_model = role in {"assistant", "model", "ai"}
        if cards and is_model:
            contents.append({"role": "user", "text": "\n\n".join(cards)})
            cards = []
        elif cards:
            text, cards = "\n\n".join([*cards, text]), []

        contents.append({
            "role": "model" if is_model else "user",
            "text": text,
        })

    contents.append({
        "role": "user",
        "text": "\n\n".join([*cards, redact_secrets(message.strip())]),
    })

    return contents


# ============================================================
# FILE CONTEXT
# ============================================================

_CONTROL_CHARS_RE = re.compile(r"[\x00-\x1f\x7f]+")


def _file_data(value: object, limit: int = 300) -> str:
    """Phase 284 M3 (AUD-007): metadata file adalah DATA tak tepercaya -- diredaksi, satu baris, dibatasi panjangnya."""
    text = _CONTROL_CHARS_RE.sub(" ", redact_secrets(str(value or ""))).strip()
    return text[:limit]


def _format_file_context(
    file_context: Optional[FileContext],
) -> str:
    """
    Format file metadata/instructions.

    This does NOT contain the actual binary file.
    The actual uploaded file reference will be handled
    separately by gemini_client.py.
    """

    if file_context is None:
        return "No file was provided."

    if not file_context.available:
        return "No file was provided."

    lines: List[str] = []

    roster = list(getattr(file_context, "files", None) or [])
    if len(roster) > 1:
        lines.append(render_rule("classic/file-roster", count=len(roster)))
        for item in roster:
            mime = f" ({item['mime_type']})" if item.get("mime_type") else ""
            lines.append(f"  {item['index']}. {_file_data(item['name'])}{_file_data(mime)}")
    elif file_context.name:
        lines.append(
            f"File name: {_file_data(file_context.name)}"
        )

    if getattr(file_context, "selection_note", None):
        lines.append(f"File selection: {_file_data(file_context.selection_note)}")

    if file_context.mime_type and len(roster) <= 1:
        lines.append(
            f"File type: {_file_data(file_context.mime_type, 100)}"
        )

    lines.append(rule_text("classic/file-provided"))

    if file_context.instruction:
        lines.append(
            f"File instruction: "
            f"{redact_secrets(file_context.instruction)}"
        )
    else:
        lines.append(
            rule_text("classic/file-no-instruction")
        )

    if not lines:
        return "A file was provided."

    return "\n".join(lines)


# ============================================================
# ROUTING CONTEXT
# ============================================================

def _format_route_context(
    route: RouteResult,
) -> str:
    """
    Format internal routing information.

    This information is included in the prompt to help
    the generation model follow the intended behavior,
    but the model is explicitly instructed not to expose
    these details to the user.
    """

    return f"""
Current intent:
{route.intent}
""".strip()


# ============================================================
# CONVERSATION SUMMARY
# ============================================================

TEMPORAL_KEYWORDS = {
    "sekarang", "saat ini", "hari ini", "terkini", "terbaru", "kini",
    "minggu ini", "bulan ini", "tahun ini", "baru-baru ini",
    "now", "today", "currently", "latest", "recent", "recently",
    "this week", "this month", "this year", "up to date", "up-to-date",
}


_TEMPORAL_RE = re.compile(
    r"(?<![\w])(?:" + "|".join(re.escape(keyword) for keyword in sorted(TEMPORAL_KEYWORDS, key=len, reverse=True)) + r")(?![\w])",
    re.IGNORECASE,
)


def _has_temporal_signal(message: str) -> bool:
    """True bila pesan mengandung kata penanda waktu terkini (spec-inspired,
    lihat AI_ROUTING_AND_RESPONSE_SPEC.md §8) -- dipakai sebagai HINT
    tambahan ke system prompt, BUKAN gate keras/router baru."""
    # AB-03-10: batas kata, agar "now" tidak cocok di "know"/"snow" dan "kini" tidak di "kinirja".
    return _TEMPORAL_RE.search(message or "") is not None


def _build_response_instructions(
    route: RouteResult,
    context: ContextResult,
    file_context: Optional[FileContext],
    message: str,
    response_plan: Optional[ResponsePlan] = None,
    web_search_available: bool = True,
) -> str:
    """
    Build final response behavior based on available context.
    """

    instructions: List[str] = []

    # --------------------------------------------------------
    # Always prioritize current message
    # --------------------------------------------------------

    instructions.append(
        rule_text("classic/runtime-answer-latest")
    )

    # --------------------------------------------------------
    # Conversation context
    # --------------------------------------------------------

    if context.recent_history:

        instructions.append(
            rule_text("classic/runtime-history")
        )

    else:

        instructions.append(
            rule_text("classic/runtime-no-history")
        )

    # --------------------------------------------------------
    # Application data
    # --------------------------------------------------------

    instructions.append(
        rule_text("classic/runtime-app-data")
    )

    # --------------------------------------------------------
    # File
    # --------------------------------------------------------

    if (
        file_context
        and file_context.available
    ):

        instructions.append(
            rule_text("classic/runtime-file")
        )

    # --------------------------------------------------------
    # Temporal signal -- dorong web_search proaktif
    # --------------------------------------------------------

    if web_search_available:
        if (
            (response_plan and response_plan.requires_web_search)
            or _has_temporal_signal(message)
        ):
            instructions.append(
                rule_text("classic/runtime-current-search")
            )
    elif (
        (response_plan and response_plan.currentness == "current_required")
        or _has_temporal_signal(message)
    ):
        instructions.append(
            rule_text("classic/runtime-current-no-search")
        )

    if response_plan and response_plan.requires_calculation:
        instructions.append(
            rule_text("classic/runtime-calculate")
        )

    # --------------------------------------------------------
    # Multi-query research
    # --------------------------------------------------------

    web_search_guidance: List[str] = rule_text("classic/web-search").split("\n")

    if web_search_available:
        instructions.extend(web_search_guidance)

    # --------------------------------------------------------
    # Topic switching
    # --------------------------------------------------------

    instructions.append(
        rule_text("classic/runtime-topic-switch")
    )

    # --------------------------------------------------------
    # Internal information
    # --------------------------------------------------------

    instructions.append(
        rule_text("classic/runtime-internal")
    )

    runtime_guidance = "\n".join(
        f"- {instruction}"
        for instruction in instructions
    )
    if response_plan is None:
        return runtime_guidance
    return (
        f"{render_response_plan(response_plan)}\n\n"
        "RUNTIME GUIDANCE\n"
        f"{runtime_guidance}"
    )


# ============================================================
# MAIN PROMPT BUILDER
# ============================================================

def _rich_completion_instructions(plan: ResponsePlan, *, ask_user_available: bool) -> str:
    """Concrete content-shape checks; no additional model invocation."""
    checks = ["RICH CAPABILITY COMPLETION CHECKS"]
    if plan.length_profile == "brief" or plan.response_intent == "casual":
        checks.append(rule_text("classic/check-no-artifact"))
    hints = tuple(plan.artifact_hint)
    if plan.visual_aid == "required":
        checks.append(rule_text("classic/check-diagram-mermaid")
                      if "diagram" in hints else
                      rule_text("classic/check-diagram-ascii"))
    if plan.code_example and plan.code_example != "none":
        checks.append(render_rule("classic/check-code-example", language=plan.code_example))
    artifact_checks = dict(line.split(": ", 1) for line in rule_text("classic/checks-artifact").split("\n"))
    checks.extend("- " + artifact_checks[hint] for hint in hints if hint in artifact_checks)
    checks.append(rule_text("classic/check-max-two"))
    tool_rule = "check-ask-user-available" if ask_user_available else "check-ask-user-missing"
    checks.append(render_rule(f"classic/{tool_rule}", clarify_policy=plan.clarify_policy))
    if plan.clarify_policy == "never":
        checks.append(rule_text("classic/check-clarify-never"))
    elif plan.clarify_policy == "ask_first":
        checks.append(rule_text("classic/check-clarify-ask-first"))
    else:
        checks.append(rule_text("classic/check-clarify-answer-now"))
    return "\n".join(checks)


def _history_answers_ask_user(history: list) -> bool:
    """Only an immediately preceding structured tool response confirms an answer.

    Ordinary user text (including pasted JSON), old tool turns and silence never do.
    Explicit state arguments remain authoritative for the persisted resume pipeline.
    """
    if not history or not isinstance(history[-1], dict):
        return False
    item = history[-1]
    if item.get("role") in {"function", "tool"} and item.get("name") == "ask_user_question":
        return any(key in item for key in ("response", "content", "text"))
    parts = item.get("parts", [])
    if not isinstance(parts, list):
        return False
    for part in [item, *parts]:
        if not isinstance(part, dict):
            continue
        response = part.get("functionResponse", part.get("function_response"))
        if isinstance(response, dict) and response.get("name") == "ask_user_question" and "response" in response:
            return True
    return False


def _bot_ctx_field(bot_context: Any, key: str) -> Any:
    if isinstance(bot_context, dict):
        return bot_context.get(key)
    return getattr(bot_context, key, None)


def _format_bot_soul(bot_context: Any) -> str:
    """Blok ``<bot_soul>`` di ``stable_part`` (selalu di bawah Base System Prompt, tidak bisa menimpa aturan keamanan Works)."""
    if bot_context is None or not _bot_ctx_field(bot_context, "bot_id"):
        return ""
    raw_soul = _bot_ctx_field(bot_context, "bot_soul") or ""
    soul_text, flagged = bot_memory.sanitize_prompt_data(raw_soul)
    if not soul_text:
        return ""
    name = bot_memory.escape_attr(_bot_ctx_field(bot_context, "bot_name") or "Bot")
    team = bot_memory.escape_attr(_bot_ctx_field(bot_context, "team_name") or _bot_ctx_field(bot_context, "team_id") or "")
    role = bot_memory.escape_attr(_bot_ctx_field(bot_context, "bot_role") or "")
    warning = rule_text("classic/bot-soul-warning") + "\n" if flagged else ""
    frame = "lean/bot-soul" if assembler.is_lean() else "classic/bot-soul"
    return "\n" + render_rule(frame, bot_name=name, team_name=team, bot_role=role, warning=warning, content=soul_text) + "\n"


def _format_global_memory(global_memory_text: str) -> str:
    """Lapis 1 memori (``agent_memories`` relevan) di ``variable_part`` sebagai catatan referensi baca-saja."""
    text, flagged = bot_memory.sanitize_prompt_data(global_memory_text)
    if not text:
        return ""
    warning = rule_text("classic/global-memory-warning") + "\n" if flagged else ""
    return "\n" + render_rule("classic/global-memory", warning=warning, content=text) + "\n"


def _limited(content: str, message: str, max_tokens: int, can_search: bool, scope_kind: str, scope_id: str) -> tuple[str, str]:
    """``(isi yang dikirim, pemberitahuan)``. Tanpa ``memory_search`` isi dikirim utuh: yang dibuang tidak bisa dicari lagi (31e.9c)."""
    if not can_search:
        return content, ""
    selected, omitted = documents.select(content, message, max_tokens, agent_memory.pinned_keys(scope_kind, scope_id))
    return selected, "\n" + rule_text("classic/memory-more") if omitted else ""


def _format_team_notes(bot_context: Any, message: str = "", can_search: bool = False) -> str:
    """Lapis 2 memori (``bot_team_docs`` tim aktif) di ``variable_part`` sebagai DATA/catatan referensi."""
    if bot_context is None:
        return ""
    notes, more = _limited(
        _bot_ctx_field(bot_context, "team_notes") or "", message, documents.TEAM_NOTES_MAX_TOKENS, can_search,
        "team", _bot_ctx_field(bot_context, "team_id") or "umum",
    )
    text, flagged = bot_memory.sanitize_prompt_data(notes)
    if not text:
        return ""
    team = bot_memory.escape_attr(_bot_ctx_field(bot_context, "team_name") or _bot_ctx_field(bot_context, "team_id") or "umum")
    warning = rule_text("classic/team-notes-warning") + "\n" if flagged else ""
    return "\n" + render_rule("classic/team-notes", team_name=team, warning=warning, content=text) + more + "\n"


def _format_bot_memory(bot_context: Any, message: str = "", can_search: bool = False) -> str:
    """Lapis 3 memori (``bot_docs.memory`` bot aktif) di ``variable_part`` sebagai DATA/catatan referensi."""
    if bot_context is None or not _bot_ctx_field(bot_context, "bot_id"):
        return ""
    memory, more = _limited(
        _bot_ctx_field(bot_context, "bot_memory") or "", message, documents.MEMORY_MAX_TOKENS, can_search,
        "bot", _bot_ctx_field(bot_context, "bot_id"),
    )
    text, flagged = bot_memory.sanitize_prompt_data(memory)
    if not text:
        return ""
    bot_name = bot_memory.escape_attr(_bot_ctx_field(bot_context, "bot_name") or _bot_ctx_field(bot_context, "bot_id") or "Bot")
    warning = rule_text("classic/bot-memory-warning") + "\n" if flagged else ""
    return "\n" + render_rule("classic/bot-memory", bot_name=bot_name, warning=warning, content=text) + more + "\n"


def memory_sections(global_memory_text: str, bot_context: Any, message: str, can_search: bool) -> list[str]:
    """Tiga bagian memori persis seperti yang dikirim; dipakai ``context_usage`` untuk menghitungnya."""
    return [_format_global_memory(global_memory_text), _format_team_notes(bot_context, message, can_search), _format_bot_memory(bot_context, message, can_search)]


# ============================================================
# PROFIL LEAN (31e.6)
# ============================================================

_LEAN_PROMPT_VERSION = "lean-1"
_LEAN_MODES = {"interview": "modes/first-chat", "plan": "modes/plan", "side_chat": "modes/side-chat"}


def _lean_role(bot_context: Any) -> str:
    if bot_context is None or not _bot_ctx_field(bot_context, "bot_id"):
        return ""
    return delivery.standing_rules(
        "bot",
        bot_name=bot_memory.escape_attr(_bot_ctx_field(bot_context, "bot_name") or "Bot"),
        team_name=bot_memory.escape_attr(_bot_ctx_field(bot_context, "team_name") or _bot_ctx_field(bot_context, "team_id") or "umum"),
    )


def _lean_plan(plan: Any, calc_guide: bool) -> Any:
    """depth_policy bukan "rich": cek bentuk jawaban (dan perbaikan lewat model) tidak menagih yang tidak pernah diminta."""
    if plan is None:
        return None
    checks = plan.completion_checks
    if calc_guide:  # panduan calc melarang menulis langkah substitusi: perbaikan internal tidak boleh menagihnya
        checks = tuple(c for c in checks if c not in (_DERIVATION_STEPS_CHECK, _DERIVATION_STEPS_BRIEF_CHECK))
    return replace(plan, depth_policy="lean", completion_checks=checks)


def _lean_prompt(
    message: str,
    route: RouteResult,
    context: ContextResult,
    response_plan: Optional[ResponsePlan],
    blocks: Mapping[str, Optional[str]],
    sections: Dict[str, str],
    web_search_available: bool,
    tool_names: list,
) -> PromptResult:
    """``sections`` = bagian yang sudah dibentuk ``build_prompt``; ``blocks`` = tempelan giliran dari ``compose``.

    ``response_plan`` hanya memilih tool dan menjaga gerbang keamanan, sama seperti ``classic``; teksnya tidak dikirim.
    """
    sections = {"core": assembler.core_text(tool_names, web_search_available), **sections, **blocks}
    for name, rule in _LEAN_MODES.items():
        sections[name] = rule_text(rule) if blocks.get(name) else ""
    sections.pop("discipline", None)  # sudah ada di core/act.md
    if blocks.get("side_chat") and "send_to_main" in tool_names:
        sections["side_chat"] += " " + rule_text("modes/side-chat-send")

    prompt_modules: tuple = ()
    if calc_model.wants_calc(message, route):
        prompt_modules = ("calc.interactive",)  # tool kalkulasi sama seperti classic
        if not blocks.get("side_chat"):  # side chat tidak menawarkan define_calculation
            sections["calc"] = rule_text("lean/calc-tool" if calc_model.tool_enabled() else "lean/calc-fence")

    needs_current = _has_temporal_signal(message) or getattr(response_plan, "currentness", "") == "current_required"
    if needs_current and not web_search_available:
        sections["current_search"] = rule_text("classic/runtime-current-no-search")
    sections["datetime"] = _format_datetime_line()

    stable_part, changing_part = assembler.assemble_lean(sections)
    stable_part += "\n\n"  # penyedia membuang penanda batas: kedua bagian tidak boleh menempel
    system_instruction = stable_part + CACHE_BOUNDARY + changing_part
    return PromptResult(
        system_instruction=system_instruction,
        stable_prefix_chars=len(stable_part),
        contents=_build_contents_payload(history=context.recent_history, message=message),
        response_plan=_lean_plan(response_plan, "calc" in sections),
        response_outline=None,
        prompt_version=_LEAN_PROMPT_VERSION,
        prompt_hash=hashlib.sha256(system_instruction.encode("utf-8")).hexdigest(),
        prompt_modules=prompt_modules,
    )


def build_prompt(
    message: str,
    route: RouteResult,
    context: ContextResult,
    user_name: Optional[str] = None,
    file_context: Optional[FileContext] = None,
    stored_files_text: str = "",
    account_preferences_text: str = "",
    web_search_available: bool = True,
    ask_round: int = 0,
    ask_user_available: bool = True,
    clarification_answered: bool = False,
    coding_rules_text: str = "",
    terse_text: str = "",
    bot_context: Any = None,
    global_memory_text: str = "",
    persona_text: str = "",
    about_text: str = "",
    project_text: str = "",
    tool_names: Iterable[str] = (),
    answer_style: str = "",
    blocks: Optional[Mapping[str, Optional[str]]] = None,
    response_language: str = "",
) -> PromptResult:
    """
    Build the system instruction and multi-turn contents for Gemini.

    Parameters
    ----------
    message:
        Latest user message.

    route:
        Result produced by router.py.

    context:
        Context selected by context_manager.py.

    user_name:
        Current user's display name.

    file_context:
        Metadata/instruction describing an uploaded file.

    Returns
    -------
    PromptResult
        System instruction and plain-dict conversation turns for Gemini.
    """

    # ========================================================
    # Prepare sections
    # ========================================================

    # Secret tidak boleh sampai ke model (planner, instruksi, dan contents memakai versi ini).
    message = redact_secrets(message)
    stored_files_text = redact_secrets(stored_files_text)
    account_preferences_text = redact_secrets(account_preferences_text or "")  # preferensi akun juga tidak boleh membawa rahasia ke model (21.7-7, D3-18)

    # 31c.3: persona, about me, dan instruksi proyek = teks tulisan orang; satu batas penyaring (tag palsu, penanda cache, rahasia).
    persona_text, about_text, project_text = (bot_memory.sanitize_prompt_data(text)[0] for text in (persona_text, about_text, project_text))
    persona_section = f"\n{persona_text}\n" if persona_text else ""
    about_section = f"\n\n{about_text}" if about_text else ""
    project_section = f"\n{project_text}\n" if project_text else ""

    tool_names = list(tool_names)
    can_search = "memory_search" in tool_names
    tool_table = tool_registry.task_table(tool_names)
    tool_section = f"\n{tool_table}\n" if tool_table else ""

    user_name_line = _format_user_name(user_name)
    datetime_line = _format_datetime_line()

    route_context = _format_route_context(
        route=route,
    )

    summary_context = _format_summary(
        summary=context.summary,
    )

    file_context_text = _format_file_context(
        file_context=file_context,
    )

    account_preferences_section = (
        "\n============================================================\n"
        "ACCOUNT PREFERENCES\n"
        "============================================================\n\n"
        f"{account_preferences_text}\n"
        if account_preferences_text
        else ""
    )

    stored_files_section = (
        "\n============================================================\n"
        "STORED FILES (uploaded earlier in this conversation)\n"
        "============================================================\n\n"
        f"{stored_files_text}\n\n"
        + rule_text("classic/stored-files") + "\n"
        if stored_files_text
        else ""
    )

    style_setting = answer_style
    # 31c.4: kosong = pemanggil tanpa gaya (perilaku lama). Topik berisiko tinggi tidak pernah diringkas.
    if answer_style:
        answer_style = "" if _risk_groups(message) else resolve_answer_style(message, bot_style=answer_style)
    style_block = ANSWER_STYLE_BLOCKS.get(answer_style, "")
    style_section = f"\n{style_block}\n" if style_block else ""

    planner_active = response_planner_enabled()
    rich_active = planner_active and depth_policy_enabled()
    depth_arguments = (
        dict(ask_round=ask_round, ask_user_available=ask_user_available,
             clarification_answered=clarification_answered or _history_answers_ask_user(context.recent_history))
        if rich_active else {}
    )
    response_plan = (
        build_response_plan(
            message=message,
            route=route,
            file_context=file_context,
            web_search_available=web_search_available,
            answer_style=answer_style,
            **depth_arguments,
        )
        if planner_active
        else None
    )
    if assembler.context_profile() == "lean":
        # Sebelum batas cache tidak boleh ada yang berubah per pesan: gaya = pengaturan (core menjaga topik berisiko),
        # dan baris panjang serta bahasa jawaban diganti berkas aturannya.
        preferences = account_memory.drop_answer_length(account_preferences_text)
        if response_language:
            preferences = account_memory.drop_answer_length(preferences, "response_language")
        preferences = account_memory.english_labels(preferences)
        offered = tools_open.available(tool_names, run_context.current().channel) if "open" in tool_names else {}
        owner = run_context.current_origin() == run_context.ORIGIN_OWNER
        sections = {
            "role": _lean_role(bot_context),
            "style": rule_text(f"styles/{style_setting if style_setting in ('short', 'detailed') else 'balanced'}"),
            "language": render_rule("language/fixed", language=response_language) if response_language else "",
            "features": tools_open.prompt_block(offered),
            # 31e.7b: hanya pesan pemilik saat ini yang dipindai.
            "prepared": tools_open.prepared_block(selector.select(message, offered) if owner else [], offered),
            "soul": _format_bot_soul(bot_context),
            "persona": persona_text,
            "project": project_text,
            "user": f"{user_name_line}{about_section}",
            "preferences": preferences,
            "global_memory": _format_global_memory(global_memory_text),
            "team_notes": _format_team_notes(bot_context, message, can_search),
            "bot_memory": _format_bot_memory(bot_context, message, can_search),
            "coding_rules": coding_rules_text,
            "terse": terse_text,
            "summary": summary_context if (context.summary or "").strip() else "",
            "stored_files": stored_files_section,
            "file": file_context_text if file_context and file_context.available else "",
        }
        return _lean_prompt(message, route, context, response_plan, blocks or {}, sections, web_search_available, tool_names)
    base_system_prompt = (
        (RICH_BASE_SYSTEM_PROMPT if rich_active else BASE_SYSTEM_PROMPT)
        if planner_active
        else LEGACY_BASE_SYSTEM_PROMPT
    )
    if style_block and planner_active:  # "anggap pemula" hanya milik Lengkap
        base_system_prompt = base_system_prompt.replace(_BEGINNER_FOLLOW_UP, rule_text("classic/style-no-trivia"))
        if not rich_active:  # jalur rich sudah mengganti bagian ini
            for start, end in (
                ("- Assume the user is a beginner", "- Start with the direct answer,"),
                ("- For explanations, how/why", "- State your assumptions"),
                ("- Short answers are the exception:", "- Do not reveal chain-of-thought."),
            ):
                base_system_prompt = _replace_policy_section(base_system_prompt, start, end, "")

    response_instructions = (
        _build_response_instructions(
            route=route,
            context=context,
            file_context=file_context,
            message=message,
            response_plan=response_plan,
            web_search_available=web_search_available,
        )
    )
    if style_block and not rich_active and response_plan is not None:  # templat rencana legacy (hash beku) juga menyebut pemula
        response_instructions = _replace_policy_section(
            response_instructions, " Assume a beginner who may have", "brief = compact", "\n  ")
        response_instructions = response_instructions.replace("help a beginner understand", rule_text("classic/style-for-user"))
    if rich_active and response_plan is not None:
        response_instructions += "\n\n" + _rich_completion_instructions(
            response_plan, ask_user_available=ask_user_available,
        )
    dynamic_system_instruction = (
        RICH_DYNAMIC_SYSTEM_INSTRUCTION if rich_active else DYNAMIC_SYSTEM_INSTRUCTION
    )
    prompt_modules: tuple = ()
    if rich_active and response_plan is not None:
        # Phase 286: hanya modul yang relevan untuk giliran ini (AI_PROMPT_ASSEMBLY=static -> teks utuh seperti sebelumnya).
        assembled = assemble_dynamic_instruction(
            RICH_DYNAMIC_SYSTEM_INSTRUCTION,
            response_plan,
            message,
            has_file=bool(file_context and file_context.available),
            physical_aid=_PHYSICAL_COMPLETION_CHECK in response_plan.completion_checks,
            ask_user_available=ask_user_available,
        )
        dynamic_system_instruction = assembled.text
        prompt_modules = assembled.modules
    if calc_model.wants_calc(message, route):
        # Phase 304: model kalkulasi rumus interaktif, hanya untuk soal hitungan (AI_CALC_MODEL=off mematikan).
        if calc_model.tool_enabled():
            # Calc v2: model mendefinisikan rumus lewat tool `define_calculation` (skema dipaksa); server menempelkan blok valid.
            dynamic_system_instruction = (
                calc_model.TOOL_PLAN_DIRECTIVE + dynamic_system_instruction + "\n\n" + calc_model.TOOL_PROMPT_TEXT
            )
        else:
            dynamic_system_instruction = calc_model.PLAN_DIRECTIVE + dynamic_system_instruction + "\n\n" + calc_model.PROMPT_TEXT
        prompt_modules = (*prompt_modules, "calc.interactive")

    # ========================================================
    # Build final prompt
    # ========================================================

    response_outline = (
        build_outline(response_plan, message, routing_mode=route.routing_mode)
        if route.task_kind != "IMAGE_GEN" and not account_preferences_text.strip() else None
    )
    if response_outline is not None:
        response_instructions += "\n\n" + render_heading_hint(response_outline)
    if terse_text:  # 22.3-c: setelah batas cache (bergantung risiko giliran); kosong = prompt byte-identik
        response_instructions += "\n\n" + terse_text

    bot_soul_section = _format_bot_soul(bot_context)
    global_memory_section = _format_global_memory(global_memory_text)
    team_notes_section = _format_team_notes(bot_context, message, can_search)
    bot_memory_section = _format_bot_memory(bot_context, message, can_search)
    memory_layers_section = "".join((global_memory_section, team_notes_section, bot_memory_section))

    # 15.3-a: awalan yang sama antar-giliran di depan (basis, tabel tool, persona, soul bot, instruksi proyek, nama, about me, preferensi, ringkasan, berkas tersimpan) supaya cache prefiks
    # provider terpakai; bagian yang berubah per giliran (termasuk 3 lapis memori data) menyusul, dan tanggal/jam PALING AKHIR.
    stable_part = f"""
{base_system_prompt}
{tool_section}{persona_section}{bot_soul_section}{project_section}
============================================================
USER CONTEXT
============================================================

{user_name_line}{about_section}
{account_preferences_section}{style_section}
============================================================
CONVERSATION SUMMARY
============================================================

{summary_context}

{stored_files_section}""".lstrip("\n")
    if coding_rules_text:  # 22.3-b: hanya giliran dengan tool tulis berkas; kosong = prompt byte-identik
        stable_part += "\n" + coding_rules_text + "\n"
    variable_part = f"""
{dynamic_system_instruction}

============================================================
CURRENT ROUTING CONTEXT
============================================================

{route_context}
{memory_layers_section}
============================================================
FILE CONTEXT
============================================================

{file_context_text}

============================================================
RESPONSE INSTRUCTIONS
============================================================

{response_instructions}

============================================================
CURRENT DATE AND TIME
============================================================

{datetime_line}
"""
    system_instruction = stable_part + CACHE_BOUNDARY + variable_part
    has_own_layers = bool(persona_section or about_section or project_section or bot_soul_section or memory_layers_section)

    return PromptResult(
        system_instruction=system_instruction.strip(),
        stable_prefix_chars=len(stable_part),
        contents=_build_contents_payload(
            history=context.recent_history,
            message=message,
        ),
        response_plan=response_plan,
        response_outline=response_outline,
        prompt_version=(
            (RICH_PROMPT_TARGET_VERSION if rich_active else PROMPT_TARGET_VERSION)
            if planner_active
            else None
        ),
        prompt_hash=(
            hashlib.sha256(system_instruction.strip().encode("utf-8")).hexdigest()
            if response_outline is not None or has_own_layers else
            compute_prompt_target_hash(depth_policy="rich" if rich_active else "legacy")
            if planner_active
            else None
        ),
        prompt_modules=prompt_modules,
    )
