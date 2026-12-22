"""Katalog harga dan kapabilitas model (25.4, ADR docs/ARCHITECTURE.md §9).

Sumber data:
* ``models.dev`` (MIT): snapshot bawaan terpangkas ``catalog/models_dev.json.gz`` ikut installer; cache lokal di ``<data>/model_catalog/models_dev.json``.
* ``OpenRouter``: hanya lewat Refresh dari mesin pemilik (tidak dikemas di installer); cache lokal di ``<data>/model_catalog/openrouter.json``.

Invarian (ADR §9.4):
* Harga katalog tidak pernah ditulis ke ``provider_models``; harga manual yang terisi di ``provider_models`` selalu menang.
* Pilihan sumber harga per model disimpan di ``app_settings`` dengan kunci ``catalog_price_source:<provider_id>:<model_id>``.
* Refresh tidak mengirim kredensial, host dipin ke ``models.dev`` / ``openrouter.ai``, HTTPS saja, tanpa pengalihan lintas host, ukuran dibatasi, tanpa retry otomatis.
* Gagal memuat (luring, rusak, terlalu besar, 401/429) mempertahankan salinan terakhir dan tidak memblokir chat, sheet, atau Usage.
"""

from __future__ import annotations

import gzip
import hashlib
import json
import logging
import math
import os
import secrets
import time
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation
from pathlib import Path
from typing import Any, Callable, Optional
from urllib.parse import urljoin, urlsplit

import web_extract
from store import app_settings, db

logger = logging.getLogger(__name__)

MODELS_DEV_URL = "https://models.dev/api.json"
OPENROUTER_URL = "https://openrouter.ai/api/v1/models"
PINNED_HOSTS = frozenset({"models.dev", "openrouter.ai"})
LOCAL_HOSTS = frozenset({"localhost", "127.0.0.1", "::1"})

FETCH_TIMEOUT_SECONDS = 15.0
MAX_DOWNLOAD_BYTES = 16 * 1024 * 1024  # 16 MB; models.dev mentah 6,83 MB per 2026-11-26
MAX_REDIRECTS = 2
STALE_AFTER_SECONDS = 24 * 3600
OLD_AFTER_SECONDS = 30 * 24 * 3600
SCHEMA_VERSION = 1

PRICE_SOURCE_CHOICES = ("manual", "models_dev", "openrouter")
VALID_RECORD_SOURCES = ("manual", "models_dev", "openrouter", "none")
PRICE_SOURCE_PREFIX = "catalog_price_source:"
AUTO_REFRESH_KEY = "catalog_auto_refresh"

SHIPPED_MODELS_DEV = Path(__file__).resolve().parent / "catalog" / "models_dev.json.gz"

_PROVIDER_ALIASES: dict[str, str] = {
    "gemini": "google",
    "google": "google",
    "groq": "groq",
    "openrouter": "openrouter",
    "cerebras": "cerebras",
    "anthropic": "anthropic",
    "openai": "openai",
    "deepseek": "deepseek",
    "mistral": "mistral",
    "xai": "xai",
    "together": "togetherai",
    "fireworks": "fireworks-ai",
}

_HOST_ALIASES: dict[str, str] = {
    "generativelanguage.googleapis.com": "google",
    "api.groq.com": "groq",
    "openrouter.ai": "openrouter",
    "api.cerebras.ai": "cerebras",
    "api.anthropic.com": "anthropic",
    "api.openai.com": "openai",
    "api.deepseek.com": "deepseek",
    "api.mistral.ai": "mistral",
    "api.x.ai": "xai",
    "api.together.ai": "togetherai",
    "api.fireworks.ai": "fireworks-ai",
}

_FORBIDDEN_HEADERS = frozenset({"authorization", "cookie", "x-api-key", "x-goog-api-key", "proxy-authorization"})

Transport = Callable[[str, dict[str, str]], tuple[int, bytes]]

_file_cache: dict[str, tuple[tuple[int, int, int], dict[str, Any]]] = {}


class CatalogFetchError(Exception):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


def clear_cache() -> None:
    """Bersihkan cache memori berkas katalog (dipakai test)."""
    _file_cache.clear()


def _utc_now(now: Optional[datetime] = None) -> datetime:
    if now is None:
        return datetime.now(timezone.utc)
    return now.astimezone(timezone.utc) if now.tzinfo else now.replace(tzinfo=timezone.utc)


def _iso_utc(moment: datetime) -> str:
    return _utc_now(moment).strftime("%Y-%m-%dT%H:%M:%SZ")


def _parse_iso(value: Any) -> Optional[datetime]:
    if not isinstance(value, str) or not value.strip():
        return None
    text = value.strip()
    if text.endswith("Z"):
        text = text[:-1] + "+00:00"
    try:
        parsed = datetime.fromisoformat(text)
    except ValueError:
        return None
    return parsed.astimezone(timezone.utc) if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)


def _catalog_dir(data_dir: Optional[Path] = None) -> Path:
    return (Path(data_dir) if data_dir is not None else db.data_dir()) / "model_catalog"


