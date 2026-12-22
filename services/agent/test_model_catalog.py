"""25.4: katalog harga dan kapabilitas model (model_catalog.py, migrasi 0079 price_source, rute providers)."""

from __future__ import annotations

import json
import os
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest import mock

from fastapi.testclient import TestClient

import main
import model_catalog
import provider_admin
import provider_router
from providers.common import telemetry_chunk
from store import app_settings, db, usage_calls
from test_usage import FakeInner, request as turn_request

NOW = datetime(2026, 11, 26, 12, 0, 0, tzinfo=timezone.utc)

MODELS_DEV_SAMPLE = {
    "google": {
        "name": "Google",
        "models": {
            "gemini-2.5-flash": {
                "id": "gemini-2.5-flash",
                "cost": {"input": 0.3, "output": 2.5},
                "limit": {"context": 1048576, "output": 65536},
                "modalities": {"input": ["text", "image"], "output": ["text"]},
                "tool_call": True,
                "reasoning": True,
            },
            "gemini-bad-price": {
                "id": "gemini-bad-price",
                "cost": {"input": -1, "output": 2.0},
                "limit": {"context": 32768},
            },
        },
    },
    "groq": {
        "name": "Groq",
        "models": {
            "llama-3.3-70b-versatile": {
                "id": "llama-3.3-70b-versatile",
                "cost": {"input": 0.59, "output": 0.79},
                "limit": {"context": 131072, "output": 32768},
                "tool_call": True,
            }
        },
    },
    "openrouter": {
        "name": "OpenRouter",
        "api": "https://openrouter.ai/api/v1",
        "models": {
            "openai/gpt-oss-120b": {
                "id": "openai/gpt-oss-120b",
                "cost": {"input": 0.20, "output": 0.80},
                "limit": {"context": 131072, "output": 16384},
                "tool_call": True,
            },
            "nvidia/nemotron-3.5-lightning:free": {
                "id": "nvidia/nemotron-3.5-lightning:free",
                "cost": {"input": 0, "output": 0},
                "limit": {"context": 131072},
            },
        },
    },
}

OPENROUTER_SAMPLE = {
    "data": [
        {
            "id": "openai/gpt-oss-120b",
            "context_length": 131072,
            "pricing": {"prompt": "0.00000015", "completion": "0.0000006"},
            "architecture": {"input_modalities": ["text"]},
            "supported_parameters": ["tools"],
            "top_provider": {"max_completion_tokens": 16384},
        },
        {
            "id": "nvidia/nemotron-3.5-lightning:free",
            "context_length": 131072,
            "pricing": {"prompt": "0", "completion": "0"},
            "architecture": {"input_modalities": ["text"]},
            "supported_parameters": ["tools", "reasoning"],
        },
        {
            "id": "openrouter/auto",
            "context_length": 200000,
            "pricing": {"prompt": "-1", "completion": "-1"},
            "architecture": {"input_modalities": ["text"]},
            "supported_parameters": [],
        },
        {
            "id": "bad/nan",
            "pricing": {"prompt": "NaN", "completion": "0.000001"},
        },
    ]
}


def _json_bytes(obj) -> bytes:
    return json.dumps(obj).encode("utf-8")


