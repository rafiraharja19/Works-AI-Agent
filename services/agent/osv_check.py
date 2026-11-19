"""Cek advisori paket (22.6-a, M-38): tanya OSV untuk ``paket@versi`` yang sudah dipin sebelum server MCP ``npx``/``uvx`` disetujui.

* Hanya nama, versi, dan ekosistem yang dikirim (``api.osv.dev/v1/query``); tidak ada env, argumen lain, jalur, atau identitas.
* Advisori ``MAL-`` = ``malware`` (pemanggil menolak pemasangan). Advisori lain = ``advisories`` (tampil di kartu izin).
* OSV tidak terjangkau / lambat / rusak / terlalu besar = ``unchecked`` ("Not checked", K-13): pemasangan boleh lanjut.
* Server tanpa ``npx``/``uvx`` (http, perintah lain, versi belum dipin) = ``skipped`` tanpa panggilan jaringan.
* Hasil pasti (``clean``/``advisories``/``malware``) di-cache di memori per ``paket@versi`` (TTL); ``unchecked`` tidak di-cache.
  Cache memori dipilih agar tanpa migrasi; hilang saat backend dimulai ulang.
"""

from __future__ import annotations

import json
import logging
import re
import threading
import time
from typing import Any, Callable, Iterable, Optional

import requests

import mcp_pin

logger = logging.getLogger(__name__)

OSV_URL = "https://api.osv.dev/v1/query"
CONNECT_TIMEOUT_SECONDS = 3
READ_TIMEOUT_SECONDS = 5
MAX_RESPONSE_BYTES = 512 * 1024
MAX_ADVISORIES = 10
CACHE_TTL_SECONDS = 6 * 3600
CACHE_MAX_ENTRIES = 256
ECOSYSTEMS = {"npx": "npm", "uvx": "PyPI"}
_ID_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$")
_SEVERITIES = {"low", "moderate", "high", "critical"}

# transport(url, body, max_bytes) -> bytes. Melempar OSError/requests.RequestException bila gagal; uji memakai transport palsu.
Transport = Callable[[str, bytes, int], bytes]

_cache: dict[str, tuple[float, dict[str, Any]]] = {}
_lock = threading.Lock()


class _TooLarge(Exception):
    pass


def default_transport(url: str, body: bytes, max_bytes: int) -> bytes:
    response = requests.post(url, data=body, headers={"Content-Type": "application/json"}, stream=True, allow_redirects=False, timeout=(CONNECT_TIMEOUT_SECONDS, READ_TIMEOUT_SECONDS))
    try:
        if response.status_code != 200:
            raise OSError(f"osv status {response.status_code}")
        declared = response.headers.get("content-length")
        if declared and declared.isdigit() and int(declared) > max_bytes:
            raise _TooLarge()
        data = bytearray()
        for chunk in response.iter_content(chunk_size=64 * 1024):
            data.extend(chunk)
            if len(data) > max_bytes:
                raise _TooLarge()
        return bytes(data)
    finally:
        response.close()


def parse_package(command: Optional[str], args: Iterable[str]) -> Optional[tuple[str, str, str]]:
    """``(ekosistem, nama, versi)`` untuk server runner paket yang versinya sudah dipin; None bila tidak ada yang perlu dicek."""
    args = [str(a) for a in args]
    runner = mcp_pin.runner_of(command)
    if runner is None or mcp_pin.pin_problem(command, args):
        return None
    spec = mcp_pin.package_spec(command, args)
    version = mcp_pin.pinned_version(command, args)
    if not spec or not version:
        return None
    name = spec[: -len(version)].rstrip("=@")  # buang "@versi" / "==versi"
    name = re.sub(r"\[[^\]]*\]$", "", name)  # extras uvx
    return (ECOSYSTEMS[runner], name, version) if name else None


def _result(status: str, package: Optional[str] = None, advisories: Optional[list[dict[str, Any]]] = None) -> dict[str, Any]:
    return {"status": status, "package": package, "advisories": advisories or []}