def _atomic_write_json(target: Path, payload: dict[str, Any]) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    tmp = target.parent / f".{target.name}.{os.getpid()}.{secrets.token_hex(4)}.tmp"
    encoded = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    try:
        with open(tmp, "wb") as handle:
            handle.write(encoded)
            handle.flush()
        os.replace(tmp, target)
        _file_cache.pop(str(target), None)
    except BaseException:
        try:
            tmp.unlink(missing_ok=True)
        except OSError:
            pass
        raise


def _read_cached_json(path: Path, *, gzipped: bool = False) -> Optional[dict[str, Any]]:
    try:
        stat = path.stat()
    except OSError:
        return None
    key = str(path)
    sig = (stat.st_ino, stat.st_mtime_ns, stat.st_size)  # ino: os.replace selalu memberi berkas baru
    cached = _file_cache.get(key)
    if cached is not None and cached[0] == sig:
        return cached[1]
    try:
        raw = gzip.decompress(path.read_bytes()) if gzipped else path.read_bytes()
        doc = json.loads(raw.decode("utf-8"))
    except (OSError, ValueError, EOFError, UnicodeDecodeError):
        return None
    if not isinstance(doc, dict):
        return None
    _file_cache[key] = (sig, doc)
    return doc


# --- validasi harga dan normalisasi sumber -------------------------------------------------------------------------


def _parse_price_per_mtok(raw: Any) -> Optional[float]:
    if raw is None or isinstance(raw, bool):
        return None
    if isinstance(raw, (int, float)):
        value = float(raw)
        if not math.isfinite(value) or value < 0:
            return None
        return round(value, 6)
    if isinstance(raw, str):
        text = raw.strip()
        if not text:
            return None
        try:
            dec = Decimal(text)
        except InvalidOperation:
            return None
        if not dec.is_finite() or dec < 0:
            return None
        return float(dec.quantize(Decimal("0.000001")))
    return None


def _parse_price_per_token(raw: Any) -> Optional[float]:
    """Harga OpenRouter berbentuk string USD per token -> USD per juta token dengan aritmetika desimal (D-6)."""
    if raw is None or isinstance(raw, bool):
        return None
    try:
        dec = Decimal(str(raw).strip())
    except InvalidOperation:
        return None
    if not dec.is_finite() or dec < 0:
        return None
    per_mtok = (dec * Decimal("1000000")).quantize(Decimal("0.000001"))
    return float(per_mtok)


def _positive_int(raw: Any) -> Optional[int]:
    if isinstance(raw, bool) or not isinstance(raw, (int, float)):
        return None
    if not math.isfinite(raw):
        return None
    val = int(raw)
    return val if val > 0 else None


def parse_models_dev(raw_bytes: bytes, *, fetched_at: Optional[str] = None, source_url: str = MODELS_DEV_URL) -> dict[str, Any]:
    """Pangkas keluaran ``https://models.dev/api.json`` ke hanya bidang yang dipakai Works."""
    try:
        document = json.loads(raw_bytes.decode("utf-8"))
    except (ValueError, UnicodeDecodeError) as exc:
        raise CatalogFetchError("invalid_catalog", "models.dev returned invalid JSON.") from exc
    if not isinstance(document, dict) or not document:
        raise CatalogFetchError("invalid_catalog", "models.dev payload must be a non-empty object.")

    providers: dict[str, Any] = {}
    total_models = 0
    for pid, pinfo in document.items():
        if not isinstance(pid, str) or not pid.strip() or not isinstance(pinfo, dict):
            continue
        models = pinfo.get("models")
        if not isinstance(models, dict) or not models:
            continue
        trimmed_models: dict[str, dict[str, Any]] = {}
        for mid, minfo in models.items():
            if not isinstance(mid, str) or not mid.strip() or not isinstance(minfo, dict):
                continue
            cost = minfo.get("cost") if isinstance(minfo.get("cost"), dict) else {}
            limit = minfo.get("limit") if isinstance(minfo.get("limit"), dict) else {}
            modalities = minfo.get("modalities") if isinstance(minfo.get("modalities"), dict) else {}
            input_mods = modalities.get("input") if isinstance(modalities.get("input"), list) else []

            entry: dict[str, Any] = {}
            pin = _parse_price_per_mtok(cost.get("input"))
            pout = _parse_price_per_mtok(cost.get("output"))
            if pin is not None and pout is not None:
                entry["in"] = pin
                entry["out"] = pout
            ctx = _positive_int(limit.get("context"))
            if ctx is not None:
                entry["ctx"] = ctx
            max_out = _positive_int(limit.get("output"))
            if max_out is not None:
                entry["max_out"] = max_out
            if "image" in input_mods:
                entry["vision"] = True
            if minfo.get("tool_call") is True:
                entry["tools"] = True
            if minfo.get("reasoning") is True:
                entry["reasoning"] = True
            trimmed_models[mid] = entry
            total_models += 1
        if trimmed_models:
            pentry: dict[str, Any] = {"models": trimmed_models}
            api_url = pinfo.get("api")
            if isinstance(api_url, str) and api_url.strip():
                pentry["api"] = api_url.strip()
            providers[pid] = pentry

    if not providers or total_models == 0:
        raise CatalogFetchError("invalid_catalog", "models.dev payload contained no usable models.")

    stamp = fetched_at or _iso_utc(_utc_now())
    return {
        "meta": {
            "schema_version": SCHEMA_VERSION,
            "source": "models_dev",
            "source_url": source_url,
            "fetched_at": stamp,
            "sha256": hashlib.sha256(raw_bytes).hexdigest(),
            "count": total_models,
            "status": "ok",
        },
        "providers": providers,
    }


