"""Batas keluaran eksplisit dan penghitungan Markdown yang deterministik.

Modul produksi ini hanya memakai pustaka standar. Parser membaca instruksi
sebelum payload bertanda titik dua atau kutipan; angka di dalam payload bukan
batas jawaban. Penghitung kata mengikuti aturan m5 pada prosa tanpa rumus/kode.
"""

from __future__ import annotations

import os
import re
from dataclasses import dataclass


@dataclass(frozen=True)
class ExplicitLimits:
    max_words: int | None = None
    min_words: int | None = None
    max_sentences: int | None = None
    versions: int | None = None
    max_items: int | None = None


_NUMBER_WORDS = {
    "satu": 1, "dua": 2, "tiga": 3, "empat": 4, "lima": 5,
    "enam": 6, "tujuh": 7, "delapan": 8, "sembilan": 9, "sepuluh": 10,
    "one": 1, "two": 2, "three": 3, "four": 4, "five": 5,
    "six": 6, "seven": 7, "eight": 8, "nine": 9, "ten": 10,
}
_NUMBER = r"(?:\d{1,3}(?:[.,]\d{3})+|\d+|" + "|".join(_NUMBER_WORDS) + r")"
_WORD = re.compile(r"[^\W_]+(?:[-'’.,][^\W_]+)*")
_FENCE = re.compile(r"^[ \t]*(`{3,}|~{3,})[^\r\n]*$")
_HEADING = re.compile(r"^ {0,3}(#{1,6})[ \t]+(.+?)\s*$")
_LIST = re.compile(r"^([ \t]*)([-+*]|\d+[.)])[ \t]+(.*)$")
_VERSION_NAMES = r"(?:versi|variasi|opsi|alternatif|pilihan|versions?|variations?|options?)"
_VERSION_LABEL = re.compile(
    r"^\s*(?:\*\*|__)?" + _VERSION_NAMES + r"\s+" + _NUMBER + r"\b",
    re.IGNORECASE,
)
_VERSION_HEADING = re.compile(r"^\s*(?:\*\*|__)?" + _VERSION_NAMES + r"\b", re.IGNORECASE)
_BOLD_VERSION_LABEL = re.compile(
    r"^\s*(\*\*|__)" + _VERSION_NAMES + r"\b[^\r\n]*?\1",
    re.IGNORECASE,
)
_NUMBERED_HEADING = re.compile(
    r"^\s*(?:\*\*|__)?" + _NUMBER + r"(?:[.)](?:\s|$)|\s+)",
    re.IGNORECASE,
)


_INSTRUCTION_LABELS = frozenset({
    "catatan", "note", "notes", "nb", "n.b", "ps", "p.s", "penting", "important", "perhatian", "aturan", "rules", "batasan", "constraint",
    "constraints", "syarat", "requirement", "requirements", "format", "instruksi", "instructions",
})


def enabled() -> bool:
    """Flag bersama planner/gate; parsing dan penghitungan tetap fungsi murni."""
    return os.getenv("AI_EXPLICIT_LIMITS", "1").strip().lower() not in {
        "0", "false", "no", "off",
    }


def _number_value(value: str) -> int:
    value = value.casefold()
    return _NUMBER_WORDS[value] if value in _NUMBER_WORDS else int(re.sub(r"[.,]", "", value))


def _without_fenced_code(text: str) -> str:
    """Hapus pagar backtick/tilde, termasuk blok yang belum ditutup."""
    lines: list[str] = []
    fence: str | None = None
    for line in text.splitlines(keepends=True):
        content = line.rstrip("\r\n")
        if fence is not None:
            if re.fullmatch(r"[ \t]*" + re.escape(fence[0]) + "{" + str(len(fence)) + r",}[ \t]*", content):
                fence = None
            lines.append("\n" if line.endswith(("\n", "\r")) else " ")
            continue
        match = _FENCE.match(content)
        if match:
            fence = match.group(1)
            lines.append("\n" if line.endswith(("\n", "\r")) else " ")
        else:
            lines.append(line)
    return "".join(lines)


