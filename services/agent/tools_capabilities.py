"""Tool ``capabilities_overview`` (sub-fase "kemampuan diri", sebelum 14b): gambaran terstruktur tentang apa yang Works dan agent ini bisa lakukan, SEKARANG.

Tujuan: model dapat menjawab "pekerjaan ini butuh subagen/tool/skill seperti apa, dan mana yang belum ada?" tanpa menebak dan tanpa membaca kode Works. Hanya baca:
tidak memasang, menyetujui, atau mengubah apa pun, tanpa jalur berkas, perintah server, rahasia, atau isi skrip. Hanya untuk model utama (bukan subagen).
Teks dari pihak ketiga (deskripsi skill, server, plugin, katalog) dipotong dan hasilnya ditandai data tidak tepercaya.
"""

from __future__ import annotations

from typing import Any

import run_context
import untrusted
from providers.tools import FunctionDeclaration, Tool

SECTIONS = ("all", "tools", "skills", "mcp", "plugins", "subagents", "catalog", "rules")
TEXT_LIMIT = 140
LIST_LIMIT = 60

CAPABILITIES_OVERVIEW = FunctionDeclaration(
    name="capabilities_overview",
    description=(
        "Gambaran kemampuan Works saat ini: tool bawaan (tingkat izin, apakah butuh kartu persetujuan, boleh dipakai subagen), skill, server MCP, plugin yang terpasang, "
        "profil subagen beserta batas jumlah dan tool-nya, dan item katalog yang BELUM terpasang (hanya pemilik yang bisa memasangnya). "
        "Pakai ini saat pengguna bertanya apa yang bisa kamu kerjakan, subagen seperti apa yang cocok untuk suatu pekerjaan, atau kemampuan apa yang kurang, "
        "dan juga sendiri ketika kamu buntu atau perlu tahu tool, skill, atau subagen apa yang ada sebelum menyatakan sesuatu tidak bisa dikerjakan. "
        "Hanya untuk melihat; tidak memasang atau mengubah apa pun."
    ),
    parameters={
        "type": "OBJECT",
        "properties": {"section": {"type": "STRING", "description": "Bagian yang diminta: all (bawaan), tools, skills, mcp, plugins, subagents, catalog, atau rules."}},
    },
)
CAPABILITIES_TOOL = Tool(function_declarations=[CAPABILITIES_OVERVIEW])
CAPABILITIES_TOOL_NAMES = {"capabilities_overview"}

RULES = (
    "Tool yang mengubah sesuatu (tulis berkas, shell, kirim pesan, jadwal, browser, MCP berefek samping) selalu lewat kartu persetujuan pengguna kecuali pengguna menyetujui sesi atau mode Auto mengizinkannya; blocklist keras tidak bisa dilewati siapa pun.",
    "Subagen tidak pernah lebih longgar dari agen utama, tidak bisa membuat subagen lagi, dan aksi berisiko dikembalikan ke induk sebagai usulan untuk disetujui pengguna.",
    "Agen tidak bisa memasang atau menyetujui skill, MCP, atau plugin; pengguna yang menekan Install dan Approve di Knowledge > Catalog.",
    "Kanal Email dan WhatsApp tidak punya mode Auto; Email tidak bisa menjalankan shell dan persetujuan tidak bisa dijawab lewat email; shell lewat WhatsApp selalu butuh kartu persetujuan (balas angka 1 atau 2).",
    "Mode Plan hanya membaca dan meneliti; mode Auto hanya untuk aksi di folder yang diizinkan, berisiko rendah, dan tanpa jaringan.",
)


def available() -> bool:
    return True


def _cut(value: Any) -> str:
    text = " ".join(str(value or "").split())
    return text if len(text) <= TEXT_LIMIT else text[: TEXT_LIMIT - 1] + "…"


def _tools() -> dict[str, Any]:
    import approval_policy
    import subagents
    import tool_registry
    import tools_local

    cards = set(approval_policy.APPROVAL_TOOLS)
    selectable = {name: meta for name, meta in subagents.STATIC_TOOLS.items()}
    locked = tool_registry.locked_reasons()
    return {
        "need_approval_card": sorted(cards),
        "tier": {name: tier for name, tier in sorted(tools_local.TIERS.items())},
        "subagent_can_use": [{"name": name, "tier": meta.get("tier"), "card": bool(meta.get("approval")), "does": _cut(meta.get("description"))} for name, meta in sorted(selectable.items())],
        "locked_for_subagents": {name: _cut(reason) for name, reason in sorted(locked.items())},
        "note": "Daftar lengkap tool yang ditawarkan ke model ada di deklarasi tool pada percakapan ini; bagian ini menjelaskan izin dan batasnya.",
    }