def parse_openrouter(raw_bytes: bytes, *, fetched_at: Optional[str] = None, source_url: str = OPENROUTER_URL) -> dict[str, Any]:
    """Pangkas keluaran ``GET /api/v1/models`` OpenRouter ke bidang yang dipakai Works."""
    try:
        document = json.loads(raw_bytes.decode("utf-8"))
    except (ValueError, UnicodeDecodeError) as exc:
        raise CatalogFetchError("invalid_catalog", "OpenRouter returned invalid JSON.") from exc
    if not isinstance(document, dict) or not isinstance(document.get("data"), list):
        raise CatalogFetchError("invalid_catalog", "OpenRouter payload must contain a data list.")

    models: dict[str, dict[str, Any]] = {}
    for item in document["data"]:
        if not isinstance(item, dict):
            continue
        mid = item.get("id")
        if not isinstance(mid, str) or not mid.strip():
            continue
        pricing = item.get("pricing") if isinstance(item.get("pricing"), dict) else {}
        arch = item.get("architecture") if isinstance(item.get("architecture"), dict) else {}
        top = item.get("top_provider") if isinstance(item.get("top_provider"), dict) else {}
        input_mods = arch.get("input_modalities") if isinstance(arch.get("input_modalities"), list) else []
        supported = item.get("supported_parameters") if isinstance(item.get("supported_parameters"), list) else []

        entry: dict[str, Any] = {}
        pin = _parse_price_per_token(pricing.get("prompt"))
        pout = _parse_price_per_token(pricing.get("completion"))
        if pin is not None and pout is not None:
            entry["in"] = pin
            entry["out"] = pout
        ctx = _positive_int(item.get("context_length"))
        if ctx is not None:
            entry["ctx"] = ctx
        max_out = _positive_int(top.get("max_completion_tokens"))
        if max_out is not None:
            entry["max_out"] = max_out
        if "image" in input_mods:
            entry["vision"] = True
        if "tools" in supported:
            entry["tools"] = True
        if "reasoning" in supported or "include_reasoning" in supported:
            entry["reasoning"] = True
        models[mid] = entry

    if not models:
        raise CatalogFetchError("invalid_catalog", "OpenRouter payload contained no usable models.")

    stamp = fetched_at or _iso_utc(_utc_now())
    return {
        "meta": {
            "schema_version": SCHEMA_VERSION,
            "source": "openrouter",
            "source_url": source_url,
            "fetched_at": stamp,
            "sha256": hashlib.sha256(raw_bytes).hexdigest(),
            "count": len(models),
            "status": "ok",
        },
        "models": models,
    }


def _validate_cache_doc(doc: Any, expected_source: str) -> Optional[dict[str, Any]]:
    if not isinstance(doc, dict):
        return None
    meta = doc.get("meta")
    if not isinstance(meta, dict):
        return None
    if meta.get("schema_version") != SCHEMA_VERSION or meta.get("source") != expected_source:
        return None
    if _parse_iso(meta.get("fetched_at")) is None:
        return None
    if expected_source == "models_dev":
        if not isinstance(doc.get("providers"), dict) or not doc["providers"]:
            return None
    elif expected_source == "openrouter":
        if not isinstance(doc.get("models"), dict) or not doc["models"]:
            return None
    else:
        return None
    return doc


# --- transport HTTP aman (host dipin, HTTPS, tanpa kredensial, batas ukuran) ---------------------------------------


