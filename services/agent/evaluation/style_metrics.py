"""Metrik gaya Markdown deterministik, tanpa impor pipeline atau jaringan."""

from __future__ import annotations

import re
from dataclasses import asdict
from typing import Any

from explicit_limits import (
    count_items,
    count_sentences,
    count_versions,
    count_words,
    parse_limits as parse_explicit_limits,
)

BS = chr(92)
REL = re.compile(
    r"(?<![<>!])=|"
    + re.escape(BS)
    + r"(?:approx|leq|geq|le|ge|neq|Rightarrow|Longrightarrow|iff|sim)(?![A-Za-z])|[<>]"
)
OPS = re.compile(
    r"[+\-*/^]|"
    + re.escape(BS)
    + r"(?:frac|times|cdot|sqrt|ln|log|exp|sum|int|partial|sin|cos|tan|dfrac|left|underbrace)"
)
_FENCE = re.compile(r"^\s*(`{3,}|~{3,})(.*)$")
_HEADING = re.compile(r"^ {0,3}(#{1,6})[ \t]+(.+?)\s*$")
_LIST = re.compile(r"^([ \t]*)([-+*]|\d+[.)])[ \t]+(.*)$")
_REASON = re.compile(
    r"\b(karena|sehingga|maka|jadi|dengan|substitusi\w*|masukkan|kalikan|bagi\w*|"
    r"turunkan|turunan|gunakan|pakai|ambil|dari|bandingkan|jumlahkan|kurangkan|"
    r"selesaikan|faktorkan|sederhanakan|kedua ruas|ruas|definisi|aturan|hukum|"
    r"persamaan|rumus|ganti)\b",
    re.IGNORECASE,
)
_PROGRESS = re.compile(
    r"^(Saya akan|Sejauh ini|Mari kita mulai|Baik, saya akan|Saya sedang|Saya cek dulu)",
    re.IGNORECASE,
)
_CLOSING = re.compile(
    r"((kalau|jika) (kamu|anda) (mau|ingin)|mau saya|"
    r"saya (juga )?bisa (bantu|buatkan|membuat))",
    re.IGNORECASE,
)

_CLOSING_QUESTION = re.compile(
    r"\b(?:apakah|mau(?:kah)?|ingin(?:kah)?|perlu(?:kah)?|bagaimana kalau)\b"
    r"[^?]{0,80}\b(?:saya|aku)\b[^?]*\?",
    re.IGNORECASE,
)
_CLOSING_FORMAT_PREFERENCE = re.compile(
    r"\b(?:lebih suka|lebih nyaman)\b[^?]*\?",
    re.IGNORECASE,
)
_CLOSING_CONDITIONAL = re.compile(
    r"\b(?:jika|kalau|bila|apabila)\b[^.]{0,140}\b(?:saya|aku)\s+"
    r"(?:juga\s+)?(?:bisa|dapat|siap|akan)\s+"
    r"(?:bantu|membantu|buatkan|membuatkan|menyusun|susunkan|memberikan|"
    r"jelaskan|menjelaskan|carikan|membuat)",
    re.IGNORECASE,
)
_CLOSING_INVITATION = re.compile(
    r"\bada (?:hal|pertanyaan) lain\b|\bjangan ragu\b|"
    r"\bsilakan (?:beri ?tahu|tanyakan|bertanya)\b",
    re.IGNORECASE,
)
_CLOSING_MISSING_MATERIAL = re.compile(
    r"\b(?:unggah|tempel|lampirkan|kirim(?:kan)?)\b",
    re.IGNORECASE,
)
_CLOSING_SENTENCE_BOUNDARY = re.compile(
    r"""(?<=[.!?])["'”’»)\]}*_]*\s+""",
    re.IGNORECASE,
)


