"""Provider sebagai data: pilih adapter per model, jaga kuota harian, dan urutkan model per peran (Fase 2).

* ``adapter_for_model(model_id)``: model terdaftar di tabel ``provider_models`` memakai adapter provider-nya; model yang
  tidak terdaftar (mis. nama Gemini warisan) jatuh ke provider ``gemini`` bawaan (baris yang di-seed migrasi 0002), sehingga kode lama tidak berubah.
* ``QuotaGuardedAdapter``: menolak panggilan (galat ``quota``) bila ``daily_request_limit`` provider habis, dan mencatat
  pemakaian. Galat ``quota`` memicu fallback ke model lain di ``gemini_client`` seperti biasa.
* ``models_for_role(role)``: urutan model (utama lalu fallback) dari tabel ``role_routes``.
"""

from __future__ import annotations

import dataclasses
import logging
import os
import threading
import time
from datetime import datetime, timezone
from typing import Any, Callable, Iterator, Optional, Sequence

from providers.base import DecisionResult, Delta, GenerateResult, ProviderAdapter, TurnRequest
from providers.common import RateLimitCallback
from providers.errors import ProviderError, classify_error
from store import db

logger = logging.getLogger(__name__)

DEFAULT_PROVIDER_ID = "gemini"



def resolve_secret(ref: Optional[str]) -> Optional[str]:
    """``env:NAMA`` -> rahasia GUI bernama ``nama`` bila ada, kalau tidak variabel lingkungan; ``secret:nama`` -> rahasia GUI saja."""
    import secret_store

    if ref and ref.startswith("env:"):
        return secret_store.resolve_env(ref[4:])
    if ref and ref.startswith("secret:"):
        try:
            return secret_store.get(ref[7:])
        except Exception:  # noqa: BLE001
            return None
    return None


def today() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d")


# --- data ----------------------------------------------------------------------------------------------------------


def upsert_provider(
    provider_id: str,
    kind: str,
    name: str,
    base_url: Optional[str] = None,
    api_key_ref: Optional[str] = None,
    enabled: bool = True,
    daily_request_limit: Optional[int] = None,
) -> None:
    db.execute(
        "INSERT INTO providers (id, kind, name, base_url, api_key_ref, enabled, daily_request_limit) VALUES (?, ?, ?, ?, ?, ?, ?) "
        "ON CONFLICT (id) DO UPDATE SET kind = excluded.kind, name = excluded.name, base_url = excluded.base_url, "
        "api_key_ref = excluded.api_key_ref, enabled = excluded.enabled, daily_request_limit = excluded.daily_request_limit",
        (provider_id, kind, name, base_url, api_key_ref, int(enabled), daily_request_limit),
    )
    invalidate_role_cache()


def upsert_model(model_id: str, provider_id: str, remote_name: Optional[str] = None, capabilities: Optional[dict] = None) -> None:
    db.execute(
        "INSERT INTO provider_models (model_id, provider_id, remote_name, capabilities) VALUES (?, ?, ?, ?) "
        "ON CONFLICT (model_id) DO UPDATE SET provider_id = excluded.provider_id, remote_name = excluded.remote_name, "
        "capabilities = excluded.capabilities",
        (model_id, provider_id, remote_name or model_id, db.dumps(capabilities or {})),
    )
    invalidate_role_cache()


def set_role_route(role: str, model_ids: list[str]) -> None:
    with db.transaction():
        db.execute("DELETE FROM role_routes WHERE role = ?", (role,))
        for position, model_id in enumerate(model_ids):
            db.execute("INSERT INTO role_routes (role, position, model_id) VALUES (?, ?, ?)", (role, position, model_id))
    invalidate_role_cache()


# Snapshot ``{peran: [model...]}`` berumur pendek: jalur chat (event loop) tidak boleh menunggu kunci DB tiap pesan.
ROLE_CACHE_SECONDS = 5.0
_role_cache: Optional[tuple[float, dict[str, list[str]]]] = None


def invalidate_role_cache() -> None:
    global _role_cache
    _role_cache = None


def _load_role_snapshot() -> dict[str, list[str]]:
    global _role_cache
    snapshot: dict[str, list[str]] = {}
    for row in db.rows(
        "SELECT r.role, r.model_id FROM role_routes r JOIN provider_models m ON m.model_id = r.model_id "
        "JOIN providers p ON p.id = m.provider_id WHERE p.enabled = 1 ORDER BY r.role, r.position"
    ):
        snapshot.setdefault(row["role"], []).append(row["model_id"])
    _role_cache = (time.monotonic() + ROLE_CACHE_SECONDS, snapshot)
    return snapshot


def role_snapshot_fresh() -> bool:
    return _role_cache is not None and _role_cache[0] > time.monotonic()


def models_for_role(role: str) -> list[str]:
    """Model aktif untuk peran, berurutan; model milik provider yang dimatikan dilewati."""
    return [
        row["model_id"]
        for row in db.rows(
            "SELECT r.model_id FROM role_routes r JOIN provider_models m ON m.model_id = r.model_id "
            "JOIN providers p ON p.id = m.provider_id WHERE r.role = ? AND p.enabled = 1 ORDER BY r.position",
            (role,),
        )
    ]


DECIDE_ROLE = "decide"
DECIDE_DEFAULT_MODEL = "gemini-decision-1"


