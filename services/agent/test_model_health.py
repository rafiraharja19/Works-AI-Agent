"""Fase 31b.1 🔒: circuit breaker per model (`model_health.py`), backoff eksponensial K31b-4 Opsi A,
probe tunggal `half_open`, persistensi lintas restart, integrasi fallback, dan endpoint reset manual."""

from __future__ import annotations

import threading
import unittest
from datetime import datetime, timezone
from types import SimpleNamespace
from unittest import mock

from fastapi.testclient import TestClient

import gemini_client
import key_pool
import main
import model_health
import provider_router
import remote_access
from providers.errors import ProviderError
from store import audit, db


class ModelHealthStateMachineTests(unittest.TestCase):
    def setUp(self) -> None:
        db.reset(":memory:")
        self.addCleanup(db.close)
        model_health.reset_memory()
        key_pool.reset_memory()
        self.addCleanup(model_health.reset_memory)
        self.addCleanup(key_pool.reset_memory)
        self.clock = [datetime(2026, 12, 20, 12, 0, 0, tzinfo=timezone.utc).timestamp()]
        patcher = mock.patch.object(model_health, "_now", lambda: self.clock[0])
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_transient_threshold_3_and_exponential_backoff_60_180_600_cap_900(self) -> None:
        m = "gemini-3.5-flash"
        err503 = ProviderError("unavailable", status=503)

        # Kegagalan 1 dan 2: tetap closed
        s1 = model_health.record_failure(m, err503)
        self.assertEqual((s1["state"], s1["consecutive_failures"], s1["trip_count"]), ("closed", 1, 0))
        self.assertFalse(model_health.is_open(m))

        s2 = model_health.record_failure(m, err503)
        self.assertEqual((s2["state"], s2["consecutive_failures"], s2["trip_count"]), ("closed", 2, 0))
        self.assertFalse(model_health.is_open(m))

        # Kegagalan 3: trip 1 -> open 60s
        s3 = model_health.record_failure(m, err503)
        self.assertEqual((s3["state"], s3["consecutive_failures"], s3["trip_count"], s3["open_remaining_seconds"]), ("open", 3, 1, 60))
        self.assertTrue(model_health.is_open(m))
        self.assertEqual(model_health.try_acquire(m), (False, False))

        # Lewat 60s -> half_open 1 probe -> gagal transient -> trip 2 (180s)
        self.clock[0] += 60.0
        self.assertEqual(model_health.try_acquire(m), (True, True))
        self.assertEqual(model_health.get(m)["state"], "half_open")
        s4 = model_health.record_failure(m, err503)
        self.assertEqual((s4["state"], s4["trip_count"], s4["open_remaining_seconds"]), ("open", 2, 180))

        # Lewat 180s -> half_open -> gagal transient -> trip 3 (600s)
        self.clock[0] += 180.0
        self.assertEqual(model_health.try_acquire(m), (True, True))
        s5 = model_health.record_failure(m, err503)
        self.assertEqual((s5["state"], s5["trip_count"], s5["open_remaining_seconds"]), ("open", 3, 600))

        # Lewat 600s -> half_open -> gagal transient -> trip 4 (maks 900s)
        self.clock[0] += 600.0
        self.assertEqual(model_health.try_acquire(m), (True, True))
        s6 = model_health.record_failure(m, err503)
        self.assertEqual((s6["state"], s6["trip_count"], s6["open_remaining_seconds"]), ("open", 4, 900))

        # Trip 5 tetap dijepit 900s
        self.clock[0] += 900.0
        self.assertEqual(model_health.try_acquire(m), (True, True))
        s7 = model_health.record_failure(m, err503)
        self.assertEqual((s7["state"], s7["trip_count"], s7["open_remaining_seconds"]), ("open", 5, 900))

    def test_half_open_allows_exactly_one_concurrent_probe_and_closes_on_success(self) -> None:
        m = "model-probe"
        for _ in range(3):
            model_health.record_failure(m, ProviderError("503", status=503))
        self.clock[0] += 61.0

        barrier = threading.Barrier(4)
        results: list[tuple[bool, bool]] = []
        results_lock = threading.Lock()

        def contender() -> None:
            barrier.wait(timeout=5.0)
            res = model_health.try_acquire(m)
            with results_lock:
                results.append(res)

        threads = [threading.Thread(target=contender) for _ in range(4)]
        for t in threads:
            t.start()
        for t in threads:
            t.join(timeout=5.0)

        self.assertEqual(results.count((True, True)), 1)
        self.assertEqual(results.count((False, False)), 3)
        self.assertTrue(model_health.is_open(m))

        # Probe sukses -> kembali closed dengan hitungan nol
        closed = model_health.record_success(m)
        self.assertEqual((closed["state"], closed["consecutive_failures"], closed["trip_count"], closed["open_until"]), ("closed", 0, 0, None))
        self.assertFalse(model_health.is_open(m))

    def test_model_unavailable_opens_immediately_for_900s_and_non_breaker_kinds_do_not_trip(self) -> None:
        m = "deprecated-model"
        s = model_health.record_failure(m, ProviderError("not found", status=404))
        self.assertEqual((s["state"], s["trip_count"], s["last_error_kind"], s["last_error_code"], s["open_remaining_seconds"]), ("open", 1, "model_unavailable", 404, 900))

        # quota, auth, permanent tidak memicu breaker
        clean = "healthy-model"
        for exc in (
            ProviderError("rate", status=429),
            ProviderError("bad key", status=401),
            ProviderError("bad req", status=400),
        ):
            model_health.record_failure(clean, exc)
        self.assertFalse(model_health.is_open(clean))
        self.assertEqual(model_health.get(clean)["consecutive_failures"], 0)

        # Jika probe half_open gagal dengan quota/auth/permanent, slot probe dilepas kembali ke open (tidak macet half_open)
        self.clock[0] += 901.0
        self.assertEqual(model_health.try_acquire(m), (True, True))
        model_health.record_failure(m, ProviderError("rate", status=429))
        self.assertEqual(model_health.get(m)["state"], "open")
        self.assertEqual(model_health.try_acquire(m), (True, True))

    def test_persistence_across_restart_and_fail_closed_on_corrupt_open_until(self) -> None:
        m = "persist-model"
        model_health.record_failure(m, ProviderError("gone", status=404))
        model_health.reset_memory()  # simulasi restart
        self.assertTrue(model_health.is_open(m))
        self.assertEqual(model_health.get(m)["state"], "open")

        # half_open yatim pasca-restart bisa diambil kembali oleh tepat 1 probe
        self.clock[0] += 901.0
        self.assertEqual(model_health.try_acquire(m), (True, True))
        model_health.reset_memory()  # simulasi crash saat half_open
        self.assertFalse(model_health.is_open(m))
        self.assertEqual(model_health.try_acquire(m), (True, True))

        # open_until korup saat state='open' -> fail-closed
        model_health.reset_memory()
        db.execute("UPDATE model_health SET state = 'open', open_until = 'not-a-timestamp' WHERE model_id = ?", (m,))
        self.assertTrue(model_health.is_open(m))
        self.assertEqual(model_health.try_acquire(m), (False, False))