def _advisory(entry: Any) -> Optional[dict[str, Any]]:
    if not isinstance(entry, dict) or not isinstance(entry.get("id"), str) or not _ID_RE.match(entry["id"]):
        return None
    summary = entry.get("summary")
    database = entry.get("database_specific")
    severity = database.get("severity") if isinstance(database, dict) else None
    severity = severity.lower() if isinstance(severity, str) and severity.lower() in _SEVERITIES else None
    return {"id": entry["id"], "severity": severity, "summary": " ".join(summary.split())[:200] if isinstance(summary, str) else None}


def _query(ecosystem: str, name: str, version: str, transport: Transport) -> dict[str, Any]:
    package = f"{name}@{version}"
    body = json.dumps({"package": {"name": name, "ecosystem": ecosystem}, "version": version}, separators=(",", ":")).encode("utf-8")
    try:
        raw = transport(OSV_URL, body, MAX_RESPONSE_BYTES)
        if len(raw) > MAX_RESPONSE_BYTES:
            raise _TooLarge()
        data = json.loads(raw.decode("utf-8"))
        vulns = data.get("vulns", []) if isinstance(data, dict) else None
        if not isinstance(vulns, list):
            raise ValueError("bad shape")
    except Exception as exc:  # noqa: BLE001  jaringan, batas waktu, JSON/UTF-8 rusak, terlalu besar: semuanya "Not checked" (K-13)
        logger.warning("cek advisori paket gagal: %s", type(exc).__name__)  # jenis galat saja; nama paket tidak dicatat
        return _result("unchecked", package)
    found = [item for item in map(_advisory, vulns) if item is not None]
    if any(item["id"].startswith("MAL-") for item in found):
        return _result("malware", package, sorted(found, key=lambda item: not item["id"].startswith("MAL-"))[:MAX_ADVISORIES])
    return _result("advisories" if found else "clean", package, found[:MAX_ADVISORIES])


def cached(command: Optional[str], args: Iterable[str]) -> Optional[dict[str, Any]]:
    """Hasil tersimpan (tanpa jaringan) atau None; ``skipped`` untuk server tanpa runner paket."""
    parsed = parse_package(command, args)
    if parsed is None:
        return _result("skipped")
    with _lock:
        hit = _cache.get(f"{parsed[0]}:{parsed[1]}@{parsed[2]}")
    return dict(hit[1]) if hit and time.monotonic() - hit[0] < CACHE_TTL_SECONDS else None


def check(command: Optional[str], args: Iterable[str], *, transport: Optional[Transport] = None) -> dict[str, Any]:
    """Cek satu server. Tidak pernah melempar; tidak ada jaringan bila bukan runner paket atau hasil sudah di-cache."""
    parsed = parse_package(command, args)
    if parsed is None:
        return _result("skipped")
    hit = cached(command, args)
    if hit is not None:
        return hit
    result = _query(*parsed, transport or default_transport)
    if result["status"] != "unchecked":
        with _lock:
            if len(_cache) >= CACHE_MAX_ENTRIES:
                _cache.pop(next(iter(_cache)))
            _cache[f"{parsed[0]}:{parsed[1]}@{parsed[2]}"] = (time.monotonic(), result)
    return dict(result)


def clear_cache() -> None:
    with _lock:
        _cache.clear()


def audit_summary(result: dict[str, Any]) -> str:
    """Teks ringkas untuk ``audit_log`` (tanpa isi advisori)."""
    return {"clean": "cek advisori: bersih", "advisories": "cek advisori: ada advisori", "malware": "cek advisori: malware, pemasangan ditolak", "unchecked": "cek advisori: tidak terjangkau (Not checked)", "skipped": "cek advisori: dilewati (bukan paket npx/uvx)"}[result["status"]]


def audit_decision(result: dict[str, Any]) -> str:
    """Nilai kolom ``decision`` di ``audit_log``: malware = blocked; advisori / tidak terjangkau = asked (pemilik memutuskan); sisanya allowed."""
    return {"malware": "blocked", "advisories": "asked", "unchecked": "asked"}.get(result["status"], "allowed")


def audit_detail(result: dict[str, Any]) -> dict[str, Any]:
    """Detail ``audit_log``: status, ``paket@versi``, dan id advisori. Tanpa ringkasan advisori."""
    return {"osv": result["status"], "package": result["package"], "ids": [item["id"] for item in result["advisories"]]}