def decide_models() -> list[str]:
    """Model peran ``decide`` (26b.1): rute pemilik, atau ``gemini-decision-1`` bila provider Gemini bawaan punya kunci; kosong = Decision tidak dipakai."""
    models = models_for_role(DECIDE_ROLE)
    if models:
        return models
    row = db.row("SELECT * FROM providers WHERE id = ? AND enabled = 1", (DEFAULT_PROVIDER_ID,))
    if row is None:
        return []
    import key_pool

    return [DECIDE_DEFAULT_MODEL] if any(resolve_secret(ref) for ref in key_pool.refs_for(row)) else []


def is_registered_model(model_id: Any) -> bool:
    return isinstance(model_id, str) and db.row("SELECT 1 AS ok FROM provider_models WHERE model_id = ?", (model_id,)) is not None


def provider_id_for_model(model_id: Optional[str]) -> str:
    """ID provider pemilik ``model_id`` dari ``provider_models``; fallback ke ``gemini`` bila tidak terdaftar."""
    if not model_id:
        return DEFAULT_PROVIDER_ID
    try:
        row = db.row("SELECT provider_id FROM provider_models WHERE model_id = ?", (model_id,))
    except Exception:  # noqa: BLE001 - metadata switch tidak boleh memutus recovery
        return DEFAULT_PROVIDER_ID
    return str(row["provider_id"]) if row and row.get("provider_id") else DEFAULT_PROVIDER_ID


def primary_role_model(has_image: bool = False) -> Optional[str]:
    """Model utama peran aktif giliran (``vision`` bila bergambar & ada rute, selainnya ``agent_step``)."""
    if has_image:
        vision = models_for_role(VISION_ROLE)
        if vision:
            return vision[0]
    agent = models_for_role(AGENT_STEP_ROLE)
    return agent[0] if agent else None


AGENT_STEP_ROLE = "agent_step"
VISION_ROLE = "vision"


def turn_has_image(file_refs: Any) -> bool:
    """Apakah lampiran giliran ini memuat gambar (menurut ``mime_type`` rujukan file)."""
    return any(str(getattr(ref, "mime_type", None) or "").lower().startswith("image/") for ref in (file_refs or []))


def selectable_models() -> list[dict[str, str]]:
    """Model yang boleh dipilih lewat ``/model``: terdaftar di provider yang aktif, ditambah model Gemini bawaan registry."""
    import model_registry

    registered = db.rows(
        "SELECT m.model_id AS id, m.provider_id AS provider_id FROM provider_models m JOIN providers p ON p.id = m.provider_id "
        "WHERE p.enabled = 1 ORDER BY m.provider_id, m.model_id"
    )
    known = {row["id"] for row in registered}
    return [{"id": row["id"], "provider_id": row["provider_id"]} for row in registered] + [
        {"id": key, "provider_id": "gemini"} for key in model_registry.MODELS if key not in known
    ]


def is_selectable(model_id: Any) -> bool:
    return isinstance(model_id, str) and any(item["id"] == model_id for item in selectable_models())


def apply_conversation_model(
    route: Any,
    model_override: Any,
    has_image: bool = False,
    role_models: Optional[Sequence[str]] = None,
) -> Any:
    """Model pilihan pengguna untuk percakapan ini (``/model``, 15.3-d; K31b-2 Opsi A).

    Menggantikan model utama rute sementara sisa rantai peran (``role_models`` bila diberikan, atau rute aktif
    ``vision``/``agent_step``) tetap disimpan sebagai ``fallback_models`` (difilter ``vision != False`` bila ``has_image=True``).
    Diabaikan (rute dikembalikan apa adanya) bila kosong, tidak terdaftar/provider dimatikan, atau giliran bergambar dan
    kapabilitas model menyatakan ``vision: false`` (peran ``vision`` lalu tetap berlaku).
    """
    if not isinstance(model_override, str) or not model_override or not is_selectable(model_override):
        return route
    capabilities = model_capabilities(model_override)
    if has_image and capabilities.get("vision") is False:
        return route
    if role_models is None:
        candidates: list[str] = models_for_role(VISION_ROLE) if has_image else []
        if not candidates:
            candidates = models_for_role(AGENT_STEP_ROLE)
    else:
        candidates = list(role_models)
    fallbacks: list[str] = []
    seen: set[str] = {model_override}
    for candidate in candidates:
        if not isinstance(candidate, str) or not candidate or candidate in seen:
            continue
        if has_image and model_capabilities(candidate).get("vision") is False:
            continue
        seen.add(candidate)
        fallbacks.append(candidate)
    fallback_tuple = tuple(fallbacks)
    changes: dict[str, Any] = {
        "model": model_override,
        "fallback_models": fallback_tuple,
        "fallback_model": fallback_tuple[0] if fallback_tuple else None,
        "fallback_verified": False,
        "route_reason": f"{getattr(route, 'route_reason', '')} [model:override]".strip(),
    }
    cap = capabilities.get("max_output_tokens")
    current = getattr(route, "max_output_tokens", None)
    if isinstance(cap, int) and isinstance(current, int) and current > cap:
        changes["max_output_tokens"] = cap
    return dataclasses.replace(route, **changes)