class CatalogBaseCase(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.data_dir = Path(self.tmp.name)
        self.addCleanup(model_catalog.clear_cache)
        model_catalog.clear_cache()
        db.reset(":memory:")
        self.addCleanup(db.close)
        patcher = mock.patch.object(db, "data_dir", return_value=self.data_dir)
        patcher.start()
        self.addCleanup(patcher.stop)


class TransportAndCacheTests(CatalogBaseCase):
    def test_shipped_models_dev_snapshot_works_completely_offline_and_under_5mb(self) -> None:
        bundle = model_catalog.SHIPPED_MODELS_DEV
        self.assertTrue(bundle.exists(), "Snapshot models.dev harus ikut repo/installer")
        self.assertLessEqual(bundle.stat().st_size, 5 * 1024 * 1024)
        doc, from_snapshot = model_catalog.load_models_dev(data_dir=self.data_dir)
        self.assertIsNotNone(doc)
        self.assertTrue(from_snapshot)
        self.assertGreater(doc["meta"]["count"], 100)
        self.assertIn("google", doc["providers"])
        self.assertIn("groq", doc["providers"])
        self.assertIn("openrouter", doc["providers"])
        self.assertIsNone(model_catalog.load_openrouter(data_dir=self.data_dir))
        st = model_catalog.status(now=NOW, data_dir=self.data_dir)
        self.assertTrue(st["sources"]["models_dev"]["available"])
        self.assertTrue(st["sources"]["models_dev"]["from_snapshot"])
        self.assertFalse(st["sources"]["openrouter"]["available"])

    def test_fresh_refresh_writes_both_caches_and_converts_openrouter_decimal_prices(self) -> None:
        seen_headers: list[dict[str, str]] = []

        def fake_transport(url: str, headers: dict[str, str]) -> tuple[int, bytes]:
            seen_headers.append(dict(headers))
            if url == model_catalog.MODELS_DEV_URL:
                return 200, _json_bytes(MODELS_DEV_SAMPLE)
            if url == model_catalog.OPENROUTER_URL:
                return 200, _json_bytes(OPENROUTER_SAMPLE)
            raise AssertionError(url)

        st = model_catalog.refresh(transport=fake_transport, now=NOW, data_dir=self.data_dir)
        self.assertEqual(st["status"], "fresh")
        self.assertIsNone(st["last_error"])
        self.assertFalse(st["sources"]["models_dev"]["from_snapshot"])
        self.assertTrue(st["sources"]["openrouter"]["available"])
        self.assertEqual(seen_headers, [{}, {}])  # tanpa kredensial

        or_doc = model_catalog.load_openrouter(data_dir=self.data_dir)
        assert or_doc is not None
        self.assertEqual(or_doc["models"]["openai/gpt-oss-120b"]["in"], 0.15)
        self.assertEqual(or_doc["models"]["openai/gpt-oss-120b"]["out"], 0.6)
        self.assertEqual(or_doc["models"]["nvidia/nemotron-3.5-lightning:free"]["in"], 0.0)
        # Harga negatif (-1 router OpenRouter) dan NaN dibuang -> tidak punya harga
        self.assertNotIn("in", or_doc["models"]["openrouter/auto"])
        self.assertNotIn("in", or_doc["models"]["bad/nan"])

        md_doc, _ = model_catalog.load_models_dev(data_dir=self.data_dir)
        assert md_doc is not None
        self.assertNotIn("in", md_doc["providers"]["google"]["models"]["gemini-bad-price"])

    def test_stale_old_corrupt_oversized_and_offline_keep_last_good_copy(self) -> None:
        good_time = NOW - timedelta(days=35)

        def good_transport(url: str, _h: dict[str, str]) -> tuple[int, bytes]:
            return 200, _json_bytes(MODELS_DEV_SAMPLE if "models.dev" in url else OPENROUTER_SAMPLE)

        model_catalog.refresh(transport=good_transport, now=good_time, data_dir=self.data_dir)
        old_status = model_catalog.status(now=NOW, data_dir=self.data_dir)
        self.assertEqual(old_status["status"], "old")
        self.assertTrue(old_status["is_old"])
        self.assertTrue(old_status["is_stale"])

        # Rusak (JSON invalid) -> ditolak, salinan lama dipertahankan
        st_corrupt = model_catalog.refresh(transport=lambda _u, _h: (200, b"{not-json"), now=NOW, data_dir=self.data_dir)
        self.assertEqual(st_corrupt["status"], "failed")
        self.assertEqual(st_corrupt["last_error"], "invalid_catalog")
        self.assertEqual(st_corrupt["sources"]["models_dev"]["fetched_at"], model_catalog._iso_utc(good_time))
        self.assertEqual(st_corrupt["sources"]["openrouter"]["fetched_at"], model_catalog._iso_utc(good_time))

        # Raksasa (> max_bytes) -> ditolak, salinan lama dipertahankan
        st_huge = model_catalog.refresh(transport=lambda _u, _h: (200, b"x" * 2048), now=NOW, data_dir=self.data_dir, max_bytes=1024)
        self.assertEqual(st_huge["status"], "failed")
        self.assertEqual(st_huge["last_error"], "invalid_catalog")
        self.assertEqual(st_huge["sources"]["openrouter"]["fetched_at"], model_catalog._iso_utc(good_time))

        # Luring (exception transport) -> not_reachable, salinan lama tetap dipakai
        def offline(_u: str, _h: dict[str, str]) -> tuple[int, bytes]:
            raise ConnectionError("network down")

        st_offline = model_catalog.refresh(transport=offline, now=NOW, data_dir=self.data_dir)
        self.assertEqual(st_offline["status"], "failed")
        self.assertEqual(st_offline["last_error"], "not_reachable")
        self.assertIsNotNone(model_catalog.load_openrouter(data_dir=self.data_dir))

    def test_openrouter_401_or_429_does_not_retry_and_models_dev_still_updates(self) -> None:
        calls: list[str] = []

        def partial_transport(url: str, _h: dict[str, str]) -> tuple[int, bytes]:
            calls.append(url)
            if url == model_catalog.MODELS_DEV_URL:
                return 200, _json_bytes(MODELS_DEV_SAMPLE)
            return 401, b'{"error":"unauthorized"}'

        st = model_catalog.refresh(transport=partial_transport, now=NOW, data_dir=self.data_dir)
        self.assertEqual(calls, [model_catalog.MODELS_DEV_URL, model_catalog.OPENROUTER_URL])  # tanpa retry
        self.assertEqual(st["status"], "partial")
        self.assertEqual(st["sources"]["models_dev"]["last_status"], "ok")
        self.assertEqual(st["sources"]["openrouter"]["last_status"], "failed")
        self.assertEqual(st["sources"]["openrouter"]["last_error"], "key_rejected")

        calls.clear()
        st429 = model_catalog.refresh(
            transport=lambda u, _h: (200, _json_bytes(MODELS_DEV_SAMPLE)) if "models.dev" in u else (429, b""),
            now=NOW,
            data_dir=self.data_dir,
        )
        self.assertEqual(st429["sources"]["openrouter"]["last_error"], "rate_limited")

    def test_corrupt_cache_file_on_disk_falls_back_to_shipped_snapshot(self) -> None:
        cache_dir = self.data_dir / "model_catalog"
        cache_dir.mkdir(parents=True, exist_ok=True)
        (cache_dir / "models_dev.json").write_text("{corrupt", encoding="utf-8")
        (cache_dir / "openrouter.json").write_text('{"meta":{"schema_version":99}}', encoding="utf-8")
        doc, from_snapshot = model_catalog.load_models_dev(data_dir=self.data_dir)
        self.assertIsNotNone(doc)
        self.assertTrue(from_snapshot)
        self.assertIsNone(model_catalog.load_openrouter(data_dir=self.data_dir))

    def test_guarded_fetch_rejects_unpinned_host_http_and_credentials(self) -> None:
        with self.assertRaises(model_catalog.CatalogFetchError) as err1:
            model_catalog._guarded_fetch("https://evil.example/api.json", {})
        self.assertEqual(err1.exception.code, "invalid_catalog")

        with self.assertRaises(model_catalog.CatalogFetchError) as err2:
            model_catalog._guarded_fetch("http://models.dev/api.json", {})
        self.assertEqual(err2.exception.code, "invalid_catalog")

        with self.assertRaises(model_catalog.CatalogFetchError) as err3:
            model_catalog._guarded_fetch(model_catalog.OPENROUTER_URL, {"Authorization": "Bearer secret"})
        self.assertEqual(err3.exception.code, "invalid_catalog")

    def test_auto_refresh_respects_age_setting_and_emergency_pause(self) -> None:
        calls = 0

        def fake_transport(url: str, _h: dict[str, str]) -> tuple[int, bytes]:
            nonlocal calls
            calls += 1
            return 200, _json_bytes(MODELS_DEV_SAMPLE if "models.dev" in url else OPENROUTER_SAMPLE)

        # Henti darurat K-14 aktif -> dilewati
        app_settings.update_ui_settings({"automation_paused": True})
        self.assertFalse(model_catalog.maybe_auto_refresh(transport=fake_transport, now=NOW, data_dir=self.data_dir))
        self.assertEqual(calls, 0)
        app_settings.update_ui_settings({"automation_paused": False})

        # Sakelar mati -> dilewati
        model_catalog.set_auto_refresh(False)
        self.assertFalse(model_catalog.maybe_auto_refresh(transport=fake_transport, now=NOW, data_dir=self.data_dir))
        self.assertEqual(calls, 0)

        # Sakelar nyala & basi -> berjalan sekali
        model_catalog.set_auto_refresh(True)
        self.assertTrue(model_catalog.maybe_auto_refresh(transport=fake_transport, now=NOW, data_dir=self.data_dir))
        self.assertEqual(calls, 2)

        # Masih segar (< 24 jam) -> tidak berjalan lagi
        self.assertFalse(model_catalog.maybe_auto_refresh(transport=fake_transport, now=NOW + timedelta(hours=12), data_dir=self.data_dir))
        self.assertEqual(calls, 2)

        # Lewat 24 jam -> berjalan lagi
        self.assertTrue(model_catalog.maybe_auto_refresh(transport=fake_transport, now=NOW + timedelta(hours=25), data_dir=self.data_dir))
        self.assertEqual(calls, 4)

    def test_atomic_write_invalidates_file_cache_when_mtime_and_size_unchanged(self) -> None:
        target = self.data_dir / "model_catalog" / "state.json"
        fixed_ns = 1_700_000_000_000_000_000

        model_catalog._atomic_write_json(target, {"last_error": "key_rejected"})
        os.utime(target, ns=(fixed_ns, fixed_ns))
        first = model_catalog._read_cached_json(target)
        self.assertEqual(first, {"last_error": "key_rejected"})

        model_catalog._atomic_write_json(target, {"last_error": "rate_limited"})
        os.utime(target, ns=(fixed_ns, fixed_ns))
        second = model_catalog._read_cached_json(target)
        self.assertEqual(second, {"last_error": "rate_limited"})

    def test_write_during_read_does_not_leave_stale_cache(self) -> None:
        # Thread lain menulis setelah pembaca membaca isi lama, sebelum ia menyimpannya ke cache.
        target = self.data_dir / "model_catalog" / "state.json"
        fixed_ns = 1_700_000_000_000_000_000

        def write(value: str) -> None:
            model_catalog._atomic_write_json(target, {"last_error": value})
            os.utime(target, ns=(fixed_ns, fixed_ns))

        write("key_rejected")
        real_read = Path.read_bytes

        def read_then_overwrite(path: Path) -> bytes:
            raw = real_read(path)
            write("rate_limited")
            return raw

        with mock.patch.object(Path, "read_bytes", read_then_overwrite):
            model_catalog._read_cached_json(target)

        self.assertEqual(model_catalog._read_cached_json(target), {"last_error": "rate_limited"})


class ResolutionUsageAndApiTests(CatalogBaseCase):
    def setUp(self) -> None:
        super().setUp()
        model_catalog.refresh(
            transport=lambda u, _h: (200, _json_bytes(MODELS_DEV_SAMPLE if "models.dev" in u else OPENROUTER_SAMPLE)),
            now=NOW,
            data_dir=self.data_dir,
        )
        provider_router.upsert_provider("groq", "openai_compat", "Groq", base_url="https://api.groq.com/openai/v1")
        provider_router.upsert_provider("openrouter", "openai_compat", "OpenRouter", base_url="https://openrouter.ai/api/v1")
        provider_router.upsert_provider("ollama", "openai_compat", "Ollama", base_url="http://localhost:11434/v1")

    def test_manual_price_always_wins_and_catalog_never_writes_provider_models(self) -> None:
        provider_admin.put_model("llama-3.3-70b-versatile", provider_id="groq", remote_name="llama-3.3-70b-versatile", capabilities={}, input_usd_per_mtok=1.25, output_usd_per_mtok=2.50)
        provider_admin.put_model("openai/gpt-oss-120b", provider_id="openrouter", remote_name="openai/gpt-oss-120b", capabilities={}, input_usd_per_mtok=None, output_usd_per_mtok=None)

        # Harga manual menang atas models.dev, bahkan bila pilihan app_settings diset models_dev
        model_catalog.set_price_source_choice("groq", "llama-3.3-70b-versatile", "models_dev")
        groq_model = provider_admin.get_model("llama-3.3-70b-versatile")
        assert groq_model is not None
        self.assertEqual(groq_model["price_source"], "manual")
        self.assertEqual(groq_model["effective_input_usd_per_mtok"], 1.25)
        self.assertEqual(groq_model["effective_output_usd_per_mtok"], 2.50)

        # Harga katalog TIDAK ditulis ke tabel provider_models (D-4)
        or_row = db.row("SELECT input_usd_per_mtok, output_usd_per_mtok FROM provider_models WHERE model_id = ?", ("openai/gpt-oss-120b",))
        self.assertIsNone(or_row["input_usd_per_mtok"])
        self.assertIsNone(or_row["output_usd_per_mtok"])

        # Tapi efektifnya memakai OpenRouter (bawaan untuk provider OpenRouter)
        or_model = provider_admin.get_model("openai/gpt-oss-120b")
        assert or_model is not None
        self.assertEqual(or_model["price_source"], "openrouter")
        self.assertEqual(or_model["effective_input_usd_per_mtok"], 0.15)
        self.assertEqual(or_model["effective_output_usd_per_mtok"], 0.6)
        self.assertEqual(sorted(or_model["catalog_prices"].keys()), ["models_dev", "openrouter"])

    def test_per_model_choice_in_app_settings_fallback_and_cleanup_on_delete(self) -> None:
        mid = "nvidia/nemotron-3.5-lightning:free"
        provider_admin.put_model(mid, provider_id="openrouter", remote_name=mid, capabilities={}, input_usd_per_mtok=None, output_usd_per_mtok=None)
        provider_admin.put_model("openai/gpt-oss-120b", provider_id="openrouter", remote_name="openai/gpt-oss-120b", capabilities={}, input_usd_per_mtok=None, output_usd_per_mtok=None)

        # Pilihan models_dev mengalahkan bawaan openrouter
        model_catalog.set_price_source_choice("openrouter", "openai/gpt-oss-120b", "models_dev")
        m = provider_admin.get_model("openai/gpt-oss-120b")
        assert m is not None
        self.assertEqual(m["price_source"], "models_dev")
        self.assertEqual(m["effective_input_usd_per_mtok"], 0.20)
        self.assertEqual(m["effective_output_usd_per_mtok"], 0.80)

        # Tidak bocor ke get_settings() umum
        self.assertNotIn(model_catalog.price_source_key("openrouter", "openai/gpt-oss-120b"), app_settings.get_settings())

        # Penguraian kunci dengan model_id yang mengandung ':' dan '/'
        key = model_catalog.price_source_key("openrouter", mid)
        self.assertEqual(model_catalog.parse_price_source_key(key), ("openrouter", mid))

        # Pilihan 'manual' tanpa angka manual -> none (tidak pakai katalog)
        model_catalog.set_price_source_choice("openrouter", "openai/gpt-oss-120b", "manual")
        m_manual = provider_admin.get_model("openai/gpt-oss-120b")
        assert m_manual is not None
        self.assertEqual(m_manual["price_source"], "none")
        self.assertIsNone(m_manual["effective_input_usd_per_mtok"])

        # Sumber pilihan hilang (cache OpenRouter dihapus) -> jatuh ke bawaan (models_dev), bukan galat
        model_catalog.set_price_source_choice("openrouter", "openai/gpt-oss-120b", "openrouter")
        (self.data_dir / "model_catalog" / "openrouter.json").unlink()
        model_catalog.clear_cache()
        m_fallback = provider_admin.get_model("openai/gpt-oss-120b")
        assert m_fallback is not None
        self.assertEqual(m_fallback["price_source"], "models_dev")
        self.assertEqual(m_fallback["effective_input_usd_per_mtok"], 0.20)

        # Hapus model -> kunci ikut terhapus
        provider_admin.delete_model("openai/gpt-oss-120b")
        self.assertIsNone(model_catalog.get_price_source_choice("openrouter", "openai/gpt-oss-120b"))

        # Hapus provider -> semua kunci miliknya ikut terhapus
        model_catalog.set_price_source_choice("openrouter", mid, "models_dev")
        provider_admin.delete_provider("openrouter")
        self.assertIsNone(model_catalog.get_price_source_choice("openrouter", mid))

    def test_usage_calls_records_effective_price_source(self) -> None:
        raw = telemetry_chunk("m", 1_000_000, 1_000_000, "stop")
        provider_admin.put_model("llama-3.3-70b-versatile", provider_id="groq", remote_name="llama-3.3-70b-versatile", capabilities={}, input_usd_per_mtok=None, output_usd_per_mtok=None)
        provider_admin.put_model("openai/gpt-oss-120b", provider_id="openrouter", remote_name="openai/gpt-oss-120b", capabilities={}, input_usd_per_mtok=None, output_usd_per_mtok=None)
        provider_admin.put_model("custom-manual", provider_id="groq", remote_name="custom-manual", capabilities={}, input_usd_per_mtok=5.0, output_usd_per_mtok=10.0)
        provider_admin.put_model("unknown-model", provider_id="groq", remote_name="unknown-model", capabilities={}, input_usd_per_mtok=None, output_usd_per_mtok=None)

        provider_router.QuotaGuardedAdapter(FakeInner(raw), "groq", None).generate(turn_request("llama-3.3-70b-versatile"))
        provider_router.QuotaGuardedAdapter(FakeInner(raw), "openrouter", None).generate(turn_request("openai/gpt-oss-120b"))
        provider_router.QuotaGuardedAdapter(FakeInner(raw), "groq", None).generate(turn_request("custom-manual"))
        provider_router.QuotaGuardedAdapter(FakeInner(raw), "groq", None).generate(turn_request("unknown-model"))

        rows = db.rows("SELECT model_id, cost_usd, price_source FROM usage_calls ORDER BY id")
        self.assertEqual([(r["model_id"], r["price_source"]) for r in rows], [
            ("llama-3.3-70b-versatile", "models_dev"),
            ("openai/gpt-oss-120b", "openrouter"),
            ("custom-manual", "manual"),
            ("unknown-model", "none"),
        ])
        self.assertAlmostEqual(rows[0]["cost_usd"], 0.59 + 0.79)
        self.assertAlmostEqual(rows[1]["cost_usd"], 0.15 + 0.6)
        self.assertAlmostEqual(rows[2]["cost_usd"], 15.0)
        self.assertIsNone(rows[3]["cost_usd"])

    def test_http_routes_catalog_refresh_settings_and_price_source(self) -> None:
        provider_admin.put_model("openai/gpt-oss-120b", provider_id="openrouter", remote_name="openai/gpt-oss-120b", capabilities={}, input_usd_per_mtok=None, output_usd_per_mtok=None)
        client = TestClient(main.app)

        r_get = client.get("/api/providers/catalog")
        self.assertEqual(r_get.status_code, 200)
        self.assertTrue(r_get.json()["auto_refresh"])

        r_set = client.put("/api/providers/catalog/settings", json={"auto_refresh": False})
        self.assertEqual(r_set.status_code, 200)
        self.assertFalse(r_set.json()["auto_refresh"])

        r_extra = client.put("/api/providers/catalog/settings", json={"auto_refresh": True, "bogus": 1})
        self.assertEqual(r_extra.status_code, 422)

        with mock.patch.object(model_catalog, "_guarded_fetch", side_effect=lambda u, _h, **_k: (200, _json_bytes(MODELS_DEV_SAMPLE if "models.dev" in u else OPENROUTER_SAMPLE))):
            r_ref = client.post("/api/providers/catalog/refresh")
        self.assertEqual(r_ref.status_code, 200)
        self.assertEqual(r_ref.json()["status"], "fresh")

        r_src = client.put("/api/providers/catalog/price-source", json={"provider_id": "openrouter", "model_id": "openai/gpt-oss-120b", "source": "models_dev"})
        self.assertEqual(r_src.status_code, 200)
        self.assertEqual(r_src.json()["model"]["price_source"], "models_dev")

        # Sumber tak tersedia ditolak 400
        provider_admin.put_model("llama-3.3-70b-versatile", provider_id="groq", remote_name="llama-3.3-70b-versatile", capabilities={}, input_usd_per_mtok=None, output_usd_per_mtok=None)
        r_bad = client.put("/api/providers/catalog/price-source", json={"provider_id": "groq", "model_id": "llama-3.3-70b-versatile", "source": "openrouter"})
        self.assertEqual(r_bad.status_code, 400)

        # Model tidak ada -> 404
        r_missing = client.put("/api/providers/catalog/price-source", json={"provider_id": "groq", "model_id": "nope", "source": "manual"})
        self.assertEqual(r_missing.status_code, 404)


if __name__ == "__main__":
    unittest.main()
