"""Disiplin eksekusi agent (Fase 21, kepatuhan perintah).

Masalah nyata (transkrip pengguna 2026-10-31): pengguna sudah memberi izin dan berkata "Lakukan" / "Jalankan ini untuk saya", tetapi agent mengulang
rencana, menyuruh pengguna memindahkan folder atau menjalankan skrip sendiri, menolak dengan alasan "kanal chat tidak boleh", atau melaporkan
pekerjaan selesai tanpa tool berjalan. Modul ini memberi dua hal ke system prompt giliran yang menawarkan tool lokal:

* ``block()``: aturan tetap (bertindak dengan tool, izin lewat kartu di chat, jangan menyuruh pengguna mengerjakan sendiri, jangan klaim tanpa hasil tool).
* ``directive(message)``: perintah tambahan per giliran saat pesan pengguna adalah konfirmasi/perintah pendek ("iya", "lakukan", "jalankan ini",
  "saya sudah beri izin"): kerjakan SEKARANG dengan tool, jangan ulang rencana atau pertanyaan yang sudah dijawab.

Keduanya hanya petunjuk prompt (bukan gerbang): salah deteksi paling buruk menambah satu paragraf instruksi, tidak pernah memblokir jawaban.
"""

from __future__ import annotations

import re

MAX_CONFIRM_WORDS = 14

_CONFIRM_RE = re.compile(
    r"\b(?:iya|ya|yap|yup|oke|ok|okay|baik|setuju|boleh|silakan|silahkan|lakukan|lakukanlah|jalankan|jalankanlah|eksekusi|kerjakan|kerjakanlah|"
    r"lanjut|lanjutkan|mulai|mulailah|terapkan|go ahead|do it|proceed|run it|run this|execute|continue|start|apply|yes|sure|please do)\b",
    re.IGNORECASE,
)
_PERMISSION_GIVEN_RE = re.compile(
    r"\b(?:sudah|telah)\s+(?:saya\s+)?(?:beri|berikan|kasih|izinkan|mengizinkan)\w*\s+izin|\bsaya\s+(?:mengizinkan|izinkan|setujui|menyetujui)\b|"
    r"\bizin\s+(?:sudah\s+)?(?:saya\s+)?(?:beri|berikan|kasih)\w*|\bi\s+(?:have\s+)?(?:allowed|approved|granted|authorized)\b|\bpermission\s+(?:is\s+)?granted\b",
    re.IGNORECASE,
)
# Pesan yang bertanya atau meminta rencana/revisi bukan perintah eksekusi.
_NOT_EXECUTE_RE = re.compile(
    r"\?|\b(?:jangan|tanpa|bukan|jelaskan|revisi|rencana|draf|draft|contoh|jangan eksekusi|do not|don'?t|explain|plan only|dry run)\b",
    re.IGNORECASE,
)


def is_execution_confirmation(message: str) -> bool:
    """True bila pesan pendek yang menyetujui atau memerintahkan pelaksanaan pekerjaan yang sudah dibahas."""

    text = " ".join((message or "").split())
    if not text or len(text.split()) > MAX_CONFIRM_WORDS:
        return False
    if _NOT_EXECUTE_RE.search(text):
        return False
    return bool(_CONFIRM_RE.search(text) or _PERMISSION_GIVEN_RE.search(text))


RULES = (
    "EXECUTION DISCIPLINE (you have working file and shell tools in this chat):\n"
    "1. When the user asks you to do something your tools can do, DO IT with the tools in this turn. Do not hand back a script or steps for the user to run, "
    "and do not say you cannot run it. Never claim the chat channel, the app, or a policy forbids it: approval is a card the user taps in this chat.\n"
    "2. A folder or file outside the allowed folders is NOT a blocker. Call the tool anyway; the app shows an approval card in the chat. Never ask the user "
    "to move files, add a folder in settings, or restate permission they already gave.\n"
    "3. Once the user has said yes, go, do it, run it, or that they allowed it, start executing immediately. Do not repeat the plan, do not ask again about "
    "choices they already answered earlier in this conversation (file types, what to skip, naming), and do not ask for another confirmation. "
    "Ask only for a detail that is truly missing and cannot be assumed safely; ask all such details in ONE message.\n"
    "4. Work in this order for a multi-step job: list or read what is needed, then act, then verify with a read-only tool. Report only what the tool results "
    "show. Never say something was renamed, written, or run unless a tool result in this turn confirms it, and never mention files, scripts, or settings "
    "you did not see in a tool result.\n"
    "5. If a tool is denied or fails, say exactly what happened and what you will try next; do not retry the same denied action, and do not pretend it worked.\n"
    "6. Write throwaway files (test scripts, intermediate output) in a scratch subfolder of the work folder, named tmp_* or *.tmp. At the end of the task, if you made any, call "
    "cleanup_temp_files once: it lists only files made in this task and asks the user before deleting. Never delete other files."
)

CONFIRM_DIRECTIVE = (
    "THIS TURN: the user just confirmed or ordered execution. Call your tools now to carry out the agreed work. Do not restate the plan, do not ask any "
    "question already answered earlier, and do not tell the user to run anything themselves."
)


def block() -> str:
    return RULES


def directive(message: str) -> str:
    return CONFIRM_DIRECTIVE if is_execution_confirmation(message) else ""


def instruction(message: str) -> str:
    """Teks yang ditempel ke system prompt giliran yang menawarkan tool lokal."""

    extra = directive(message)
    return RULES + ("\n\n" + extra if extra else "")


__all__ = ["CONFIRM_DIRECTIVE", "RULES", "block", "directive", "instruction", "is_execution_confirmation"]