def apply_role_override(route: Any, role: str = AGENT_STEP_ROLE) -> Any:
    """Bila peran punya urutan model di ``role_routes``, ganti model utama/fallback pada ``route`` (salinan); jika tidak, kembalikan apa adanya.

    Batas output dijepit ke ``max_output_tokens`` kapabilitas model bila terdata.
    """
    models = models_for_role(role)
    return _override(route, role, models)


async def apply_role_override_async(route: Any, role: str = AGENT_STEP_ROLE) -> Any:
    """Seperti ``apply_role_override`` tetapi aman dipanggil dari event loop: snapshot segar dibaca tanpa DB, selebihnya di thread."""
    import asyncio

    if not role_snapshot_fresh():
        await asyncio.to_thread(_load_role_snapshot)
    return _override(route, role, list((_role_cache[1] if _role_cache else {}).get(role, [])))


async def apply_turn_role_async(route: Any, has_image: bool) -> Any:
    """Giliran bergambar memakai peran ``vision`` bila punya rute; selainnya (atau tanpa rute vision) peran ``agent_step`` bila ada."""
    if has_image:
        routed = await apply_role_override_async(route, VISION_ROLE)
        if routed is not route:
            return routed
    return await apply_role_override_async(route, AGENT_STEP_ROLE)


def _override(route: Any, role: str, models: list[str]) -> Any:
    unique = list(dict.fromkeys(m for m in models if m))
    if not unique:
        return route
    fallbacks = tuple(unique[1:])
    changes: dict[str, Any] = {
        "model": unique[0],
        "fallback_models": fallbacks,
        "fallback_model": fallbacks[0] if fallbacks else None,
        "fallback_verified": False,
        "route_reason": f"{getattr(route, 'route_reason', '')} [role:{role}]".strip(),
    }
    cap = model_capabilities(unique[0]).get("max_output_tokens")
    current = getattr(route, "max_output_tokens", None)
    if isinstance(cap, int) and isinstance(current, int) and current > cap:
        changes["max_output_tokens"] = cap
    return dataclasses.replace(route, **changes)


def cost_usd(model_id: Optional[str], input_tokens: Optional[int], output_tokens: Optional[int]) -> Optional[float]:
    """Biaya perkiraan satu giliran dari harga model terdaftar (USD per juta token); ``None`` bila harga atau token tidak ada."""
    if not model_id or input_tokens is None or output_tokens is None:
        return None
    row = db.row("SELECT input_usd_per_mtok, output_usd_per_mtok FROM provider_models WHERE model_id = ?", (model_id,))
    if not row or row["input_usd_per_mtok"] is None or row["output_usd_per_mtok"] is None:
        return None
    return round((input_tokens * row["input_usd_per_mtok"] + output_tokens * row["output_usd_per_mtok"]) / 1_000_000, 6)


def model_capabilities(model_id: str) -> dict[str, Any]:
    row = db.row("SELECT capabilities FROM provider_models WHERE model_id = ?", (model_id,))
    if row is None:
        return {}
    value = row["capabilities"]
    import json

    return json.loads(value) if isinstance(value, str) else (value or {})


# --- kuota ---------------------------------------------------------------------------------------------------------


def set_key_strategy(provider_id: str, strategy: str) -> None:
    """Strategi pemakaian kunci (15.10-d). Setter terpisah seperti ``set_extra_keys``: ``upsert_provider`` tidak menyentuh kolom ini, jadi PUT lama tidak mereset."""
    import key_pool

    if strategy not in key_pool.STRATEGIES:
        raise ValueError(f"key_strategy must be one of: {', '.join(key_pool.STRATEGIES)}")
    db.execute("UPDATE providers SET key_strategy = ? WHERE id = ?", (strategy, provider_id))
    invalidate_role_cache()  # adapter pool menyimpan baris provider; bangun ulang agar strategi baru berlaku


def set_extra_keys(provider_id: str, refs: list[str]) -> None:
    """Kunci tambahan provider (pool kunci, 15.3-e). Status nonaktif untuk referensi yang sudah tidak ada di pool dibuang."""
    import json

    db.execute("UPDATE providers SET extra_key_refs = ? WHERE id = ?", (json.dumps(list(refs)), provider_id))
    row = db.row("SELECT * FROM providers WHERE id = ?", (provider_id,))
    if row is not None:
        import key_pool

        keep = key_pool.refs_for(row)
        key_pool.prune_provider(provider_id, set(keep))
    prune_gemini_clients()


def usage_today(provider_id: str) -> dict[str, int]:
    row = db.row("SELECT requests, input_tokens, output_tokens FROM provider_usage WHERE provider_id = ? AND day = ?", (provider_id, today()))
    return {"requests": 0, "input_tokens": 0, "output_tokens": 0} if row is None else {k: int(row[k]) for k in ("requests", "input_tokens", "output_tokens")}


def cache_usage_today(provider_id: str) -> dict[str, int]:
    """Token cache hari ini: ``cached_tokens`` (dilayani dari cache, bagian dari input_tokens) dan ``cache_write_tokens`` (ditulis ke cache)."""
    row = db.row("SELECT cached_tokens, cache_write_tokens FROM provider_usage WHERE provider_id = ? AND day = ?", (provider_id, today()))
    return {"cached_tokens": 0, "cache_write_tokens": 0} if row is None else {k: int(row[k]) for k in ("cached_tokens", "cache_write_tokens")}