def _guarded_fetch(
    url: str,
    headers: dict[str, str],
    *,
    max_bytes: int = MAX_DOWNLOAD_BYTES,
    timeout: float = FETCH_TIMEOUT_SECONDS,
) -> tuple[int, bytes]:
    for name in headers:
        if name.lower() in _FORBIDDEN_HEADERS:
            raise CatalogFetchError("invalid_catalog", "Catalog fetches never send credentials.")
    deadline = time.monotonic() + timeout
    current = url
    for _hop in range(MAX_REDIRECTS + 1):
        try:
            scheme, host, port, target = web_extract._parse(current)
        except web_extract.WebExtractError as exc:
            raise CatalogFetchError("invalid_catalog", exc.message) from None
        if scheme != "https" or port != 443 or host not in PINNED_HOSTS:
            raise CatalogFetchError("invalid_catalog", "Catalog host is not allowed.")
        try:
            ip = web_extract._resolve_public(host, port)
        except web_extract.WebExtractError as exc:
            if exc.code == "dns_failed":
                raise CatalogFetchError("not_reachable", "The catalog host could not be resolved.") from None
            raise CatalogFetchError("invalid_catalog", exc.message) from None
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise CatalogFetchError("not_reachable", "Catalog download timed out.")
        req_headers = {**headers, "User-Agent": web_extract.USER_AGENT, "Accept": "application/json"}
        try:
            response = web_extract._request(ip, port, scheme, host, target, req_headers, (min(web_extract.CONNECT_TIMEOUT_SECONDS, remaining), remaining))
        except web_extract.WebExtractError:
            raise CatalogFetchError("not_reachable", "Could not reach the catalog server.") from None
        try:
            status = response.status_code
            if status in web_extract.REDIRECT_STATUSES and response.headers.get("location"):
                nxt = urljoin(current, response.headers["location"])
                parts = urlsplit(nxt)
                if parts.scheme.lower() != "https" or (parts.hostname or "").lower() != host:
                    raise CatalogFetchError("invalid_catalog", "Cross-host redirect is not allowed.")
                current = nxt
                continue
            if 300 <= status < 400:
                raise CatalogFetchError("invalid_catalog", "Unexpected redirect response.")
            declared = response.headers.get("content-length", "")
            if declared.isdigit() and int(declared) > max_bytes:
                raise CatalogFetchError("invalid_catalog", "Catalog response is too large.")
            body = bytearray()
            try:
                for chunk in response.iter_content(65536):
                    if time.monotonic() > deadline:
                        raise CatalogFetchError("not_reachable", "Catalog download timed out.")
                    body.extend(chunk)
                    if len(body) > max_bytes:
                        raise CatalogFetchError("invalid_catalog", "Catalog response is too large.")
            except CatalogFetchError:
                raise
            except Exception:  # noqa: BLE001
                raise CatalogFetchError("not_reachable", "The connection broke while reading the catalog.") from None
            return status, bytes(body)
        finally:
            response.close()
    raise CatalogFetchError("invalid_catalog", "Too many redirects.")


def _classify_http_status(status: int) -> Optional[str]:
    if status in (401, 403):
        return "key_rejected"
    if status == 429:
        return "rate_limited"
    if status >= 400 or status < 200:
        return "invalid_catalog"
    return None


# --- muat cache dan snapshot bawaan --------------------------------------------------------------------------------


def load_models_dev(*, data_dir: Optional[Path] = None, shipped_path: Optional[Path] = None) -> tuple[Optional[dict[str, Any]], bool]:
    """Kembalikan ``(dokumen, from_snapshot)``; cache valid di data dir menang atas snapshot bawaan."""
    cache_path = _catalog_dir(data_dir) / "models_dev.json"
    cached = _validate_cache_doc(_read_cached_json(cache_path), "models_dev")
    if cached is not None:
        return cached, False
    bundle = shipped_path if shipped_path is not None else SHIPPED_MODELS_DEV
    gzipped = bundle.suffix == ".gz"
    shipped = _validate_cache_doc(_read_cached_json(bundle, gzipped=gzipped), "models_dev")
    if shipped is not None:
        return shipped, True
    return None, False


def load_openrouter(*, data_dir: Optional[Path] = None) -> Optional[dict[str, Any]]:
    """OpenRouter tidak pernah dikemas di installer; hanya dari cache lokal hasil Refresh."""
    cache_path = _catalog_dir(data_dir) / "openrouter.json"
    return _validate_cache_doc(_read_cached_json(cache_path), "openrouter")


def _load_state(data_dir: Optional[Path] = None) -> dict[str, Any]:
    raw = _read_cached_json(_catalog_dir(data_dir) / "state.json")
    return raw if isinstance(raw, dict) else {}


def _save_state(state: dict[str, Any], data_dir: Optional[Path] = None) -> None:
    _atomic_write_json(_catalog_dir(data_dir) / "state.json", state)


# --- pengaturan di app_settings (pilihan per model & auto-refresh) -------------------------------------------------


def auto_refresh_enabled() -> bool:
    """Sakelar 'Refresh automatically' (ADR §9.4 D-1): bawaan aktif."""
    row = db.row("SELECT value FROM app_settings WHERE key = ?", (AUTO_REFRESH_KEY,))
    if row is None:
        return True
    try:
        value = json.loads(row["value"]) if isinstance(row["value"], str) else row["value"]
    except ValueError:
        return True
    return value if isinstance(value, bool) else True


def set_auto_refresh(enabled: bool) -> bool:
    if not isinstance(enabled, bool):
        raise ValueError("auto_refresh must be a boolean.")
    db.execute(
        "INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?) "
        "ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
        (AUTO_REFRESH_KEY, json.dumps(enabled), db.now_iso()),
    )
    return enabled


def price_source_key(provider_id: str, model_id: str) -> str:
    return f"{PRICE_SOURCE_PREFIX}{provider_id}:{model_id}"


