"""Pengelolaan provider, model, dan rute peran untuk UI (Fase 8-API-2). Rahasia tidak pernah dikembalikan: hanya ``has_key``."""

from __future__ import annotations

import json
import re
from typing import Any, Optional

import key_pool
import provider_router
from store import db

BUILTIN_PROVIDER_ID = provider_router.DEFAULT_PROVIDER_ID
ID_PATTERN = re.compile(r"^[a-z][a-z0-9_-]{0,31}$")
MODEL_ID_PATTERN = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._:/@+-]{0,127}$")
ROLE_PATTERN = re.compile(r"^[a-z][a-z0-9_]{0,31}$")
KEY_REF_PATTERN = re.compile(r"^(env:[A-Z][A-Z0-9_]{0,63}|secret:[a-z][a-z0-9_]{0,63})$")
KEY_REF_HINT = (
    "{field} must look like env:VARIABLE_NAME (UPPERCASE letters, digits and _, no spaces) "
    "or secret:name (lowercase letters, digits and _, no spaces)."
)
MAX_ROLE_MODELS = 8
KINDS = ("gemini", "openai_compat", "anthropic")


class AdminError(ValueError):
    """Masukan tidak valid atau melanggar aturan; pesan aman untuk ditampilkan."""


class NotFound(LookupError):
    pass


class InUse(RuntimeError):
    pass


def _public_provider(row: dict[str, Any]) -> dict[str, Any]:
    usage = provider_router.usage_today(row["id"])
    return {
        "id": row["id"],
        "kind": row["kind"],
        "name": row["name"],
        "base_url": row.get("base_url"),
        "api_key_ref": row.get("api_key_ref"),
        "has_key": bool(provider_router.resolve_secret(row.get("api_key_ref"))),
        "extra_key_refs": _extra_refs(row),
        "keys": key_pool.public_keys(row, provider_router.resolve_secret),
        "key_strategy": key_pool.strategy_of(row),
        "enabled": bool(row["enabled"]),
        "daily_request_limit": row.get("daily_request_limit"),
        "builtin": row["id"] == BUILTIN_PROVIDER_ID,
        "usage_today": usage,
        "created_at": row.get("created_at"),
    }


def _extra_refs(row: dict[str, Any]) -> list[str]:
    try:
        value = json.loads(row.get("extra_key_refs") or "[]")
    except ValueError:
        return []
    return [item for item in value if isinstance(item, str)]


def list_providers() -> list[dict[str, Any]]:
    return [_public_provider(row) for row in db.rows("SELECT * FROM providers ORDER BY created_at, id")]


def get_provider(provider_id: str) -> Optional[dict[str, Any]]:
    row = db.row("SELECT * FROM providers WHERE id = ?", (provider_id,))
    return _public_provider(row) if row else None


def _check_url(kind: str, base_url: Optional[str]) -> Optional[str]:
    url = (base_url or "").strip() or None
    if kind == "openai_compat" and not url:
        raise AdminError("base_url is required for an openai_compat provider.")
    if url and not re.match(r"^https?://[^\s]+$", url):
        raise AdminError("base_url must start with http:// or https://.")
    return url.rstrip("/") if url else None


def put_provider(provider_id: str, *, kind: str, name: str, base_url: Optional[str], api_key_ref: Optional[str], enabled: bool, daily_request_limit: Optional[int], extra_key_refs: Optional[list[str]] = None, key_strategy: Optional[str] = None) -> dict[str, Any]:
    if not ID_PATTERN.match(provider_id):
        raise AdminError("Provider id: lowercase letters, digits, _ or -, starting with a letter, at most 32 characters.")
    if kind not in KINDS:
        raise AdminError(f"Unknown provider kind: {kind}")
    if provider_id == BUILTIN_PROVIDER_ID and kind != "gemini":
        raise AdminError("The built-in 'gemini' provider must stay of kind gemini.")
    if not name.strip():
        raise AdminError("name is required.")
    ref = (api_key_ref or "").strip() or None
    if ref and not KEY_REF_PATTERN.match(ref):
        raise AdminError(KEY_REF_HINT.format(field="api_key_ref"))
    if daily_request_limit is not None and daily_request_limit < 1:
        raise AdminError("daily_request_limit must be at least 1 or empty.")
    if key_strategy is not None and key_strategy not in key_pool.STRATEGIES:
        raise AdminError(f"key_strategy must be one of: {', '.join(key_pool.STRATEGIES)}.")
    extras: Optional[list[str]] = None
    if extra_key_refs is not None:
        extras = [item.strip() for item in extra_key_refs if item and item.strip()]
        if len(extras) > key_pool.MAX_EXTRA_KEYS:
            raise AdminError(f"At most {key_pool.MAX_EXTRA_KEYS} extra keys per provider.")
        if len(set(extras)) != len(extras):
            raise AdminError("The same key is listed twice.")
        if ref and ref in extras:
            raise AdminError("An extra key repeats the main key.")
        for item in extras:
            if not KEY_REF_PATTERN.match(item):
                raise AdminError(KEY_REF_HINT.format(field="Extra keys"))
    provider_router.upsert_provider(provider_id, kind, name.strip(), _check_url(kind, base_url), ref, enabled, daily_request_limit)
    if extras is not None:
        provider_router.set_extra_keys(provider_id, extras)
    if key_strategy is not None:  # None = tidak berubah (PUT lama tanpa field ini tidak mereset pilihan pemilik)
        provider_router.set_key_strategy(provider_id, key_strategy)
    return get_provider(provider_id)  # type: ignore[return-value]


