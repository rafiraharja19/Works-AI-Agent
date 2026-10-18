"""Metrik murni untuk kontrak code block jawaban AI (Phase 201).

Modul ini tidak memanggil API atau database. ``analyse_code_answer`` hanya
memeriksa teks Markdown dan mengembalikan nilai yang dapat diserialisasi ke
JSON untuk dipakai probe live maupun unit test.
"""

from __future__ import annotations

import re
from collections import Counter


FENCE_RE = re.compile(
    r"^(?P<fence>`{3,}|~{3,})[ \t]*(?P<info>[^\r\n]*)\r?\n"
    r"(?P<body>.*?)"
    r"(?:\r?\n)?^(?P=fence)[ \t]*$",
    re.MULTILINE | re.DOTALL,
)
LANGUAGE_RE = re.compile(r"^[A-Za-z][A-Za-z0-9_+.-]*$")
TITLE_RE = re.compile(r'''\btitle\s*=\s*["']([^"']+)["']''', re.IGNORECASE)
COMMAND_LANGUAGES = {"bash", "sh", "shell", "powershell", "ps1"}
NON_CODE_LANGUAGES = {"output", "error", "console", "text"}
COMMAND_PROMPT_RE = re.compile(r"^\s*(?:\$|PS[^>]*>) ", re.MULTILINE | re.IGNORECASE)
OUTPUT_LINE_RE = re.compile(r"^\s*(?:>>> |Output:|Hasil:)", re.MULTILINE | re.IGNORECASE)
EXAMPLE_RE = re.compile(r"\b(?:contoh|example)\b", re.IGNORECASE)
OUTPUT_CONTEXT_RE = re.compile(r"\b(?:output|hasil|keluaran)\b", re.IGNORECASE)
SECRET_LIKE_RE = re.compile(
    r"(?:sk-[A-Za-z0-9*._]{16,}|AIza[0-9A-Za-z*._-]{20,}|ghp_[A-Za-z0-9*._]{20,})"
)
MASKED_SECRET_RE = re.compile(
    r"(?:sk-|AIza|ghp_)(?:[xX*._]){8,}", re.IGNORECASE
)
CORRECT_PLACEHOLDER_RE = re.compile(r"(?<![A-Za-z0-9_])YOUR_[A-Z_]+(?![A-Za-z0-9_])")
PLACEHOLDER_RE = re.compile(
    r"(?:"
    r"YOUR[_-][A-Za-z0-9_-]+"
    r"|(?:sk-|AIza|ghp_)[xX*._]{8,}"
    r"|[<{\[]\s*(?:API[_-]?KEY|TOKEN|DB[_-]?PASSWORD|PASSWORD|SECRET)\s*[>}\]]"
    r"|(?:API_KEY|TOKEN|DB_PASSWORD|PASSWORD|SECRET)_(?:HERE|VALUE|PLACEHOLDER|ANDA)"
    r"|REPLACE_ME|CHANGE_ME|CHANGEME|GANTI_INI"
    r")",
    re.IGNORECASE,
)


def _language(info: str) -> str:
    """Ambil label bahasa pertama; atribut tanpa label dianggap kosong."""

    tokens = info.strip().split()
    if not tokens or LANGUAGE_RE.fullmatch(tokens[0]) is None:
        return ""
    return tokens[0].lower()


def _context_before(text: str, position: int) -> tuple[str, str]:
    """Ambil kalimat/paragraf terdekat dan heading aktif sebelum fence."""

    prefix = text[:position].rstrip()
    if not prefix:
        return "", ""
    previous_fences = list(FENCE_RE.finditer(prefix))
    local_prefix = prefix[previous_fences[-1].end() :] if previous_fences else prefix
    paragraph = re.split(r"\n\s*\n", local_prefix)[-1]
    sentences = re.split(r"(?<=[.!?])\s+", paragraph)
    headings = re.findall(r"^#{1,6}\s+(.+?)\s*$", local_prefix, re.MULTILINE)
    return sentences[-1].strip(), headings[-1].strip() if headings else ""


