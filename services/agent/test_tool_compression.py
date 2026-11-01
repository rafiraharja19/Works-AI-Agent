"""15.10-b: mode bayangan kompresi hasil tool: sakelar, pengukuran tanpa mengubah apa pun, pencatatan, dan ringkasan Usage."""

import asyncio
import copy
import unittest
from types import SimpleNamespace
from unittest import mock

from fastapi import HTTPException
from google.genai import types

import gemini_client
import provider_router
import tool_compress
import tool_compression as tcn
from routers import usage as usage_router
from store import audit, db

NOISY = "\n".join(["retrying connection to the database server"] * 120)  # ~5 KB, sangat berulang


def run(coro):
    return asyncio.run(coro)


class Case(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        patcher = mock.patch.object(tcn, "MODE_CACHE_SECONDS", 0.0)  # tes menulis baris pengaturan langsung: tanpa cache (21.7-2, E-22)
        patcher.start()
        self.addCleanup(patcher.stop)

    def rows(self):
        return db.rows("SELECT * FROM tool_compression_stats ORDER BY tool")

    def saved_tokens(self):
        return db.rows("SELECT provider_id, model_id, saved_tokens FROM model_usage WHERE saved_tokens > 0")


class ModeTests(Case):
    def test_the_default_is_off_and_shadow_can_be_chosen(self):
        self.assertEqual(tcn.get_mode(), "off")
        self.assertEqual(tcn.set_mode("shadow"), "shadow")
        self.assertEqual(tcn.get_mode(), "shadow")
        self.assertEqual(tcn.set_mode("off"), "off")

    def test_on_is_refused_until_the_owner_decides_and_unknown_values_too(self):
        for bad in ("on", "yes", "", "ON"):
            with self.subTest(mode=bad), self.assertRaises(ValueError):
                tcn.set_mode(bad)
        self.assertEqual(tcn.get_mode(), "off")

    def test_a_stored_value_that_is_not_a_mode_falls_back_to_off(self):
        db.execute("INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)", (tcn.SETTING_KEY, '"on"', db.now_iso()))
        self.assertEqual(tcn.get_mode(), "on")  # nilai sah tersimpan, tetapi hanya shadow yang mengukur
        tcn.measure("list_dir", {"content": NOISY}, "m")
        self.assertEqual(self.rows(), [])
        db.execute("UPDATE app_settings SET value = '\"nonsense\"' WHERE key = ?", (tcn.SETTING_KEY,))
        self.assertEqual(tcn.get_mode(), "off")


class MeasureTests(Case):
    def test_off_records_nothing(self):
        tcn.measure("list_dir", {"content": NOISY}, "gemini-test")
        self.assertEqual((self.rows(), self.saved_tokens()), ([], []))

    def test_shadow_records_what_would_be_saved_without_touching_the_result(self):
        tcn.set_mode("shadow")
        result = {"content": NOISY, "count": 3}
        snapshot = copy.deepcopy(result)
        tcn.measure("list_dir", result, "gemini-test")
        self.assertEqual(result, snapshot)
        row = self.rows()[0]
        _, stats = tool_compress.compress_result("list_dir", result)
        self.assertEqual((row["tool"], row["calls"], row["saved_chars"]), ("list_dir", 1, stats["saved_chars"]))
        self.assertGreater(row["observed_chars"], row["saved_chars"] > 0 and row["saved_chars"])
        self.assertEqual(self.saved_tokens(), [{"provider_id": "gemini", "model_id": "gemini-test", "saved_tokens": stats["saved_chars"] // 4}])

    def test_the_provider_of_a_registered_model_is_used_and_totals_accumulate(self):
        tcn.set_mode("shadow")
        provider_router.upsert_provider("groq", "openai_compat", "Groq", base_url="https://g.test/v1", api_key_ref="env:G")
        provider_router.upsert_model("llama", "groq")
        for _ in range(3):
            tcn.measure("search_files", {"content": NOISY}, "llama")
        self.assertEqual(self.rows()[0]["calls"], 3)
        self.assertEqual([(r["provider_id"], r["model_id"]) for r in self.saved_tokens()], [("groq", "llama")])

    def test_tools_that_are_never_compressed_still_count_as_observed_but_save_nothing(self):
        tcn.set_mode("shadow")
        for tool in ("read_file", "run_shell", "web_search"):
            tcn.measure(tool, {"content": NOISY}, "m")
        self.assertEqual([(r["tool"], r["saved_chars"]) for r in self.rows()], [("read_file", 0), ("run_shell", 0), ("web_search", 0)])
        self.assertTrue(all(r["observed_chars"] > 0 for r in self.rows()))
        self.assertEqual(self.saved_tokens(), [])

    def test_mcp_tools_are_grouped_per_server(self):
        tcn.set_mode("shadow")
        tcn.measure("docs__fetch_page", {"content": NOISY}, "m")
        tcn.measure("docs__list_pages", {"content": NOISY}, "m")
        self.assertEqual([(r["tool"], r["calls"]) for r in self.rows()], [("docs__*", 2)])

    def test_a_failure_while_measuring_is_swallowed(self):
        tcn.set_mode("shadow")
        with mock.patch.object(tool_compress, "compress_result", side_effect=RuntimeError("boom")):
            tcn.measure("list_dir", {"content": NOISY}, "m")
        with mock.patch.object(db, "execute", side_effect=RuntimeError("db down")):
            tcn.measure("list_dir", {"content": NOISY}, "m")


class SnapshotTests(Case):
    def put(self, tool, observed, saved, day=None):
        db.execute("INSERT INTO tool_compression_stats (day, tool, calls, observed_chars, saved_chars) VALUES (?, ?, 1, ?, ?)", (day or provider_router.today(), tool, observed, saved))

    def usage(self, input_tokens):
        db.execute("INSERT INTO model_usage (day, provider_id, model_id, input_tokens) VALUES (?, 'gemini', 'm', ?)", (provider_router.today(), input_tokens))

    def snap(self):
        today = provider_router.today()
        return tcn.snapshot(today, today)

    def test_no_data_cannot_be_judged(self):
        self.assertEqual(self.snap()["verdict"], "not_enough_data")
        self.put("list_dir", 40_000, 20_000)
        self.assertEqual(self.snap()["verdict"], "not_enough_data")  # ada hasil tool tetapi belum ada token masukan tercatat

    def test_small_savings_are_flagged_by_either_measure(self):
        self.put("list_dir", 400_000, 20_000)  # 5% dari hasil tool
        self.usage(1_000_000)
        snap = self.snap()
        self.assertEqual((snap["totals"]["saved_pct_of_tool_results"], snap["verdict"]), (5.0, "small"))
        self.assertEqual(snap["totals"]["saved_tokens"], 5000)

    def test_a_large_share_of_input_that_is_also_a_large_share_of_results_is_worth_reviewing(self):
        self.put("list_dir", 100_000, 60_000)  # 60% dari hasil tool
        self.put("docs__*", 100_000, 40_000)
        self.usage(100_000)  # 25.000 token hemat = 25% masukan
        snap = self.snap()
        self.assertEqual(snap["verdict"], "worth_reviewing")
        self.assertEqual([t["tool"] for t in snap["tools"]], ["list_dir", "docs__*"])  # terurut menurut hemat
        self.assertEqual(snap["tools"][0], {"tool": "list_dir", "calls": 1, "observed_tokens": 25_000, "saved_tokens": 15_000, "capped_tokens": 0, "saved_pct": 60.0})

    def test_big_savings_in_results_but_tiny_in_total_input_are_still_small(self):
        self.put("list_dir", 10_000, 8_000)  # 80% dari hasil tool
        self.usage(10_000_000)  # tetapi hanya 0,02% masukan
        self.assertEqual(self.snap()["verdict"], "small")

    def test_savings_from_cutting_lists_are_shown_apart_from_the_lossless_part(self):
        db.execute("INSERT INTO tool_compression_stats (day, tool, calls, observed_chars, saved_chars, capped_chars) VALUES (?, 'list_dir', 1, 100000, 60000, 48000)", (provider_router.today(),))
        self.usage(1000)
        totals = self.snap()["totals"]
        self.assertEqual((totals["saved_tokens"], totals["capped_tokens"], totals["lossless_saved_tokens"]), (15_000, 12_000, 3_000))
        tools = self.snap()["tools"]
        self.assertEqual((tools[0]["saved_tokens"], tools[0]["capped_tokens"]), (15_000, 12_000))

    def test_measure_records_the_capped_part(self):
        tcn.set_mode("shadow")
        tcn.measure("list_dir", {"content": "\n".join(f"packages/pkg-{n:04d}/src/index.ts" for n in range(1000))}, "m")
        tcn.measure("search_files", {"content": NOISY}, "m")
        by_tool = {r["tool"]: r for r in self.rows()}
        self.assertEqual(by_tool["list_dir"]["capped_chars"], by_tool["list_dir"]["saved_chars"])
        self.assertEqual(by_tool["search_files"]["capped_chars"], 0)

    def test_days_outside_the_window_are_ignored(self):
        self.put("list_dir", 1000, 500, day="2000-01-01")
        self.assertEqual(self.snap()["tools"], [])


class RouteTests(Case):
    def test_on_is_a_400_and_the_mode_is_reported(self):
        with self.assertRaises(HTTPException) as caught:
            run(usage_router.put_compression(usage_router.CompressionMode(mode="on")))
        self.assertEqual(caught.exception.status_code, 400)
        self.assertEqual(run(usage_router.put_compression(usage_router.CompressionMode(mode="shadow"))), {"mode": "shadow"})
        entry = audit.recent(1, "tool_compression")[0]  # perubahan pengaturan tercatat
        self.assertEqual((entry["decision"], entry["actor"]), ("approved", "user"))
        self.assertEqual(run(usage_router.get_compression(days=7))["mode"], "shadow")

    def test_the_usage_snapshot_carries_the_compression_numbers_and_per_model_saved_tokens(self):
        tcn.set_mode("shadow")
        db.execute("INSERT INTO model_usage (day, provider_id, model_id, requests, input_tokens) VALUES (?, 'gemini', 'm', 1, 5000)", (provider_router.today(),))
        tcn.measure("list_dir", {"content": NOISY}, "m")
        snapshot = usage_router.snapshot(7)
        self.assertEqual(snapshot["compression"]["mode"], "shadow")
        self.assertGreater(snapshot["rows"][0]["saved_tokens"], 0)
        self.assertEqual(snapshot["totals"]["saved_tokens"], snapshot["rows"][0]["saved_tokens"])


# --- bukti utama: masukan ke model identik dengan atau tanpa mode bayangan ----------------------------------------------


def _chunk(*parts, finish=False):
    content = types.Content(role="model", parts=list(parts))
    return SimpleNamespace(text="".join(p.text for p in parts if getattr(p, "text", None)) or None, candidates=[SimpleNamespace(content=content, finish_reason="STOP" if finish else None)])


class ModelInputIsByteIdentical(Case):
    def conversation(self, mode):
        db.execute("DELETE FROM app_settings WHERE key = ?", (tcn.SETTING_KEY,))
        if mode != "off":
            tcn.set_mode(mode)
        call = types.Part(function_call=types.FunctionCall(name="list_dir", args={"path": "x"}), thought_signature=b"sig")
        streams = [[_chunk(call), _chunk(types.Part(text=""), finish=True)], [_chunk(types.Part(text="done"), finish=True)]]
        seen = []

        class Models:
            def generate_content_stream(self, *, model, contents, config):
                seen.append(copy.deepcopy(list(contents)))
                return iter(streams.pop(0))

        gemini_client.client = SimpleNamespace(models=Models())
        tool = types.Tool(function_declarations=[types.FunctionDeclaration(name="list_dir", description="ls")])
        result = {"entries": NOISY, "count": 120}
        items = list(
            gemini_client._run_agentic_loop(
                messages=[{"role": "user", "parts": [{"type": "text", "text": "list it"}]}],
                model="gemini-test",
                tools=[tool],
                tool_dispatcher=lambda name, args: (copy.deepcopy(result), None),
                system_instruction=None,
                temperature=0.7,
                staged_operations=[],
            )
        )
        return seen, [i for i in items if isinstance(i, tuple) and i[0] == "__tool_result__"], result

    def test_shadow_sends_exactly_what_off_sends_and_still_measures(self):
        off_seen, off_results, original = self.conversation("off")
        self.assertEqual(self.rows(), [])
        shadow_seen, shadow_results, _ = self.conversation("shadow")
        self.assertEqual(off_seen, shadow_seen)  # permintaan kedua (yang memuat hasil tool) identik
        self.assertEqual([r[2] for r in off_results], [r[2] for r in shadow_results])
        received = shadow_seen[1][-1].parts[0].function_response
        self.assertEqual((received.name, received.response["entries"], received.response["count"]), ("list_dir", NOISY, 120))  # teks asli utuh, bukan versi terkompresi
        self.assertEqual(self.rows()[0]["tool"], "list_dir")
        self.assertGreater(self.rows()[0]["saved_chars"], 0)
        self.assertGreater(original["count"], 0)


if __name__ == "__main__":
    unittest.main()
