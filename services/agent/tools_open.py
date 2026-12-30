"""Tool ``open`` (31e.7a, profil ``lean``): panduan sebuah fitur, dan nama tool untuk kelompok tool. Hanya-baca, tanpa kartu.

Teksnya ada di ``agent_context/rules/guides/``. Fitur yang tersedia diikat per giliran (``bind``) dari tool yang benar-benar ditawarkan,
sehingga Plan, kebijakan Bot, dan incognito ikut menyaring tanpa daftar izin kedua. Nama lain apa pun dijawab sama.

Dua daftar (31e.8c2): ``offered`` = yang BOLEH dipakai (jangkauan ``find``/``use_tool``); ``narrow`` = yang DIDEKLARASIKAN ke model
(tool inti, fitur yang disiapkan kata kunci atau pernah dibuka, dan tool milik mode giliran). Yang tidak dideklarasikan tidak dilarang.
"""

from __future__ import annotations

import dataclasses
import json
from typing import AbstractSet, Callable, Iterable, Optional

import run_context
import tool_registry
from agent_context import loader, selector
from providers.tools import FunctionDeclaration, Tool

ARTIFACT_GUIDES = ("chart", "function-plot", "diagram", "document", "mini-app", "quiz", "recipe", "steps", "comparison", "kpi", "progress")
MESSAGING_CHANNELS = frozenset({"telegram", "whatsapp", "email"})  # kanal ini tidak menampilkan artifact
_CORE = frozenset(name for name, row in tool_registry.TOOLS.items() if row.core)
# Ditambahkan oleh mode giliran dan diperintahkan ke model di prompt-nya, jadi dihitung sebagai disiapkan.
_MODE_TOOLS = frozenset((*tool_registry.marked("mode_shown"), *tool_registry.RENDER_TOOL_NAMES))

OPEN_DECLARATION = FunctionDeclaration(
    name="open",
    description="Open a feature listed under Features: returns how to use it and the schemas of its tools. Call it before answering with that feature.",
    parameters={
        "type": "OBJECT",
        "properties": {"name": {"type": "STRING", "description": "The feature name exactly as listed."}},
        "required": ["name"],
    },
)
OPEN_TOOL = Tool(function_declarations=[OPEN_DECLARATION])


def available(tool_names: Iterable[str], channel: str) -> dict[str, tuple[str, ...]]:
    """Fitur giliran ini -> tool-nya yang ditawarkan (kosong = panduan saja), berurutan seperti daftarnya."""
    offered = set(tool_names)
    features = {
        feature: tuple(name for name in tools if name in offered)
        for feature, tools in tool_registry.FEATURE_TOOLS.items()
        if offered.intersection(tools)
    }
    if channel not in MESSAGING_CHANNELS:
        features.update((feature, ()) for feature in ARTIFACT_GUIDES)
    return features


def prompt_block(features: Iterable[str]) -> str:
    """``core/find`` diikuti satu baris per fitur; '' bila tidak ada fitur."""
    lines = [f"- {name}: {loader.RULES[f'guides/{name}'].summary}" for name in features]
    return "\n".join([loader.text("core/find"), *lines]) if lines else ""


def prepared_block(prepared: Iterable[str], features: dict[str, tuple[str, ...]]) -> str:
    """Panduan yang disiapkan kata kunci (31e.7b), supaya model tidak perlu memanggil ``open``; '' bila tidak ada."""
    parts = []
    for name in prepared:
        tools = f"\nTools: {', '.join(features[name])}" if features[name] else ""
        parts.append(f"## {name}\n{loader.text(f'guides/{name}')}{tools}")
    if any(name in ARTIFACT_GUIDES for name in prepared):
        parts.append(loader.text("guides/artifact"))
    return "\n\n".join([loader.text("lean/prepared"), *parts]) if parts else ""


def bind(tools: Iterable[Tool]) -> None:
    """Catat fitur yang boleh dibuka, dan tool yang ditawarkan (katalog ``find``), pada giliran berjalan (ikut tersalin ke utas pemanggil tool)."""
    context = run_context.current()
    offered = tuple(tools)
    features = available([d.name for tool in offered for d in tool.function_declarations or []], context.channel)
    run_context.set_current(dataclasses.replace(context, features=features, offered=offered))


def _opened(rows: Callable, conversation_id: str) -> list[str]:
    """Fitur yang pernah dibuka di percakapan ini, dibaca dari jejak aktivitas pesan (tanpa kolom baru)."""
    names = []
    for row in rows("SELECT tool_activity FROM messages WHERE conversation_id = ? AND tool_activity LIKE '%\"open\"%'", (conversation_id,)):
        for item in row["tool_activity"] or []:
            if item.get("name") != "open":
                continue
            try:
                feature = json.loads(item.get("input_summary") or "")["name"]
            except (ValueError, KeyError, TypeError):
                continue
            if isinstance(feature, str):
                names.append(feature)
    return names


def turn_names(message: str, conversation_id: Optional[str], interview: bool, rows: Callable) -> frozenset[str]:
    """Nama yang layak dideklarasikan pada giliran ini; panggil sesudah ``bind``. ``narrow`` yang mengiris dengan yang boleh.

    ``rows`` = ``store.db.rows``, dioper pemanggil supaya modul ini tidak masuk siklus impor.
    """
    features = run_context.current().features
    wanted = selector.select(message, features) if run_context.current_origin() == run_context.ORIGIN_OWNER else []
    if conversation_id:
        wanted = [*wanted, *_opened(rows, conversation_id)]
    names = _CORE | _MODE_TOOLS | {name for feature in wanted for name in features.get(feature, ())}
    return names | {"propose_bot_config"} if interview else names


def narrow(tools: Iterable[Tool], names: Optional[AbstractSet[str]]) -> list[Tool]:
    """Deklarasi untuk model: ``tools`` (yang boleh) diiris ``names``; ``None`` = semua (kartu yang disimpan sebelum daftar ini ada)."""
    shown = list(tools)
    if names is not None:
        shown = [Tool(function_declarations=kept) for tool in shown if (kept := [d for d in tool.function_declarations or [] if d.name in names])]
    run_context.current().outcome[tool_registry.SHOWN_KEY] = sorted(d.name for tool in shown for d in tool.function_declarations or [])
    return shown


def dispatch(name: str, args: dict) -> tuple[dict, None]:
    context = run_context.current()
    feature = args.get("name")
    if context.subagent or not isinstance(feature, str) or feature not in context.features:
        return {"error": "unknown_feature", "message": "No feature with that name is available."}, None
    guide = loader.text(f"guides/{feature}")
    if feature in ARTIFACT_GUIDES:
        return {"feature": feature, "guide": f"{guide}\n\n{loader.text('guides/artifact')}"}, None
    tools = list(context.features[feature])
    if not tools:
        return {"feature": feature, "guide": guide, "tools": tools}, None
    # Deklarasi tidak berubah di tengah giliran (cache prompt tetap), jadi skemanya ikut di balasan.
    declarations = {d.name: d for tool in context.offered for d in tool.function_declarations or []}
    return {"feature": feature, "guide": guide, "tools": tools,
            "how_to_run": "Call a tool by name if it is listed for you, otherwise use_tool(name, arguments).",
            "parameters": {n: {**declarations[n].json_schema, "description": declarations[n].description} for n in tools if n in declarations}}, None