def _seconds_until_utc_midnight() -> float:
    from datetime import timedelta

    now = datetime.now(timezone.utc)
    nxt = (now + timedelta(days=1)).replace(hour=0, minute=0, second=0, microsecond=0)
    return min(max((nxt - now).total_seconds(), 1.0), 86400.0)


def _reserve_request(provider_id: str, limit: Optional[int]) -> None:
    """Catat satu permintaan, atau lempar galat kuota bila batas harian sudah tercapai (atomik)."""
    with db.transaction():
        if limit is not None and usage_today(provider_id)["requests"] >= limit:
            raise ProviderError(
                f"the daily quota of provider {provider_id} is used up ({limit} requests)",
                status=429,
                kind="quota",
                retry_after=_seconds_until_utc_midnight(),
            )
        db.execute(
            "INSERT INTO provider_usage (provider_id, day, requests) VALUES (?, ?, 1) "
            "ON CONFLICT (provider_id, day) DO UPDATE SET requests = requests + 1",
            (provider_id, today()),
        )


def _check_quota(provider_id: str, limit: Optional[int]) -> None:
    """Tolak bila batas harian sudah tercapai, tanpa mencatat apa pun. Giliran paralel yang sedang berjalan boleh melewati batas paling banyak sejumlah giliran itu."""
    if limit is not None and usage_today(provider_id)["requests"] >= limit:
        raise ProviderError(
            f"the daily quota of provider {provider_id} is used up ({limit} requests)",
            status=429,
            kind="quota",
            retry_after=_seconds_until_utc_midnight(),
        )


def _count_model_request(provider_id: str, model_id: str) -> None:
    db.execute(
        "INSERT INTO model_usage (day, provider_id, model_id, requests) VALUES (?, ?, ?, 1) "
        "ON CONFLICT (day, provider_id, model_id) DO UPDATE SET requests = requests + 1",
        (today(), provider_id, model_id),
    )


def _resolve_model_price(provider_id: str, model_id: str) -> tuple[Optional[float], Optional[float], str]:
    """Harga efektif per juta token ``(input, output, price_source)`` (25.4, ADR §9.4). Harga manual di ``provider_models`` selalu menang."""
    import model_catalog

    row = db.row(
        "SELECT provider_id, remote_name, input_usd_per_mtok, output_usd_per_mtok FROM provider_models WHERE model_id = ?",
        (model_id,),
    )
    manual_in = row["input_usd_per_mtok"] if row is not None else None
    manual_out = row["output_usd_per_mtok"] if row is not None else None
    if manual_in is not None and manual_out is not None:
        return float(manual_in), float(manual_out), "manual"
    effective_provider_id = row["provider_id"] if row is not None else provider_id
    prov = db.row("SELECT kind, base_url FROM providers WHERE id = ?", (effective_provider_id,))
    resolved = model_catalog.resolve_model(
        effective_provider_id,
        model_id,
        remote_name=row["remote_name"] if row is not None else model_id,
        manual_input=manual_in,
        manual_output=manual_out,
        provider_kind=prov["kind"] if prov is not None else None,
        provider_base_url=prov["base_url"] if prov is not None else None,
    )
    return resolved["effective_input_usd_per_mtok"], resolved["effective_output_usd_per_mtok"], resolved["price_source"]


def _record_model_tokens(provider_id: str, model_id: str, input_tokens: int, output_tokens: int, cached: int, written: int, tool: Optional[str] = None) -> None:
    """Token + biaya per model. Biaya memakai harga efektif saat ini (manual menang atas katalog); tanpa harga lengkap, token dicatat di ``unpriced_tokens`` (bukan biaya nol)."""
    eff_in, eff_out, price_source = _resolve_model_price(provider_id, model_id)
    priced = eff_in is not None and eff_out is not None
    cost = (input_tokens * eff_in + output_tokens * eff_out) / 1_000_000 if priced else 0.0
    unpriced = 0 if priced else input_tokens + output_tokens
    db.execute(
        "INSERT INTO model_usage (day, provider_id, model_id, input_tokens, output_tokens, cached_tokens, cache_write_tokens, cost_usd, unpriced_tokens) "
        "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (day, provider_id, model_id) DO UPDATE SET "
        "input_tokens = input_tokens + excluded.input_tokens, output_tokens = output_tokens + excluded.output_tokens, "
        "cached_tokens = cached_tokens + excluded.cached_tokens, cache_write_tokens = cache_write_tokens + excluded.cache_write_tokens, "
        "cost_usd = cost_usd + excluded.cost_usd, unpriced_tokens = unpriced_tokens + excluded.unpriced_tokens",
        (today(), provider_id, model_id, input_tokens, output_tokens, cached, written, cost, unpriced),
    )
    from store import usage_calls

    usage_calls.record(day=today(), provider_id=provider_id, model_id=model_id, input_tokens=input_tokens, output_tokens=output_tokens,
                       cached=cached, written=written, cost_usd=cost if priced else None, tool=tool, price_source=price_source)
    import budget_guard

    budget_guard.check_thresholds()  # 22.6-d: notifikasi 80%/100%; tidak pernah melempar


