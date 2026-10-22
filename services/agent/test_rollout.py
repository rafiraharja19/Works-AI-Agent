"""Tes rollout/canary + rollback drill + jalur HTTP `/api/chat/stream` (Phase 12). Model/DB dipalsukan.

Catatan: uji HTTP di sini memakai model dan database PALSU; ia membuktikan negosiasi header, kohort, dan kompatibilitas alur,
BUKAN pengganti verifikasi live (auth/DB/tool nyata) yang wajib untuk gate rollout.
Jalankan: python -m unittest test_rollout (dari Backend/ai)
"""

import contextvars
import json
import os
import unittest
from test_support_patching import patch_main
from unittest import mock

import account_memory
import context_manager
import conversation_summary
import file_extraction
import model_registry
import quality_gate
import rollout
from account_memory import AccountMemory, preferences_block_for
from response_segments import build_segments, negotiate_protocol, segments_for_row, validate_persistable
from test_account_memory import FakeStore


def in_context(fn):
    """Jalankan fn di salinan konteks agar ContextVar kohort tidak bocor antar tes."""

    return contextvars.copy_context().run(fn)


class CohortTests(unittest.TestCase):
    def test_default_mode_is_all(self):
        with mock.patch.dict(os.environ, {}, clear=False):
            os.environ.pop("AI_CANARY_MODE", None)
            self.assertEqual(rollout.mode(), "all")
            self.assertEqual(rollout.cohort_for(), "canary")
        with mock.patch.dict(os.environ, {"AI_CANARY_MODE": "  "}):
            self.assertEqual(rollout.mode(), "all")

    def test_invalid_mode_falls_back_to_off(self):
        with mock.patch.dict(os.environ, {"AI_CANARY_MODE": "yolo"}):
            self.assertEqual(rollout.mode(), "off")

    def test_removed_per_user_modes_fall_back_to_off(self):
        for value in ("allowlist", "percent"):
            with mock.patch.dict(os.environ, {"AI_CANARY_MODE": value}):
                self.assertEqual(rollout.mode(), "off")
                self.assertEqual(rollout.cohort_for(), "legacy")

    def test_all_mode(self):
        with mock.patch.dict(os.environ, {"AI_CANARY_MODE": "all"}):
            self.assertEqual(rollout.cohort_for(), "canary")

    def test_snapshot_exposes_mode_without_user_data(self):
        with mock.patch.dict(os.environ, {"AI_CANARY_MODE": "all"}):
            snapshot = rollout.snapshot()
            self.assertEqual(snapshot["canary_mode"], "all")
            self.assertNotIn("canary_allowlist_size", snapshot)


class LegacyCohortBehaviourTests(unittest.TestCase):
    """Kohort legacy memakai perilaku lama di setiap helper flag, apa pun nilai flag per-fitur."""

    def test_every_new_behaviour_is_off_for_legacy_requests(self):
        def check():
            with mock.patch.dict(os.environ, {"AI_CANARY_MODE": "off"}):
                rollout.begin_request()
                self.assertTrue(rollout.is_legacy_request())
                self.assertEqual(model_registry.routing_mode(), "legacy")
                self.assertFalse(quality_gate.gate_enabled("calculation"))
                self.assertFalse(file_extraction.enabled())
                self.assertFalse(account_memory.enabled())
                self.assertFalse(conversation_summary.enabled())
                self.assertFalse(context_manager.adaptive_enabled())
                self.assertEqual(negotiate_protocol("2"), 1)

        in_context(check)

    def test_every_new_behaviour_is_on_for_canary_requests(self):
        def check():
            with mock.patch.dict(os.environ, {"AI_CANARY_MODE": "all"}):
                self.assertEqual(rollout.begin_request(), "canary")
                self.assertFalse(rollout.is_legacy_request())
                self.assertEqual(model_registry.routing_mode(), "registry")
                self.assertTrue(quality_gate.gate_enabled("calculation"))
                self.assertTrue(file_extraction.enabled())
                self.assertTrue(account_memory.enabled())
                self.assertTrue(conversation_summary.enabled())
                self.assertTrue(context_manager.adaptive_enabled())
                self.assertEqual(negotiate_protocol("2"), 2)

        in_context(check)

    def test_context_does_not_leak_between_requests(self):
        def check():
            with mock.patch.dict(os.environ, {"AI_CANARY_MODE": "off"}):
                rollout.begin_request()
                self.assertTrue(rollout.is_legacy_request())
            with mock.patch.dict(os.environ, {"AI_CANARY_MODE": "all"}):
                rollout.begin_request()
                self.assertFalse(rollout.is_legacy_request())

        in_context(check)
        self.assertFalse(rollout.is_legacy_request())  # di luar permintaan (tes unit) tidak pernah legacy

    def test_per_feature_flags_still_apply_on_top_of_the_cohort(self):
        def check():
            with mock.patch.dict(os.environ, {"AI_CANARY_MODE": "all", "AI_QUALITY_GATE": "off", "AI_ACCOUNT_MEMORY": "off"}):
                rollout.begin_request()
                self.assertFalse(quality_gate.gate_enabled("calculation"))
                self.assertFalse(account_memory.enabled())
                self.assertTrue(file_extraction.enabled())

        in_context(check)

    def test_protocol_kill_switch(self):
        with mock.patch.dict(os.environ, {"AI_CANARY_MODE": "all", "AI_RESPONSE_PROTOCOL_MAX": "1"}):
            self.assertEqual(negotiate_protocol("2"), 1)
        with mock.patch.dict(os.environ, {"AI_CANARY_MODE": "all", "AI_RESPONSE_PROTOCOL_MAX": "2"}):
            self.assertEqual(negotiate_protocol("2"), 2)