def parse_price_source_key(key: str) -> Optional[tuple[str, str]]:
    """Urai ``catalog_price_source:<provider_id>:<model_id>`` dengan ``split(':', 2)`` (model_id boleh memuat ``:``)."""
    parts = key.split(":", 2)
    if len(parts) != 3 or parts[0] != "catalog_price_source" or not parts[1] or not parts[2]:
        return None
    return parts[1], parts[2]


def get_price_source_choice(provider_id: str, model_id: str) -> Optional[str]:
    row = db.row("SELECT value FROM app_settings WHERE key = ?", (price_source_key(provider_id, model_id),))
    if row is None:
        return None
    try:
        value = json.loads(row["value"]) if isinstance(row["value"], str) else row["value"]
    except ValueError:
        return None
    return value if value in PRICE_SOURCE_CHOICES else None


def set_price_source_choice(provider_id: str, model_id: str, source: Optional[str]) -> Optional[str]:
    key = price_source_key(provider_id, model_id)
    if source is None:
        db.execute("DELETE FROM app_settings WHERE key = ?", (key,))
        return None
    if source not in PRICE_SOURCE_CHOICES:
        raise ValueError(f"price_source must be one of: {', '.join(PRICE_SOURCE_CHOICES)}")
    db.execute(
        "INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?) "
        "ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
        (key, json.dumps(source), db.now_iso()),
    )
    return source


def delete_price_source_for_model(provider_id: str, model_id: str) -> None:
    db.execute("DELETE FROM app_settings WHERE key = ?", (price_source_key(provider_id, model_id),))


def delete_price_sources_for_provider(provider_id: str) -> None:
    db.execute("DELETE FROM app_settings WHERE key LIKE ?", (f"{PRICE_SOURCE_PREFIX}{provider_id}:%",))


# --- refresh dan status --------------------------------------------------------------------------------------------


def _fetch_one(
    source: str,
    url: str,
    parser: Callable[..., dict[str, Any]],
    *,
    transport: Optional[Transport],
    now: datetime,
    data_dir: Optional[Path],
    max_bytes: int = MAX_DOWNLOAD_BYTES,
) -> tuple[bool, Optional[str], Optional[dict[str, Any]]]:
    fetcher = transport or (lambda u, h: _guarded_fetch(u, h, max_bytes=max_bytes))
    try:
        http_status, raw = fetcher(url, {})
    except CatalogFetchError as exc:
        return False, exc.code, None
    except Exception:  # noqa: BLE001
        return False, "not_reachable", None

    if len(raw) > max_bytes:
        return False, "invalid_catalog", None
    err = _classify_http_status(http_status)
    if err is not None:
        return False, err, None
    try:
        doc = parser(raw, fetched_at=_iso_utc(now), source_url=url)
    except CatalogFetchError as exc:
        return False, exc.code, None
    try:
        _atomic_write_json(_catalog_dir(data_dir) / f"{source}.json", doc)
    except OSError:
        logger.warning("model_catalog: gagal menulis cache %s", source)
        return False, "invalid_catalog", None
    return True, None, doc


def refresh(
    *,
    transport: Optional[Transport] = None,
    now: Optional[datetime] = None,
    data_dir: Optional[Path] = None,
    shipped_path: Optional[Path] = None,
    max_bytes: int = MAX_DOWNLOAD_BYTES,
) -> dict[str, Any]:
    """Segarkan models.dev dan OpenRouter tanpa kredensial dan tanpa retry. Gagal = salinan lama dipertahankan."""
    moment = _utc_now(now)
    stamp = _iso_utc(moment)
    prev = _load_state(data_dir)
    prev_sources = prev.get("sources") if isinstance(prev.get("sources"), dict) else {}

    md_ok, md_err, _ = _fetch_one("models_dev", MODELS_DEV_URL, parse_models_dev, transport=transport, now=moment, data_dir=data_dir, max_bytes=max_bytes)
    or_ok, or_err, _ = _fetch_one("openrouter", OPENROUTER_URL, parse_openrouter, transport=transport, now=moment, data_dir=data_dir, max_bytes=max_bytes)

    sources_state = {
        "models_dev": {
            "last_status": "ok" if md_ok else "failed",
            "last_error": md_err,
            "last_attempt_at": stamp,
        },
        "openrouter": {
            "last_status": "ok" if or_ok else "failed",
            "last_error": or_err,
            "last_attempt_at": stamp,
        },
    }
    # Jika models_dev gagal, keseluruhan dianggap gagal; jika hanya openrouter gagal (mis. 401/429), tetap dilaporkan di last_error dan sumbernya.
    overall_err = md_err or or_err
    state = {
        **prev,
        "last_attempt_at": stamp,
        "last_error": overall_err,
        "sources": {**prev_sources, **sources_state},
    }
    try:
        _save_state(state, data_dir)
    except OSError:
        logger.warning("model_catalog: gagal menyimpan state.json")
    return status(now=moment, data_dir=data_dir, shipped_path=shipped_path)