def _record_tokens(provider_id: str, raw: Any, model_id: Optional[str] = None, tool: Optional[str] = None) -> None:
    usage = getattr(raw, "usage_metadata", None)
    if usage is None:
        return
    input_tokens = getattr(usage, "prompt_token_count", None)
    output_tokens = getattr(usage, "candidates_token_count", None)
    if not isinstance(input_tokens, int) and not isinstance(output_tokens, int):
        return
    cached = getattr(usage, "cached_content_token_count", None)
    written = getattr(usage, "cache_write_token_count", None)
    db.execute(
        "UPDATE provider_usage SET input_tokens = input_tokens + ?, output_tokens = output_tokens + ?, cached_tokens = cached_tokens + ?, cache_write_tokens = cache_write_tokens + ? "
        "WHERE provider_id = ? AND day = ?",
        (
            input_tokens if isinstance(input_tokens, int) else 0,
            output_tokens if isinstance(output_tokens, int) else 0,
            cached if isinstance(cached, int) and not isinstance(cached, bool) else 0,
            written if isinstance(written, int) and not isinstance(written, bool) else 0,
            provider_id,
            today(),
        ),
    )
    if model_id:
        _record_model_tokens(
            provider_id, model_id,
            input_tokens if isinstance(input_tokens, int) else 0,
            output_tokens if isinstance(output_tokens, int) else 0,
            cached if isinstance(cached, int) and not isinstance(cached, bool) else 0,
            written if isinstance(written, int) and not isinstance(written, bool) else 0,
            tool,
        )


class QuotaGuardedAdapter(ProviderAdapter):
    """Membungkus adapter: nama model lokal -> ``remote_name``, batas harian, dan pencatatan pemakaian."""

    def __init__(self, inner: ProviderAdapter, provider_id: str, daily_request_limit: Optional[int], *, single_key_ref: Optional[str] = None) -> None:
        self.inner = inner
        self.provider_id = provider_id
        self.name = inner.name
        self._limit = daily_request_limit
        self._single_key_ref = single_key_ref  # hanya diisi saat tidak memakai KeyPoolAdapter: catat metrik tanpa mengubah perilaku 1 kunci

    def _prepare(self, request: TurnRequest) -> TurnRequest:
        _check_quota(self.provider_id, self._limit)  # hanya memeriksa; permintaan dihitung SESUDAH panggilan berhasil (21.7-3b, AB-04-05)
        row = db.row("SELECT remote_name FROM provider_models WHERE model_id = ?", (request.model,))
        if row is None or row["remote_name"] == request.model:
            return request
        return TurnRequest(**{**request.__dict__, "model": row["remote_name"]})

    def _prepare_or_release(self, request: TurnRequest) -> TurnRequest:
        """Lepas slot probe ``half_open`` bila ``_prepare()`` gagal agar model tidak terjebak (31b.9b S-1)."""
        import model_health

        try:
            return self._prepare(request)
        except BaseException:
            model_health.release_probe(request.model)
            raise

    def _record_single_error(self, exc: BaseException) -> None:
        if not self._single_key_ref:
            return
        status = _failure_status(exc)
        if status is not None:
            import key_pool

            key_pool.record_error(self.provider_id, self._single_key_ref, status)

    def stream(self, request: TurnRequest) -> Iterator[Delta]:
        import model_health

        tools_asked: list[str] = []  # 14c-3: tool yang diminta jawaban panggilan ini
        last_usage = None  # usage tiap potongan bersifat kumulatif (Gemini) atau tunggal di akhir: catat nilai terakhir SEKALI per giliran (21.7-1, A-L3-04)
        counted = False
        completed = False
        failed = False
        prepared = self._prepare_or_release(request)
        if self._single_key_ref:
            import key_pool

            key_pool.record_call(self.provider_id, self._single_key_ref)
        try:
            for delta in self.inner.stream(prepared):
                if not counted:  # potongan pertama = penyedia menjawab; percobaan ulang yang gagal tidak menghabiskan kuota harian
                    counted = True
                    self._count(request.model)
                if getattr(delta.raw, "usage_metadata", None) is not None:
                    last_usage = delta.raw
                tools_asked.extend(part["name"] for part in delta.parts if part.get("type") == "tool_call" and part.get("name"))
                yield delta
            completed = True
            model_health.record_success(request.model)
        except Exception as exc:  # noqa: BLE001
            failed = True
            self._record_single_error(exc)
            model_health.record_failure(request.model, exc)
            raise
        finally:
            if not completed and not failed:
                model_health.release_probe(request.model)
            if last_usage is not None:
                _record_tokens(self.provider_id, last_usage, request.model, ",".join(tools_asked) or None)
                if self._single_key_ref:
                    import key_pool

                    key_pool.record_tokens(self.provider_id, self._single_key_ref, _raw_tokens(last_usage))

    def embed(self, model: str, texts: list[str], dimensions: int) -> list[list[float]]:
        import model_health

        prepared = self._prepare_or_release(TurnRequest(model=model, messages=[]))
        if self._single_key_ref:
            import key_pool

            key_pool.record_call(self.provider_id, self._single_key_ref)
        try:
            vectors = self.inner.embed(prepared.model, texts, dimensions)
        except Exception as exc:  # noqa: BLE001
            self._record_single_error(exc)
            model_health.record_failure(model, exc)
            raise
        model_health.record_success(model)
        self._count(model)
        return vectors

    def generate(self, request: TurnRequest) -> GenerateResult:
        import model_health

        prepared = self._prepare_or_release(request)
        if self._single_key_ref:
            import key_pool

            key_pool.record_call(self.provider_id, self._single_key_ref)
        try:
            result = self.inner.generate(prepared)
        except Exception as exc:  # noqa: BLE001
            self._record_single_error(exc)
            model_health.record_failure(request.model, exc)
            raise
        model_health.record_success(request.model)
        self._count(request.model)
        _record_tokens(self.provider_id, result.raw, request.model, ",".join(c["name"] for c in result.tool_calls if c.get("name")) or None)
        if self._single_key_ref:
            import key_pool

            key_pool.record_tokens(self.provider_id, self._single_key_ref, _raw_tokens(result.raw))
        return result

    def decide(self, model: str, input: Any, questions: dict[str, Any]) -> DecisionResult:
        import model_health

        prepared = self._prepare_or_release(TurnRequest(model=model, messages=[]))
        if self._single_key_ref:
            import key_pool

            key_pool.record_call(self.provider_id, self._single_key_ref)
        try:
            result = self.inner.decide(prepared.model, input, questions)
        except Exception as exc:  # noqa: BLE001
            self._record_single_error(exc)
            model_health.record_failure(model, exc)
            raise
        model_health.record_success(model)
        self._count(model)
        _record_tokens(self.provider_id, result.raw, model)
        if self._single_key_ref:
            import key_pool

            key_pool.record_tokens(self.provider_id, self._single_key_ref, _raw_tokens(result.raw))
        return result

    def _count(self, model: str) -> None:
        _reserve_request(self.provider_id, None)  # batas sudah diperiksa di _prepare; di sini hanya mencatat
        _count_model_request(self.provider_id, model)


