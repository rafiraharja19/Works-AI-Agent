"""Pengelolaan provider, model, dan rute peran untuk UI (Fase 8-API-2). Rahasia tidak pernah dikembalikan: hanya ``has_key``."""

from __future__ import annotations

import json
import math
import os
import re
import secrets
import time
from datetime import datetime, timedelta, timezone
from typing import Any, Optional
from urllib.parse import urlsplit

import key_pool
import provider_router
import web_extract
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


class Conflict(RuntimeError):
    """Id provider atau model sudah dipakai (tambah cepat tidak menimpa)."""


class KeyLimit(AdminError):
    """Impor kunci akan melewati ``key_pool.MAX_KEYS``; ``counts`` = ``{found, duplicates, invalid, total}`` untuk pratinjau klien."""

    def __init__(self, counts: dict[str, int]) -> None:
        super().__init__(f"A provider can have at most {key_pool.MAX_KEYS} keys: {counts['total'] - counts['found']} saved + {counts['found']} new = {counts['total']}. Nothing was imported.")
        self.counts = counts


def _public_provider(row: dict[str, Any]) -> dict[str, Any]:
    usage = provider_router.usage_today(row["id"])
    return {
        "id": row["id"],
        "kind": row["kind"],
        "name": row["name"],
        "base_url": row.get("base_url"),
        "api_key_ref": row.get("api_key_ref"),
        "has_key": any(bool(provider_router.resolve_secret(ref)) for ref in key_pool.refs_for(row)),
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
    """Aktifkan lagi semua kunci provider (nonaktif dan cooldown) dan tutup circuit breaker model miliknya."""
    if get_provider(provider_id) is None:
        raise NotFound(provider_id)
    import model_health

    key_pool.reset(provider_id)
    model_health.reset_for_provider(provider_id)
    return get_provider(provider_id)  # type: ignore[return-value]


def reset_model_health(model_id: str) -> dict[str, Any]:
    """Reset manual circuit breaker satu model ke ``closed`` (31b.1)."""
    import model_health
    import model_registry

    if not model_health.is_valid_model_id(model_id):
        raise AdminError("model_id is not valid (letters, digits, . _ : / @ + -; at most 128, no '..').")
    known = (
        db.row("SELECT 1 AS ok FROM provider_models WHERE model_id = ?", (model_id,)) is not None
        or model_id in model_registry.MODELS
        or db.row("SELECT 1 AS ok FROM model_health WHERE model_id = ?", (model_id,)) is not None
    )
    if not known:
        raise NotFound(model_id)
    return model_health.reset(model_id)


# Pola kunci per kind (25.6). Gemini dan Anthropic punya awalan resmi (Anthropic dibatasi <= 4096 huruf sesuai secret_store.MAX_VALUE_CHARS).
# openai_compat mencakup banyak vendor (sk-, gsk_, sk-or-v1-, hex polos, server lokal), jadi memakai bentuk longgar yang sama dengan `_PROBE_KEY`:
# 8-4096 karakter ASCII tercetak tanpa spasi. Keputusan koordinator 2026-11-26; pemilik boleh memperketat.
KEY_VALUE_PATTERNS = {
    "gemini": re.compile(r"AIza[0-9A-Za-z_-]{35}|AQ\.[A-Za-z0-9_-]{20,}"),
    "anthropic": re.compile(r"sk-ant-[A-Za-z0-9_-]{20,4089}"),
    "openai_compat": re.compile(r"[\x21-\x7e]{8,4096}"),
}
MAX_IMPORT_CHARS = 128 * 1024  # 50 kunci x 4096 sudah 200 KB di batas teratas; 128 KB cukup untuk kunci nyata (puluhan karakter) dan menahan teks raksasa


def import_keys(provider_id: str, text: str) -> dict[str, Any]:
    """Impor teks satu kunci per baris ke pool provider (25.6). Hitungan: ``found`` = kunci baru yang sah, ``duplicates`` (dengan pool tersimpan atau di dalam teks),
    ``invalid`` (bukan kunci menurut pola ``kind``; baris kosong tidak dihitung), ``total`` = isi pool setelah impor. ``total`` > 50 menolak seluruh impor (``KeyLimit``, tidak ada
    yang tersimpan). Nilai disimpan di ``secret_store`` sebagai ``secret:<provider>_k_<8hex>``; yang dikembalikan hanya hitungan dan ``provider`` (``keys`` dengan ``…abcd``), tidak pernah nilai atau baris asli."""
    import secret_store

    if len(text) > MAX_IMPORT_CHARS:
        raise AdminError(f"The text can be at most {MAX_IMPORT_CHARS} characters.")
    try:
        with secret_store.atomic():
            row = db.row("SELECT * FROM providers WHERE id = ?", (provider_id,))
            if row is None:
                raise NotFound(provider_id)
            pattern = KEY_VALUE_PATTERNS[row["kind"]]
            saved = key_pool.refs_for(row)
            seen = {value for value in (provider_router.resolve_secret(ref) for ref in saved) if value}
            fresh: list[str] = []
            duplicates = invalid = 0
            for line in text.lstrip("\ufeff").splitlines():
                value = line.strip()
                if not value:
                    continue
                if not pattern.fullmatch(value):
                    invalid += 1
                elif value in seen:
                    duplicates += 1
                else:
                    seen.add(value)
                    fresh.append(value)
            counts = {"found": len(fresh), "duplicates": duplicates, "invalid": invalid, "total": len(saved) + len(fresh)}
            if counts["total"] > key_pool.MAX_KEYS:
                raise KeyLimit(counts)
            if fresh:
                prefix = provider_id.replace("-", "_")
                refs: list[str] = []
                for value in fresh:
                    while True:
                        name = f"{prefix}_k_{secrets.token_hex(4)}"
                        if not db.row("SELECT name FROM secrets WHERE name = ?", (name,)):
                            break
                    secret_store.put(name, value)
                    refs.append(f"secret:{name}")
                if not row.get("api_key_ref"):  # pool tanpa kunci utama tidak dipakai (`has_pool` butuh >1 kunci dan adapter dasar membaca `api_key_ref`): kunci pertama jadi utama
                    db.execute("UPDATE providers SET api_key_ref = ? WHERE id = ?", (refs[0], provider_id))
                    refs = refs[1:]
                provider_router.set_extra_keys(provider_id, _extra_refs(row) + refs)
                provider_router.invalidate_role_cache()
    except secret_store.SecretError as exc:
        raise AdminError(str(exc)) from None
    return {**counts, "provider": get_provider(provider_id)}


def delete_provider(provider_id: str) -> None:
    if provider_id == BUILTIN_PROVIDER_ID:
        raise InUse("Provider bawaan tidak dapat dihapus (nonaktifkan saja).")
    if db.row("SELECT id FROM providers WHERE id = ?", (provider_id,)) is None:
        raise NotFound(provider_id)
    import model_catalog

    with db.transaction():
        db.execute("DELETE FROM providers WHERE id = ?", (provider_id,))  # model dan rute peran ikut terhapus (CASCADE)
        model_catalog.delete_price_sources_for_provider(provider_id)
    key_pool.prune_memory(provider_id, set())
    provider_router.prune_gemini_clients()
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


def _public_model(row: dict[str, Any], providers_by_id: Optional[dict[str, dict[str, Any]]] = None) -> dict[str, Any]:
    import model_catalog

    prov = providers_by_id.get(row["provider_id"]) if providers_by_id is not None else db.row("SELECT id, kind, base_url FROM providers WHERE id = ?", (row["provider_id"],))
    resolved = model_catalog.resolve_model(
        row["provider_id"],
        row["model_id"],
        remote_name=row["remote_name"],
        manual_input=row.get("input_usd_per_mtok"),
        manual_output=row.get("output_usd_per_mtok"),
        provider_kind=prov["kind"] if prov else None,
        provider_base_url=prov.get("base_url") if prov else None,
    )
    eff_in = resolved["effective_input_usd_per_mtok"]
    eff_out = resolved["effective_output_usd_per_mtok"]
    effective_row = {**row, "input_usd_per_mtok": eff_in, "output_usd_per_mtok": eff_out}
    return {
        "cost_label": cost_label(effective_row),
        "model_id": row["model_id"],
        "provider_id": row["provider_id"],
        "remote_name": row["remote_name"],
        "capabilities": _capabilities(row["capabilities"]),
        "input_usd_per_mtok": row.get("input_usd_per_mtok"),
        "output_usd_per_mtok": row.get("output_usd_per_mtok"),
        "effective_input_usd_per_mtok": eff_in,
        "effective_output_usd_per_mtok": eff_out,
        "price_source": resolved["price_source"],
        "price_source_choice": resolved["price_source_choice"],
        "catalog_prices": resolved["catalog_prices"],
    }


def list_models() -> list[dict[str, Any]]:
    providers_by_id = {p["id"]: p for p in db.rows("SELECT id, kind, base_url FROM providers")}
    return [_public_model(row, providers_by_id) for row in db.rows("SELECT * FROM provider_models ORDER BY provider_id, model_id")]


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


def set_model_price_source(provider_id: str, model_id: str, source: Optional[str]) -> dict[str, Any]:
    """Simpan pilihan sumber harga per model di ``app_settings`` (25.4, D-3/D-4). Harga katalog tidak ditulis ke ``provider_models``."""
    import model_catalog

    row = db.row("SELECT * FROM provider_models WHERE model_id = ? AND provider_id = ?", (model_id, provider_id))
    if row is None:
        raise NotFound(model_id)
    if source is not None and source not in model_catalog.PRICE_SOURCE_CHOICES:
        raise AdminError(f"Price source must be one of: {', '.join(model_catalog.PRICE_SOURCE_CHOICES)}.")
    if source in ("models_dev", "openrouter"):
        prov = db.row("SELECT kind, base_url FROM providers WHERE id = ?", (provider_id,))
        resolved = model_catalog.resolve_model(
            provider_id,
            model_id,
            remote_name=row["remote_name"],
            manual_input=row.get("input_usd_per_mtok"),
            manual_output=row.get("output_usd_per_mtok"),
            provider_kind=prov["kind"] if prov else None,
            provider_base_url=prov.get("base_url") if prov else None,
        )
        if source not in resolved["catalog_prices"]:
            raise AdminError(f"No catalog entry for this model in {source}.")
    model_catalog.set_price_source_choice(provider_id, model_id, source)
    return get_model(model_id)  # type: ignore[return-value]


def delete_model(model_id: str) -> None:
    row = db.row("SELECT model_id, provider_id FROM provider_models WHERE model_id = ?", (model_id,))
    if row is None:
        raise NotFound(model_id)
    import model_catalog

    with db.transaction():
        db.execute("DELETE FROM provider_models WHERE model_id = ?", (model_id,))  # rute peran ikut terhapus (CASCADE)
        model_catalog.delete_price_source_for_model(row["provider_id"], model_id)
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


# --- uji sambungan dan daftar model (22.2-b) -----------------------------------------------------------------------

PROBE_TIMEOUT_SECONDS = 15.0
PROBE_MAX_BYTES = 2 * 1024 * 1024
MAX_PROBED_MODELS = 500
LOCAL_HOSTS = ("localhost", "127.0.0.1", "::1")
_PROBE_KEY = re.compile(r"^[\x21-\x7e]{1,4096}$")  # tanpa spasi/kontrol: mencegah injeksi header
_GEMINI_MODELS_URL = "https://generativelanguage.googleapis.com/v1beta/models?pageSize=100"
_ANTHROPIC_BASE = "https://api.anthropic.com"


class _ProbeFailure(Exception):
    def __init__(self, status: str, detail: str) -> None:
        super().__init__(detail)
        self.status, self.detail = status, detail


def _local_targets(parts: Any, host: str) -> tuple[str, int, str, list[str]]:
    if parts.scheme not in ("http", "https") or parts.username is not None or parts.password is not None:
        raise AdminError("base_url must be http:// or https:// without credentials.")
    try:
        port = parts.port or (443 if parts.scheme == "https" else 80)
    except ValueError:
        raise AdminError("base_url has an invalid port.") from None
    target = (parts.path or "/") + (f"?{parts.query}" if parts.query else "")
    return parts.scheme, port, target, (["127.0.0.1", "::1"] if host == "localhost" else [host])


def _guarded_get(url: str, headers: dict[str, str]) -> tuple[int, bytes]:
    """GET tanpa pengalihan: alamat lokal hanya ``LOCAL_HOSTS``; selain itu wajib publik (penjaga ``web_extract``, IP dikunci). Badan dibatasi."""
    deadline = time.monotonic() + PROBE_TIMEOUT_SECONDS
    parts = urlsplit(url)
    host = (parts.hostname or "").lower()
    try:
        if host in LOCAL_HOSTS:
            scheme, port, target, addresses = _local_targets(parts, host)
        else:
            scheme, host, port, target = web_extract._parse(url)  # shortcut: fungsi privat web_extract; jadikan API publik bila irisan lain memakainya
            addresses = [web_extract._resolve_public(host, port)]
    except web_extract.WebExtractError as exc:
        if exc.code == "dns_failed":
            raise _ProbeFailure("not_reachable", "The host name could not be resolved.") from None
        raise AdminError(exc.message) from None
    response = None
    for address in addresses:
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            break
        try:
            response = web_extract._request(address, port, scheme, host, target, {**headers, "User-Agent": web_extract.USER_AGENT, "Accept": "application/json"}, (min(web_extract.CONNECT_TIMEOUT_SECONDS, remaining), remaining))
            break
        except web_extract.WebExtractError:
            continue
    if response is None:
        raise _ProbeFailure("not_reachable", "Could not reach the provider.")
    try:
        status = response.status_code
        if 300 <= status < 400:
            raise _ProbeFailure("bad_response", "The provider tried to redirect, which is not followed.")
        body = bytearray()
        try:
            for chunk in response.iter_content(65536):
                body.extend(chunk)
                if len(body) > PROBE_MAX_BYTES or time.monotonic() > deadline:
                    raise _ProbeFailure("bad_response", "The provider answer was too large or too slow.")
        except _ProbeFailure:
            raise
        except Exception:  # noqa: BLE001  # putus/timeout di tengah badan
            raise _ProbeFailure("not_reachable", "The connection broke while reading the answer.") from None
        return status, bytes(body)
    finally:
        response.close()


def _models_request(kind: str, base_url: Optional[str], key: Optional[str]) -> tuple[str, dict[str, str]]:
    if kind == "gemini":
        custom_base = _check_url(kind, base_url or os.getenv("GEMINI_BASE_URL"))
        url = f"{custom_base}/v1beta/models?pageSize=100" if custom_base else _GEMINI_MODELS_URL
        return url, {"x-goog-api-key": key} if key else {}
    base = _check_url(kind, base_url)
    if kind == "anthropic":
        headers = {"anthropic-version": "2023-06-01", **({"x-api-key": key} if key else {})}
        return f"{base or _ANTHROPIC_BASE}/v1/models?limit=100", headers
    return f"{base}/models", {"authorization": f"Bearer {key}"} if key else {}


def _model_ids(kind: str, body: bytes) -> list[str]:
    try:
        document = json.loads(body)
        items = document["models" if kind == "gemini" else "data"]
    except (ValueError, KeyError, TypeError):
        return []
    ids: list[str] = []
    for item in items if isinstance(items, list) else []:
        raw = item.get("name" if kind == "gemini" else "id") if isinstance(item, dict) else None
        if isinstance(raw, str):
            raw = raw.removeprefix("models/")
            if MODEL_ID_PATTERN.match(raw) and raw not in ids:
                ids.append(raw)
    return ids[:MAX_PROBED_MODELS]


def probe(kind: str, base_url: Optional[str], *, secret_name: Optional[str] = None, api_key: Optional[str] = None) -> dict[str, Any]:
    """Panggil daftar model provider. ``status``: ``ok`` | ``key_rejected`` | ``not_reachable`` | ``no_model_list`` (alur tetap lanjut)
    | ``rate_limited`` | ``http_error`` | ``bad_response``. Kunci hanya dipakai untuk satu permintaan; tidak dikembalikan, dicatat, atau disimpan."""
    import secret_store

    if kind not in KINDS:
        raise AdminError(f"Unknown provider kind: {kind}")
    key = api_key
    if key is None and secret_name:
        if not secret_store.NAME_RE.match(secret_name):
            raise AdminError("secret_name is not valid.")
        key = secret_store.resolve_env(secret_name.upper())
    if key is not None and not _PROBE_KEY.match(key):
        raise AdminError("The key is not valid (no spaces or control characters, at most 4096 characters).")
    url, headers = _models_request(kind, base_url, key or None)
    result: dict[str, Any] = {"ok": False, "status": "", "http_status": None, "models": [], "detail": ""}
    try:
        status, body = _guarded_get(url, headers)
    except _ProbeFailure as exc:
        return {**result, "status": exc.status, "detail": exc.detail}
    result["http_status"] = status
    if status in (401, 403):
        return {**result, "status": "key_rejected", "detail": "The provider rejected the key."}
    if status in (404, 405, 501):
        return {**result, "ok": True, "status": "no_model_list", "detail": "The provider has no model list; enter model names by hand."}
    if status == 429:
        return {**result, "ok": True, "status": "rate_limited", "detail": "The key is valid (the provider is rate limiting right now)."}
    if status >= 400:
        return {**result, "status": "http_error", "detail": f"The provider answered {status}."}
    models = _model_ids(kind, body)
    if not models:
        return {**result, "ok": True, "status": "no_model_list", "detail": "The provider answered but listed no models; enter model names by hand."}
    import model_catalog

    return {**result, "ok": True, "status": "ok", "models": models, "catalog": model_catalog.lookup_for_probe(kind, base_url, models), "detail": "Connected."}


# --- tambah cepat (22.2-c) -----------------------------------------------------------------------------------------

MAX_QUICK_MODELS = 100


def quick_add(*, preset_id: Optional[str], provider_id: Optional[str], kind: Optional[str], name: Optional[str], base_url: Optional[str], secret_name: Optional[str], api_key: Optional[str], models: list[dict[str, Any]]) -> dict[str, Any]:
    """Satu transaksi: simpan kunci, buat provider, daftarkan model. Tidak menyentuh ``role_routes`` (K-9). Gagal di tengah = tidak ada sisa.
    Dengan ``preset_id``, kind/name/base_url/secret_name diambil dari preset (isian ini harus kosong); selain itu isian kustom. Tidak menimpa provider/model yang ada."""
    import provider_presets
    import secret_store

    if preset_id is not None:
        preset = next((item for item in provider_presets.load() if item["id"] == preset_id), None)
        if preset is None:
            raise AdminError("Unknown preset.")
        if any(value is not None for value in (kind, name, base_url, secret_name)):
            raise AdminError("A preset sets kind, name, base_url and secret_name; leave them empty.")
        provider_id = provider_id or preset["id"]
        kind, name, base_url, secret_name = preset["kind"], preset["name"], preset["base_url"], preset["secret_name"]
    elif not (provider_id and kind and name):
        raise AdminError("Without a preset, provider_id, kind and name are required.")
    if not ID_PATTERN.match(provider_id):
        raise AdminError("Provider id: lowercase letters, digits, _ or -, starting with a letter, at most 32 characters.")
    if kind not in KINDS:
        raise AdminError(f"Unknown provider kind: {kind}")
    if provider_id == BUILTIN_PROVIDER_ID and preset_id != BUILTIN_PROVIDER_ID:
        raise AdminError("The built-in 'gemini' provider cannot be added again.")
    if not name.strip():
        raise AdminError("name is required.")
    url = _check_url(kind, base_url)
    if secret_name is not None and not secret_store.NAME_RE.match(secret_name):
        raise AdminError("secret_name is not valid.")
    if api_key is not None and secret_name is None:
        raise AdminError("api_key needs a secret_name.")
    if not 1 <= len(models) <= MAX_QUICK_MODELS:
        raise AdminError(f"Choose between 1 and {MAX_QUICK_MODELS} models.")
    ids = [item["model_id"] for item in models]
    if len(set(ids)) != len(ids):
        raise AdminError("The same model is listed twice.")
    ref = f"env:{secret_name.upper()}" if secret_name else None  # sama dengan provider tulisan tangan: kunci GUI dulu, lalu variabel lingkungan
    is_builtin_preset = preset_id == BUILTIN_PROVIDER_ID and provider_id == BUILTIN_PROVIDER_ID
    try:
        with secret_store.atomic():
            existing = db.row("SELECT id, api_key_ref FROM providers WHERE id = ?", (provider_id,))
            if existing and not is_builtin_preset:
                raise Conflict(f"A provider with id '{provider_id}' already exists.")
            for model_id in ids:
                owner = db.row("SELECT provider_id FROM provider_models WHERE model_id = ?", (model_id,))
                if owner and not (is_builtin_preset and owner["provider_id"] == BUILTIN_PROVIDER_ID):
                    raise Conflict(f"The model '{model_id}' is already registered.")
            if api_key is not None:
                secret_store.put(secret_name, api_key)  # type: ignore[arg-type]
            if is_builtin_preset and existing:
                effective_ref = ref if api_key is not None else (existing.get("api_key_ref") or ref)
                db.execute("UPDATE providers SET enabled = 1, api_key_ref = ? WHERE id = ?", (effective_ref, provider_id))
            else:
                provider_router.upsert_provider(provider_id, kind, name.strip(), url, ref, True, None)
            for item in models:
                put_model(item["model_id"], provider_id=provider_id, remote_name=item.get("remote_name"), capabilities=item.get("capabilities") or {}, input_usd_per_mtok=item.get("input_usd_per_mtok"), output_usd_per_mtok=item.get("output_usd_per_mtok"))
    except secret_store.SecretError as exc:
        raise AdminError(str(exc)) from None
    provider_router.invalidate_role_cache()
    return {"provider": get_provider(provider_id), "models": [get_model(model_id) for model_id in ids]}


# --- kesiapan lokal (31b.4) ----------------------------------------------------------------------------------------

READINESS_ROLES = ("agent_step", "vision", "decide")
_STATUS_RANK = {"ready": 0, "degraded": 1, "blocked": 2}


def _is_local_provider(row: dict[str, Any]) -> bool:
    """Provider lokal (tanpa wajib kunci): selain ``gemini`` bawaan, ber-URL HTTP(S) loopback."""
    if row.get("kind") == "gemini":
        return False
    url = row.get("base_url")
    if not isinstance(url, str) or not url.strip():
        return False
    try:
        parts = urlsplit(url.strip())
    except ValueError:
        return False
    return parts.scheme in ("http", "https") and (parts.hostname or "").lower() in LOCAL_HOSTS


def _epoch_to_iso_z(epoch: float) -> str:
    return datetime.fromtimestamp(epoch, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _next_utc_midnight_epoch(now_epoch: float) -> float:
    now_dt = datetime.fromtimestamp(now_epoch, tz=timezone.utc)
    midnight = (now_dt + timedelta(days=1)).replace(hour=0, minute=0, second=0, microsecond=0)
    return midnight.timestamp()


def _check_candidate(model_id: str, provider_row: dict[str, Any], *, model_health_mod: Any) -> Optional[dict[str, Any]]:
    """Periksa kesiapan satu kandidat ``(model_id, provider_row)`` murni dari state lokal (tanpa mutasi, tanpa jaringan).
    Mengembalikan dict issue jika tidak siap, atau ``None`` jika siap."""
    provider_id = provider_row["id"]
    base_issue: dict[str, Any] = {
        "provider_id": provider_id,
        "provider_name": provider_row.get("name") or provider_id,
        "model_id": model_id,
    }
    if not bool(provider_row.get("enabled")):
        return {"code": "provider_disabled", **base_issue}

    if not _is_local_provider(provider_row):
        refs = key_pool.refs_for(provider_row)
        refs_with_key = [ref for ref in refs if bool(provider_router.resolve_secret(ref))]
        if not refs_with_key:
            return {"code": "no_key", **base_issue}
        disabled = key_pool.states(provider_id)
        usable = [ref for ref in refs_with_key if ref not in disabled]
        if not usable:
            return {"code": "all_keys_disabled", **base_issue}
        cooling: list[float] = []
        has_ready_key = False
        for ref in usable:
            remaining = key_pool.cooldown_remaining(provider_id, ref)
            cd_model = key_pool.cooldown_model(provider_id, ref) if remaining > 0 else None
            if remaining > 0 and (cd_model is None or cd_model == model_id):
                cooling.append(remaining)
            else:
                has_ready_key = True
                break
        if not has_ready_key and cooling:
            min_remaining = min(cooling)
            until_epoch = key_pool._now() + min_remaining
            return {
                "code": "all_keys_cooldown",
                **base_issue,
                "ready_in_seconds": max(1, math.ceil(min_remaining)),
                "next_ready_at": _epoch_to_iso_z(until_epoch),
            }

    limit = provider_row.get("daily_request_limit")
    if limit is not None and provider_router.usage_today(provider_id)["requests"] >= int(limit):
        now_epoch = time.time()
        reset_epoch = _next_utc_midnight_epoch(now_epoch)
        return {
            "code": "daily_limit_reached",
            **base_issue,
            "ready_in_seconds": max(1, math.ceil(reset_epoch - now_epoch)),
            "next_ready_at": _epoch_to_iso_z(reset_epoch),
        }

    if model_health_mod.is_open(model_id):
        until_epoch = model_health_mod.open_until_epoch(model_id)
        issue: dict[str, Any] = {"code": "circuit_open", **base_issue}
        if until_epoch is not None:
            iso_z = _epoch_to_iso_z(until_epoch)
            diff = until_epoch - model_health_mod._now()
            issue["open_until"] = iso_z
            issue["next_ready_at"] = iso_z
            issue["ready_in_seconds"] = max(0, math.ceil(diff))
        return issue

    return None


def _evaluate_chain(chain: list[tuple[str, dict[str, Any]]], *, model_health_mod: Any) -> dict[str, Any]:
    """Evaluasi rantai ``[(model_id, provider_row), ...]`` menjadi ringkasan kesiapan peran/percakapan."""
    if not chain:
        return {
            "status": "blocked",
            "primary_model": None,
            "primary_provider": None,
            "primary_issue": "no_models_configured",
            "ready_model": None,
            "ready_provider": None,
            "next_ready_at": None,
            "ready_in_seconds": None,
            "issues": [],
        }
    primary_model, primary_prov = chain[0]
    issues: list[dict[str, Any]] = []
    ready_pair: Optional[tuple[str, str]] = None
    for model_id, prov_row in chain:
        issue = _check_candidate(model_id, prov_row, model_health_mod=model_health_mod)
        if issue is None:
            ready_pair = (model_id, prov_row["id"])
            break
        issues.append(issue)

    if ready_pair is not None and not issues:
        status = "ready"
    elif ready_pair is not None:
        status = "degraded"
    else:
        status = "blocked"

    severity = "error" if status == "blocked" else "warning"
    for item in issues:
        item["severity"] = severity

    earliest_at: Optional[str] = None
    earliest_secs: Optional[int] = None
    for item in issues:
        secs = item.get("ready_in_seconds")
        at = item.get("next_ready_at")
        if isinstance(secs, int) and isinstance(at, str) and (earliest_secs is None or secs < earliest_secs):
            earliest_secs = secs
            earliest_at = at

    return {
        "status": status,
        "primary_model": primary_model,
        "primary_provider": primary_prov["id"],
        "primary_issue": issues[0]["code"] if issues else None,
        "ready_model": ready_pair[0] if ready_pair else None,
        "ready_provider": ready_pair[1] if ready_pair else None,
        "next_ready_at": earliest_at,
        "ready_in_seconds": earliest_secs,
        "issues": issues,
    }


def _dedupe_chain(chain: list[tuple[str, dict[str, Any]]]) -> list[tuple[str, dict[str, Any]]]:
    seen: set[str] = set()
    out: list[tuple[str, dict[str, Any]]] = []
    for model_id, prov_row in chain:
        if not model_id or model_id in seen:
            continue
        seen.add(model_id)
        out.append((model_id, prov_row))
    return out


def readiness(conversation_id: Optional[str] = None, role: Optional[str] = None) -> dict[str, Any]:
    """Agregasi kesiapan lokal semua peran (atau satu ``role``) dan override ``/model`` percakapan (31b.4).

    Murni dari SQLite + cache memori (``key_pool``, ``model_health``, ``provider_usage``, ``budget_guard``):
    0 panggilan jaringan keluar dan tidak pernah mengembalikan nilai kunci API.
    """
    import budget_guard
    import model_health
    import model_registry

    if role is not None and not ROLE_PATTERN.match(role):
        raise AdminError("Role name: lowercase letters, digits or _, starting with a letter, at most 32 characters.")

    providers_by_id = {row["id"]: row for row in db.rows("SELECT * FROM providers")}
    models_to_provider = {row["model_id"]: row["provider_id"] for row in db.rows("SELECT model_id, provider_id FROM provider_models")}
    configured_routes: dict[str, list[tuple[str, dict[str, Any]]]] = {}
    for row in db.rows("SELECT role, model_id FROM role_routes ORDER BY role, position"):
        prov_id = models_to_provider.get(row["model_id"])
        prov = providers_by_id.get(prov_id) if prov_id else None
        if prov is not None:
            configured_routes.setdefault(row["role"], []).append((row["model_id"], prov))

    default_gemini = providers_by_id.get(BUILTIN_PROVIDER_ID)

    def _chain_for(name: str) -> list[tuple[str, dict[str, Any]]]:
        explicit = configured_routes.get(name)
        if explicit:
            return _dedupe_chain(explicit)
        if name == provider_router.AGENT_STEP_ROLE:
            if default_gemini is not None:
                default_model = model_registry.decide(model_registry.DEFAULT_TASK_CLASS).model
                return [(default_model, default_gemini)]
            return []
        if name == provider_router.VISION_ROLE:
            return _chain_for(provider_router.AGENT_STEP_ROLE)
        if name == provider_router.DECIDE_ROLE:
            if default_gemini is not None:
                return [(provider_router.DECIDE_DEFAULT_MODEL, default_gemini)]
            return []
        return []

    if role is not None:
        target_roles = [role]
    else:
        extras = sorted(name for name in configured_routes if name not in READINESS_ROLES)
        target_roles = [*READINESS_ROLES, *extras]

    roles_out: dict[str, dict[str, Any]] = {
        name: _evaluate_chain(_chain_for(name), model_health_mod=model_health)
        for name in target_roles
    }

    conversation_out: Optional[dict[str, Any]] = None
    if conversation_id:
        conv_row = db.row("SELECT id, model_override FROM conversations WHERE id = ?", (conversation_id,))
        if conv_row is not None:
            override = conv_row.get("model_override")
            if isinstance(override, str) and override.strip():
                override = override.strip()
                prov_id = models_to_provider.get(override, BUILTIN_PROVIDER_ID)
                prov = providers_by_id.get(prov_id)
                base_chain = _dedupe_chain(configured_routes.get(provider_router.AGENT_STEP_ROLE, []))
                conv_chain = [(override, prov)] if prov is not None else []
                conv_chain.extend(item for item in base_chain if item[0] != override)
                conv_eval = _evaluate_chain(_dedupe_chain(conv_chain), model_health_mod=model_health)
                conversation_out = {"id": conv_row["id"], "model_override": override, **conv_eval}
            else:
                agent_eval = roles_out.get(provider_router.AGENT_STEP_ROLE) or _evaluate_chain(
                    _chain_for(provider_router.AGENT_STEP_ROLE),
                    model_health_mod=model_health,
                )
                conversation_out = {"id": conv_row["id"], "model_override": None, **agent_eval}

    statuses = [entry["status"] for entry in roles_out.values()]
    if conversation_out is not None:
        statuses.append(conversation_out["status"])
    overall = max(statuses, key=lambda s: _STATUS_RANK[s]) if statuses else "blocked"

    raw_budget = budget_guard.status()
    budget_over = raw_budget.get("state") == "over"
    budget_out = {
        "month": raw_budget.get("month"),
        "state": raw_budget.get("state"),
        "spent_usd": raw_budget.get("spent_usd"),
        "limit_usd": raw_budget.get("limit_usd"),
        "pct": raw_budget.get("pct"),
        "affects_chat": False,
        "affects_automation": budget_over,
    }
    warnings: list[dict[str, Any]] = []
    if budget_over:
        warnings.append({
            "code": "budget_exceeded",
            "severity": "warning",
            "affects_chat": False,
            "affects_automation": True,
            "spent_usd": budget_out["spent_usd"],
            "limit_usd": budget_out["limit_usd"],
            "pct": budget_out["pct"],
        })

    return {
        "overall": overall,
        "budget": budget_out,
        "warnings": warnings,
        "roles": roles_out,
        "conversation": conversation_out,
    }