class RollbackDrillTests(unittest.TestCase):
    """Rollback drill: mematikan perilaku baru tidak menghilangkan data dan pesan v2 tetap terbaca."""

    RAW = 'Awal.\n\n<artifact type="table">{"title":"H","columns":["a","b","c"],"rows":[["1","2","3"],["4","5","6"],["7","8","9"]]}</artifact>\n\nAkhir.'

    def test_v2_rows_stay_readable_after_protocol_rollback(self):
        result = build_segments(self.RAW)
        row = {
            "content": result.content, "artifacts": result.artifact_dicts(),
            "segments": validate_persistable(result.segments), "response_protocol_version": 2,
        }
        with mock.patch.dict(os.environ, {"AI_CANARY_MODE": "off", "AI_RESPONSE_PROTOCOL_MAX": "1"}):
            self.assertEqual(negotiate_protocol("2"), 1)  # klien baru sekalipun turun ke v1
            self.assertEqual(segments_for_row(row), result.segments)  # data v2 utuh dan terbaca
            legacy_view = segments_for_row({**row, "segments": None, "response_protocol_version": 1})
            self.assertEqual([s["type"] for s in legacy_view], ["markdown", "table"])  # adapter legacy tetap mampu membuka

    def test_memory_rollback_keeps_data_but_stops_reads_and_writes(self):
        store = FakeStore()
        memory = AccountMemory(store)
        memory.set("tone", "formal")
        with mock.patch.dict(os.environ, {"AI_ACCOUNT_MEMORY": "off"}):
            self.assertEqual(preferences_block_for(memory), "")  # tidak dibaca ke prompt
            self.assertEqual(memory.auto_save("Mulai sekarang jawab singkat"), [])  # tidak menulis
            self.assertEqual(store.rows["tone"]["preference_value"], "formal")  # data dipertahankan
            self.assertEqual(memory.list()[0]["value"], "formal")  # pengguna tetap dapat melihat/menghapus
            self.assertTrue(memory.delete("tone"))
        with mock.patch.dict(os.environ, {"AI_ACCOUNT_MEMORY": "on"}):
            self.assertEqual(memory.active_values(), {})

    def test_router_rollback_restores_legacy_model_choice(self):
        with mock.patch.dict(os.environ, {"AI_ROUTING_MODE": "legacy", "AI_CANARY_MODE": "all"}):
            self.assertEqual(model_registry.routing_mode(), "legacy")

    def test_rollback_order_flags_are_independent(self):
        """Urutan rollback: hentikan rollout -> router/profil -> protokol -> memory; masing-masing berdiri sendiri."""

        def check():
            env = {"AI_CANARY_MODE": "all", "AI_ROUTING_MODE": "legacy"}
            with mock.patch.dict(os.environ, env):
                rollout.begin_request()
                self.assertEqual(model_registry.routing_mode(), "legacy")
                self.assertEqual(negotiate_protocol("2"), 2)  # protokol belum dimatikan
                self.assertTrue(account_memory.enabled())  # memory belum dimatikan
            with mock.patch.dict(os.environ, {**env, "AI_RESPONSE_PROTOCOL_MAX": "1"}):
                self.assertEqual(negotiate_protocol("2"), 1)
                self.assertTrue(account_memory.enabled())
            with mock.patch.dict(os.environ, {**env, "AI_RESPONSE_PROTOCOL_MAX": "1", "AI_ACCOUNT_MEMORY": "off"}):
                self.assertFalse(account_memory.enabled())

        in_context(check)