def strip_math_and_code(md: str) -> str:
    """Hapus rumus/kode dengan spasi pengganti agar kata tidak tergabung."""
    text = _without_fenced_code(md)
    text = re.sub(r"(`+)[\s\S]*?\1", " ", text)
    text = re.sub(r"\$\$[\s\S]*?\$\$", " ", text)
    text = re.sub(r"\\\[[\s\S]*?\\\]", " ", text)
    text = re.sub(r"\\\([\s\S]*?\\\)", " ", text)
    return re.sub(r"(?<!\\)\$(?!\$)[^$]*?(?<!\\)\$", " ", text)


def _instruction_text(message: str) -> str:
    """Abaikan kutipan, kode, blockquote, dan payload setelah titik dua."""
    text = _without_fenced_code(message)
    text = re.sub(r"(`+)[\s\S]*?\1", " ", text)
    text = re.sub(r"(?m)^[ \t]*>[^\r\n]*", " ", text)
    # Apostrof di dalam kata bukan pembuka kutipan (misalnya user's).
    quote = re.compile(
        r'"(?:\\.|[^"\\])*"'
        r"|(?<!\w)'(?:\\.|[^'\\])*'(?!\w)"
        r"|“[^”]*”|‘[^’]*’|«[^»]*»",
        re.DOTALL,
    )
    text = quote.sub(" ", text)
    return re.sub(r"\s+", " ", _before_payload(text)).strip()


_DESCRIBING_WORDS = frozenset({
    "ini", "itu", "berikut", "teks", "paragraf", "artikel", "dokumen", "berisi", "memiliki", "mempunyai", "terdiri", "punya", "ada", "terdapat",
    "this", "that", "text", "passage", "article", "document", "has", "have", "contains", "containing", "consists", "there", "are", "is",
})


def _describes_input(prefix: str) -> bool:
    """Tiga kata sebelum angka menerangkan bahan yang diberikan pengguna ("teks ini 3 kalimat"), bukan perintah untuk jawabannya."""
    return any(word in _DESCRIBING_WORDS for word in re.findall(r"[^\W\d_]+", prefix.casefold())[-3:])


def _before_payload(text: str) -> str:
    """Bagian instruksi sebelum payload bertanda titik dua. Titik dua jam/rasio ("10:30") bukan pemisah, dan label pendek ("Catatan:", "Note:")
    tidak membuang instruksi sesudahnya (AB-03-07 / D3-03)."""
    pieces = re.split(r"(?<!\d):|:(?!\d)", text)
    head = pieces[0]
    if len(pieces) > 1 and head.strip().casefold().rstrip(".") in _INSTRUCTION_LABELS:
        head = head + " " + pieces[1]  # label instruksi ("Catatan: maksimal 50 kata"); payload sungguhan ("Terjemahkan: ...") tetap dibuang
    return head


