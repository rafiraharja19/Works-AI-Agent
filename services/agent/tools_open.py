"""Tool ``open`` (31e.7a, profil ``lean``): panduan sebuah fitur, dan nama tool untuk kelompok tool. Hanya-baca, tanpa kartu.

Teksnya ada di ``agent_context/rules/guides/``. Fitur yang tersedia diikat per giliran (``bind``) dari tool yang benar-benar ditawarkan,
sehingga Plan, kebijakan Bot, dan incognito ikut menyaring tanpa daftar izin kedua. Nama lain apa pun dijawab sama.
"""

from __future__ import annotations

import dataclasses
from typing import Iterable

import run_context
import tool_registry
from agent_context import loader
from providers.tools import FunctionDeclaration, Tool

ARTIFACT_GUIDES = ("chart", "function-plot", "diagram", "document", "mini-app", "quiz", "recipe", "steps", "comparison", "kpi", "progress")
MESSAGING_CHANNELS = frozenset({"telegram", "whatsapp", "email"})  # kanal ini tidak menampilkan artifact

OPEN_DECLARATION = FunctionDeclaration(
    name="open",
    description="Open a feature listed under Features: returns how to use it and the names of its tools. Call it before answering with that feature.",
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


def dispatch(name: str, args: dict) -> tuple[dict, None]:
    context = run_context.current()
    feature = args.get("name")
    if context.subagent or not isinstance(feature, str) or feature not in context.features:
        return {"error": "unknown_feature", "message": "No feature with that name is available."}, None
    guide = loader.text(f"guides/{feature}")
    if feature in ARTIFACT_GUIDES:
        return {"feature": feature, "guide": f"{guide}\n\n{loader.text('guides/artifact')}"}, None
    return {"feature": feature, "guide": guide, "tools": list(context.features[feature])}, None
