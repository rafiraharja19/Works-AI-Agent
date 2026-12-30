"""38.2q: tebakan pesan berikutnya setelah satu jawaban (``docs/design/rencana-saran-pesan.md`` §4-§5).

Semua syarat diperiksa di server, sebelum DAN sesudah panggilan model. Satu panggilan Fast tasks per jawaban, tanpa tool.
Tebakan hanya hidup di memori: tidak masuk riwayat, ingatan, atau log.
"""

from __future__ import annotations

import asyncio
import logging
import re
import unicodedata
from collections import OrderedDict
from typing import Any, Optional

from pydantic import BaseModel

import bot_policy
import budget_guard
import conversations
import goal
import learning
import model_catalog
import request_context
import tree_mode
from agent_context import loader
from providers.messages import message, text_part
from run_manager import manager as run_manager
from secret_redaction import redact_secrets
from store import app_settings, db

log = logging.getLogger("works.next_prompt")

PURPOSE = "next_prompt"
TIMEOUT_SECONDS = 8.0
SUMMARY_CHARS = 6000
MAX_WORDS = 20
MAX_CHARS = 200
MAX_CACHED = 200
AUTOMATED_ORIGINS = ("email", "webhook", "scheduler")

# Id jawaban -> tugas yang sedang atau sudah menebak; permintaan bersamaan menunggu tugas yang sama.
_cache: "OrderedDict[str, asyncio.Task]" = OrderedDict()


def _path(conversation_id: str) -> list[dict]:
    if tree_mode.enabled():
        return conversations.get_active_path(conversation_id)
    return db.rows("SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at, id", (conversation_id,))


def _is_local(model: str) -> bool:
    base_url = db.scalar(
        "SELECT p.base_url FROM provider_models AS m JOIN providers AS p ON p.id = m.provider_id WHERE m.model_id = ?",
        (model,),
    )
    return model_catalog.is_local_provider(base_url)


def _uses_local_model(conversation: dict) -> bool:
    """``messages.model`` berisi nama yang dilaporkan server (biasanya ``remote_name``), bukan selalu ``model_id``.

    Karena itu penyedia tiap panggilan (``usage_calls``) ikut diperiksa. Ragu = dianggap lokal.
    """
    cid = conversation["id"]
    rows = db.rows(
        "SELECT p.base_url FROM providers AS p WHERE p.id IN (SELECT provider_id FROM usage_calls WHERE conversation_id = :cid)"
        " OR p.id IN (SELECT m.provider_id FROM provider_models AS m JOIN messages AS s ON s.model IN (m.model_id, m.remote_name)"
        " WHERE s.conversation_id = :cid)",
        {"cid": cid},
    )
    if any(model_catalog.is_local_provider(row["base_url"]) for row in rows):
        return True
    override = conversation.get("model_override")
    return bool(override) and _is_local(override)


def _card_waiting(answer: dict) -> bool:
    operations = [
        operation.get("id")
        for artifact in answer.get("artifacts") or []
        if artifact.get("type") == "action"
        for operation in artifact.get("operations") or []
    ]
    if not operations:
        return False
    rows = db.rows("SELECT op_id FROM action_decisions WHERE message_id = ? AND status != 'pending'", (answer["id"],))
    return bool(set(operations) - {row["op_id"] for row in rows})


def _over_budget(conversation: dict) -> bool:
    try:
        return budget_guard.block_reason(
            "background", respect_pause=False, team_id=conversation.get("team_id"), bot_id=conversation.get("bot_id")
        ) is not None
    except bot_policy.BotPolicyError:
        return True


# Blok/inline code dan URL; kutipan yang masih diikuti kata (kutipan di tengah kalimat).
_NOT_ASKED = re.compile(
    r"(?s:```.*?(?:```|\Z))|`[^`\n]*`|\b(?:https?://|www\.)\S+?(?=[?\uff1f\u061f!.,)\]]*(?:\s|$))"
    r"|[\"\u201c\u00ab][^\"\u201c\u201d\u00ab\u00bb\n]*[\"\u201d\u00bb](?=[ \t,;:]*\w)"
)
_LIST_ITEM = re.compile(r"\s*(?:[-*+\u2022]|\d{1,2}[.)]|[A-Za-z][.)])\s")