def reset_keys(provider_id: str) -> dict[str, Any]:
    """Aktifkan lagi semua kunci provider (nonaktif dan cooldown) setelah pemilik memperbaikinya."""
    if get_provider(provider_id) is None:
        raise NotFound(provider_id)
    key_pool.reset(provider_id)
    return get_provider(provider_id)  # type: ignore[return-value]


def delete_provider(provider_id: str) -> None:
    if provider_id == BUILTIN_PROVIDER_ID:
        raise InUse("Provider bawaan tidak dapat dihapus (nonaktifkan saja).")
    if db.row("SELECT id FROM providers WHERE id = ?", (provider_id,)) is None:
        raise NotFound(provider_id)
    db.execute("DELETE FROM providers WHERE id = ?", (provider_id,))  # model dan rute peran ikut terhapus (CASCADE)
    provider_router.invalidate_role_cache()


# --- model ---------------------------------------------------------------------------------------------------------


def _capabilities(value: Any) -> dict[str, Any]:
    if isinstance(value, str):
        try:
            value = json.loads(value)
        except ValueError:
            return {}
    return value if isinstance(value, dict) else {}


CHEAP_INPUT_USD_PER_MTOK = 1.0  # PLAN §3.4: cheap = harga input <= $1,00 per juta token


def cost_label(row: dict[str, Any]) -> str:
    """Label biaya turunan dari harga yang sudah ada (tanpa kolom): ``free`` (kedua harga 0), ``cheap`` (input <= ``CHEAP_INPUT_USD_PER_MTOK``),
    ``paid`` (di atasnya), ``unpriced`` (harga input kosong: TIDAK dianggap gratis), dan ``default`` untuk model provider bawaan tanpa harga."""
    inp, out = row.get("input_usd_per_mtok"), row.get("output_usd_per_mtok")
    if inp is None:
        return "default" if row.get("provider_id") == BUILTIN_PROVIDER_ID else "unpriced"
    if inp == 0 and out == 0:
        return "free"
    return "cheap" if inp <= CHEAP_INPUT_USD_PER_MTOK else "paid"


def _public_model(row: dict[str, Any]) -> dict[str, Any]:
    return {
        "cost_label": cost_label(row),
        "model_id": row["model_id"],
        "provider_id": row["provider_id"],
        "remote_name": row["remote_name"],
        "capabilities": _capabilities(row["capabilities"]),
        "input_usd_per_mtok": row.get("input_usd_per_mtok"),
        "output_usd_per_mtok": row.get("output_usd_per_mtok"),
    }


def list_models() -> list[dict[str, Any]]:
    return [_public_model(row) for row in db.rows("SELECT * FROM provider_models ORDER BY provider_id, model_id")]


def get_model(model_id: str) -> Optional[dict[str, Any]]:
    row = db.row("SELECT * FROM provider_models WHERE model_id = ?", (model_id,))
    return _public_model(row) if row else None


def put_model(model_id: str, *, provider_id: str, remote_name: Optional[str], capabilities: dict[str, Any], input_usd_per_mtok: Optional[float], output_usd_per_mtok: Optional[float]) -> dict[str, Any]:
    if not MODEL_ID_PATTERN.match(model_id):
        raise AdminError("model_id is not valid (letters, digits, . _ : / @ + -; at most 128).")
    if db.row("SELECT id FROM providers WHERE id = ?", (provider_id,)) is None:
        raise AdminError(f"Provider is not registered: {provider_id}")
    for price in (input_usd_per_mtok, output_usd_per_mtok):
        if price is not None and price < 0:
            raise AdminError("The price cannot be negative.")
    provider_router.upsert_model(model_id, provider_id, (remote_name or "").strip() or model_id, capabilities or {})
    db.execute("UPDATE provider_models SET input_usd_per_mtok = ?, output_usd_per_mtok = ? WHERE model_id = ?", (input_usd_per_mtok, output_usd_per_mtok, model_id))
    return get_model(model_id)  # type: ignore[return-value]


def delete_model(model_id: str) -> None:
    if db.row("SELECT model_id FROM provider_models WHERE model_id = ?", (model_id,)) is None:
        raise NotFound(model_id)
    db.execute("DELETE FROM provider_models WHERE model_id = ?", (model_id,))  # rute peran ikut terhapus (CASCADE)
    provider_router.invalidate_role_cache()


# --- peran ---------------------------------------------------------------------------------------------------------


def list_roles() -> dict[str, list[str]]:
    roles: dict[str, list[str]] = {}
    for row in db.rows("SELECT role, model_id FROM role_routes ORDER BY role, position"):
        roles.setdefault(row["role"], []).append(row["model_id"])
    return roles


def put_role(role: str, model_ids: list[str]) -> list[str]:
    if not ROLE_PATTERN.match(role):
        raise AdminError("Role name: lowercase letters, digits or _, starting with a letter, at most 32 characters.")
    if len(model_ids) > MAX_ROLE_MODELS:
        raise AdminError(f"At most {MAX_ROLE_MODELS} models per role.")
    if len(set(model_ids)) != len(model_ids):
        raise AdminError("A role cannot list the same model twice.")
    unknown = [model_id for model_id in model_ids if get_model(model_id) is None]
    if unknown:
        raise AdminError(f"These models are not registered: {', '.join(unknown)}")
    provider_router.set_role_route(role, model_ids)
    return list_roles().get(role, [])
