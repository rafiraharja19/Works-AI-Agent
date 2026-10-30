"""Pane Usage (15.3-f): pemakaian per hari/provider/model (token, cache, biaya) dan kuota pembelajaran latar."""

import unittest
from types import SimpleNamespace
from unittest import mock

from fastapi.testclient import TestClient

import learning_quota
import main
import provider_router
from providers.base import Delta, GenerateResult, ProviderAdapter, TurnRequest
from providers.common import telemetry_chunk
from store import db, retention


class FakeInner(ProviderAdapter):
    name = "fake"

    def __init__(self, raw):
        self.raw = raw

    def generate(self, request):
        return GenerateResult(text="ok", raw=self.raw)

    def stream(self, request):
        yield Delta(text="o", raw=telemetry_chunk("m"))
        yield Delta(text="k", raw=self.raw)


def request(model):
    return TurnRequest(model=model, messages=[])


class UsageCase(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        provider_router.upsert_provider("p", "openai_compat", "P", base_url="https://p.test")
        provider_router.upsert_model("priced", "p")
        db.execute("UPDATE provider_models SET input_usd_per_mtok = 3.0, output_usd_per_mtok = 15.0 WHERE model_id = 'priced'")
        provider_router.upsert_model("free", "p")
        self.raw = telemetry_chunk("m", 1000, 200, "stop", cached_tokens=600, cache_write_tokens=50)

    def adapter(self, provider="p"):
        return provider_router.QuotaGuardedAdapter(FakeInner(self.raw), provider, None)

    def row(self, model, provider="p"):
        return db.row("SELECT * FROM model_usage WHERE provider_id = ? AND model_id = ?", (provider, model))


class RecordingTests(UsageCase):
    def test_generate_records_requests_tokens_cache_and_cost_per_model(self):  # C13-08
        self.adapter().generate(request("priced"))
        row = self.row("priced")
        self.assertEqual((row["requests"], row["input_tokens"], row["output_tokens"], row["cached_tokens"], row["cache_write_tokens"]), (1, 1000, 200, 600, 50))
        self.assertAlmostEqual(row["cost_usd"], 1000 * 3.0 / 1e6 + 200 * 15.0 / 1e6)
        self.assertEqual(row["unpriced_tokens"], 0)

    def test_models_without_a_price_are_flagged_instead_of_costing_zero(self):  # C13-08
        self.adapter().generate(request("free"))
        row = self.row("free")
        self.assertEqual((row["cost_usd"], row["unpriced_tokens"]), (0, 1200))

    def test_streaming_counts_one_request_and_takes_tokens_from_the_usage_chunk(self):  # C13-08
        list(self.adapter().stream(request("priced")))
        row = self.row("priced")
        self.assertEqual((row["requests"], row["input_tokens"]), (1, 1000))

    def test_unregistered_gemini_models_are_tracked_under_the_gemini_provider(self):  # C13-08
        self.adapter("gemini").generate(request("gemini-3.1-flash-lite"))
        self.assertEqual(self.row("gemini-3.1-flash-lite", "gemini")["input_tokens"], 1000)

    def test_provider_totals_equal_the_sum_of_the_model_rows(self):  # C13-08
        for model in ("priced", "free", "priced"):
            self.adapter().generate(request(model))
        per_model = db.row("SELECT SUM(requests) AS r, SUM(input_tokens) AS i, SUM(output_tokens) AS o, SUM(cached_tokens) AS c FROM model_usage WHERE provider_id = 'p'")
        provider = db.row("SELECT requests, input_tokens, output_tokens, cached_tokens FROM provider_usage WHERE provider_id = 'p'")
        self.assertEqual((per_model["r"], per_model["i"], per_model["o"], per_model["c"]), (provider["requests"], provider["input_tokens"], provider["output_tokens"], provider["cached_tokens"]))

    def test_record_tokens_without_a_model_keeps_working(self):  # C13-08
        provider_router._reserve_request("p", None)
        provider_router._record_tokens("p", self.raw)
        self.assertEqual(provider_router.usage_today("p")["input_tokens"], 1000)
        self.assertIsNone(self.row("priced"))


class ApiTests(UsageCase):
    def setUp(self):
        super().setUp()
        self.client = TestClient(main.app)
        seed = [
            ("2026-10-25", "p", "priced", 4, 4000, 800, 2400, 200, 0.024, 0),
            ("2026-10-25", "p", "free", 2, 2000, 400, 0, 0, 0.0, 2400),
            ("2026-10-24", "p", "priced", 1, 1000, 200, 0, 0, 0.006, 0),
            ("2026-09-01", "p", "priced", 9, 9, 9, 9, 9, 9.0, 0),
        ]
        for day, provider, model, req, inp, out, cached, written, cost, unpriced in seed:
            db.execute(
                "INSERT INTO model_usage (day, provider_id, model_id, requests, input_tokens, output_tokens, cached_tokens, cache_write_tokens, cost_usd, unpriced_tokens) VALUES (?,?,?,?,?,?,?,?,?,?)",
                (day, provider, model, req, inp, out, cached, written, cost, unpriced),
            )
        self.today = mock.patch.object(provider_router, "today", return_value="2026-10-25")
        self.today.start()
        self.addCleanup(self.today.stop)

    def get(self, **params):
        return self.client.get("/api/usage", params=params)

    def test_rows_cover_the_requested_window_newest_day_first(self):  # C13-08
        body = self.get(days=7).json()
        self.assertEqual([(r["day"], r["model_id"]) for r in body["rows"]], [("2026-10-25", "free"), ("2026-10-25", "priced"), ("2026-10-24", "priced")])
        self.assertNotIn("2026-09-01", str(body["rows"]))

    def test_totals_match_the_rows_exactly(self):  # C13-08
        body = self.get(days=7).json()
        totals = body["totals"]
        for key in ("requests", "input_tokens", "output_tokens", "cached_tokens", "cache_write_tokens"):
            self.assertEqual(totals[key], sum(r[key] for r in body["rows"]), key)
        self.assertEqual((totals["requests"], totals["input_tokens"], totals["cached_tokens"]), (7, 7000, 2400))
        self.assertAlmostEqual(totals["cost_usd"], 0.030)
        self.assertFalse(totals["cost_complete"])  # ada model tanpa harga

    def test_unpriced_rows_show_no_cost_and_priced_rows_do(self):  # C13-08
        rows = {(r["day"], r["model_id"]): r for r in self.get(days=7).json()["rows"]}
        self.assertIsNone(rows[("2026-10-25", "free")]["cost_usd"])
        self.assertFalse(rows[("2026-10-25", "free")]["priced"])
        self.assertAlmostEqual(rows[("2026-10-25", "priced")]["cost_usd"], 0.024)
        self.assertTrue(rows[("2026-10-25", "priced")]["priced"])

    def test_cache_hit_share_is_reported_when_there_is_input(self):  # C13-08
        rows = {r["model_id"]: r for r in self.get(days=1).json()["rows"]}
        self.assertAlmostEqual(rows["priced"]["cache_hit_ratio"], 2400 / 4000)
        self.assertEqual(rows["free"]["cache_hit_ratio"], 0)

    def test_window_is_validated(self):  # C13-08
        self.assertEqual(self.get(days=0).status_code, 422)
        self.assertEqual(self.get(days=91).status_code, 422)
        self.assertEqual(self.get().status_code, 200)

    def test_learning_quota_is_part_of_the_answer(self):  # C13-08
        learning = self.get(days=1).json()["learning"]
        self.assertEqual((learning["used"], learning["limit"]), (0, -1))


class LearningQuotaTests(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.day = ["2026-10-25"]
        patcher = mock.patch.object(learning_quota, "_today", lambda: self.day[0])
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_there_is_no_daily_limit_by_default_but_usage_is_still_counted(self):  # C13-08, 1.9.0
        self.assertEqual(learning_quota.status(), {"day": "2026-10-25", "used": 0, "limit": -1, "unlimited": True})
        self.assertTrue(all(learning_quota.try_consume() for _ in range(50)))
        self.assertEqual(learning_quota.status()["used"], 50)

    def test_a_set_limit_blocks_after_that_and_minus_one_lifts_it(self):  # 1.9.0
        learning_quota.set_limit(20)
        self.assertEqual(learning_quota.status(), {"day": "2026-10-25", "used": 0, "limit": 20, "unlimited": False})
        self.assertTrue(all(learning_quota.try_consume() for _ in range(20)))
        self.assertFalse(learning_quota.try_consume())
        learning_quota.set_limit(-1)
        self.assertTrue(learning_quota.try_consume())
        self.assertEqual(learning_quota.status()["used"], 21)

    def test_a_new_day_starts_from_zero(self):  # C13-08
        learning_quota.set_limit(20)
        for _ in range(20):
            learning_quota.try_consume()
        self.day[0] = "2026-10-26"
        self.assertEqual(learning_quota.status()["used"], 0)
        self.assertTrue(learning_quota.try_consume())

    def test_the_limit_can_be_changed_and_zero_turns_learning_off(self):  # C13-08
        learning_quota.set_limit(2)
        self.assertEqual([learning_quota.try_consume() for _ in range(3)], [True, True, False])
        learning_quota.set_limit(0)
        self.assertFalse(learning_quota.try_consume())
        for bad in (-2, 10001, True, "5"):
            with self.assertRaises(ValueError):
                learning_quota.set_limit(bad)


class RetentionTests(unittest.TestCase):
    def test_old_model_usage_rows_are_pruned_with_provider_usage(self):  # C13-08
        db.reset(":memory:")
        self.addCleanup(db.close)
        db.execute("INSERT INTO model_usage (day, provider_id, model_id, requests) VALUES ('2000-01-01', 'gemini', 'm', 1)")
        db.execute("INSERT INTO model_usage (day, provider_id, model_id, requests) VALUES (?, 'gemini', 'm', 1)", (provider_router.today(),))
        retention.run_all()
        self.assertEqual(db.row("SELECT COUNT(*) AS n FROM model_usage")["n"], 1)


if __name__ == "__main__":
    unittest.main()
