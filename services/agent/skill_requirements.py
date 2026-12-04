"""Prasyarat skill (Fase 19.3): apa yang harus ada di komputer ini supaya sebuah skill berguna, dibaca dari SKILL.md dan dicek tanpa menjalankan apa pun.

Format yang dikenali (semuanya hanya DIBACA; tidak ada yang dieksekusi):

* OpenClaw: ``metadata.openclaw.requires.{bins, anyBins, env, config}`` dan ``metadata.openclaw.os``.
* Works (26c.4): ``requires.mcp`` (atau ``metadata.openclaw.requires.mcp``): id connector MCP yang harus tersambung.
* Hermes: ``platforms``, ``required_environment_variables`` (teks atau ``{name: ...}``), ``prerequisites.{commands, env_vars}``, dan ``metadata.hermes.requires_tools``.

``parse`` menghasilkan *spec* (disimpan di ``agent_skills.requirements`` saat disetujui); ``evaluate``/``status`` memeriksa spec itu terhadap komputer ini: program di PATH (``shutil.which``), variabel lingkungan,
Windows termasuk platform yang didukung, dan tool bawaan Works yang disebut. Hasil yang belum terpenuhi memuat alasan dan petunjuk instalasi Windows (winget/scoop), bukan Homebrew. Hasil di-cache 5 menit
per skill dan isi (kecuali ``mcp``, yang selalu dibaca langsung agar sambungan baru segera terlihat); ``recheck`` mengosongkan cache (tombol Recheck). Prasyarat tidak pernah menambah izin; ia hanya menentukan apakah skill ditawarkan ke model.
"""

from __future__ import annotations

import json
import os
import shutil
import time
from pathlib import Path
from typing import Any, Callable, Optional

import skill_format

SPEC_KEYS = ("bins", "any_bins", "env", "os", "tools", "config", "mcp")
TTL_SECONDS = 300
MAX_ITEMS = 40

_OS_NAMES = {"windows": "windows", "win32": "windows", "win": "windows", "macos": "macos", "darwin": "macos", "mac": "macos", "osx": "macos", "linux": "linux"}

# Petunjuk instalasi Windows untuk program yang umum disebut skill. ``install_hints`` milik item katalog menimpa tabel ini.
WINGET_HINTS = {
    "gh": "winget install --id GitHub.cli",
    "git": "winget install --id Git.Git",
    "jq": "winget install --id jqlang.jq",
    "ffmpeg": "winget install --id Gyan.FFmpeg",
    "node": "winget install --id OpenJS.NodeJS.LTS",
    "npx": "winget install --id OpenJS.NodeJS.LTS",
    "npm": "winget install --id OpenJS.NodeJS.LTS",
    "python": "winget install --id Python.Python.3.12",
    "uv": "winget install --id astral-sh.uv",
    "uvx": "winget install --id astral-sh.uv",
    "rg": "winget install --id BurntSushi.ripgrep.MSVC",
    "pandoc": "winget install --id JohnMacFarlane.Pandoc",
    "yt-dlp": "winget install --id yt-dlp.yt-dlp",
    "op": "winget install --id AgileBits.1Password.CLI",
}

_clock: Callable[[], float] = time.monotonic
_cache: dict[tuple[str, str], tuple[float, dict[str, Any]]] = {}


def empty_spec() -> dict[str, list[str]]:
    return {key: [] for key in SPEC_KEYS}


def _names(value: Any) -> list[str]:
    """Daftar teks dari nilai bebas: teks tunggal, daftar teks, atau daftar ``{name: ...}``. Selain itu diabaikan."""
    if isinstance(value, str):
        value = [value]
    if isinstance(value, dict):
        value = [value]
    if not isinstance(value, list):
        return []
    out: list[str] = []
    for item in value:
        text = item.get("name") if isinstance(item, dict) else item
        if isinstance(text, str) and text.strip():
            out.append(text.strip()[:128])
    return out[:MAX_ITEMS]