# --- adapter -------------------------------------------------------------------------------------------------------


def _failure_status(exc: BaseException) -> Optional[int]:
    for attribute in ("status_code", "code"):
        value = getattr(exc, attribute, None)
        if isinstance(value, int) and not isinstance(value, bool):
            return value
    return None


# Klien Gemini pool HARUS disimpan: google-genai (2.28.0 dan 3.x) memanggil ``Client.close()`` di ``__del__``, jadi ``Client`` yang
# dibuang (adapter hanya memegang ``.models``) menutup httpx sebelum stream jalan ("client has been closed").
# Isi: ref -> (sidik jari kunci, klien). Kunci plaintext tidak disimpan; sidik jari = SHA-256.
_gemini_clients: dict[str, tuple[str, Any]] = {}
_gemini_clients_lock = threading.Lock()


def _close_quietly(client: Any) -> None:
    try:
        client.close()
    except Exception:  # noqa: BLE001 - menutup klien lama tidak boleh menggagalkan panggilan
        pass


def _gemini_client_for(ref: str, base_url: Optional[str] = None) -> Any:
    """Klien Gemini dengan kunci tambahan dari pool (kunci utama memakai klien global pemanggil). Di-cache per ref;
    nilai kunci atau base_url yang berubah membuat klien baru dan menutup yang lama."""
    import hashlib

    from google import genai

    import gemini_client

    key = resolve_secret(ref) or "kunci-gemini-belum-diisi"
    effective_base_url = (base_url or os.getenv("GEMINI_BASE_URL") or "").strip().rstrip("/")
    fingerprint = hashlib.sha256(f"{effective_base_url}\n{key}".encode("utf-8")).hexdigest()
    with _gemini_clients_lock:
        cached = _gemini_clients.get(ref)
        if cached is not None and cached[0] == fingerprint:
            return cached[1]
        http_options: dict[str, Any] = {"timeout": gemini_client.AI_GEMINI_HTTP_TIMEOUT_MS, "api_version": "v1beta", "retry_options": {"attempts": 1}}
        if effective_base_url:
            http_options["base_url"] = effective_base_url
        client = genai.Client(api_key=key, http_options=http_options)
        _gemini_clients[ref] = (fingerprint, client)
    if cached is not None:
        _close_quietly(cached[1])
    return client


def prune_gemini_clients() -> None:
    """Tutup klien untuk ref yang tidak lagi ada di provider Gemini mana pun (kunci dihapus dari pool/provider dihapus)."""
    import key_pool

    keep: set[str] = set()
    for row in db.rows("SELECT * FROM providers WHERE kind = 'gemini'"):
        keep.update(key_pool.refs_for(row))
    with _gemini_clients_lock:
        stale = [_gemini_clients.pop(ref)[1] for ref in [r for r in _gemini_clients if r not in keep]]
    for client in stale:
        _close_quietly(client)


def clear_gemini_client_cache() -> None:
    with _gemini_clients_lock:
        clients = [entry[1] for entry in _gemini_clients.values()]
        _gemini_clients.clear()
    for client in clients:
        _close_quietly(client)


def _raw_tokens(raw: Any) -> int:
    """Token masuk + keluar dari ``usage_metadata`` (bentuk yang sama dengan ``_record_tokens``); 0 bila tidak ada."""
    usage = getattr(raw, "usage_metadata", None)
    total = 0
    for attribute in ("prompt_token_count", "candidates_token_count"):
        value = getattr(usage, attribute, None)
        if isinstance(value, int) and not isinstance(value, bool):
            total += value
    return total


