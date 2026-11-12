"""Pin server MCP (15.9-d): murni, tanpa DB atau jaringan.

Tiga hal yang dikunci saat pengguna menyetujui sebuah server dan diperiksa tiap kali tersambung:
* **perintah**: ``canonical_command`` (transport + perintah/URL + argumen); berubah = persetujuan ulang;
* **versi paket**: server yang dijalankan lewat ``npx``/``uvx`` wajib menyebut versi persis (``paket@1.2.3``); ``latest``, rentang, dan tanpa versi ditolak;
* **daftar tool**: ``tools_hash`` = SHA-256 JSON kanonik ``(name, description, inputSchema)`` terurut; berubah = persetujuan ulang
  (server yang diam-diam menambah tool atau mengubah deskripsi tool, mis. untuk menyuntik instruksi, tidak bisa dipakai sebelum disetujui lagi).
"""

from __future__ import annotations

import hashlib
import json
import re
from pathlib import PurePath
from typing import Any, Iterable, Optional

RUNNERS = ("npx", "uvx")
_NPM_EXACT = re.compile(r"^(?:@[a-z0-9][a-z0-9._~-]*/)?[a-z0-9][a-z0-9._~-]*@\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.+-]+)?$", re.IGNORECASE)
_PY_EXACT = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]*(?:\[[A-Za-z0-9,._-]+\])?(?:==|@)\d+(?:\.\d+)*(?:[-+.][0-9A-Za-z.+-]+)?$")
_VALUE_FLAGS = {"npx": {"-p", "--package"}, "uvx": {"--from", "--with", "-p", "--python", "--index", "--index-url"}}
_PACKAGE_FLAGS = {"npx": ("--package=",), "uvx": ("--from=",)}  # bentuk ``--flag=nilai`` dari bendera yang nilainya adalah paketnya (21.6-3, B-F15)


def runner_of(command: Optional[str]) -> Optional[str]:
    """``npx``/``uvx`` dari nama berkas perintah (``C:\\...\\npx.cmd`` -> ``npx``); None untuk perintah lain."""
    if not command:
        return None
    stem = PurePath(command.replace("\\", "/")).name.lower()
    for suffix in (".cmd", ".exe", ".bat", ".ps1"):
        if stem.endswith(suffix):
            stem = stem[: -len(suffix)]
    return stem if stem in RUNNERS else None


def package_spec(command: Optional[str], args: Iterable[str]) -> Optional[str]:
    """Spesifikasi paket yang dijalankan runner (argumen pertama bukan bendera), atau None bila bukan runner paket / tidak ada paket."""
    runner = runner_of(command)
    if runner is None:
        return None
    items = [str(a) for a in args]
    skip_value = False
    for item in items:
        if skip_value:
            skip_value = False
            if runner == "npx":  # ``npx -p paket`` : nilai bendera ini adalah paketnya
                return item
            continue
        if item in _VALUE_FLAGS[runner]:
            skip_value = True
            continue
        if item.startswith(_PACKAGE_FLAGS[runner]):
            return item.split("=", 1)[1]
        if item.startswith("-"):
            continue
        return item
    return None


def pin_problem(command: Optional[str], args: Iterable[str]) -> Optional[str]:
    """Alasan penolakan (kode: pesan) bila perintah memakai runner paket tanpa versi terkunci; None bila boleh."""
    runner = runner_of(command)
    if runner is None:
        return None
    spec = package_spec(command, args)
    if spec is None:
        return f"package_missing: {runner} needs a package name."
    exact = _NPM_EXACT if runner == "npx" else _PY_EXACT
    if not exact.match(spec):
        return f"version_not_pinned: pin the package version for {runner}, e.g. 'name@1.2.3' (got '{spec}'; 'latest', ranges and bare names are not allowed)."
    return None


def pinned_version(command: Optional[str], args: Iterable[str]) -> Optional[str]:
    """Versi persis dari spesifikasi paket, atau None."""
    spec = package_spec(command, args)
    if spec is None:
        return None
    match = re.search(r"(?:==|@)(\d[^\s]*)$", spec)
    return match.group(1) if match else None


def canonical_command(transport: str, command: Optional[str], url: Optional[str], args: Iterable[str]) -> str:
    """Bentuk tunggal perintah untuk dibandingkan (JSON, urutan tetap). Variabel env sengaja tidak ikut: ia punya aturan sendiri (15.13-b)."""
    return json.dumps([transport, command if transport == "stdio" else url, *[str(a) for a in args]], ensure_ascii=False)


def tools_hash(tools: Iterable[Any]) -> str:
    """SHA-256 atas ``(name, description, inputSchema)`` semua tool, terurut menurut nama. Menerima objek SDK atau dict."""
    entries = []
    for tool in tools:
        get = (lambda key, default=None: tool.get(key, default)) if isinstance(tool, dict) else (lambda key, default=None: getattr(tool, key, default))
        schema = get("inputSchema", None)
        if schema is None:
            schema = get("input_schema", None)
        entries.append({"name": str(get("name", "") or ""), "description": str(get("description", "") or ""), "inputSchema": schema})
    entries.sort(key=lambda entry: entry["name"])
    return hashlib.sha256(json.dumps(entries, sort_keys=True, ensure_ascii=False, separators=(",", ":"), default=str).encode("utf-8")).hexdigest()
