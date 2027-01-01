"""Tool ``find`` (31e.8b) dan ``use_tool`` (31e.8c1), §4.6, profil ``lean``: cari di katalog ``registry``, lalu jalankan yang tidak tampil.

``use_tool`` hanya diurai di sini (``resolve``); sesudahnya semua penjaga bekerja pada nama dan argumen tool sebenarnya.
Yang diperingkat hanya katalog yang sudah disaring (Bot, mode, kanal), jadi entri terlarang dijawab persis seperti entri yang tidak ada.
Modul lapisan bawah: tidak boleh mengimpor ``registry`` atau ``mcp_manager`` (lingkaran impor); katalognya disuntikkan ``main`` ke ``catalog``.
"""

from __future__ import annotations

import re
from typing import Any, Callable, Iterable

import run_context
import tool_registry
import untrusted
from providers.tools import FunctionDeclaration, Tool

DEFAULT_LIMIT, MAX_LIMIT, MAX_SENTENCE = 8, 10, 160
HINT = "Guides: open(name). Skills: use_skill(name). Tools: call by name if listed, otherwise use_tool(name, arguments); wrong arguments return the tool's schema."
_STOP = frozenset("a an and at be by for from in is it me my of on or the this that to with yang dan di ke ini itu untuk dengan saya tolong".split())

# ``registry.build`` dan ``registry.reachable``, disuntikkan ``main``; tanpa itu ``find`` tidak menemukan dan ``use_tool`` tidak menjalankan apa pun.
catalog: Callable[[Iterable[Any]], list[Any]] = lambda offered: []
reachable: Callable[[Iterable[Any]], dict[str, Any]] = lambda offered: {}

# Tidak boleh lewat ``use_tool``: dirinya, pintu MCP yang lain, dan kartu tanya (jeda giliran dipasangkan dengan nama panggilan model).
_NOT_THROUGH = frozenset(tool_registry.marked("not_via_use_tool"))
# Satu jawaban untuk nama tak dikenal dan yang tidak diizinkan, supaya keberadaan tool terlarang tidak bocor.
_UNAVAILABLE = {"error": "tool_unavailable", "message": "No tool with that name is available to you. Use find to see what is."}
_TYPES = {"string": str, "integer": int, "number": (int, float), "boolean": bool, "array": list, "object": dict}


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

USE_DECLARATION = FunctionDeclaration(
    name="use_tool",
    description="Run a tool that is not listed for you, by the exact name find returns. Same permissions and approval cards as calling it directly.",
    parameters={
        "type": "OBJECT",
        "properties": {
            "name": {"type": "STRING", "description": "Exact tool name."},
            "arguments": {"type": "OBJECT", "description": "The tool's arguments. If they are wrong, the answer shows the tool's schema."},
        },
        "required": ["name"],
    },
)
USE_TOOL = Tool(function_declarations=[USE_DECLARATION])


def matches(value: Any, schema: Any) -> bool:
    """Tipe dan kunci wajib menurut JSON Schema. shortcut: tanpa enum/anyOf/batas; penangan tool tetap memeriksa nilainya sendiri."""
    if not isinstance(schema, dict) or (value is None and schema.get("nullable")):
        return True
    kind = schema.get("type")
    if not isinstance(kind, str) or kind not in _TYPES:
        return True
    if isinstance(value, bool):
        return kind == "boolean"
    if kind == "integer" and isinstance(value, float):
        return value.is_integer()
    if not isinstance(value, _TYPES[kind]):
        return False
    if kind == "array":
        return all(matches(item, schema.get("items")) for item in value)
    if kind == "object":
        required, properties = schema.get("required"), schema.get("properties")
        required = required if isinstance(required, list) else []  # skema MCP ditulis pihak ketiga: bentuk aneh tidak boleh menjatuhkan giliran
        properties = properties if isinstance(properties, dict) else {}
        return all(key in value for key in required) and all(
            matches(item, properties.get(key)) for key, item in value.items() if item is not None or key in required)
    return True


def resolve(args: Any, offered: Iterable[Any]) -> tuple[str, dict, dict | None]:
    """Argumen ``use_tool`` -> (nama, argumen, None) tool sebenarnya, atau ("", {}, penolakan). Tidak menjalankan apa pun."""
    args = args if isinstance(args, dict) else {}
    name = args.get("name")
    declarations = reachable(offered) if isinstance(name, str) and name not in _NOT_THROUGH else {}
    if not declarations or name not in declarations:
        return "", {}, dict(_UNAVAILABLE)
    arguments = args.get("arguments")
    arguments = {} if arguments is None else arguments
    schema = declarations[name].json_schema
    if isinstance(arguments, dict) and matches(arguments, schema):
        return name, arguments, None
    refusal = {"error": "invalid_arguments", "message": f"Nothing ran. Call use_tool again with arguments that fit the schema of {name}.", "parameters": schema}
    # Skema tool MCP ditulis pihak ketiga.
    return "", {}, refusal if name in tool_registry.TOOLS else untrusted.mark(refusal, "catalog")


def unwrap(call: dict, offered: Iterable[Any]) -> dict:
    """Panggilan model ``use_tool`` -> dict baru bernama tool aslinya. ``call_name`` = nama untuk part hasil (provider memasangkan lewat nama)."""
    if call["name"] != "use_tool":
        return call
    name, args, refusal = resolve(call.get("args"), offered)
    if refusal is not None:
        return {**call, "refusal": refusal}
    return {**call, "name": name, "args": args, "call_name": "use_tool"}


def as_open(call: dict, offered: Iterable[Any], declared: Iterable[str]) -> dict:
    """31e.7d: panggilan bernama FITUR yang bukan tool (``progress``, ``skill``), langsung atau lewat ``use_tool``, = ``open`` fitur itu.

    Hanya bila ``open`` dideklarasikan dan fiturnya boleh dipakai giliran ini; selain itu panggilan tetap apa adanya,
    sehingga dijawab seperti nama tak dikenal. Sesudahnya ``open`` melewati penjaga yang sama seperti biasa.
    """
    name = call["name"]
    if name == "use_tool":
        args = call.get("args")
        name = args.get("name") if isinstance(args, dict) else None
    if not isinstance(name, str) or "open" not in declared or name not in run_context.current().features:
        return call
    if name in tool_registry.TOOLS or name in declared or name in reachable(offered):  # tool sungguhan menang
        return call
    return {**call, "name": "open", "args": {"name": name}, "call_name": call["name"]}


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