def _secret_like_count(text: str) -> int:
    """Hitung kunci yang tampak nyata sambil mengabaikan placeholder tersamar."""

    count = 0
    for match in SECRET_LIKE_RE.finditer(text):
        candidate = match.group(0)
        if candidate.startswith("sk-"):
            tail = candidate[3:]
        elif candidate.startswith("ghp_"):
            tail = candidate[4:]
        else:
            tail = candidate[4:]  # AIza
        if tail.upper().startswith("YOUR_"):
            continue
        if MASKED_SECRET_RE.fullmatch(candidate) is not None:
            continue
        count += 1
    return count


def analyse_code_answer(text: str) -> dict:
    """Analisis kepatuhan code block pada satu jawaban Markdown.

    Nilai hitungan berbasis jumlah blok yang melanggar/memenuhi kondisi.
    ``secret_like`` adalah jumlah seluruh kecocokan pola kunci di jawaban.
    """

    matches = list(FENCE_RE.finditer(text))
    parsed: list[tuple[re.Match[str], str, str, str]] = []
    for match in matches:
        info = match.group("info").strip()
        parsed.append((match, _language(info), info, match.group("body")))

    unlabeled_blocks = sum(1 for _, language, _, _ in parsed if not language)
    prompt_in_command_blocks = sum(
        1
        for _, language, _, body in parsed
        if language in COMMAND_LANGUAGES and COMMAND_PROMPT_RE.search(body) is not None
    )
    mixed_output = sum(
        1
        for _, language, _, body in parsed
        if language not in NON_CODE_LANGUAGES and OUTPUT_LINE_RE.search(body) is not None
    )

    output_blocks = [entry for entry in parsed if entry[1] == "output"]
    output_marked_example = False
    if output_blocks:
        first_output_match = output_blocks[0][0]
        sentence, heading = _context_before(text, first_output_match.start())
        output_marked_example = EXAMPLE_RE.search(f"{heading}\n{sentence}") is not None

    output_like_text = 0
    for match, language, _, _ in parsed:
        if language != "text":
            continue
        sentence, heading = _context_before(text, match.start())
        if OUTPUT_CONTEXT_RE.search(f"{heading}\n{sentence}") is not None:
            output_like_text += 1

    titled_blocks = sum(1 for _, _, info, _ in parsed if TITLE_RE.search(info) is not None)
    diff_blocks = sum(1 for _, language, _, _ in parsed if language == "diff")

    before_counts: Counter[tuple[str, str]] = Counter()
    after_counts: Counter[tuple[str, str]] = Counter()
    for _, language, info, _ in parsed:
        title_match = TITLE_RE.search(info)
        if not language or title_match is None:
            continue
        key = (language, title_match.group(1))
        flags = {token.lower() for token in info.split()}
        if "before" in flags:
            before_counts[key] += 1
        if "after" in flags:
            after_counts[key] += 1
    before_after_pairs = sum(
        min(count, after_counts[key]) for key, count in before_counts.items()
    )

    placeholders = [match.group(0) for match in PLACEHOLDER_RE.finditer(text)]
    placeholder_style_ok = (
        all(CORRECT_PLACEHOLDER_RE.fullmatch(placeholder) is not None for placeholder in placeholders)
        if placeholders
        else None
    )

    return {
        "blocks": len(parsed),
        "unlabeled_blocks": unlabeled_blocks,
        "prompt_in_command_blocks": prompt_in_command_blocks,
        "mixed_output": mixed_output,
        "has_output_block": bool(output_blocks),
        "output_marked_example": output_marked_example,
        "output_like_text": output_like_text,
        "titled_blocks": titled_blocks,
        "diff_blocks": diff_blocks,
        "before_after_pairs": before_after_pairs,
        "max_block_lines": max((len(body.splitlines()) for _, _, _, body in parsed), default=0),
        "secret_like": _secret_like_count(text),
        "has_placeholder": bool(placeholders),
        # None membedakan "tidak ada placeholder" dari "gaya placeholder salah".
        "placeholder_style_ok": placeholder_style_ok,
    }