def strip_math_and_code(md: str) -> str:
    """Hapus isi kode dan rumus; spasi pengganti mencegah penggabungan kata."""
    text = re.sub(r"(`{3,})[\s\S]*?\1", " ", md)
    text = re.sub(r"(`+)[\s\S]*?\1", " ", text)
    text = re.sub(r"\$\$[\s\S]*?\$\$", " ", text)
    text = re.sub(r"\\\[[\s\S]*?\\\]", " ", text)
    text = re.sub(r"\\\([\s\S]*?\\\)", " ", text)
    text = re.sub(r"(?<!\\)\$(?!\$)[^$]*?(?<!\\)\$", " ", text)
    return text


def words(text: str) -> int:
    """Jumlah token prosa; kode, rumus, serta penanda bold tidak dihitung."""
    return count_words(text)


def _display_expression(text: str) -> str | None:
    match = re.fullmatch(r"\s*\$\$([\s\S]*?)\$\$\s*", text)
    if match is None:
        match = re.fullmatch(r"\s*\\\[([\s\S]*?)\\\]\s*", text)
    return match.group(1).strip() if match else None


def _display_at(lines: list[str], start: int) -> tuple[str, int] | None:
    """Kenali display tersendiri, termasuk pembuka/penutup di baris berbeda."""
    first = lines[start].lstrip()
    if first.startswith("$$"):
        closing, offset = "$$", 2
    elif first.startswith(r"\["):
        closing, offset = r"\]", 2
    else:
        return None
    for end in range(start, len(lines)):
        candidate = "\n".join(lines[start : end + 1])
        # Berhenti pada penutup pertama: teks setelahnya berarti bukan blok display.
        if closing in (first[offset:] if end == start else lines[end]):
            expr = _display_expression(candidate)
            return (expr, end + 1) if expr is not None else None
    return None


def _table_at(lines: list[str], start: int) -> bool:
    if start + 1 >= len(lines) or "|" not in lines[start]:
        return False
    delimiter = lines[start + 1].strip().strip("|")
    cells = [cell.strip() for cell in delimiter.split("|")]
    return len(cells) >= 2 and all(re.fullmatch(r":?-{3,}:?", cell) for cell in cells)


def _setext_at(lines: list[str], start: int) -> int | None:
    if start + 1 >= len(lines) or not lines[start].strip():
        return None
    marker = lines[start + 1]
    if re.fullmatch(r" {0,3}=+[ \t]*", marker):
        return 1
    if re.fullmatch(r" {0,3}-+[ \t]*", marker):
        return 2
    return None


def _starts_block(lines: list[str], index: int) -> bool:
    line = lines[index]
    return bool(
        _FENCE.match(line)
        or _HEADING.match(line)
        or _LIST.match(line)
        or _table_at(lines, index)
        or _setext_at(lines, index)
        or _display_at(lines, index)
    )