def _as_mapping(value: Any) -> dict[str, Any]:
    """Peta dari nilai YAML/JSON; teks JSON (``metadata: '{"openclaw": {...}}'``) ikut dibaca."""
    if isinstance(value, str):
        try:
            value = json.loads(value)
        except ValueError:
            return {}
    return value if isinstance(value, dict) else {}


def _unique(items: list[str]) -> list[str]:
    return list(dict.fromkeys(items))[:MAX_ITEMS]


def normalize_os(names: list[str]) -> list[str]:
    return _unique([_OS_NAMES.get(name.strip().lower(), name.strip().lower()) for name in names if name.strip()])


def parse(frontmatter: dict[str, Any]) -> dict[str, list[str]]:
    """Spec prasyarat dari frontmatter SKILL.md (peta mentah). Format yang tidak dikenal menghasilkan spec kosong."""
    spec = empty_spec()
    metadata = _as_mapping(frontmatter.get("metadata"))
    openclaw = _as_mapping(metadata.get("openclaw"))
    requires = _as_mapping(openclaw.get("requires"))
    spec["bins"] += _names(requires.get("bins"))
    spec["any_bins"] += _names(requires.get("anyBins"))
    spec["env"] += _names(requires.get("env"))
    spec["config"] += _names(requires.get("config"))
    connectors = _names(_as_mapping(frontmatter.get("requires")).get("mcp")) + _names(requires.get("mcp"))
    spec["mcp"] += [" ".join(name.split()) for name in connectors]  # masuk ke prompt sebagai tanda satu baris
    spec["os"] += _names(openclaw.get("os")) + _names(requires.get("os"))
    hermes = _as_mapping(metadata.get("hermes"))
    spec["os"] += _names(frontmatter.get("platforms")) + _names(hermes.get("platforms"))
    spec["env"] += _names(frontmatter.get("required_environment_variables")) + _names(hermes.get("required_environment_variables"))
    prerequisites = _as_mapping(frontmatter.get("prerequisites"))
    spec["bins"] += _names(prerequisites.get("commands"))
    spec["env"] += _names(prerequisites.get("env_vars"))
    spec["tools"] += _names(hermes.get("requires_tools"))
    spec["os"] = normalize_os(spec["os"])
    return {key: _unique(values) for key, values in spec.items()}


def parse_folder(folder: Path) -> dict[str, list[str]]:
    """Spec dari ``SKILL.md`` di ``folder``. Berkas hilang atau frontmatter tidak terbaca = spec kosong (skill tetap ditawarkan)."""
    try:
        text = (Path(folder) / skill_format.SKILL_FILE).read_text(encoding="utf-8", errors="replace")
    except OSError:
        return empty_spec()
    frontmatter, _body, problem = skill_format.split_frontmatter(text)
    if problem or not isinstance(frontmatter, dict):
        return empty_spec()
    frontmatter.pop("__lenient__", None)
    return parse(frontmatter)


def entry_spec(entry: dict[str, Any]) -> dict[str, list[str]]:
    """Spec dari item katalog terkurasi: ``requires`` ditambah peluncur server MCP stdio (``npx``/``uvx`` tidak ikut terpasang bersama Works)."""
    requires = entry.get("requires") or {}
    spec = empty_spec()
    spec["bins"] = list(requires.get("bins") or [])
    spec["env"] = list(requires.get("env") or [])
    spec["os"] = normalize_os(list(requires.get("os") or []))
    if entry.get("kind") == "mcp" and entry.get("transport") == "stdio" and entry.get("command"):
        spec["bins"] = _unique([str(entry["command"]).strip(), *spec["bins"]])
    return spec


def hint_for(program: str, hints: Optional[dict[str, str]] = None) -> str:
    key = program.strip().lower()
    for source in (hints or {}, WINGET_HINTS):
        for name, text in source.items():
            if name.lower() == key or (key.endswith(".exe") and name.lower() == key[:-4]) or (key.endswith(".cmd") and name.lower() == key[:-4]):
                return text
    return f"Install '{program}' and make sure it is on PATH (try: winget search {program})."


def _tool_names() -> frozenset[str]:
    import tool_registry

    return tool_registry.all_names()