def _age_seconds(iso: Optional[str], now: datetime) -> Optional[float]:
    parsed = _parse_iso(iso)
    if parsed is None:
        return None
    return max(0.0, (now - parsed).total_seconds())


def status(
    *,
    now: Optional[datetime] = None,
    data_dir: Optional[Path] = None,
    shipped_path: Optional[Path] = None,
) -> dict[str, Any]:
    """Status katalog saat ini untuk kartu 'Model catalog' di UI (K6: kode status + waktu, teks dibuat UI)."""
    moment = _utc_now(now)
    md_doc, md_snapshot = load_models_dev(data_dir=data_dir, shipped_path=shipped_path)
    or_doc = load_openrouter(data_dir=data_dir)
    state = _load_state(data_dir)
    st_sources = state.get("sources") if isinstance(state.get("sources"), dict) else {}

    md_meta = md_doc["meta"] if md_doc else None
    or_meta = or_doc["meta"] if or_doc else None
    md_st = st_sources.get("models_dev") if isinstance(st_sources.get("models_dev"), dict) else {}
    or_st = st_sources.get("openrouter") if isinstance(st_sources.get("openrouter"), dict) else {}

    md_fetched = md_meta["fetched_at"] if md_meta else None
    or_fetched = or_meta["fetched_at"] if or_meta else None

    dates = [d for d in (_parse_iso(md_fetched), _parse_iso(or_fetched)) if d is not None]
    newest = max(dates) if dates else None
    updated_at = _iso_utc(newest) if newest is not None else None
    age = max(0.0, (moment - newest).total_seconds()) if newest is not None else None
    is_old = age is not None and age > OLD_AFTER_SECONDS
    is_stale = age is None or age > STALE_AFTER_SECONDS

    last_error = state.get("last_error") if isinstance(state.get("last_error"), str) else None
    md_failed = md_st.get("last_status") == "failed"
    or_failed = or_st.get("last_status") == "failed"

    if md_doc is None and or_doc is None:
        overall = "failed" if last_error else "empty"
    elif md_failed or (or_failed and md_st.get("last_status") != "ok"):
        overall = "failed"
    elif or_failed:
        overall = "partial"
    elif is_old:
        overall = "old"
    elif is_stale:
        overall = "stale"
    else:
        overall = "fresh"

    return {
        "auto_refresh": auto_refresh_enabled(),
        "status": overall,
        "updated_at": updated_at,
        "is_old": is_old,
        "is_stale": is_stale,
        "last_attempt_at": state.get("last_attempt_at"),
        "last_error": last_error,
        "sources": {
            "models_dev": {
                "available": md_doc is not None,
                "from_snapshot": md_snapshot,
                "fetched_at": md_fetched,
                "count": int(md_meta["count"]) if md_meta else 0,
                "last_status": md_st.get("last_status") or ("snapshot" if md_snapshot else ("ok" if md_doc else "never")),
                "last_error": md_st.get("last_error"),
            },
            "openrouter": {
                "available": or_doc is not None,
                "from_snapshot": False,
                "fetched_at": or_fetched,
                "count": int(or_meta["count"]) if or_meta else 0,
                "last_status": or_st.get("last_status") or ("ok" if or_doc else "never"),
                "last_error": or_st.get("last_error"),
            },
        },
    }


def should_auto_refresh(*, now: Optional[datetime] = None, data_dir: Optional[Path] = None, shipped_path: Optional[Path] = None) -> bool:
    """True bila auto-refresh aktif, henti darurat K-14 mati, dan salinan lebih tua dari 24 jam (atau belum pernah di-refresh)."""
    if app_settings.automation_paused():
        return False
    if not auto_refresh_enabled():
        return False
    moment = _utc_now(now)
    # Bila sudah pernah mencoba refresh dalam 24 jam terakhir (walau gagal), jangan mengulang otomatis pada pembukaan cepat (D-6).
    state = _load_state(data_dir)
    attempt_age = _age_seconds(state.get("last_attempt_at"), moment)
    if attempt_age is not None and attempt_age < STALE_AFTER_SECONDS:
        return False
    cur = status(now=moment, data_dir=data_dir, shipped_path=shipped_path)
    return bool(cur["is_stale"] or not cur["sources"]["openrouter"]["available"])


def maybe_auto_refresh(
    *,
    transport: Optional[Transport] = None,
    now: Optional[datetime] = None,
    data_dir: Optional[Path] = None,
    shipped_path: Optional[Path] = None,
) -> bool:
    """Pemeriksaan sekali saat aplikasi dibuka (ADR §9.4 D-1); gagal diam-diam dan tidak pernah melempar."""
    try:
        if not should_auto_refresh(now=now, data_dir=data_dir, shipped_path=shipped_path):
            return False
        refresh(transport=transport, now=now, data_dir=data_dir, shipped_path=shipped_path)
        return True
    except Exception as exc:  # noqa: BLE001 - gagal diam-diam, tidak memblokir startup
        logger.warning("model_catalog: auto-refresh dilewati: %s", type(exc).__name__)
        return False