def _asks(answer: str) -> bool:
    """Apakah paragraf terakhir bertanya. Daftar pilihan pendek dan baris tanpa huruf sesudahnya ikut dibaca bersama paragraf sebelumnya."""
    tail = []
    for paragraph in reversed(re.split(r"\n\s*\n", _NOT_ASKED.sub(" ", answer).strip())):
        tail.append(paragraph)
        if not all(
            (_LIST_ITEM.match(line) and len(line.split()) <= 12) or not any(map(str.isalpha, line))
            for line in paragraph.splitlines()
        ):
            break
    # "?" ASCII yang menempel ke huruf sesudahnya adalah sintaks (``a?.b``), bukan pertanyaan.
    return re.search(r"\?(?![\w.=])|[\uff1f\u061f]", "\n".join(tail)) is not None


def _eligible(conversation_id: str, message_id: str) -> Optional[tuple[dict, list[dict], str]]:
    """(percakapan, jalur, model) bila jawaban ini boleh ditebak lanjutannya; None bila tidak."""
    if not app_settings.get_ui_settings()["suggest_next_message"]:
        return None
    conversation = db.row("SELECT * FROM conversations WHERE id = ?", (conversation_id,))
    # Incognito dan side chat tidak pernah ada di ``messages``, jadi gugur di sini.
    if conversation is None or conversation.get("origin_channel") in AUTOMATED_ORIGINS:
        return None
    path = _path(conversation_id)
    answer = path[-1] if path else None
    if answer is None or answer["id"] != message_id or answer["role"] != "assistant":
        return None
    if answer.get("final_status") not in ("done", "completed") or answer.get("error_code"):
        return None
    # Works sedang bertanya: saran akan mengarang jawaban pengguna.
    if _asks(str(answer.get("content") or "")):
        return None
    if conversation.get("ai_status") != "idle" or run_manager.active_for(conversation_id):
        return None
    waiting = db.scalar(
        "SELECT EXISTS (SELECT 1 FROM pending_tool_calls WHERE conversation_id = :cid AND side_chat_id IS NULL)"
        " OR EXISTS (SELECT 1 FROM bot_item_queue WHERE conversation_id = :cid)"
        " OR EXISTS (SELECT 1 FROM auto_continue_tasks WHERE conversation_id = :cid AND status IN ('pending', 'running'))",
        {"cid": conversation_id},
    )
    if waiting or _card_waiting(answer) or goal.is_active(goal.get(conversation_id)) or _over_budget(conversation):
        return None
    model = learning.light_models()[0]
    if not _is_local(model) and _uses_local_model(conversation):
        return None
    return conversation, path, model


def _clip(value: Any, limit: int) -> str:
    return redact_secrets(str(value or ""))[:limit]


def build_summary(path: list[dict]) -> str:
    """Ringkasan paling banyak ``SUMMARY_CHARS``: pesan pertama, 5 pesan pengguna terakhir, berkas/perintah, awal dan akhir jawaban."""
    users = [row for row in path if row["role"] == "user"]
    answer = path[-1]
    parts = []
    if users:
        parts.append("First message:\n" + _clip(users[0]["content"], 700))
    if users[1:]:
        parts.append("Recent user messages:\n" + "\n".join("- " + _clip(row["content"], 400) for row in users[1:][-5:]))
    activity = []
    for item in answer.get("tool_activity") or []:
        if item.get("kind") in ("edit", "write"):
            activity.append(f"Changed: {item.get('summary') or item.get('target') or ''}")
        elif item.get("kind") == "shell":
            result = str(item.get("result_preview") or "")[:200]
            activity.append(f"Command: {item.get('summary') or ''} [{item.get('status') or ''}] {result}")
    if activity:
        parts.append("Files and commands:\n" + _clip("\n".join(activity), 1300))
    text = redact_secrets(str(answer.get("content") or ""))
    if len(text) > 1700:
        text = f"{text[:1000]}\n[...]\n{text[-700:]}"
    parts.append("Last answer:\n" + text)
    # Isi luar tidak boleh menutup tag data.
    return re.sub(r"(?i)<(/?\s*conversation)", "\u2039\\1", "\n\n".join(parts))[:SUMMARY_CHARS]


_URL = re.compile(
    r"://|\bwww\.|\b(\d{1,3}\.){3}\d{1,3}\b"
    r"|\b[\w-]+(\.[\w-]+)*\.(com|net|org|io|co|id|xyz|sbs|ru|dev|app|ai|me)\b"
    r"|\b[\w-]+\.[a-z]{2,}/",
    re.IGNORECASE,
)
_INDONESIAN = frozenset("yang dan di ke dari untuk ini itu saya kamu aku tolong buat dengan tidak bisa apa sudah belum lagi juga atau pada agar supaya coba dong ya".split())
_ENGLISH = frozenset("the and to of for in on is it this that with please can you me my add make what how not also or be do".split())