class HttpEndpointTests(unittest.TestCase):
    """`/api/chat/stream` lewat HTTP nyata (TestClient) dengan auth/model/DB palsu: kohort + negosiasi header end-to-end."""

    RAW = "Berikut ringkasannya.\n\nSelesai."

    def request(self, canary_env, header_protocol):
        import main
        from fastapi.testclient import TestClient

        saved = {}

        def fake_stream(**kwargs):
            yield self.RAW

        def fake_insert(**kwargs):
            saved.update(kwargs)
            return {"id": "m-1"}

        patches = [
            patch_main("generate_agentic_stream", fake_stream),
            patch_main("get_recent_messages", lambda **kw: []),
            patch_main("get_or_create_conversation", lambda **kw: {"id": "c1", "running_summary": None}),
            patch_main("list_conversation_files", lambda *a, **k: []),
            patch_main("touch_conversation", lambda *a, **k: None),
            patch_main("schedule_summary_refresh", lambda *a, **k: None),
            patch_main("preferences_block_for", lambda *a, **k: ""),
            patch_main("insert_message", fake_insert),
            patch_main("_maybe_generate_title", lambda **k: None),
            patch_main("AccountMemory", lambda: mock.Mock(auto_save=lambda *a, **k: [])),
            mock.patch.dict(os.environ, canary_env),
        ]
        for p in patches:
            p.start()
        try:
            headers = {"X-Response-Protocol": header_protocol} if header_protocol else {}
            response = TestClient(main.app).post("/api/chat/stream", data={"message": "ringkas ini"}, headers=headers)
        finally:
            for p in reversed(patches):
                p.stop()
        frames = [json.loads(line[5:]) for line in response.text.splitlines() if line.startswith("data:")]
        return response.status_code, frames, saved

    def test_canary_mode_with_v2_header_gets_segments(self):
        status, frames, saved = self.request({"AI_CANARY_MODE": "all"}, "2")
        self.assertEqual(status, 200)
        self.assertEqual(frames[-1]["type"], "response_done")
        self.assertEqual(saved["response_protocol_version"], 2)

    def test_off_mode_gets_legacy_even_with_v2_header(self):
        status, frames, saved = self.request({"AI_CANARY_MODE": "off"}, "2")
        self.assertEqual(status, 200)
        self.assertEqual(frames[-1]["type"], "done")
        self.assertNotIn("segment_start", [f["type"] for f in frames])
        self.assertIsNone(saved.get("segments"))

    def test_default_deploy_uses_new_behaviour_for_everyone(self):
        env = {k: v for k, v in os.environ.items() if k != "AI_CANARY_MODE"}
        with mock.patch.dict(os.environ, env, clear=True):
            status, frames, saved = self.request({}, "2")
        self.assertEqual(frames[-1]["type"], "response_done")

    def test_protocol_kill_switch_forces_v1_for_canary_users(self):
        status, frames, saved = self.request({"AI_CANARY_MODE": "all", "AI_RESPONSE_PROTOCOL_MAX": "1"}, "2")
        self.assertEqual(frames[-1]["type"], "done")

    def test_old_client_without_header_stays_on_v1_in_canary(self):
        status, frames, saved = self.request({"AI_CANARY_MODE": "all"}, None)
        self.assertEqual(frames[-1]["type"], "done")

    def test_health_reports_build_without_secrets(self):
        import main
        from fastapi.testclient import TestClient

        with mock.patch.dict(os.environ, {"GIT_COMMIT": "abc123", "AI_CANARY_MODE": "all"}):
            body = TestClient(main.app).get("/health").json()
        self.assertEqual(body["status"], "healthy")
        self.assertEqual(body["build"]["commit"], "abc123")
        self.assertNotIn("rollout", body)  # tidak ada lagi jejak rollout hosting di /health


if __name__ == "__main__":
    unittest.main()


class WaitBrieflyTests(unittest.IsolatedAsyncioTestCase):
    async def test_slow_job_does_not_hold_the_caller_but_still_finishes(self):
        import asyncio
        import time

        from chat_pipeline.helpers import wait_briefly

        finished = []

        def slow():
            time.sleep(0.6)
            finished.append(True)

        job = asyncio.ensure_future(asyncio.to_thread(slow))
        started = time.monotonic()
        self.assertFalse(await wait_briefly(job, 0.1))
        self.assertLess(time.monotonic() - started, 0.4)
        await job  # tidak dibatalkan: judul tetap selesai sendiri
        self.assertEqual(finished, [True])

    async def test_fast_job_reports_done(self):
        import asyncio

        from chat_pipeline.helpers import wait_briefly

        self.assertTrue(await wait_briefly(asyncio.ensure_future(asyncio.sleep(0)), 1.0))