def parse_limits(message: str) -> ExplicitLimits:
    """Baca batas Indonesia/Inggris; gabungkan batas atas yang paling ketat."""
    text = _instruction_text(message)
    values: dict[str, int] = {}

    def store(key: str, value: int) -> None:
        if key == "versions" or key not in values:
            values[key] = value
        elif key == "min_words":
            values[key] = max(values[key], value)
        else:
            values[key] = min(values[key], value)

    range_patterns = (
        r"\b(" + _NUMBER + r")\s*[–—-]\s*(" + _NUMBER + r")\s+(?:kata|words?)\b",
        r"\b(?:antara|between)\s+(" + _NUMBER + r")\s+(?:dan|and)\s+(" + _NUMBER + r")\s+(?:kata|words?)\b",
    )
    for pattern in range_patterns:
        for match in re.finditer(pattern, text, re.IGNORECASE):
            store("min_words", _number_value(match.group(1)))
            store("max_words", _number_value(match.group(2)))

    word_patterns = (
        r"\b(?:maksimal|maksimum|maks\.?|paling\s+banyak|tidak\s+lebih\s+dari|at\s+most|no\s+more\s+than|maximum|max\.?)\s+(" + _NUMBER + r")\s+(?:kata|words?)\b",
        r"≤\s*(" + _NUMBER + r")\s+(?:kata|words?)\b",
        r"\b(?:in|dalam)\s+(" + _NUMBER + r")\s+(?:kata|words?)\b",
        r"\b(" + _NUMBER + r")\s+(?:kata|words?)\s+(?:saja|maksimal|maximum|at\s+most)\b",
    )
    for pattern in word_patterns:
        for match in re.finditer(pattern, text, re.IGNORECASE):
            store("max_words", _number_value(match.group(1)))
    # AB-03-07: "tidak boleh kurang dari N kata" / "not fewer than N words" = MINIMUM, bukan batas atas; juga "minimal"/"at least".
    negated_less = (
        r"\b(?:tidak\s+(?:boleh\s+)?|jangan\s+|bukan\s+|not\s+(?:be\s+)?|no\s+|never\s+)(?:kurang\s+dari|less\s+than|fewer\s+than)\s+(" + _NUMBER + r")\s+(?:kata|words?)\b"
    )
    for match in re.finditer(negated_less, text, re.IGNORECASE):
        store("min_words", _number_value(match.group(1)))
    min_patterns = (
        r"\b(?:minimal|minimum|min\.?|paling\s+sedikit|setidaknya|sekurang-kurangnya|at\s+least|no\s+fewer\s+than|no\s+less\s+than)\s+(" + _NUMBER + r")\s+(?:kata|words?)\b",
        r"≥\s*(" + _NUMBER + r")\s+(?:kata|words?)\b",
        r"\b(" + _NUMBER + r")\s+(?:kata|words?)\s+(?:atau\s+lebih|ke\s+atas|minimal|or\s+more|at\s+least)\b",
    )
    for pattern in min_patterns:
        for match in re.finditer(pattern, text, re.IGNORECASE):
            store("min_words", _number_value(match.group(1)))
    strict_pattern = (
        r"(?<!tidak )(?<!tidak boleh )(?<!jangan )(?<!bukan )(?<!not )(?<!no )(?<!never )(?<!not be )\b(?:kurang\s+dari|less\s+than|fewer\s+than)\s+("
        + _NUMBER + r")\s+(?:kata|words?)\b"
    )
    for match in re.finditer(strict_pattern, text, re.IGNORECASE):
        store("max_words", _number_value(match.group(1)) - 1)

    patterns = {
        "max_sentences": r"\b(" + _NUMBER + r")\s+(?:buah\s+)?(?:kalimat|sentences?)\b",
        "versions": r"\b(" + _NUMBER + r")\s+(?:versi|variasi|alternatif|versions?|variations?|options?|alternatives?)\b",
    }
    for key, pattern in patterns.items():
        for match in re.finditer(pattern, text, re.IGNORECASE):
            if _describes_input(text[:match.start()]):  # "teks ini 3 kalimat", "berisi 3 alternatif": menerangkan bahan, bukan batas jawaban
                continue
            store(key, _number_value(match.group(1)))
    item_units = r"(?:poin|butir|langkah|points?|bullets?|items?|steps?)"
    item_patterns = (
        r"\b(?:paling\s+banyak|maksimal|maksimum|maks\.?|tidak\s+lebih\s+dari|hanya|cukup|dalam|at\s+most|no\s+more\s+than|maximum|max\.?|in|only)\s+(" + _NUMBER + r")\s+" + item_units + r"\b",
        r"\b(" + _NUMBER + r")\s+" + item_units + r"\s+saja\b",
    )
    for pattern in item_patterns:
        for match in re.finditer(pattern, text, re.IGNORECASE):
            store("max_items", _number_value(match.group(1)))
    return ExplicitLimits(**values)


def count_words(md: str) -> int:
    """Token prosa m5: tanda hubung/apostrof/desimal tetap satu kata."""
    prose = strip_math_and_code(md).replace("**", "").replace("__", "")
    return len(_WORD.findall(prose))