# --- pencocokan provider, model, dan harga efektif (D-3, D-4) ------------------------------------------------------


def _host_of(base_url: Optional[str]) -> str:
    if not base_url:
        return ""
    try:
        return (urlsplit(base_url).hostname or "").lower()
    except ValueError:
        return ""


def is_local_provider(base_url: Optional[str]) -> bool:
    return _host_of(base_url) in LOCAL_HOSTS


def is_openrouter_provider(provider_id: Optional[str], base_url: Optional[str] = None) -> bool:
    if provider_id == "openrouter":
        return True
    host = _host_of(base_url)
    return host == "openrouter.ai" or host.endswith(".openrouter.ai")


def _models_dev_provider_id(
    provider_id: Optional[str],
    provider_kind: Optional[str],
    base_url: Optional[str],
    providers_map: dict[str, Any],
) -> Optional[str]:
    if is_local_provider(base_url):
        return None
    if provider_kind == "gemini":
        return "google" if "google" in providers_map else None
    if provider_kind == "anthropic" and not base_url:
        return "anthropic" if "anthropic" in providers_map else None
    host = _host_of(base_url)
    if host and host in _HOST_ALIASES:
        mapped = _HOST_ALIASES[host]
        if mapped in providers_map:
            return mapped
    if base_url:
        norm = base_url.strip().lower().rstrip("/")
        for pid, pinfo in providers_map.items():
            api_url = pinfo.get("api")
            if isinstance(api_url, str) and api_url.strip().lower().rstrip("/") == norm:
                return pid
    if provider_id:
        aliased = _PROVIDER_ALIASES.get(provider_id.lower())
        if aliased and aliased in providers_map:
            return aliased
        if provider_id in providers_map:
            return provider_id
    if provider_kind == "anthropic" and "anthropic" in providers_map:
        return "anthropic"
    return None


def _lookup_models_dev_entry(
    md_doc: Optional[dict[str, Any]],
    provider_id: Optional[str],
    model_id: str,
    *,
    remote_name: Optional[str] = None,
    provider_kind: Optional[str] = None,
    provider_base_url: Optional[str] = None,
) -> Optional[dict[str, Any]]:
    if not md_doc:
        return None
    providers_map = md_doc.get("providers")
    if not isinstance(providers_map, dict):
        return None
    mdev_pid = _models_dev_provider_id(provider_id, provider_kind, provider_base_url, providers_map)
    if not mdev_pid:
        return None
    models_map = providers_map.get(mdev_pid, {}).get("models")
    if not isinstance(models_map, dict):
        return None
    candidates = [remote_name, model_id]
    if provider_kind == "gemini" or mdev_pid == "google":
        for name in list(candidates):
            if isinstance(name, str) and name.startswith("models/"):
                candidates.append(name.removeprefix("models/"))
    for name in candidates:
        if isinstance(name, str) and name in models_map:
            return models_map[name]
    return None


def _lookup_openrouter_entry(
    or_doc: Optional[dict[str, Any]],
    provider_id: Optional[str],
    model_id: str,
    *,
    remote_name: Optional[str] = None,
    provider_base_url: Optional[str] = None,
) -> Optional[dict[str, Any]]:
    if not or_doc or not is_openrouter_provider(provider_id, provider_base_url):
        return None
    models_map = or_doc.get("models")
    if not isinstance(models_map, dict):
        return None
    for name in (remote_name, model_id):
        if isinstance(name, str) and name in models_map:
            return models_map[name]
    return None


def _entry_price(entry: Optional[dict[str, Any]]) -> Optional[tuple[float, float]]:
    if not isinstance(entry, dict):
        return None
    pin = _parse_price_per_mtok(entry.get("in"))
    pout = _parse_price_per_mtok(entry.get("out"))
    if pin is None or pout is None:
        return None
    return pin, pout


def _entry_capabilities(entry: Optional[dict[str, Any]]) -> dict[str, Any]:
    if not isinstance(entry, dict):
        return {}
    caps: dict[str, Any] = {}
    if isinstance(entry.get("ctx"), int):
        caps["context_tokens"] = entry["ctx"]
    if isinstance(entry.get("max_out"), int):
        caps["max_output_tokens"] = entry["max_out"]
    if "vision" in entry:
        caps["vision"] = bool(entry["vision"])
    if "tools" in entry:
        caps["tools"] = bool(entry["tools"])
    if "reasoning" in entry:
        caps["reasoning"] = bool(entry["reasoning"])
    return caps


# shortcut: model yang belum ada di snapshot models.dev; hapus entrinya setelah snapshot memuatnya (harga: ADR §14).
_BUILTIN_PRICES: dict[str, dict[str, float]] = {"gemini-decision-1": {"in": 0.10, "out": 0.0}}