def _unmet_connectors(servers: list[str]) -> list[dict[str, Any]]:
    """Connector MCP yang diminta tetapi tidak ``connected`` (belum terpasang, belum disetujui, atau terputus)."""
    if not servers:
        return []
    import mcp_manager  # lambat dimuat: hanya perlu bila ada skill yang menyebut connector

    connected = {item["id"] for item in mcp_manager.manager.status() if item["connected"]}
    return [{"kind": "mcp", "name": server, "message": f"The connector '{server}' is not connected.", "hint": None} for server in servers if server not in connected]


def missing_connectors(result: dict[str, Any]) -> list[str]:
    """Nama connector bila HANYA itu yang kurang (skill tetap ditawarkan dengan tanda "needs connect"); selain itu daftar kosong."""
    unmet = result.get("unmet") or []
    return [item["name"] for item in unmet] if all(item.get("kind") == "mcp" for item in unmet) else []


def evaluate(spec: dict[str, Any], hints: Optional[dict[str, str]] = None, env_lookup: Optional[Callable[[str], bool]] = None) -> dict[str, Any]:
    """Periksa spec terhadap komputer ini. ``{"met": bool, "unmet": [{kind, name, message, hint}]}``; tidak mengubah apa pun.

    ``env_lookup(nama)`` menambah sumber nilai selain lingkungan proses: rahasia per skill yang diisi pemilik (19.4)."""
    spec = {**empty_spec(), **(spec or {})}
    unmet: list[dict[str, Any]] = []
    for program in spec["bins"]:
        if shutil.which(program) is None:
            unmet.append({"kind": "bin", "name": program, "message": f"The program '{program}' was not found on PATH.", "hint": hint_for(program, hints)})
    if spec["any_bins"] and not any(shutil.which(program) for program in spec["any_bins"]):
        unmet.append({"kind": "bin", "name": " or ".join(spec["any_bins"]), "message": "None of these programs was found on PATH: " + ", ".join(spec["any_bins"]) + ".", "hint": hint_for(spec["any_bins"][0], hints)})
    for variable in spec["env"]:
        if not os.environ.get(variable) and not (env_lookup and env_lookup(variable)):
            unmet.append({"kind": "env", "name": variable, "message": f"The environment variable {variable} is not set.", "hint": None})
    platforms = normalize_os(list(spec["os"]))
    if platforms and "windows" not in platforms:
        unmet.append({"kind": "os", "name": ", ".join(platforms), "message": "This skill is for " + ", ".join(platforms) + " only; it does not run on Windows.", "hint": None})
    if spec["tools"]:
        mapped, _unknown = skill_format.map_tool_aliases(list(spec["tools"]))  # nama yang tidak dikenal Works tidak dihitung: bukan alasan menyembunyikan skill
        known = _tool_names()
        for tool in mapped:
            if tool not in known:
                unmet.append({"kind": "tool", "name": tool, "message": f"The Works tool '{tool}' is not available.", "hint": None})
    unmet += _unmet_connectors(list(spec.get("mcp") or []))
    return {"met": not unmet, "unmet": unmet}


def status(spec: dict[str, Any], *, key: Optional[tuple[str, str]] = None, hints: Optional[dict[str, str]] = None, env_lookup: Optional[Callable[[str], bool]] = None) -> dict[str, Any]:
    """Seperti ``evaluate`` tetapi di-cache 5 menit per ``key`` (nama skill, hash isi). ``key=None`` = tanpa cache."""
    if key is None:
        return evaluate(spec, hints, env_lookup)
    now = _clock()
    cached = _cache.get(key)
    if cached is not None and now - cached[0] < TTL_SECONDS:
        result = cached[1]
    else:
        result = evaluate({**(spec or {}), "mcp": []}, hints, env_lookup)
        _cache[key] = (now, result)
    connectors = _unmet_connectors(list((spec or {}).get("mcp") or []))
    return {"met": False, "unmet": [*result["unmet"], *connectors]} if connectors else result


def recheck() -> None:
    """Kosongkan cache (setelah pengguna memasang program atau mengisi variabel)."""
    _cache.clear()
