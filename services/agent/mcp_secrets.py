"""Rahasia per server MCP dan manifes untuk kartu persetujuan (15.9-c).

Nilai yang diketik pengguna untuk SATU variabel env milik SATU server disimpan di ``secret_store`` dengan nama deterministik
``mcp_env_<hash(server:variabel)>`` (pola ``tool_runtime.env_secret_name``) dan dipetakan lewat ``env_refs`` (``secret:...``). Akibatnya:
tidak lewat chat atau model, terikat ke satu server (nama berbeda per server), bisa dicabut kapan saja, dan hanya disuntik ke proses server itu saat
spawn (``mcp_manager._stdio_env``). Nilai tidak pernah dikembalikan: hanya status "terisi atau belum".

Nama variabel sengaja TIDAK dibatasi daftar larangan 15.13-b: larangan itu mencegah pemetaan rahasia APLIKASI ke server pihak ketiga; di sini
pengguna mengetik nilai milik server itu sendiri (mis. kunci Gemini terpisah untuk satu server), jadi tidak ada rahasia aplikasi yang berpindah.
"""

from __future__ import annotations

import hashlib
import re
from typing import Any, Optional

import mcp_pin
import osv_check
import secret_store
from store import catalog
from store import mcp as mcp_store

VAR_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]{0,63}$")
PREFIX = "mcp_env_"


def secret_name(server_id: str, variable: str) -> str:
    """Nama rahasia deterministik. Bukan ``resolve_env``: variabel lingkungan host tidak ikut tercampur."""
    return PREFIX + hashlib.sha256(f"{server_id}:{variable}".encode("utf-8")).hexdigest()[:16]


def ref_for(server_id: str, variable: str) -> str:
    return "secret:" + secret_name(server_id, variable)


def _stdio_server(server_id: str) -> dict[str, Any]:
    server = mcp_store.get(server_id)
    if server is None:
        raise LookupError(server_id)
    if server["transport"] != "stdio":
        raise ValueError("Only stdio servers take environment variables.")
    return server


def _check_variable(variable: str) -> str:
    if not VAR_RE.match(variable or ""):
        raise ValueError("A variable name uses letters, digits and underscores, and starts with a letter or underscore (at most 64).")
    return variable


def set_value(server_id: str, variable: str, value: str) -> list[dict[str, Any]]:
    """Simpan nilai untuk ``variable`` server ini dan petakan ke env server. Mengembalikan status env (tanpa nilai)."""
    server = _stdio_server(server_id)
    variable = _check_variable(variable)
    secret_store.put(secret_name(server_id, variable), value)
    mcp_store.set_env_ref(server_id, variable, ref_for(server_id, variable))
    return env_status(mcp_store.get(server_id) or server)


def clear_value(server_id: str, variable: str) -> bool:
    """Cabut nilai dan pemetaan milik server ini. False bila tidak ada nilai per-server untuk variabel itu."""
    server = _stdio_server(server_id)
    variable = _check_variable(variable)
    removed = secret_store.delete(secret_name(server_id, variable))
    mapped = (server.get("env_refs") or {}).get(variable) == ref_for(server_id, variable)
    if mapped:
        mcp_store.remove_env_ref(server_id, variable)
    return removed or mapped


def env_status(server: dict[str, Any]) -> list[dict[str, Any]]:
    """``[{name, ref, set, per_server}]`` untuk setiap variabel yang dirujuk server. ``set`` = nilainya ada; nilainya sendiri tidak pernah keluar."""
    from provider_router import resolve_secret

    out = []
    for name, ref in sorted((server.get("env_refs") or {}).items()):
        out.append({"name": name, "ref": ref, "set": resolve_secret(ref) is not None, "per_server": ref == ref_for(server["id"], name)})
    return out


def manifest(server: dict[str, Any]) -> dict[str, Any]:
    """Apa yang akan terjadi bila server ini disetujui, untuk kartu persetujuan: perintah, paket+versi, env (terisi atau belum), dan
    penilaian katalog (risiko dari kode) bila ada. Tidak memuat nilai rahasia."""
    command_line = " ".join(str(part) for part in [server.get("command"), *server.get("args", [])] if part) if server["transport"] == "stdio" else str(server.get("url") or "")
    env = env_status(server) if server["transport"] == "stdio" else []
    warnings = []
    problem = mcp_pin.pin_problem(server.get("command"), server.get("args", [])) if server["transport"] == "stdio" else None
    if problem:
        warnings.append(problem)
    warnings += [f"{item['name']} has no value yet." for item in env if not item["set"]]
    item = catalog.latest("mcp", server["id"])
    return {
        "transport": server["transport"],
        "command_line": command_line,
        "package": mcp_pin.package_spec(server.get("command"), server.get("args", [])),
        "pinned_version": server.get("pinned_version"),
        "advisory": osv_check.cached(server.get("command"), server.get("args", [])) if server["transport"] == "stdio" else {"status": "skipped", "package": None, "advisories": []},  # hanya cache: daftar server tidak memanggil jaringan
        "trust": server.get("trust"),
        "env": env,
        "warnings": warnings,
        "catalog": None
        if item is None
        else {"risk": item["risk"], "summary": item["summary"], "api_hosts": item["api_hosts"], "env_names": item["env_names"], "review_status": item["review_status"], "license": item["license"]},
    }


def per_server_secret_names(server_id: str, env_refs: Optional[dict[str, str]]) -> list[str]:
    """Nama rahasia per-server yang dirujuk ``env_refs`` (untuk dibersihkan saat server dihapus)."""
    return [ref[7:] for name, ref in (env_refs or {}).items() if ref == ref_for(server_id, name)]
