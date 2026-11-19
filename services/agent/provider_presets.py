"""Preset provider (22.2-a): daftar bawaan untuk sheet "Add provider". Murni: hanya membaca dan memeriksa ``catalog/provider_presets.json``.

Satu entri salah = seluruh berkas ditolak. Sumber verifikasi tiap entri ada di docs/design/verifikasi-preset-provider.md.
"""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any, Optional
from urllib.parse import urlsplit

PRESETS_FILE = Path(__file__).resolve().parent / "catalog" / "provider_presets.json"
KINDS = ("gemini", "openai_compat", "anthropic")  # sama dengan provider_admin.KINDS (dijaga test)
GROUPS = ("On this computer", "Cloud")
FIELDS = ("id", "name", "kind", "base_url", "secret_name", "key_page_url", "local", "free_tier", "group")
_ID = re.compile(r"^[a-z][a-z0-9_-]{0,31}$")
_SECRET = re.compile(r"^[a-z][a-z0-9_]{0,63}$")
_LOCAL_HOSTS = ("localhost", "127.0.0.1", "::1")


class PresetError(Exception):
    pass


def _https(value: str) -> bool:
    parts = urlsplit(value)
    return parts.scheme == "https" and bool(parts.hostname) and not parts.username


def _check(entry: Any, seen: set[str]) -> dict[str, Any]:
    if not isinstance(entry, dict) or set(entry) != set(FIELDS):
        raise PresetError(f"Preset must have exactly these fields: {', '.join(FIELDS)}.")
    pid = entry["id"]
    if not isinstance(pid, str) or not _ID.match(pid):
        raise PresetError(f"Invalid preset id: {pid!r}.")
    if pid in seen:
        raise PresetError(f"Duplicate preset id: {pid}.")
    seen.add(pid)
    if not isinstance(entry["name"], str) or not entry["name"].strip():
        raise PresetError(f"{pid}: name is required.")
    if entry["kind"] not in KINDS:
        raise PresetError(f"{pid}: unknown kind {entry['kind']!r}.")
    if entry["group"] not in GROUPS:
        raise PresetError(f"{pid}: unknown group {entry['group']!r}.")
    if not isinstance(entry["local"], bool) or not isinstance(entry["free_tier"], bool):
        raise PresetError(f"{pid}: local and free_tier must be booleans.")
    if entry["local"] != (entry["group"] == "On this computer"):
        raise PresetError(f"{pid}: group does not match local.")
    url, secret, key_page = entry["base_url"], entry["secret_name"], entry["key_page_url"]
    if url is None:
        if entry["kind"] == "openai_compat":
            raise PresetError(f"{pid}: base_url is required for openai_compat.")
    elif not isinstance(url, str):
        raise PresetError(f"{pid}: base_url must be text.")
    elif entry["local"]:
        parts = urlsplit(url)
        if parts.scheme not in ("http", "https") or parts.hostname not in _LOCAL_HOSTS:
            raise PresetError(f"{pid}: a local preset must point at localhost.")
    elif not _https(url):
        raise PresetError(f"{pid}: base_url must be https.")
    if entry["local"]:
        if secret is not None or key_page is not None:
            raise PresetError(f"{pid}: a local preset has no secret_name or key_page_url.")
    else:
        if not isinstance(secret, str) or not _SECRET.match(secret):
            raise PresetError(f"{pid}: invalid secret_name.")
        if not isinstance(key_page, str) or not _https(key_page):
            raise PresetError(f"{pid}: key_page_url must be https.")
    return dict(entry)


def parse(document: Any) -> list[dict[str, Any]]:
    if not isinstance(document, dict) or document.get("version") != 1 or not isinstance(document.get("presets"), list):
        raise PresetError("Preset file must be an object with version 1 and a presets list.")
    seen: set[str] = set()
    return [_check(entry, seen) for entry in document["presets"]]


def load(path: Optional[Path] = None) -> list[dict[str, Any]]:
    try:
        return parse(json.loads((path or PRESETS_FILE).read_text(encoding="utf-8")))
    except (OSError, ValueError) as exc:
        raise PresetError("The provider preset file could not be read.") from exc
