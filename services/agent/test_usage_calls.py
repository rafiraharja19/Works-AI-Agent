"""14c-3 (AS-43): biaya per panggilan provider (`usage_calls`) dan paritas dengan agregat harian `model_usage`."""

import unittest

from fastapi.testclient import TestClient

import main
import provider_router
import request_context
from providers.base import Delta, GenerateResult, ProviderAdapter
from providers.common import telemetry_chunk
from store import db, migrate, retention, usage_calls
from test_usage import FakeInner, UsageCase, request


class ToolInner(FakeInner):
    def generate(self, request):
        return GenerateResult(text="", tool_calls=[{"type": "tool_call", "name": "web_search"}, {"type": "tool_call", "name": "read_file"}], raw=self.raw)

    def stream(self, request):
        yield Delta(parts=[{"type": "tool_call", "name": "web_search"}], raw=telemetry_chunk("m"))
        yield Delta(text="", raw=self.raw)


class UsageCallsTests(UsageCase):
    def rows(self):
        return db.rows("SELECT * FROM usage_calls ORDER BY id")

    def test_migration_creates_table_and_indexes(self):
        names = {r["name"] for r in db.rows("SELECT name FROM sqlite_master WHERE tbl_name = 'usage_calls'")}
        self.assertTrue({"usage_calls", "usage_calls_day_idx", "usage_calls_conversation_idx", "usage_calls_run_idx"} <= names)
        self.assertGreaterEqual(migrate.latest_version(), 76)

    def test_one_row_per_call_with_defaults(self):
        self.adapter().generate(request("priced"))
        self.adapter().generate(request("priced"))
        rows = self.rows()
        self.assertEqual(len(rows), 2)
        self.assertEqual((rows[0]["engine"], rows[0]["turns"], rows[0]["tool"]), ("works", 1, None))
        self.assertAlmostEqual(rows[0]["cost_usd"], 1000 * 3.0 / 1e6 + 200 * 15.0 / 1e6)

    def test_unpriced_model_has_null_cost(self):
        self.adapter().generate(request("free"))
        self.assertIsNone(self.rows()[0]["cost_usd"])

    def test_requested_tools_are_stored_for_generate_and_stream(self):
        provider_router.QuotaGuardedAdapter(ToolInner(self.raw), "p", None).generate(request("priced"))
        list(provider_router.QuotaGuardedAdapter(ToolInner(self.raw), "p", None).stream(request("priced")))
        self.assertEqual([r["tool"] for r in self.rows()], ["web_search,read_file", "web_search"])

    def test_context_gives_origin_and_increasing_call_no(self):
        request_context.begin_usage_context("chat", None, "run-1")
        self.adapter().generate(request("priced"))
        self.adapter().generate(request("priced"))
        rows = self.rows()
        self.assertEqual([(r["origin"], r["run_id"], r["call_no"]) for r in rows], [("chat", "run-1", 1), ("chat", "run-1", 2)])

    def test_parity_with_model_usage(self):  # keputusan pemilik: agregat harian tetap ditulis berdampingan
        for model in ("priced", "free", "priced"):
            self.adapter().generate(request(model))
        list(self.adapter().stream(request("priced")))
        for model in ("priced", "free"):
            agg = self.row(model)
            det = db.row("SELECT COUNT(*) AS n, SUM(input_tokens) AS i, SUM(output_tokens) AS o, SUM(cached_tokens) AS c, COALESCE(SUM(cost_usd), 0) AS cost "
                         "FROM usage_calls WHERE model_id = ?", (model,))
            self.assertEqual((agg["requests"], agg["input_tokens"], agg["output_tokens"], agg["cached_tokens"]), (det["n"], det["i"], det["o"], det["c"]))
            self.assertAlmostEqual(agg["cost_usd"], det["cost"])

    def test_cli_engine_rows_have_empty_cost_and_do_not_count_toward_month_cost(self):
        usage_calls.record(day=provider_router.today(), provider_id=None, model_id=None, input_tokens=None, output_tokens=None, cached=0, written=0,
                           cost_usd=None, engine="claude_code", turns=3)
        self.adapter().generate(request("priced"))
        row = db.row("SELECT turns, cost_usd FROM usage_calls WHERE engine = 'claude_code'")
        self.assertEqual((row["turns"], row["cost_usd"]), (3, None))
        self.assertAlmostEqual(usage_calls.month_cost("2000-01-01"), 1000 * 3.0 / 1e6 + 200 * 15.0 / 1e6)

    def test_by_tool_and_endpoints(self):
        provider_router.QuotaGuardedAdapter(ToolInner(self.raw), "p", None).generate(request("priced"))
        self.adapter().generate(request("free"))
        today = provider_router.today()
        rows = {r["tool"]: r for r in usage_calls.by_tool(today, today)}
        self.assertEqual(rows["web_search,read_file"]["calls"], 1)
        self.assertEqual(rows[None]["unpriced"], 1)
        client = TestClient(main.app)
        self.assertEqual(client.get("/api/usage/tools?days=7").status_code, 200)
        self.assertEqual(client.get("/api/usage/calls?conversation_id=c&turn_no=1").json(), {"calls": []})

    def test_retention_prunes_old_rows_and_min_is_31(self):
        db.execute("INSERT INTO usage_calls (created_at, day) VALUES ('x', '2000-01-01')")
        self.adapter().generate(request("priced"))
        removed = retention.prune_tables(retention.get_settings())
        self.assertEqual(removed["usage_calls"], 1)
        self.assertEqual(db.row("SELECT COUNT(*) AS n FROM usage_calls")["n"], 1)
        with self.assertRaises(Exception):
            retention.update_settings({"log_days": 30})
        self.assertEqual(retention.update_settings({"log_days": 31})["log_days"], 31)


if __name__ == "__main__":
    unittest.main()
