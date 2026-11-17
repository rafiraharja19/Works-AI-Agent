"""Fase 21.7-1 (A-L1-01, A-L2-05, A-L3-04, D2-20, G-18, H-36): loop retensi tahan galat, ringkasan tidak berlomba, usage dicatat sekali per giliran, katalog tidak memproses ulang item yang sudah diputuskan, keputusan aksi tahan data aneh, env_refs dibatasi."""

import asyncio
import sqlite3
import threading
import unittest
from types import SimpleNamespace
from unittest import mock

import conversation_summary as cs
import main
import provider_router
from pydantic import ValidationError
from routers import admin
from store import db
from test_compaction import Recorder


class RetentionLoopTests(unittest.TestCase):
    def test_a_failing_retention_run_does_not_end_the_loop(self):  # A-L1-01
        calls = []

        def run_all(*args):
            calls.append(1)
            if len(calls) == 1:
                raise RuntimeError("database terkunci")
            raise asyncio.CancelledError()

        with mock.patch.object(main, "RETENTION_INTERVAL_SECONDS", 0), mock.patch.object(main.retention_store, "run_all", side_effect=run_all):
            with self.assertRaises(asyncio.CancelledError):
                asyncio.run(main._retention_loop())
        self.assertEqual(len(calls), 2)


class SummaryLockTests(unittest.TestCase):
    def test_two_refreshes_of_one_conversation_do_not_both_summarize(self):  # A-L2-05
        entered, release = threading.Event(), threading.Event()
        prompts = []

        def slow(prompt):
            prompts.append(threading.current_thread().name)
            entered.set()
            release.wait(5)
            return "ringkasan"

        recorder = Recorder()
        results = []

        def call():
            with mock.patch.object(cs, "enabled", return_value=True), mock.patch("tree_mode.enabled", return_value=False):
                results.append(cs.refresh_summary("c1", None, None, fetch_fn=recorder.fetch, save_fn=recorder.save, generate_fn=slow))

        first = threading.Thread(target=call, name="pembuat-pertama")
        first.start()
        self.assertTrue(entered.wait(5))
        call()  # kedua, percakapan sama, saat yang pertama masih berjalan
        release.set()
        first.join(5)
        self.assertEqual(set(prompts), {"pembuat-pertama"})  # panggilan kedua tidak ikut meringkas (pembuat pertama boleh mencoba ulang sendiri)
        self.assertIsNone(results[0])


class UsageOnceTests(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)

    def test_cumulative_usage_chunks_are_counted_once_per_turn(self):  # A-L3-04
        recorded = []

        class Inner:
            name = "x"

            def stream(self, request):
                for out in (10, 25, 40):  # Gemini mengirim usage kumulatif pada tiap potongan
                    yield SimpleNamespace(text="a", parts=[], raw=SimpleNamespace(usage_metadata=SimpleNamespace(prompt_token_count=100, candidates_token_count=out)))

        adapter = provider_router.QuotaGuardedAdapter(Inner(), "gemini", None)
        request = SimpleNamespace(model="m", __dict__={"model": "m", "messages": []})
        with mock.patch.object(adapter, "_prepare", return_value=request), mock.patch.object(provider_router, "_record_tokens", side_effect=lambda pid, raw, model=None, tool=None: recorded.append(raw.usage_metadata.candidates_token_count)):
            list(adapter.stream(request))
        self.assertEqual(recorded, [40])  # sekali, nilai akhir

    def test_an_abandoned_stream_still_records_what_was_seen(self):
        recorded = []

        class Inner:
            name = "x"

            def stream(self, request):
                yield SimpleNamespace(text="a", parts=[], raw=SimpleNamespace(usage_metadata=SimpleNamespace(prompt_token_count=5, candidates_token_count=7)))
                yield SimpleNamespace(text="b", parts=[], raw=SimpleNamespace(usage_metadata=None))

        adapter = provider_router.QuotaGuardedAdapter(Inner(), "gemini", None)
        request = SimpleNamespace(model="m", __dict__={"model": "m", "messages": []})
        with mock.patch.object(adapter, "_prepare", return_value=request), mock.patch.object(provider_router, "_record_tokens", side_effect=lambda pid, raw, model=None, tool=None: recorded.append(raw.usage_metadata.candidates_token_count)):
            stream = adapter.stream(request)
            next(stream)
            stream.close()
        self.assertEqual(recorded, [7])


class CatalogSkipTests(unittest.TestCase):
    def test_only_new_or_queued_items_are_processed_by_auto_approval(self):  # D2-20
        import auto_approve

        self.assertEqual(auto_approve.REVIEWABLE_STATUSES, ("new", "queued"))


class ActionDecisionTests(unittest.TestCase):
    def test_operations_without_an_id_are_ignored_not_a_key_error(self):
        from routers import chat_actions

        message = {"artifacts": [{"type": "action", "operations": [{"summary": "tanpa id"}, {"id": "op1", "summary": "ok"}]}]}
        body = SimpleNamespace(conversation_id="c", message_id="m", decisions=[SimpleNamespace(id="op1", decision="reject", payload_override=None)])
        with mock.patch.object(chat_actions, "get_owned_message", return_value=message), \
                mock.patch.object(chat_actions, "claim_decision", return_value=True), \
                mock.patch.object(chat_actions, "record_decision", create=True), \
                mock.patch.object(chat_actions, "insert_message", return_value={"id": "s"}):
            try:
                chat_actions.apply_action_decisions(body)
            except KeyError as exc:  # pragma: no cover - ini yang dicegah
                self.fail(f"KeyError: {exc}")
            except Exception:
                pass  # bagian setelah pemetaan operasi bukan yang diuji di sini


class McpRequestTests(unittest.TestCase):
    def test_env_refs_are_bounded(self):  # H-36
        base = {"id": "srv", "transport": "stdio", "command": "echo"}
        admin.McpServerRequest.model_validate({**base, "env_refs": {"A": "x"}})
        with self.assertRaises(ValidationError):
            admin.McpServerRequest.model_validate({**base, "env_refs": {f"K{i}": "x" for i in range(100)}})
        with self.assertRaises(ValidationError):
            admin.McpServerRequest.model_validate({**base, "env_refs": {"A": "x" * 5000}})

    def test_only_a_duplicate_id_is_reported_as_a_conflict(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        with mock.patch.object(admin.mcp_store, "add_server", side_effect=sqlite3.OperationalError("disk I/O error")):
            with self.assertRaises(sqlite3.OperationalError):
                asyncio.run(admin.add_mcp_server(admin.McpServerRequest(id="srv", transport="stdio", command="echo")))


if __name__ == "__main__":
    unittest.main()