def count_sentences(md: str) -> int:
    """Hitung segmen prosa tidak kosong yang dipisah titik/tanya/seru."""
    # Titik desimal/ribuan di antara angka ("3.5", "1.000") bukan akhir kalimat (AB-03-07).
    prose = re.sub(r"(?<=\d)[.,](?=\d)", "", strip_math_and_code(md))
    return sum(bool(part.strip()) for part in re.split(r"[.!?]+", prose))


def _structure(md: str) -> tuple[list[tuple[int, str]], list[tuple[int, bool, str]], list[str]]:
    """Metadata struktur ringan untuk heading, daftar, dan label versi."""
    headings: list[tuple[int, str]] = []
    items: list[tuple[int, bool, str]] = []
    label_lines: list[str] = []
    lines = strip_math_and_code(md).splitlines()
    for index, line in enumerate(lines):
        heading = _HEADING.match(line)
        item = _LIST.match(line)
        if heading:
            content = re.sub(r"\s+#+\s*$", "", heading.group(2)).strip()
            headings.append((len(heading.group(1)), content))
            label_lines.append(content)
        elif item:
            content = item.group(3)
            items.append((len(item.group(1).expandtabs(4)), bool(re.fullmatch(r"\d+[.)]", item.group(2))), content))
            label_lines.append(content)
        else:
            if index + 1 < len(lines) and line.strip():
                marker = lines[index + 1]
                if re.fullmatch(r" {0,3}=+[ \t]*", marker):
                    headings.append((1, line.strip()))
                elif re.fullmatch(r" {0,3}-+[ \t]*", marker):
                    headings.append((2, line.strip()))
            label_lines.append(line)
    return headings, items, label_lines


def _top_level_items(items: list[tuple[int, bool, str]]) -> list[tuple[int, bool, str]]:
    if not items:
        return []
    minimum_indent = min(item[0] for item in items)
    return [item for item in items if item[0] == minimum_indent]


def count_versions(md: str) -> int:
    """Utamakan label versi, lalu heading bernomor atau daftar bernomor."""
    headings, items, label_lines = _structure(md)
    labelled = sum(bool(_VERSION_LABEL.match(line) or _BOLD_VERSION_LABEL.match(line)) for line in label_lines)
    labelled += sum(
        bool(_VERSION_HEADING.match(text))
        and not bool(_VERSION_LABEL.match(text) or _BOLD_VERSION_LABEL.match(text))
        for _, text in headings
    )
    if labelled:
        return labelled
    numbered = [(level, text) for level, text in headings if _NUMBERED_HEADING.match(text)]
    if numbered:
        minimum_level = min(level for level, _ in numbered)
        return sum(level == minimum_level for level, _ in numbered)
    numbered_items = sum(item[1] for item in _top_level_items(items))
    if numbered_items:
        return numbered_items
    return len(_top_level_items(items)) if len(_top_level_items(items)) >= 2 else 0  # AB-03-07: versi ditulis sebagai bullet ("- ...", "* ...") juga dihitung


def count_items(md: str) -> int:
    """Hitung item daftar pada indentasi terendah, tanpa anak daftar."""
    _, items, _ = _structure(md)
    return len(_top_level_items(items))


def check_limits(answer: str, limits: ExplicitLimits) -> list[str]:
    """Kode pelanggaran beserta angka aktual/batas, dengan urutan stabil."""
    violations: list[str] = []
    word_count = count_words(answer) if limits.max_words is not None or limits.min_words is not None else 0
    checks = (
        ("max_words", word_count, limits.max_words, "max"),
        ("min_words", word_count, limits.min_words, "min"),
        ("max_sentences", count_sentences(answer) if limits.max_sentences is not None else 0, limits.max_sentences, "max"),
        ("versions", count_versions(answer) if limits.versions is not None else 0, limits.versions, "exact"),
        ("max_items", count_items(answer) if limits.max_items is not None else 0, limits.max_items, "max"),
    )
    for code, actual, limit, direction in checks:
        if limit is None:
            continue
        violated = actual != limit if direction == "exact" else actual < limit if direction == "min" else actual > limit
        if violated:
            violations.append(f"{code}: actual={actual}, limit={limit}")
    return violations