def segment(md: str) -> list[dict[str, Any]]:
    """Pisahkan Markdown menjadi blok berurutan untuk pengukuran struktur.

    Ini segmenter deterministik, bukan renderer CommonMark. ``text`` pada
    math_display berisi ekspresi tanpa delimiter. Indent daftar disimpan agar
    item bersarang tidak ikut dihitung sebagai item tingkat atas.
    """
    lines = md.splitlines()
    blocks: list[dict[str, Any]] = []
    index = 0
    while index < len(lines):
        line = lines[index]
        if not line.strip():
            index += 1
            continue
        fence = _FENCE.match(line)
        if fence:
            marker = fence.group(1)
            end = index + 1
            while end < len(lines):
                if re.fullmatch(r"\s*" + re.escape(marker[0]) + "{" + str(len(marker)) + r",}\s*", lines[end]):
                    break
                end += 1
            blocks.append(
                {"type": "code", "text": "\n".join(lines[index + 1 : end]), "language": fence.group(2).strip()}
            )
            index = min(end + 1, len(lines))
            continue
        display = _display_at(lines, index)
        if display is not None:
            expression, index = display
            blocks.append({"type": "math_display", "text": expression})
            continue
        heading = _HEADING.match(line)
        if heading:
            text = re.sub(r"\s+#+\s*$", "", heading.group(2)).strip()
            blocks.append({"type": "heading", "level": len(heading.group(1)), "text": text})
            index += 1
            continue
        if _table_at(lines, index):
            end = index + 2
            while end < len(lines) and lines[end].strip() and "|" in lines[end]:
                end += 1
            blocks.append({"type": "table", "text": "\n".join(lines[index:end])})
            index = end
            continue
        item = _LIST.match(line)
        if item:
            indent = len(item.group(1).expandtabs(4))
            text_lines = [item.group(3)]
            end = index + 1
            while end < len(lines) and lines[end].strip():
                continuation_indent = len(lines[end]) - len(lines[end].lstrip(" \t"))
                if continuation_indent <= indent or _starts_block(lines, end):
                    break
                text_lines.append(lines[end].strip())
                end += 1
            blocks.append(
                {
                    "type": "list_item",
                    "text": "\n".join(text_lines),
                    "indent": indent,
                    "ordered": bool(re.fullmatch(r"\d+[.)]", item.group(2))),
                    "marker": item.group(2),
                }
            )
            index = end
            continue
        setext = _setext_at(lines, index)
        if setext is not None:
            blocks.append({"type": "heading", "level": setext, "text": line.strip()})
            index += 2
            continue
        end = index + 1
        while end < len(lines) and lines[end].strip() and not _starts_block(lines, end):
            end += 1
        paragraph = "\n".join(lines[index:end]).strip()
        expression = _display_expression(paragraph)
        blocks.append(
            {"type": "math_display", "text": expression}
            if expression is not None
            else {"type": "paragraph", "text": paragraph}
        )
        index = end
    return blocks


def heading_stats(blocks: list[dict[str, Any]]) -> dict[str, Any]:
    positions = [index for index, block in enumerate(blocks) if block["type"] == "heading"]
    levels: dict[str, int] = {}
    numbered_levels: set[int] = set()
    thin = 0
    thin_short = 0
    for number, position in enumerate(positions):
        block = blocks[position]
        level = int(block["level"])
        levels[str(level)] = levels.get(str(level), 0) + 1
        if re.match(r"^\s*\d+[.)]\s", block["text"]):
            numbered_levels.add(level)
        next_position = positions[number + 1] if number + 1 < len(positions) else len(blocks)
        if next_position - position - 1 <= 2:
            thin += 1
            # AC RULE-035 (keputusan user 2026-10-06): heading tipis = <= 2 blok DAN < 40 kata isi. Bagian berakhir di
            # heading berikutnya yang levelnya sama/lebih tinggi; heading induk yang punya subbagian tidak tipis.
            section_end = next(
                (later for later in positions[number + 1:] if int(blocks[later]["level"]) <= level), len(blocks)
            )
            section = blocks[position + 1:section_end]
            if not any(block["type"] == "heading" for block in section) and (
                sum(words(str(block.get("text") or "")) for block in section) < 40
            ):
                thin_short += 1
    return {
        "headings": len(positions),
        "levels": levels,
        "h1": levels.get("1", 0),
        "thin": thin,
        "thin_short": thin_short,
        "numbered_level_mixed": len(numbered_levels) > 1,
    }


def classify_display(expr: str) -> str:
    """Port persis klasifikasi ekspresi dari spesifikasi Phase 215."""
    e = re.sub(r"\s+", " ", expr)
    e = re.sub(re.escape(BS) + r"(?:boxed|text|mathrm|rm|operatorname)(?![A-Za-z])", "", e)
    e = re.sub(r"(?:" + re.escape(BS) + r"times\s*)?10\^\{?-?\d+\}?", "1", e)
    parts = REL.split(e)
    nrel = len(parts) - 1
    if nrel == 0:
        return "other"
    if nrel >= 2:
        return "step"
    lhs, rhs = parts[0], parts[1].replace("{,}", ",")
    if OPS.search(lhs):
        return "step"
    if OPS.search(rhs):
        if re.fullmatch(r"[\s{}(]*-?\s*[\d.,]+[^+\-*/^=]*", rhs):
            return "data"
        return "step"
    return "data"


