"""Pengaturan kanal WhatsApp (19.9) di ``app_settings``: sakelar (mati bawaan), pengakuan risiko, nomor yang diizinkan (E.164 tanpa ``+``), percakapan per nomor."""

from __future__ import annotations

import json
import re
from typing import Any, Optional

from store import db

E164_DIGITS = re.compile(r"^[1-9][0-9]{7,14}$")
MAX_NUMBERS = 5
DEFAULTS: dict[str, Any] = {"whatsapp_enabled": False, "whatsapp_acknowledged": False, "whatsapp_allowed_numbers": [], "whatsapp_progress": "detail", "whatsapp_screening": False}
_MAP_KEY = "whatsapp_conversations"


def _save(key: str, value: Any) -> None:
    db.execute(
        "INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
        (key, json.dumps(value), db.now_iso()),
    )


def _load(key: str, default: Any) -> Any:
    row = db.row("SELECT value FROM app_settings WHERE key = ?", (key,))
    if row is None:
        return default
    try:
        return json.loads(row["value"]) if isinstance(row["value"], str) else row["value"]
    except ValueError:
        return default


def normalize_number(value: Any) -> str:
    """Nomor internasional: hanya digit (``+``, spasi, dan tanda hubung dibuang). Kosong bila tidak valid E.164."""
    digits = re.sub(r"[\s\-+()]", "", str(value or ""))
    return digits if E164_DIGITS.match(digits) else ""


def get_settings() -> dict[str, Any]:
    settings = {key: (list(value) if isinstance(value, list) else value) for key, value in DEFAULTS.items()}
    for key in DEFAULTS:
        stored = _load(key, None)
        if stored is not None:
            settings[key] = stored
    return settings


def update_settings(changes: dict[str, Any]) -> dict[str, Any]:
    clean: dict[str, Any] = {}
    for key, value in changes.items():
        if key in ("whatsapp_enabled", "whatsapp_acknowledged", "whatsapp_screening"):
            if not isinstance(value, bool):
                raise ValueError(f"{key} must be true or false")
            clean[key] = value
        elif key == "whatsapp_progress":
            if value not in ("off", "summary", "detail"):
                raise ValueError("whatsapp_progress must be off, summary or detail")
            clean[key] = value
        elif key == "whatsapp_allowed_numbers":
            if not isinstance(value, list) or len(value) > MAX_NUMBERS:
                raise ValueError(f"whatsapp_allowed_numbers must be a list of at most {MAX_NUMBERS} phone numbers")
            numbers = [normalize_number(item) for item in value]
            if any(not number for number in numbers):
                raise ValueError("each number must be in international format, digits only (for example 628123456789)")
            clean[key] = sorted(set(numbers))
        else:
            raise ValueError(f"unknown setting: {key}")
    if clean.get("whatsapp_enabled") and not (clean.get("whatsapp_acknowledged") or get_settings()["whatsapp_acknowledged"]):
        raise ValueError("confirm that you understand the risk before turning on WhatsApp")
    with db.transaction():
        for key, value in clean.items():
            _save(key, value)
    return get_settings()


def number_allowed(number: Any) -> bool:
    return isinstance(number, str) and number in get_settings()["whatsapp_allowed_numbers"]


def get_conversation(number: str) -> Optional[str]:
    mapping = _load(_MAP_KEY, {})
    return mapping.get(number) if isinstance(mapping, dict) else None


def set_conversation(number: str, conversation_id: Optional[str]) -> None:
    mapping = _load(_MAP_KEY, {})
    mapping = mapping if isinstance(mapping, dict) else {}
    if conversation_id:
        mapping[number] = conversation_id
    else:
        mapping.pop(number, None)
    _save(_MAP_KEY, mapping)
