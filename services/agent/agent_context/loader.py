"""Membaca semua berkas aturan ``rules/**/*.md`` sekali saat Works mulai.

Berkas rusak = ``RuleError`` saat diimpor; berkas yang hilang = ``RuleError`` pada pemakai pertamanya
(``prompt_builder`` mengambil semua teksnya saat diimpor, jadi Works berhenti saat mulai).
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from pathlib import Path
from typing import Mapping, Optional

RULES_DIR = Path(__file__).resolve().parent / "rules"
HEADER_FIELDS = frozenset({"name", "summary", "keywords", "max_tokens"})
PLACEHOLDERS = frozenset(
    {"bot_name", "bot_role", "clarify_policy", "content", "count", "error", "failed_code", "language", "path", "step", "steps", "system", "team_name", "warning"}
)
_PLACEHOLDER_RE = re.compile(r"(?<!@)\{([a-z_]+)\}")  # "{" JSON biasa tidak cocok, juga "@{id}" LaTeX calc


class RuleError(RuntimeError):
    """Berkas aturan hilang, rusak, atau memakai isian yang tidak diizinkan."""


@dataclass(frozen=True)
class Rule:
    name: str
    summary: str
    body: str
    keywords: tuple[str, ...] = ()
    max_tokens: Optional[int] = None


def _parse(path: Path) -> Rule:
    def fail(reason: str) -> RuleError:
        return RuleError(f"berkas aturan rusak: {path}: {reason}")

    try:
        text = path.read_text(encoding="utf-8-sig")  # read_text mengubah CRLF menjadi LF
    except (OSError, UnicodeDecodeError) as exc:
        raise fail(str(exc)) from exc
    head, closed, body = text.removeprefix("---\n").partition("\n---\n")
    if not text.startswith("---\n") or not closed:
        raise fail("kepala berkas harus diapit dua baris ---")
    fields: dict[str, str] = {}
    for line in head.split("\n"):
        key, colon, value = line.partition(":")
        if not colon or key not in HEADER_FIELDS or key in fields:
            raise fail(f"baris kepala tidak diizinkan: {line!r}")
        fields[key] = value.strip()
    if fields.get("name") != path.stem:
        raise fail(f"name harus sama dengan nama berkas ({path.stem})")
    if not fields.get("summary"):
        raise fail("summary wajib diisi")
    keywords = fields.get("keywords", "[]")
    if not (keywords.startswith("[") and keywords.endswith("]")):
        raise fail("keywords harus berbentuk [a, b]")
    max_tokens = fields.get("max_tokens")
    if max_tokens is not None and not max_tokens.isdigit():
        raise fail("max_tokens harus bilangan bulat")
    body = body.removesuffix("\n")
    if not body.strip():
        raise fail("isi kosong")
    unknown = sorted(set(_PLACEHOLDER_RE.findall(body)) - PLACEHOLDERS)
    if unknown:
        raise fail("isian tidak diizinkan: " + ", ".join(unknown))
    return Rule(
        name=fields["name"],
        summary=fields["summary"],
        body=body,
        keywords=tuple(word.strip() for word in keywords[1:-1].split(",") if word.strip()),
        max_tokens=None if max_tokens is None else int(max_tokens),
    )


def load_rules(root: Path = RULES_DIR) -> dict[str, Rule]:
    """Kunci = jalur relatif tanpa ``.md``, mis. ``classic/base``."""
    if not root.is_dir():
        raise RuleError(f"folder aturan tidak ditemukan: {root}")
    return {path.relative_to(root).with_suffix("").as_posix(): _parse(path) for path in sorted(root.rglob("*.md"))}


RULES: Mapping[str, Rule] = load_rules()


def text(name: str, *, rules: Optional[Mapping[str, Rule]] = None) -> str:
    rule = (RULES if rules is None else rules).get(name)
    if rule is None:
        raise RuleError(f"berkas aturan tidak ditemukan: {name}.md")
    return rule.body


def sent_in(prompt: str, *, lean: bool) -> list[str]:
    """Nama berkas aturan yang teksnya ada di ``prompt``: seluruh potongan tetapnya cocok (31e.7b). Hanya nama."""
    found = []
    for name, rule in RULES.items():
        if name.startswith("classic/") == lean:
            continue
        pieces = [piece.strip() for piece in _PLACEHOLDER_RE.split(rule.body)[::2]]
        if sum(map(len, pieces)) >= 20 and all(piece in prompt for piece in pieces):
            found.append(name)
    return found


def render(name: str, *, rules: Optional[Mapping[str, Rule]] = None, **values: object) -> str:
    """Isi ``{isian}`` dalam satu lintasan, sehingga nilai yang memuat kurung kurawal tidak diisi lagi."""
    body = text(name, rules=rules)
    wanted = set(_PLACEHOLDER_RE.findall(body))
    if wanted != set(values):
        raise RuleError(f"isian {name}.md tidak cocok: perlu {sorted(wanted)}, diberi {sorted(values)}")
    return _PLACEHOLDER_RE.sub(lambda match: str(values[match.group(1)]), body)