def resolve_model(
    provider_id: str,
    model_id: str,
    *,
    remote_name: Optional[str] = None,
    manual_input: Optional[float] = None,
    manual_output: Optional[float] = None,
    provider_kind: Optional[str] = None,
    provider_base_url: Optional[str] = None,
    data_dir: Optional[Path] = None,
    shipped_path: Optional[Path] = None,
) -> dict[str, Any]:
    """Hitung harga efektif, sumber aktif, daftar sumber katalog tersedia, dan kapabilitas satu model.

    Aturan efektif (ADR §9.4 & skema 25.3 §7):
    1. Harga manual yang terisi lengkap di ``provider_models`` selalu menang (``price_source='manual'``).
    2. Tanpa harga manual: pakai pilihan pemilik di ``app_settings`` bila sumbernya punya entri valid;
       bila pilihan ``'manual'`` -> ``(None, None, 'none')``; bila sumber pilihan hilang -> jatuh ke aturan bawaan.
    3. Bawaan: untuk OpenRouter coba ``openrouter`` lalu ``models_dev``; selain itu ``models_dev``.
    """
    md_doc, _ = load_models_dev(data_dir=data_dir, shipped_path=shipped_path)
    or_doc = load_openrouter(data_dir=data_dir)
    md_entry = _lookup_models_dev_entry(md_doc, provider_id, model_id, remote_name=remote_name, provider_kind=provider_kind, provider_base_url=provider_base_url)
    or_entry = _lookup_openrouter_entry(or_doc, provider_id, model_id, remote_name=remote_name, provider_base_url=provider_base_url)
    if _entry_price(md_entry) is None and provider_kind == "gemini":
        md_entry = _BUILTIN_PRICES.get(remote_name or model_id, md_entry)

    catalog_prices: dict[str, dict[str, float]] = {}
    md_price = _entry_price(md_entry)
    or_price = _entry_price(or_entry)
    if md_price is not None:
        catalog_prices["models_dev"] = {"input": md_price[0], "output": md_price[1]}
    if or_price is not None:
        catalog_prices["openrouter"] = {"input": or_price[0], "output": or_price[1]}

    choice = get_price_source_choice(provider_id, model_id)
    has_manual = manual_input is not None and manual_output is not None

    eff_in: Optional[float] = None
    eff_out: Optional[float] = None
    source: str = "none"

    if has_manual:
        eff_in, eff_out, source = float(manual_input), float(manual_output), "manual"
    elif choice == "manual":
        eff_in, eff_out, source = None, None, "none"
    elif choice == "openrouter" and or_price is not None:
        eff_in, eff_out, source = or_price[0], or_price[1], "openrouter"
    elif choice == "models_dev" and md_price is not None:
        eff_in, eff_out, source = md_price[0], md_price[1], "models_dev"
    else:
        # Aturan bawaan (tanpa pilihan atau sumber pilihan hilang dari cache):
        if is_openrouter_provider(provider_id, provider_base_url):
            if or_price is not None:
                eff_in, eff_out, source = or_price[0], or_price[1], "openrouter"
            elif md_price is not None:
                eff_in, eff_out, source = md_price[0], md_price[1], "models_dev"
        elif md_price is not None:
            eff_in, eff_out, source = md_price[0], md_price[1], "models_dev"

    chosen_entry = or_entry if source == "openrouter" else (md_entry or or_entry)
    return {
        "effective_input_usd_per_mtok": eff_in,
        "effective_output_usd_per_mtok": eff_out,
        "price_source": source,
        "price_source_choice": choice,
        "catalog_prices": catalog_prices,
        "capabilities": _entry_capabilities(chosen_entry),
    }


def lookup_for_probe(
    kind: str,
    base_url: Optional[str],
    model_ids: list[str],
    *,
    provider_id: Optional[str] = None,
    data_dir: Optional[Path] = None,
    shipped_path: Optional[Path] = None,
) -> dict[str, dict[str, Any]]:
    """Perkaya daftar id model dari probe (langkah 3 sheet Add provider) tanpa menulis apa pun ke DB."""
    if is_local_provider(base_url):
        return {}
    md_doc, _ = load_models_dev(data_dir=data_dir, shipped_path=shipped_path)
    or_doc = load_openrouter(data_dir=data_dir)
    is_or = is_openrouter_provider(provider_id, base_url)
    out: dict[str, dict[str, Any]] = {}
    for mid in model_ids:
        md_entry = _lookup_models_dev_entry(md_doc, provider_id, mid, remote_name=mid, provider_kind=kind, provider_base_url=base_url)
        or_entry = _lookup_openrouter_entry(or_doc, provider_id, mid, remote_name=mid, provider_base_url=base_url)
        md_price = _entry_price(md_entry)
        or_price = _entry_price(or_entry)
        if is_or and or_price is not None:
            price, src, entry = or_price, "openrouter", or_entry
        elif md_price is not None:
            price, src, entry = md_price, "models_dev", md_entry
        elif or_entry or md_entry:
            price, src, entry = None, "none", (or_entry if is_or else md_entry) or md_entry or or_entry
        else:
            continue
        out[mid] = {
            "input_usd_per_mtok": price[0] if price is not None else None,
            "output_usd_per_mtok": price[1] if price is not None else None,
            "price_source": src,
            "capabilities": _entry_capabilities(entry),
        }
    return out