def _skills() -> dict[str, Any]:
    import skills_store

    rows = skills_store.list_skills()
    out = []
    for row in rows[:LIST_LIMIT]:
        try:
            unmet = [f"{u.get('kind')}:{u.get('name')}" for u in skills_store.requirements_status(row)["unmet"]]
        except Exception:  # noqa: BLE001 - gambaran tidak boleh gagal karena satu skill
            unmet = []
        out.append({"name": row["name"], "does": _cut(row["description"]), "enabled": bool(row["enabled"]) and not row["tampered"], "unmet_requirements": unmet, "used": row.get("use_count", 0)})
    return {"installed": out, "total": len(rows)}


def _mcp() -> dict[str, Any]:
    import mcp_manager
    from store import mcp as mcp_store

    runtime = {item["id"]: item for item in mcp_manager.manager.status()}
    servers = []
    for server in mcp_store.list_servers()[:LIST_LIMIT]:
        live = runtime.get(server["id"], {})
        servers.append({"id": server["id"], "status": server["status"], "transport": server["transport"], "trusted_read_only": server.get("trust") == "read", "connected": bool(live.get("connected")), "tools": live.get("tools", 0), "missing_env": mcp_manager.missing_env(server)})
    return {"servers": servers, "note": "Tool MCP yang bukan hanya-baca selalu lewat kartu; tool dari server yang tidak tersambung tidak tersedia."}


def _plugins() -> dict[str, Any]:
    import plugin_store

    return {"installed": [{"name": plugin["name"], "version": plugin["version"], "does": _cut(plugin["description"]), "skills": len(plugin["installed_skills"]), "mcp_servers": len(plugin["installed_servers"])} for plugin in plugin_store.list_plugins()[:LIST_LIMIT]]}


def _subagents() -> dict[str, Any]:
    import subagents
    from store import subagents as store

    settings = store.get_settings()
    profiles = []
    for profile in store.list_enabled_profiles():  # profil yang dimatikan pemilik tidak ditawarkan ke model
        profiles.append(
            {
                "id": profile["id"],
                "does": _cut(profile["description"] or profile["name"]),
                "tools": list(profile["tools"]),
                "skills": list(profile["skills"]),
                "limits": {"seconds": profile["max_seconds"], "steps": profile["max_steps"], "result_chars": profile["max_result_chars"]},
                "warnings": [w["message"] for w in subagents.profile_warnings(profile)][:3],
            }
        )
    return {
        "enabled": bool(settings["enabled"]),
        "limits": {
            "parallel_at_once": settings["max_parallel"],
            "per_task": settings["max_per_task"],
            "per_delegate_call": settings["max_items_per_call"],
            "tokens_per_subagent": settings["max_tokens_per_subagent"] or "no limit",
            "tokens_per_task": settings["max_tokens_per_task"] or "no limit",
        },
        "profiles": profiles,
        "note": "Pengguna bisa membuat profil baru di Settings > Subagents: pilih tool dan skill yang sempit untuk satu peran. Subagen tidak bisa membuat subagen lagi.",
    }


def _catalog() -> dict[str, Any]:
    import curated_catalog

    try:
        items = curated_catalog.listing()
    except curated_catalog.CuratedError:
        return {"available_to_install": [], "note": "The recommended list could not be read."}
    pending = [
        {"id": item["id"], "kind": item["kind"], "does": _cut(item.get("summary")), "tier": item["tier"], "state": item["state"], "needs": [need.get("name") for need in item.get("unmet", [])]}
        for item in items
        if item["state"] in ("available", "queued", "new")
    ]
    return {"not_installed_yet": pending[:LIST_LIMIT], "note": "Hanya pengguna yang dapat memasang: Knowledge > Catalog > Recommended > Install, lalu Approve. Sebut item ini sebagai saran, bukan sebagai sesuatu yang bisa kamu lakukan."}


BUILDERS = {"tools": _tools, "skills": _skills, "mcp": _mcp, "plugins": _plugins, "subagents": _subagents, "catalog": _catalog}


def overview(section: str = "all") -> dict[str, Any]:
    names = list(BUILDERS) if section == "all" else [section]
    result: dict[str, Any] = {}
    for name in names:
        try:
            result[name] = BUILDERS[name]()
        except Exception as exc:  # noqa: BLE001 - satu bagian rusak tidak menggagalkan yang lain
            result[name] = {"error": type(exc).__name__}
    if section in ("all", "rules"):
        result["rules"] = list(RULES)
    return result


def dispatch_capabilities_tool_call(name: str, args: dict[str, Any]) -> tuple[dict[str, Any], None]:
    if name != "capabilities_overview":
        return {"error": "unknown_tool", "message": f"Unknown tool: {name}"}, None
    if run_context.current().subagent:
        return {"error": "not_available", "message": "Subagents cannot read the capability overview."}, None
    section = str((args or {}).get("section") or "all").lower()
    if section not in SECTIONS:
        return {"error": "invalid_arguments", "message": f"section must be one of: {', '.join(SECTIONS)}."}, None
    return untrusted.mark(overview(section), "capabilities"), None  # deskripsi skill/server/plugin berasal dari pihak ketiga