class ModelHealthIntegrationAndApiTests(unittest.TestCase):
    def setUp(self) -> None:
        db.reset(":memory:")
        self.addCleanup(db.close)
        model_health.reset_memory()
        key_pool.reset_memory()
        self.addCleanup(model_health.reset_memory)
        self.addCleanup(key_pool.reset_memory)
        self.original_client = gemini_client.client
        self.addCleanup(setattr, gemini_client, "client", self.original_client)
        self.client = TestClient(main.app)

    def test_stream_with_recovery_skips_open_breaker_when_healthy_fallback_exists(self) -> None:
        model_health.record_failure("primary-broken", ProviderError("gone", status=404))
        called: list[str] = []

        class FakeModels:
            def generate_content_stream(self, *, model, contents, config):
                called.append(model)
                return iter([SimpleNamespace(text="from-healthy", candidates=[SimpleNamespace(content=None, finish_reason="STOP")], usage_metadata=None, model_version=model)])

        gemini_client.client = SimpleNamespace(models=FakeModels())
        items = list(
            gemini_client.generate_agentic_stream(
                contents=[{"role": "user", "text": "hai"}],
                model="primary-broken",
                fallback_model="healthy-backup",
                tool_dispatcher=lambda *a: ({}, None),
            )
        )
        self.assertIn("from-healthy", [i for i in items if isinstance(i, str)])
        self.assertEqual(called, ["healthy-backup"])

    def test_reset_endpoints_close_breakers_and_enforce_validation_and_audit(self) -> None:
        provider_router.upsert_provider("or", "openai_compat", "OpenRouter", base_url="https://openrouter.test/v1", api_key_ref="env:OR_KEY")
        provider_router.upsert_model("openai/gpt-4o", "or")
        provider_router.upsert_model("or-second", "or")

        # 1. Reset per model (termasuk id mengandung '/')
        model_health.record_failure("openai/gpt-4o", ProviderError("gone", status=404))
        self.assertTrue(model_health.is_open("openai/gpt-4o"))
        res = self.client.post("/api/models/openai/gpt-4o/health/reset")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()["model_id"], "openai/gpt-4o")
        self.assertEqual(res.json()["health"]["state"], "closed")
        self.assertFalse(model_health.is_open("openai/gpt-4o"))
        self.assertEqual(audit.recent(1, "providers")[0]["decision"], "approved")

        # 2. Validasi path param tidak valid (400) & model tidak dikenal (404)
        self.assertEqual(self.client.post("/api/models/bad..id/health/reset").status_code, 400)
        self.assertEqual(self.client.post("/api/models/unknown-model-xyz/health/reset").status_code, 404)

        # Tidak ada di daftar putih remote
        self.assertFalse(remote_access.is_allowed("POST", "/api/models/openai/gpt-4o/health/reset"))

        # 3. POST /api/providers/{id}/keys/reset ikut menutup breaker model milik provider itu
        key_pool.cooldown("or", "env:OR_KEY", 120.0)
        model_health.record_failure("openai/gpt-4o", ProviderError("gone", status=404))
        model_health.record_failure("or-second", ProviderError("gone", status=404))
        model_health.record_failure("gemini-3.5-flash-lite", ProviderError("gone", status=404))

        reset_res = self.client.post("/api/providers/or/keys/reset")
        self.assertEqual(reset_res.status_code, 200)
        self.assertEqual(key_pool.cooldown_remaining("or", "env:OR_KEY"), 0.0)
        self.assertFalse(model_health.is_open("openai/gpt-4o"))
        self.assertFalse(model_health.is_open("or-second"))
        # Model milik provider lain tidak tersentuh
        self.assertTrue(model_health.is_open("gemini-3.5-flash-lite"))

    def test_half_open_probe_released_when_quota_guarded_prepare_fails(self) -> None:
        clock = [datetime(2026, 12, 20, 12, 0, 0, tzinfo=timezone.utc).timestamp()]
        m = "probe-prepare-fail"
        provider_router.upsert_provider("p_lim", "openai_compat", "Limited", base_url="https://lim.test/v1", api_key_ref="env:LIM_KEY")
        provider_router.upsert_model(m, "p_lim")

        class _NeverCalledInner:
            name = "limited"

            def stream(self, request):
                raise AssertionError("inner.stream must not run when _prepare fails")

            def embed(self, model, texts, dimensions):
                raise AssertionError("inner.embed must not run when _prepare fails")

            def generate(self, request):
                raise AssertionError("inner.generate must not run when _prepare fails")

            def decide(self, model, input, questions):
                raise AssertionError("inner.decide must not run when _prepare fails")

        guarded = provider_router.QuotaGuardedAdapter(
            _NeverCalledInner(),
            "p_lim",
            daily_request_limit=0,
            single_key_ref="env:LIM_KEY",
        )
        req = provider_router.TurnRequest(model=m, messages=[])

        with mock.patch.object(model_health, "_now", lambda: clock[0]):
            # Trip breaker -> open 60s -> advance -> half_open probe acquired.
            for _ in range(3):
                model_health.record_failure(m, ProviderError("unavailable", status=503))
            clock[0] += 61.0

            calls = (
                lambda: list(guarded.stream(req)),
                lambda: guarded.embed(m, ["hi"], 8),
                lambda: guarded.generate(req),
                lambda: guarded.decide(m, "hi", {}),
            )
            for call in calls:
                self.assertEqual(model_health.try_acquire(m), (True, True))
                self.assertEqual(model_health.get(m)["state"], "half_open")
                self.assertTrue(model_health.is_open(m))
                with self.assertRaises(ProviderError) as ctx:
                    call()
                self.assertEqual(ctx.exception.status_code, 429)
                # Slot probe dilepas kembali ke open; tidak nyangkut di half_open.
                self.assertEqual(model_health.get(m)["state"], "open")
                self.assertFalse(model_health.is_open(m))
                # Kuota lokal tidak menghukum cooldown kunci tunggal.
                self.assertEqual(key_pool.cooldown_remaining("p_lim", "env:LIM_KEY"), 0.0)

            # Jalur gemini_client: bila request_factory gagal sebelum masuk adapter, probe juga dilepas.
            self.assertEqual(model_health.try_acquire(m), (True, True))
            model_health.release_probe(m)
            with mock.patch("gemini_client._adapter", return_value=guarded), \
                 mock.patch("gemini_client._model_keys_exhausted_info", return_value=(None, None)):
                with self.assertRaises(ProviderError):
                    list(
                        gemini_client.generate_agentic_stream(
                            contents=[{"role": "user", "text": "hai"}],
                            model=m,
                            tool_dispatcher=lambda *a: ({}, None),
                        )
                    )
            self.assertEqual(model_health.get(m)["state"], "open")
            self.assertEqual(model_health.try_acquire(m), (True, True))


if __name__ == "__main__":
    unittest.main()