class KeyPoolAdapter(ProviderAdapter):
    """Satu provider dengan beberapa kunci (``key_pool``): rotasi per panggilan dan berpindah kunci saat 429 (cooldown) atau 401/402 (nonaktif).

    Berpindah kunci hanya terjadi sebelum ada keluaran yang sudah dikirim ke pemanggil. Galat lain diteruskan apa adanya.
    """

    def __init__(self, row: dict, gemini_client_getter: Optional[ClientGetter]) -> None:
        self.row = row
        self.provider_id = row["id"]
        self.name = row["kind"]
        self._getter = gemini_client_getter

    def _adapter(self, ref: str) -> ProviderAdapter:
        hook = _make_rate_limit_hook(self.provider_id, ref)
        if self.row["kind"] == "gemini" and ref != self.row.get("api_key_ref"):
            from providers.gemini import GeminiAdapter

            base_url = self.row.get("base_url")
            return GeminiAdapter(
                lambda ref=ref, base_url=base_url: _gemini_client_for(ref, base_url=base_url) if base_url else _gemini_client_for(ref),
                on_rate_limit=hook,
            )
        return _build({**self.row, "api_key_ref": ref}, self._getter, on_rate_limit=hook)

    def _plan(self, model_id: Optional[str] = None) -> list[str]:
        import key_pool

        refs = key_pool.refs_for(self.row)
        ordered, wait, all_disabled = key_pool.candidates(
            self.provider_id, refs, key_pool.strategy_of(self.row), model_id=model_id
        )
        if not ordered:
            raise self._exhausted(wait, all_disabled)
        with_value = [ref for ref in ordered if resolve_secret(ref)]
        return with_value or ordered

    def _exhausted(self, wait: Optional[float], all_disabled: bool) -> ProviderError:
        if all_disabled:
            return ProviderError(
                f"all API keys of provider {self.provider_id} are disabled; fix or replace them in Settings > Models & keys",
                status=401,
                kind="auth",
            )
        seconds = int(wait) if wait else 0
        return ProviderError(
            f"all API keys of provider {self.provider_id} are rate limited; the next one is ready in {seconds}s",
            status=429,
            kind="quota",
            retry_after=wait,
        )

    def _failover(self, ref: str, exc: BaseException, *, model_id: Optional[str] = None) -> bool:
        import key_pool

        status = _failure_status(exc)
        kind = classify_error(exc)
        if kind == "quota":
            code = status or 429
            key_pool.record_error(self.provider_id, ref, code)
            key_pool.cooldown(
                self.provider_id,
                ref,
                getattr(exc, "retry_after", None),
                reason="rate_limited",
                error_code=code,
                model_id=model_id,
            )
            return True
        if kind == "auth":
            reason_status = 401 if status == 400 else (status or 401)
            code = status or 401
            key_pool.record_error(self.provider_id, ref, code)
            key_pool.disable(self.provider_id, ref, f"http_{reason_status}", error_code=code)
            try:
                from store import audit

                audit.record(
                    "providers",
                    "admin",
                    "blocked",
                    summary=f"kunci {ref} dinonaktifkan (HTTP {reason_status})",
                    detail={"provider": self.provider_id, "ref": ref, "status": reason_status},
                    actor="system",
                )
            except Exception:  # noqa: BLE001 - audit gagal tidak boleh mengganggu panggilan
                pass
            return True
        if status is not None:
            key_pool.record_error(self.provider_id, ref, status)
        return False

    def _exhausted_now(self, model_id: Optional[str] = None) -> ProviderError:
        import key_pool

        _, wait, all_disabled = key_pool.candidates(
            self.provider_id, key_pool.refs_for(self.row), key_pool.strategy_of(self.row), model_id=model_id
        )
        return self._exhausted(wait, all_disabled)

    def generate(self, request: TurnRequest) -> GenerateResult:
        import key_pool

        plan = self._plan(request.model)
        for ref in plan:
            key_pool.record_call(self.provider_id, ref)
            try:
                result = self._adapter(ref).generate(request)
                key_pool.record_tokens(self.provider_id, ref, _raw_tokens(result.raw))
                return result
            except Exception as exc:  # noqa: BLE001
                if not self._failover(ref, exc, model_id=request.model) or len(plan) == 1:
                    raise
        raise self._exhausted_now(request.model)

    def stream(self, request: TurnRequest) -> Iterator[Delta]:
        import key_pool

        plan = self._plan(request.model)
        for ref in plan:
            started = False
            last_usage = None  # usage kumulatif/akhir: catat nilai terakhir sekali per percobaan (sama dengan QuotaGuardedAdapter)
            key_pool.record_call(self.provider_id, ref)
            try:
                for delta in self._adapter(ref).stream(request):
                    started = True
                    if getattr(delta.raw, "usage_metadata", None) is not None:
                        last_usage = delta.raw
                    yield delta
                return
            except Exception as exc:  # noqa: BLE001
                if started or not self._failover(ref, exc, model_id=request.model) or len(plan) == 1:
                    raise
            finally:
                if last_usage is not None:
                    key_pool.record_tokens(self.provider_id, ref, _raw_tokens(last_usage))
        raise self._exhausted_now(request.model)

    def decide(self, model: str, input: Any, questions: dict[str, Any]) -> DecisionResult:
        import key_pool

        plan = self._plan(model)
        for ref in plan:
            key_pool.record_call(self.provider_id, ref)
            try:
                result = self._adapter(ref).decide(model, input, questions)
                key_pool.record_tokens(self.provider_id, ref, _raw_tokens(result.raw))
                return result
            except Exception as exc:  # noqa: BLE001
                if not self._failover(ref, exc, model_id=model) or len(plan) == 1:
                    raise
        raise self._exhausted_now(model)

    def embed(self, model: str, texts: list[str], dimensions: int) -> list[list[float]]:
        import key_pool

        plan = self._plan(model)
        for ref in plan:
            key_pool.record_call(self.provider_id, ref)
            try:
                return self._adapter(ref).embed(model, texts, dimensions)
            except Exception as exc:  # noqa: BLE001
                if not self._failover(ref, exc, model_id=model) or len(plan) == 1:
                    raise
        raise self._exhausted_now(model)


