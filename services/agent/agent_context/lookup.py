"""Tool ``find`` (31e.8b, §4.6, profil ``lean``): satu pintu pencarian atas katalog ``registry``. Hanya mencari.

Yang diperingkat hanya katalog yang sudah disaring (Bot, mode, kanal), jadi entri terlarang dijawab persis seperti entri yang tidak ada.
Modul lapisan bawah: tidak boleh mengimpor ``registry`` atau ``mcp_manager`` (lingkaran impor); katalognya disuntikkan ``main`` ke ``catalog``.
"""

from __future__ import annotations

import re
from typing import Any, Callable, Iterable

import run_context
import untrusted
from providers.tools import FunctionDeclaration, Tool

DEFAULT_LIMIT, MAX_LIMIT, MAX_SENTENCE = 8, 10, 160
HINT = "Guides: open(name). Skills: use_skill(name). Tools: call by name; an MCP tool you do not see: tool_describe, then dispatch_action."
_STOP = frozenset("a an and at be by for from in is it me my of on or the this that to with yang dan di ke ini itu untuk dengan saya tolong".split())

# ``registry.build``, disuntikkan ``main``; tanpa itu ``find`` tidak menemukan apa pun.
catalog: Callable[[Iterable[Any]], list[Any]] = lambda offered: []


_SEARCH_SYNONYMS = {
    "cari": ("search", "find", "lookup"), "carikan": ("search", "find"), "temukan": ("find", "search"),
    "baca": ("read", "get", "fetch"), "bacakan": ("read",), "buka": ("open", "read"),
    "tulis": ("write", "create", "save"), "buat": ("create", "make"), "simpan": ("save", "write", "store"),
    "hapus": ("delete", "remove"), "ubah": ("update", "edit", "modify"), "ganti": ("update", "replace"),
    "kirim": ("send", "post"), "daftar": ("list",), "berkas": ("file", "files"), "folder": ("directory", "dir"),
    "direktori": ("directory", "dir"), "pesan": ("message", "send"), "surel": ("email", "mail"), "email": ("mail",),
    "jadwal": ("calendar", "schedule", "event"), "kalender": ("calendar", "event"), "tugas": ("task", "issue", "todo"),
    "basis": ("database", "db"), "data": ("database", "record"), "unduh": ("download", "fetch"), "gambar": ("image", "picture"),
}


def expand_search_tokens(raw: list[str]) -> list[str]:
    """Kata pencarian + padanan; token sangat pendek dibuang, hasil unik dan dibatasi."""
    tokens: list[str] = []
    for token in raw:
        if len(token) <= 1:
            continue
        tokens.append(token)
        tokens.extend(_SEARCH_SYNONYMS.get(token, ()))
    return list(dict.fromkeys(tokens))[:24]


FIND_DECLARATION = FunctionDeclaration(
    name="find",
    description="Search tools, MCP tools, skills and feature guides by a few keywords (English or Indonesian). Returns names only; it does not run or load anything.",
    parameters={
        "type": "OBJECT",
        "properties": {
            "query": {"type": "STRING", "description": "A few keywords, e.g. 'github issue'."},
            "limit": {"type": "INTEGER", "description": f"Results, 1-{MAX_LIMIT} (default {DEFAULT_LIMIT})."},
        },
        "required": ["query"],
    },
)
FIND_TOOL = Tool(function_declarations=[FIND_DECLARATION])


def _words(text: str) -> list[str]:
    return re.findall(r"[^\W_]+", text.lower())


def _score(entry: Any, tokens: list[str]) -> int:
    # Awalan, supaya "remind" menemukan "reminder". shortcut: tanpa kemiripan makna (find_skill punya); tambahkan bila kata kunci sering meleset.
    fields = ((3, _words(f"{entry.name} {entry.server} {entry.plugin}")), (2, _words(entry.keywords)), (1, _words(entry.summary)))
    return sum(max((weight for weight, words in fields if any(w == token or (len(token) > 2 and w.startswith(token)) for w in words)), default=0) for token in tokens)


def _row(entry: Any) -> dict[str, str]:
    origin = f"plugin:{entry.plugin}" if entry.plugin else f"mcp:{entry.server}" if entry.server else entry.origin
    sentence = re.split(r"(?<=[.!?])\s", entry.summary, maxsplit=1)[0]
    return {"name": entry.name, "kind": entry.kind, "origin": origin, "summary": sentence[:MAX_SENTENCE]}


def dispatch(name: str, args: dict) -> tuple[dict, None]:
    context = run_context.current()
    query = args.get("query")
    try:
        limit = max(1, min(int(args.get("limit") or DEFAULT_LIMIT), MAX_LIMIT))
    except (TypeError, ValueError, OverflowError):
        limit = DEFAULT_LIMIT
    found: list[Any] = []
    if not context.subagent and isinstance(query, str):
        tokens = expand_search_tokens([word for word in _words(query) if word not in _STOP])
        scored = [(_score(entry, tokens), entry) for entry in catalog(context.offered)]
        found = [entry for score, entry in sorted(scored, key=lambda p: (-p[0], p[1].kind, p[1].name)) if score][:limit]
    result = {"results": [_row(entry) for entry in found], "hint": HINT}
    return (untrusted.mark(result, "catalog") if any(entry.third_party for entry in found) else result), None