def _language(text: str) -> Optional[str]:
    """shortcut: hanya Indonesia vs Inggris lewat kata umum; bahasa lain atau teks pendek dianggap tak dikenal (aturan prompt yang berlaku)."""
    words = re.findall(r"[a-z]+", text.casefold())
    indonesian, english = (sum(word in vocabulary for word in words) for vocabulary in (_INDONESIAN, _ENGLISH))
    if max(indonesian, english) < 2 or indonesian == english:
        return None
    return "id" if indonesian > english else "en"


def _plain(text: str) -> str:
    return " ".join(re.findall(r"\w+", text.casefold()))


def clean(raw: Optional[str], user_messages: list[str]) -> Optional[str]:
    """Saringan §5 butir 4. Balasan model tidak dipercaya: ragu = buang."""
    text = (raw or "").strip()
    if not text or any(unicodedata.category(char)[0] == "C" or unicodedata.category(char) in ("Zl", "Zp") for char in text):  # termasuk semua pemisah baris
        return None
    text = unicodedata.normalize("NFKC", text)
    if text.startswith(("{", "[", "`")):
        return None
    text = text.strip("\"'\u201c\u201d\u2018\u2019*_ ")
    if not text or text.startswith("/") or _plain(text) == "none" or len(text) > MAX_CHARS or len(text.split()) > MAX_WORDS:
        return None
    if _URL.search(text) or redact_secrets(text) != text:
        return None
    if user_messages and _plain(text) == _plain(user_messages[-1]):
        return None
    spoken, wanted = _language(text), _language(" ".join(user_messages[-5:]))
    if spoken and wanted and spoken != wanted:
        return None
    return text


def _default_generate(**kwargs: Any) -> Any:
    from gemini_client import generate_once

    return generate_once(**kwargs)


class Guess(BaseModel):
    """Urutan penting: model lebih dulu menyebut apa yang ia karang, baru menulis pesannya."""

    missing: str
    message: str


def _read(response: Any) -> Optional[str]:
    """Pesan dari balasan terstruktur; None bila ada yang dikarang atau balasannya tidak bisa dibaca (penyedia tanpa skema)."""
    guess = getattr(response, "parsed", None)
    try:
        if not isinstance(guess, Guess):
            guess = Guess.model_validate_json(response.text or "")
    except ValueError:
        return None
    return guess.message if _plain(guess.missing) in ("", "none") else None


def _call(conversation: dict, model: str, summary: str) -> Any:
    # Dijalankan di thread dengan salinan konteks, jadi label biaya tidak bocor ke permintaan.
    request_context.begin_usage_context("chat", conversation["id"], team_id=conversation.get("team_id"), bot_id=conversation.get("bot_id"))
    with request_context.provider_call_purpose(PURPOSE):
        response = _default_generate(
            model=model,
            messages=[message("user", [text_part(f"<conversation>\n{summary}\n</conversation>")])],
            system_instruction=loader.text("lean/next-prompt"),
            temperature=0.2,
            max_output_tokens=512,
            response_schema=Guess,
        )
    return response


async def _guess(conversation: dict, path: list[dict], model: str) -> Optional[str]:
    try:
        summary = await asyncio.to_thread(build_summary, path)
        response = await asyncio.wait_for(asyncio.to_thread(_call, conversation, model, summary), TIMEOUT_SECONDS)
    except Exception as exc:  # noqa: BLE001 - saran tidak pernah menggagalkan apa pun, dan tidak diulang (biaya)
        log.info("saran pesan gagal: %s", type(exc).__name__)
        return None
    return clean(_read(response), [str(row["content"] or "") for row in path if row["role"] == "user"])


async def suggest(conversation_id: str, message_id: str) -> Optional[str]:
    eligible = await asyncio.to_thread(_eligible, conversation_id, message_id)
    if eligible is None:
        return None
    task = _cache.get(message_id)
    if task is None:
        task = _cache[message_id] = asyncio.ensure_future(_guess(*eligible))
        while len(_cache) > MAX_CACHED:
            _cache.popitem(last=False)
    # Tugas yang sudah selesai milik loop lama tidak boleh di-await ulang.
    suggestion = task.result() if task.done() else await asyncio.shield(task)
    # Keadaan bisa berubah selama menunggu (pesan baru, sakelar dimatikan): tebakan basi dibuang.
    if suggestion is None or await asyncio.to_thread(_eligible, conversation_id, message_id) is None:
        return None
    return suggestion