ClientGetter = Callable[[], Any]


def _make_rate_limit_hook(provider_id: str, key_ref: Optional[str]) -> RateLimitCallback:
    """Hook fail-safe untuk mencatat snapshot rate-limit ke SQLite tanpa pernah mengganggu stream/membocorkan rahasia."""
    from store import rate_limits

    safe_ref = key_ref if rate_limits.is_valid_key_ref(key_ref) else rate_limits.DEFAULT_KEY_REF

    def _record(snapshot: Any) -> None:
        try:
            rate_limits.upsert_rate_limit_snapshot(provider_id, safe_ref, snapshot)
        except Exception as exc:  # noqa: BLE001 - pencatatan rate-limit tidak boleh memutus respons provider
            logger.debug("rate_limit_persist_failed provider=%s type=%s", provider_id, type(exc).__name__)

    return _record


def _build(
    row: dict,
    gemini_client_getter: Optional[ClientGetter],
    *,
    on_rate_limit: Optional[RateLimitCallback] = None,
) -> ProviderAdapter:
    kind = row["kind"]
    key_getter = lambda ref=row.get("api_key_ref"): resolve_secret(ref)  # noqa: E731 - dibaca saat panggilan
    if kind == "gemini":
        from providers.gemini import GeminiAdapter

        if gemini_client_getter is None:
            raise RuntimeError("provider Gemini butuh getter klien SDK dari pemanggil")
        ref = row.get("api_key_ref")
        base_url = row.get("base_url")
        uses_default_key = ref in (None, "env:GEMINI_API_KEY", "secret:gemini_api_key")
        if (row.get("id") != DEFAULT_PROVIDER_ID or not uses_default_key or base_url) and ref:
            return GeminiAdapter(
                lambda ref=ref, base_url=base_url: _gemini_client_for(ref, base_url=base_url) if base_url else _gemini_client_for(ref),
                on_rate_limit=on_rate_limit,
            )
        return GeminiAdapter(gemini_client_getter, on_rate_limit=on_rate_limit)
    if kind == "openai_compat":
        from providers.openai_compat import OpenAICompatAdapter

        return OpenAICompatAdapter(row["base_url"] or "", key_getter, on_rate_limit=on_rate_limit)
    if kind == "anthropic":
        from providers.anthropic import AnthropicAdapter

        return AnthropicAdapter(key_getter, row["base_url"] or "https://api.anthropic.com", on_rate_limit=on_rate_limit)
    raise ValueError(f"unknown provider kind: {kind}")


def _adapter_for_provider(provider_id: str, gemini_client_getter: Optional[ClientGetter]) -> ProviderAdapter:
    # Tanpa cache: membangun adapter murah, dan konfigurasi (batas, kunci, URL) selalu terbaca segar dari DB.
    row = db.row("SELECT * FROM providers WHERE id = ?", (provider_id,))
    if row is None:
        raise ValueError(f"provider is not registered: {provider_id}")
    if not row.get("enabled", 1):
        raise ProviderError(f"provider {provider_id} is turned off", kind="permanent")
    import key_pool

    refs = key_pool.refs_for(row)
    uses_pool = len(refs) >= 1
    inner = (
        KeyPoolAdapter(row, gemini_client_getter)
        if uses_pool
        else _build(row, gemini_client_getter, on_rate_limit=_make_rate_limit_hook(provider_id, None))
    )
    return QuotaGuardedAdapter(inner, provider_id, row.get("daily_request_limit"), single_key_ref=None)


def adapter_for_model(model_id: str, gemini_client_getter: Optional[ClientGetter] = None) -> ProviderAdapter:
    """``gemini_client_getter``: getter klien SDK, diberikan pemanggil pada tiap panggilan (bukan didaftarkan global, supaya
    modul ``gemini_client`` yang dimuat ulang/ditambal test tidak saling menimpa)."""
    row = db.row("SELECT provider_id FROM provider_models WHERE model_id = ?", (model_id,))
    return _adapter_for_provider(row["provider_id"] if row else DEFAULT_PROVIDER_ID, gemini_client_getter)


def _register_key_pool_listener() -> None:
    import key_pool
    import secret_store

    secret_store.on_change(key_pool.on_secret_changed)


_register_key_pool_listener()