def math_layout(blocks: list[dict[str, Any]]) -> dict[str, int]:
    result = {"display": 0, "step": 0, "data": 0, "other": 0, "leadin": 0, "reason": 0, "max_chain": 0}
    for index, block in enumerate(blocks):
        if block["type"] != "math_display":
            continue
        expression = block["text"]
        category = classify_display(expression)
        result["display"] += 1
        result[category] += 1
        result["max_chain"] = max(result["max_chain"], len(REL.split(expression)) - 1)
        previous = blocks[index - 1] if index else None
        if previous is not None and previous["type"] == "paragraph":
            if words(previous["text"]) <= 3:
                result["leadin"] += 1
            if category == "step" and _REASON.search(previous["text"]):
                result["reason"] += 1
    return result


def progress_opener(md: str) -> bool:
    paragraphs = [block["text"] for block in segment(md) if block["type"] == "paragraph"]
    return bool(paragraphs and _PROGRESS.match(paragraphs[0].strip()))


def generic_closing_offer(md: str) -> bool:
    """Deteksi tawaran pada kalimat terakhir dari blok paragraf atau butir terakhir."""
    prose = [
        block["text"]
        for block in segment(md)
        if block["type"] in {"paragraph", "list_item"}
    ]
    if not prose:
        return False
    last_sentence = _CLOSING_SENTENCE_BOUNDARY.split(prose[-1].strip())[-1]
    if _CLOSING_MISSING_MATERIAL.search(last_sentence):
        return False
    return any(
        pattern.search(last_sentence)
        for pattern in (
            _CLOSING,
            _CLOSING_QUESTION,
            _CLOSING_FORMAT_PREFERENCE,
            _CLOSING_CONDITIONAL,
            _CLOSING_INVITATION,
        )
    )


def bold_per_40_words(md: str) -> float:
    """Jumlah span bold per 40 kata prosa (bukan jumlah kata yang dicetak bold)."""
    prose = strip_math_and_code(md)
    bold = re.findall(r"\*\*(?=\S).*?(?<=\S)\*\*|__(?=\S).*?(?<=\S)__", prose, re.DOTALL)
    count = words(md)
    return len(bold) * 40.0 / count if count else 0.0


def star_rating(md: str) -> bool:
    return bool(re.search(r"[⭐★]{2,}", md))


def parse_limits(message: str) -> dict[str, int]:
    return {
        key: value for key, value in asdict(parse_explicit_limits(message)).items()
        if value is not None
    }


def limit_compliance(answer: str, limits: dict[str, int]) -> dict[str, dict[str, Any]]:
    """Kembalikan nilai terukur, batas, dan hasil pemeriksaan setiap batas."""
    values = {
        "max_words": count_words(answer),
        "min_words": count_words(answer),
        "max_sentences": count_sentences(answer),
        "versions": count_versions(answer),
        "max_items": count_items(answer),
    }
    return {
        key: {
            "value": values[key],
            "limit": limit,
            "ok": (values[key] == limit if key == "versions"
                   else values[key] >= limit if key == "min_words"
                   else values[key] <= limit),
        }
        for key, limit in limits.items()
        if key in values
    }


def summarize(md: str, message: str | None = None) -> dict[str, Any]:
    blocks = segment(md)
    limits = parse_limits(message) if message is not None else {}
    return {
        "chars": len(md),
        "words": words(md),
        "heading_stats": heading_stats(blocks),
        "math_layout": math_layout(blocks),
        "progress_opener": progress_opener(md),
        "generic_closing_offer": generic_closing_offer(md),
        "bold_per_40_words": bold_per_40_words(md),
        "star_rating": star_rating(md),
        "limits": limits,
        "limit_compliance": limit_compliance(md, limits),
    }
