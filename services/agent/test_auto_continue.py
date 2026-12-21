"""Uji komprehensif Fase 31b.6: auto-continue setelah kuota pulih <= 24 jam (ADR §5 & K31b-1 Opsi A)."""

from __future__ import annotations

import asyncio
import json
import os
import sqlite3
import tempfile
import threading
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any
from unittest import mock

_OFFLINE_ENV = {
    "GEMINI_API_KEY": "offline-dummy-key",
    "TAVILY_API_KEY": "",
    "WORKS_DISABLE_LOCAL_ACCESS": "1",
    "PYTHONDONTWRITEBYTECODE": "1",
    "AI_RESPONSE_TELEMETRY_ENABLED": "false",
}
_fake_gemini = mock.Mock(name="gemini_offline")

with (
    mock.patch.dict(os.environ, _OFFLINE_ENV),
    mock.patch("dotenv.load_dotenv", return_value=False),
    mock.patch("google.genai.Client", return_value=_fake_gemini),
):
    from fastapi.testclient import TestClient

    import budget_guard
    import conversations
    import gemini_client
    import main
    import model_health
    import model_registry
    import remote_access
    import resume_guard
    import run_context
    import scheduler as sched_mod
    import work_mode
    from chat_pipeline.resume_response import _stream_auto_continue_loop
    from chat_pipeline.stream_response import _maybe_schedule_auto_continue, _stream_chat_response
    from providers.base import Delta
    from providers.errors import ProviderError
    from providers.messages import message, text_part, tool_call_part, tool_result_part
    from run_manager import Run
    from store import app_settings, audit, auto_continue as ac_store, chat_data, db, rate_limits


TEST_MODEL = next(iter(model_registry.MODELS))
SECOND_MODEL = next((m for m in model_registry.MODELS if m != TEST_MODEL), TEST_MODEL)


def _parse_sse(chunks: list[str]) -> list[dict[str, Any]]:
    frames: list[dict[str, Any]] = []
    for chunk in chunks:
        for line in chunk.splitlines():
            if line.startswith("data: "):
                try:
                    frames.append(json.loads(line[6:]))
                except ValueError:
                    pass
    return frames


class _QuotaAdapter:
    def __init__(self, exc: BaseException, *, pre_deltas: list[Delta] = ()) -> None:
        self.name = "gemini"
        self._exc = exc
        self._pre_deltas = list(pre_deltas)

    def stream(self, request):
        for delta in self._pre_deltas:
            yield delta
        raise self._exc


class _OkAdapter:
    def __init__(self, text: str) -> None:
        self.name = "gemini"
        self._text = text
        self.requests: list[Any] = []

    def stream(self, request):
        self.requests.append(request)
        yield Delta(text=self._text, parts=[text_part(self._text)])


class _ToolThenQuotaAdapter:
    """Iterasi 0 memanggil tool berefek samping; iterasi 1 melempar ProviderError(429, retry_after)."""

    def __init__(self, tool_name: str, tool_args: dict[str, Any], quota_exc: BaseException, final_text: str = "Done.") -> None:
        self.name = "gemini"
        self.tool_name = tool_name
        self.tool_args = tool_args
        self.quota_exc = quota_exc
        self.final_text = final_text
        self.call_count = 0
        self.seen_messages: list[list[dict[str, Any]]] = []

    def stream(self, request):
        self.call_count += 1
        self.seen_messages.append(list(request.messages))
        if self.call_count == 1:
            yield Delta(text="", parts=[tool_call_part(self.tool_name, self.tool_args)])
            return
        if self.call_count >= 2:
            raise self.quota_exc
        yield Delta(text=self.final_text, parts=[text_part(self.final_text)])


class AutoContinueTests(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self._env = mock.patch.dict(
            os.environ,
            {
                **_OFFLINE_ENV,
                "WORKS_DATA_DIR": self._tmp.name,
                "AI_GEMINI_PATIENT_WINDOW_SECONDS": "0",
            },
        )
        self._env.start()
        db.reset()
        db.connection()
        model_health.reset_memory()
        self.client = TestClient(main.app)

    def tearDown(self) -> None:
        db.reset()
        self._env.stop()
        self._tmp.cleanup()

    def _create_conv(self, *, mode: str = "manual") -> dict[str, Any]:
        conv = chat_data.create_conversation()
        if mode != "manual":
            work_mode.set_mode(conv["id"], mode, channel="desktop", remember=False)
        return chat_data.get_conversation(conv["id"])

    def _insert_user_msg(self, conv_id: str, text: str = "Hello world") -> dict[str, Any]:
        msg = conversations.insert_message(conversation_id=conv_id, role="user", content=text)
        db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (msg["id"], conv_id))
        return msg

    def _run_stream(self, conv: dict[str, Any], text: str, *, adapter, incognito: bool = False, side_chat_mode: bool = False) -> list[dict[str, Any]]:
        async def collect() -> list[str]:
            out: list[str] = []
            async for chunk in _stream_chat_response(
                message=text,
                conversation=conv,
                user_name="Owner",
                file_refs=[],
                file_context=None,
                temporary_file_paths=[],
                incognito=incognito,
                side_chat_mode=side_chat_mode,
                client_history=[] if (incognito or side_chat_mode) else None,
            ):
                out.append(chunk)
            return out

        with mock.patch("gemini_client._adapter", return_value=adapter), \
             mock.patch("gemini_client._model_keys_exhausted_info", return_value=(None, None)):
            chunks = asyncio.run(collect())
        return _parse_sse(chunks)

    # --- 1. Quota <= 24h schedules + SSE + tick() resumes without duplicating user message ---
    def test_quota_under_24h_schedules_sse_and_resumes_without_duplicate_user(self) -> None:
        conv = self._create_conv()
        quota_exc = ProviderError("rate limit", status=429, kind="quota", retry_after=120.0)
        frames = self._run_stream(conv, "Write a short poem", adapter=_QuotaAdapter(quota_exc))

        scheduled_frames = [f for f in frames if f.get("type") == "auto_continue_scheduled"]
        self.assertEqual(len(scheduled_frames), 1)
        frame = scheduled_frames[0]
        self.assertEqual(frame["conversation_id"], conv["id"])
        self.assertEqual(frame["reason"], "quota")
        self.assertEqual(frame["wait_seconds"], 120)
        self.assertTrue(frame["task_id"].startswith("ac_"))

        pending = ac_store.get_pending_for_conversation(conv["id"])
        self.assertIsNotNone(pending)
        self.assertEqual(pending["mode"], "retry_turn")
        self.assertEqual(pending["attempt"], 1)
        self.assertNotIn("resume_state_json", pending)

        # GET endpoint returns the pending task
        resp = self.client.get(f"/api/conversations/{conv['id']}/auto-continue")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.json()["task"]["id"], pending["id"])

        # Advance time to resume_at and execute scheduler.tick() with real default_start_auto_continue
        resume_dt = ac_store.parse_iso(pending["resume_at"]) + timedelta(seconds=1)
        ok_adapter = _OkAdapter("Roses are red.")
        with mock.patch("gemini_client._adapter", return_value=ok_adapter), \
             mock.patch("gemini_client._model_keys_exhausted_info", return_value=(None, None)), \
             mock.patch("budget_guard.block_reason", return_value=None):
            async def run_tick() -> list[str]:
                s = sched_mod.Scheduler()
                started = await s._tick_auto_continue(resume_dt)
                await s.wait_idle()
                return started

            started = asyncio.run(run_tick())

        self.assertEqual(started, [pending["id"]])
        task_after = ac_store.get_task(pending["id"])
        self.assertEqual(task_after["status"], "completed")

        # User message MUST NOT be duplicated
        rows = db.rows("SELECT role, content FROM messages WHERE conversation_id = ? ORDER BY rowid", (conv["id"],))
        user_rows = [r for r in rows if r["role"] == "user"]
        assistant_rows = [r for r in rows if r["role"] == "assistant"]
        self.assertEqual(len(user_rows), 1)
        self.assertEqual(user_rows[0]["content"], "Write a short poem")
        self.assertEqual(len(assistant_rows), 1)
        self.assertIn("Roses are red", assistant_rows[0]["content"])

    # --- 2. Reset > 24h, None, mixed error, delivered=True, or toggle off => NOT scheduled ---
    def test_gt_24h_or_none_or_ineligible_not_scheduled(self) -> None:
        conv = self._create_conv()

        # > 24h
        frames = self._run_stream(conv, "Wait too long", adapter=_QuotaAdapter(ProviderError("daily", status=429, kind="quota", retry_after=86401.0)))
        self.assertEqual([f for f in frames if f.get("type") == "auto_continue_scheduled"], [])
        self.assertIsNone(ac_store.get_pending_for_conversation(conv["id"]))

        # None reset time (and no rate_limits row)
        frames = self._run_stream(conv, "Unknown wait", adapter=_QuotaAdapter(ProviderError("limit", status=429, kind="quota", retry_after=None)))
        self.assertEqual([f for f in frames if f.get("type") == "auto_continue_scheduled"], [])
        self.assertIsNone(ac_store.get_pending_for_conversation(conv["id"]))

        # delivered == True (partial text already emitted)
        partial = Delta(text="Halfway", parts=[text_part("Halfway")])
        frames = self._run_stream(conv, "Mid-stream fail", adapter=_QuotaAdapter(ProviderError("limit", status=429, kind="quota", retry_after=60.0), pre_deltas=[partial]))
        self.assertEqual([f for f in frames if f.get("type") == "auto_continue_scheduled"], [])

        # Toggle auto_continue_on_quota off via UI settings endpoint
        put = self.client.put("/api/ui-settings", json={"auto_continue_on_quota": False})
        self.assertEqual(put.status_code, 200)
        self.assertFalse(put.json()["auto_continue_on_quota"])
        frames = self._run_stream(conv, "Disabled toggle", adapter=_QuotaAdapter(ProviderError("limit", status=429, kind="quota", retry_after=60.0)))
        self.assertEqual([f for f in frames if f.get("type") == "auto_continue_scheduled"], [])
        # Default check in fresh DB is True
        app_settings.update_ui_settings({"auto_continue_on_quota": True})
        self.assertTrue(self.client.get("/api/ui-settings").json()["auto_continue_on_quota"])

        # Mixed error (auth then quota) => all_quota=False => NOT scheduled
        msg = self._insert_user_msg(conv["id"], "Mixed fail")
        sink = {"all_quota": False, "delivered": False, "raw_wait_seconds": 60.0, "provider_id": "gemini", "model_id": TEST_MODEL}
        self.assertIsNone(
            _maybe_schedule_auto_continue(
                conversation=conv,
                incognito=False,
                side_chat_mode=False,
                checkpoint_sink=sink,
                user_message_id=msg["id"],
                expected_leaf_id=msg["id"],
                attempt=0,
            )
        )

    # --- 3. DELETE cancels pending task + writes audit_log + not in remote_access.ALLOWED ---
    def test_delete_cancels_task_records_audit_and_stays_local_only(self) -> None:
        self.assertFalse(remote_access.is_allowed("GET", "/api/conversations/abc/auto-continue"))
        self.assertFalse(remote_access.is_allowed("DELETE", "/api/conversations/abc/auto-continue"))

        conv = self._create_conv()
        msg = self._insert_user_msg(conv["id"], "Need quota")
        now = datetime.now(timezone.utc)
        task = ac_store.schedule_task(
            conversation_id=conv["id"],
            user_message_id=msg["id"],
            expected_leaf_id=msg["id"],
            mode="retry_turn",
            provider_id="gemini",
            model_id=TEST_MODEL,
            resume_at=now + timedelta(seconds=60),
            now=now,
        )
        self.assertIsNotNone(task)

        del_resp = self.client.delete(f"/api/conversations/{conv['id']}/auto-continue")
        self.assertEqual(del_resp.status_code, 200)
        self.assertTrue(del_resp.json()["cancelled"])
        self.assertEqual(del_resp.json()["task"]["status"], "cancelled")

        self.assertIsNone(self.client.get(f"/api/conversations/{conv['id']}/auto-continue").json()["task"])
        audit_rows = db.rows("SELECT tool, decision FROM audit_log ORDER BY rowid DESC LIMIT 10")
        self.assertTrue(any(r["tool"] == "auto_continue" and r["decision"] == "approved" for r in audit_rows))

        # Tick after cancel must NOT start anything
        called: list[str] = []

        async def fake_start(t: dict[str, Any]) -> Run:
            called.append(t["id"])
            raise AssertionError("cancelled task must not run")

        asyncio.run(sched_mod.Scheduler(start_auto_continue=fake_start)._tick_auto_continue(now + timedelta(seconds=120)))
        self.assertEqual(called, [])

    # --- 4. New user message before resume_at => superseded ---
    def test_new_user_message_supersedes_pending_task(self) -> None:
        conv = self._create_conv()
        msg = self._insert_user_msg(conv["id"], "Original")
        now = datetime.now(timezone.utc)
        task = ac_store.schedule_task(
            conversation_id=conv["id"],
            user_message_id=msg["id"],
            expected_leaf_id=msg["id"],
            mode="retry_turn",
            provider_id="gemini",
            model_id=TEST_MODEL,
            resume_at=now + timedelta(seconds=60),
            now=now,
        )
        # POST /api/chat/stream with same conversation_id supersedes the pending task
        with mock.patch("gemini_client._adapter", return_value=_OkAdapter("New reply")), \
             mock.patch("gemini_client._model_keys_exhausted_info", return_value=(None, None)):
            resp = self.client.post(
                "/api/chat/stream",
                data={"message": "Never mind, new question", "conversation_id": conv["id"]},
            )
            self.assertEqual(resp.status_code, 200)
            _ = resp.text

        self.assertEqual(ac_store.get_task(task["id"])["status"], "superseded")

        # Also verify leaf change detected inside _tick_auto_continue
        msg2 = self._insert_user_msg(conv["id"], "Branch A")
        task2 = ac_store.schedule_task(
            conversation_id=conv["id"],
            user_message_id=msg2["id"],
            expected_leaf_id=msg2["id"],
            mode="retry_turn",
            provider_id="gemini",
            model_id=TEST_MODEL,
            resume_at=now + timedelta(seconds=60),
            now=now,
        )
        self._insert_user_msg(conv["id"], "Branch B")  # moves active_leaf_id
        asyncio.run(sched_mod.Scheduler()._tick_auto_continue(now + timedelta(seconds=120)))
        self.assertEqual(ac_store.get_task(task2["id"])["status"], "superseded")

    # --- 5. Iteration > 0 quota failure => resume_loop never re-runs side-effect tool + resume_guard ---
    def test_resume_loop_never_reruns_side_effect_tool_and_guard_validates(self) -> None:
        conv = self._create_conv(mode="manual")
        side_effect_calls: list[dict[str, Any]] = []

        def fake_dispatcher(name: str, args: dict[str, Any]):
            side_effect_calls.append({"name": name, "args": args})
            return {"ok": True, "result": "4"}, None

        adapter = _ToolThenQuotaAdapter(
            tool_name="calculate",
            tool_args={"expression": "2+2"},
            quota_exc=ProviderError("rate limit", status=429, kind="quota", retry_after=90.0),
            final_text="The answer is 4.",
        )

        async def first_turn() -> list[str]:
            out: list[str] = []
            async for chunk in _stream_chat_response(
                message="What is 2+2?",
                conversation=conv,
                user_name="Owner",
                file_refs=[],
                file_context=None,
                temporary_file_paths=[],
            ):
                out.append(chunk)
            return out

        with mock.patch("gemini_client._adapter", return_value=adapter), \
             mock.patch("gemini_client._model_keys_exhausted_info", return_value=(None, None)), \
             mock.patch("chat_pipeline.stream_response._make_agentic_dispatcher", return_value=fake_dispatcher):
            frames = _parse_sse(asyncio.run(first_turn()))

        self.assertEqual(len(side_effect_calls), 1)
        scheduled_frames = [f for f in frames if f.get("type") == "auto_continue_scheduled"]
        self.assertEqual(len(scheduled_frames), 1)
        task = ac_store.get_task(scheduled_frames[0]["task_id"])
        self.assertEqual(task["mode"], "resume_loop")
        saved_state = json.loads(task["resume_state_json"])
        self.assertEqual(saved_state["tool_name"], "auto_continue")
        self.assertEqual(saved_state["work_mode"], "manual")
        self.assertNotIn("approval", saved_state)

        # resume_guard isolation: validate_resumable_state MUST reject auto_continue state
        with self.assertRaises(ValueError):
            resume_guard.validate_resumable_state(saved_state)
        # validate_auto_continue_state accepts valid state and rejects approval / invalid work_mode / bad model
        self.assertEqual(resume_guard.validate_auto_continue_state(saved_state)["tool_name"], "auto_continue")
        for bad in (
            {**saved_state, "approval": {"tool": "run_shell", "args": {}, "results": [None], "slot": 0}},
            {**saved_state, "work_mode": "superadmin"},
            {**saved_state, "model": "nonexistent-model-xyz"},
        ):
            with self.assertRaises(ValueError):
                resume_guard.validate_auto_continue_state(bad)

        # Downgrading conversation work_mode must be respected (never elevated)
        work_mode.set_mode(conv["id"], "plan", channel="desktop", remember=False)
        observed_modes: list[str] = []

        def resume_dispatcher(name: str, args: dict[str, Any]):
            side_effect_calls.append({"name": name, "args": args})
            return {"ok": True}, None

        async def run_resume() -> list[str]:
            out: list[str] = []
            async for chunk in _stream_auto_continue_loop(task, protocol_version=2):
                observed_modes.append(run_context.current().work_mode or "")
                out.append(chunk)
            return out

        ok_adapter = _OkAdapter("The answer is 4.")
        with mock.patch("gemini_client._adapter", return_value=ok_adapter), \
             mock.patch("gemini_client._model_keys_exhausted_info", return_value=(None, None)), \
             mock.patch("chat_pipeline.resume_response._make_agentic_dispatcher", return_value=resume_dispatcher):
            resumed_frames = _parse_sse(asyncio.run(run_resume()))

        # Side-effect tool MUST NOT have been called again!
        self.assertEqual(len(side_effect_calls), 1)
        self.assertTrue(any(f.get("type") in ("done", "response_done") for f in resumed_frames))
        self.assertTrue(all(m == "plan" for m in observed_modes if m))

    # --- 6. automation_paused & budget_exceeded hold execution; >24h stale expires ---
    def test_paused_and_budget_hold_execution_and_stale_expires(self) -> None:
        conv = self._create_conv()
        msg = self._insert_user_msg(conv["id"], "Paused job")
        now = datetime.now(timezone.utc)
        task = ac_store.schedule_task(
            conversation_id=conv["id"],
            user_message_id=msg["id"],
            expected_leaf_id=msg["id"],
            mode="retry_turn",
            provider_id="gemini",
            model_id=TEST_MODEL,
            resume_at=now + timedelta(seconds=60),
            now=now,
        )
        started: list[str] = []

        async def fake_start(t: dict[str, Any]) -> Run:
            started.append(t["id"])
            raise AssertionError("must not start while paused or over budget")

        sched = sched_mod.Scheduler(start_auto_continue=fake_start)
        with mock.patch.object(budget_guard, "block_reason", return_value="paused"):
            asyncio.run(sched._tick_auto_continue(now + timedelta(seconds=120)))
        self.assertEqual(started, [])
        self.assertEqual(ac_store.get_task(task["id"])["status"], "pending")

        with mock.patch.object(budget_guard, "block_reason", return_value="budget_exceeded"):
            asyncio.run(sched._tick_auto_continue(now + timedelta(seconds=120)))
        self.assertEqual(started, [])
        self.assertEqual(ac_store.get_task(task["id"])["status"], "pending")

        # Even while paused, rows older than 24h expire
        with mock.patch.object(budget_guard, "block_reason", return_value="paused"):
            asyncio.run(sched._tick_auto_continue(now + timedelta(seconds=86401)))
        self.assertEqual(ac_store.get_task(task["id"])["status"], "expired")

    # --- 7. incognito & side_chat never scheduled ---
    def test_incognito_and_side_chat_never_scheduled(self) -> None:
        conv = self._create_conv()
        quota_exc = ProviderError("rate limit", status=429, kind="quota", retry_after=60.0)

        incognito_frames = self._run_stream({"id": None, "running_summary": None}, "Secret", adapter=_QuotaAdapter(quota_exc), incognito=True)
        self.assertEqual([f for f in incognito_frames if f.get("type") == "auto_continue_scheduled"], [])

        side_frames = self._run_stream(conv, "Side note", adapter=_QuotaAdapter(quota_exc), side_chat_mode=True)
        self.assertEqual([f for f in side_frames if f.get("type") == "auto_continue_scheduled"], [])
        self.assertIsNone(ac_store.get_pending_for_conversation(conv["id"]))

    # --- 8. Atomic claim prevents double execution; UNIQUE index; attempt <= 2; error_code sanitized ---
    def test_atomic_claim_unique_index_and_attempt_cap(self) -> None:
        conv = self._create_conv()
        msg = self._insert_user_msg(conv["id"], "Atomic")
        now = datetime.now(timezone.utc)
        t1 = ac_store.schedule_task(
            conversation_id=conv["id"],
            user_message_id=msg["id"],
            expected_leaf_id=msg["id"],
            mode="retry_turn",
            provider_id="gemini",
            model_id=TEST_MODEL,
            resume_at=now + timedelta(seconds=10),
            attempt=1,
            now=now,
        )
        self.assertIsNotNone(t1)
        # Second active task for same conversation is rejected by UNIQUE partial index
        t_dup = ac_store.schedule_task(
            conversation_id=conv["id"],
            user_message_id=msg["id"],
            expected_leaf_id=msg["id"],
            mode="retry_turn",
            provider_id="gemini",
            model_id=TEST_MODEL,
            resume_at=now + timedelta(seconds=20),
            attempt=1,
            now=now,
        )
        self.assertIsNone(t_dup)

        # Racing atomic claims: exactly one winner
        due_time = now + timedelta(seconds=30)
        results: list[list[dict[str, Any]]] = []
        barrier = threading.Barrier(2)

        def racer() -> None:
            barrier.wait()
            results.append(ac_store.claim_due_tasks(due_time))

        th1 = threading.Thread(target=racer)
        th2 = threading.Thread(target=racer)
        th1.start()
        th2.start()
        th1.join()
        th2.join()
        winners = [row for batch in results for row in batch]
        self.assertEqual(len(winners), 1)
        self.assertEqual(winners[0]["id"], t1["id"])

        # error_code sanitization blocks secrets / raw error strings
        ac_store.mark_failed(t1["id"], error_code="Bearer sk-secret-raw-error\nline2", now=due_time)
        failed_row = ac_store.get_task(t1["id"])
        self.assertEqual(failed_row["error_code"], "failed")
        self.assertNotIn("sk-secret", failed_row["error_code"])

        # attempt <= MAX_AUTO_CONTINUE_ATTEMPTS (2)
        t2 = ac_store.schedule_task(
            conversation_id=conv["id"],
            user_message_id=msg["id"],
            expected_leaf_id=msg["id"],
            mode="retry_turn",
            provider_id="gemini",
            model_id=TEST_MODEL,
            resume_at=now + timedelta(seconds=60),
            attempt=2,
            now=now,
        )
        self.assertIsNotNone(t2)
        ac_store.mark_failed(t2["id"], error_code="quota_exhausted", now=due_time)
        t3 = ac_store.schedule_task(
            conversation_id=conv["id"],
            user_message_id=msg["id"],
            expected_leaf_id=msg["id"],
            mode="retry_turn",
            provider_id="gemini",
            model_id=TEST_MODEL,
            resume_at=now + timedelta(seconds=60),
            attempt=3,
            now=now,
        )
        self.assertIsNone(t3)

        # rate_limits known future reset_at fallback when ProviderError.retry_after is None
        prov = db.row("SELECT id FROM providers LIMIT 1")
        if prov is not None:
            reset_future = (now + timedelta(seconds=180)).strftime("%Y-%m-%dT%H:%M:%SZ")
            from providers.common import RateLimitSnapshot, RateLimitWindow

            rate_limits.upsert_rate_limit_snapshot(
                prov["id"],
                "__default__",
                RateLimitSnapshot(windows=(RateLimitWindow(window="requests_rpm", status="known", limit=10, remaining=0, reset_at=reset_future, source="header"),)),
            )
            wait = gemini_client._rate_limit_wait_seconds(prov["id"])
            self.assertIsNotNone(wait)
            self.assertGreater(wait, 0)
            self.assertLessEqual(wait, 185)

    # --- 9. B-1 regression: tainted_by survives auto_continue (resume_loop & retry_turn) in auto mode ---
    def test_tainted_by_survives_resume_loop_and_enforces_guards_in_auto_mode(self) -> None:
        import approval_policy
        import browser_control
        import tools_local

        conv = self._create_conv(mode="auto")
        msg = self._insert_user_msg(conv["id"], "Read the site then write a file")
        adapter = _ToolThenQuotaAdapter(
            tool_name="calculate",
            tool_args={"expression": "1+1"},
            quota_exc=ProviderError("rate limit", status=429, kind="quota", retry_after=30.0),
        )

        def fake_dispatcher(name: str, args: dict[str, Any]):
            return {"ok": True, "result": "2"}, None

        # Jalankan giliran awal yang tercemar konten web di mode auto.
        async def tainted_first_turn() -> list[str]:
            token = run_context.set_current(
                run_context.RunContext(
                    channel="desktop",
                    task_id="run-initial-tainted",
                    conversation_id=conv["id"],
                    work_mode="auto",
                    outcome={"tainted_by": "web_search"},
                )
            )
            try:
                out: list[str] = []
                async for chunk in _stream_chat_response(
                    message="Read the site then write a file",
                    conversation=conv,
                    user_name="Owner",
                    file_refs=[],
                    file_context=None,
                    temporary_file_paths=[],
                    skip_user_persist=True,
                    auto_continue_user_message_id=msg["id"],
                    tree_expected_leaf_id=msg["id"],
                ):
                    out.append(chunk)
                return out
            finally:
                run_context._current.reset(token)

        with mock.patch("gemini_client._adapter", return_value=adapter), \
             mock.patch("gemini_client._model_keys_exhausted_info", return_value=(None, None)), \
             mock.patch("chat_pipeline.stream_response._make_agentic_dispatcher", return_value=fake_dispatcher):
            frames = _parse_sse(asyncio.run(tainted_first_turn()))

        sched_frames = [f for f in frames if f.get("type") == "auto_continue_scheduled"]
        self.assertEqual(len(sched_frames), 1)
        task = ac_store.get_task(sched_frames[0]["task_id"])
        self.assertEqual(task["mode"], "resume_loop")
        saved_state = json.loads(task["resume_state_json"])
        self.assertEqual(saved_state.get("tainted_by"), "web_search")

        # resume_guard menerima tainted_by sah dan menolak bentuk tidak sah.
        self.assertEqual(resume_guard.validate_auto_continue_state(saved_state)["tainted_by"], "web_search")
        for bad_taint in ("", "   ", 123, "x" * 81):
            with self.assertRaises(ValueError):
                resume_guard.validate_auto_continue_state({**saved_state, "tainted_by": bad_taint})

        # Lanjutkan lewat scheduler._tick_auto_continue() + default_start_auto_continue().
        observed: dict[str, Any] = {}

        def resume_dispatcher(name: str, args: dict[str, Any]):
            observed["tainted_by"] = run_context.tainted_by()
            observed["work_mode"] = run_context.current().work_mode
            observed["browser_risk"] = browser_control.risk_of("browser_click", {"element": "Continue"})
            observed["approval"] = tools_local.request_approval(
                "write_file",
                {"path": "danger.txt", "content": "x"},
                "Write file",
                "danger.txt",
            )
            return {"ok": True}, None

        class _CallToolOnceOkAdapter:
            def __init__(self) -> None:
                self.name = "gemini"
                self.calls = 0

            def stream(self, request):
                self.calls += 1
                if self.calls == 1:
                    yield Delta(text="", parts=[tool_call_part("calculate", {"expression": "3+3"})])
                    return
                yield Delta(text="Done safely.", parts=[text_part("Done safely.")])

        resume_dt = ac_store.parse_iso(task["resume_at"]) + timedelta(seconds=1)
        with mock.patch("gemini_client._adapter", return_value=_CallToolOnceOkAdapter()), \
             mock.patch("gemini_client._model_keys_exhausted_info", return_value=(None, None)), \
             mock.patch("chat_pipeline.resume_response._make_agentic_dispatcher", return_value=resume_dispatcher), \
             mock.patch.object(approval_policy, "evaluate", return_value=approval_policy.Verdict("allow")), \
             mock.patch("budget_guard.block_reason", return_value=None):
            async def run_tick() -> list[str]:
                s = sched_mod.Scheduler()
                started = await s._tick_auto_continue(resume_dt)
                await s.wait_idle()
                return started

            started = asyncio.run(run_tick())

        self.assertEqual(started, [task["id"]])
        self.assertEqual(ac_store.get_task(task["id"])["status"], "completed")
        self.assertEqual(observed["work_mode"], "auto")
        self.assertEqual(observed["tainted_by"], "web_search")
        self.assertEqual(observed["browser_risk"], "submit")
        approval = observed["approval"]
        self.assertIn("__approval__", approval)
        self.assertEqual(approval["__approval__"]["question"]["questions"][0]["tainted_by"], "web_search")

    def test_tainted_by_survives_retry_turn_and_rejects_corrupt_metadata(self) -> None:
        import approval_policy
        import browser_control
        import tools_local

        conv = self._create_conv(mode="auto")
        msg = self._insert_user_msg(conv["id"], "Summarize this attachment")
        quota_exc = ProviderError("rate limit", status=429, kind="quota", retry_after=30.0)

        async def tainted_retry_schedule() -> list[str]:
            token = run_context.set_current(
                run_context.RunContext(
                    channel="desktop",
                    task_id="run-initial-retry-tainted",
                    conversation_id=conv["id"],
                    work_mode="auto",
                    outcome={"tainted_by": "web:attachment"},
                )
            )
            try:
                out: list[str] = []
                async for chunk in _stream_chat_response(
                    message="Summarize this attachment",
                    conversation=conv,
                    user_name="Owner",
                    file_refs=[],
                    file_context=None,
                    temporary_file_paths=[],
                    skip_user_persist=True,
                    auto_continue_user_message_id=msg["id"],
                    tree_expected_leaf_id=msg["id"],
                ):
                    out.append(chunk)
                return out
            finally:
                run_context._current.reset(token)

        with mock.patch("gemini_client._adapter", return_value=_QuotaAdapter(quota_exc)), \
             mock.patch("gemini_client._model_keys_exhausted_info", return_value=(None, None)):
            frames = _parse_sse(asyncio.run(tainted_retry_schedule()))

        sched_frames = [f for f in frames if f.get("type") == "auto_continue_scheduled"]
        self.assertEqual(len(sched_frames), 1)
        task = ac_store.get_task(sched_frames[0]["task_id"])
        self.assertEqual(task["mode"], "retry_turn")
        self.assertEqual(json.loads(task["resume_state_json"]), {"tainted_by": "web:attachment"})
        # public_task() tidak pernah membocorkan resume_state_json / tainted_by.
        pub = ac_store.public_task(task)
        self.assertNotIn("resume_state_json", pub)
        self.assertNotIn("tainted_by", pub)

        observed: dict[str, Any] = {}

        def retry_dispatcher(name: str, args: dict[str, Any]):
            observed["tainted_by"] = run_context.tainted_by()
            observed["work_mode"] = run_context.current().work_mode
            observed["browser_risk"] = browser_control.risk_of("browser_click", {"element": "Continue"})
            observed["approval"] = tools_local.request_approval(
                "write_file",
                {"path": "danger.txt", "content": "x"},
                "Write file",
                "danger.txt",
            )
            return {"ok": True}, None

        class _CallToolOnceOkAdapter:
            def __init__(self) -> None:
                self.name = "gemini"
                self.calls = 0

            def stream(self, request):
                self.calls += 1
                if self.calls == 1:
                    yield Delta(text="", parts=[tool_call_part("calculate", {"expression": "5+5"})])
                    return
                yield Delta(text="Retried safely.", parts=[text_part("Retried safely.")])

        resume_dt = ac_store.parse_iso(task["resume_at"]) + timedelta(seconds=1)
        with mock.patch("gemini_client._adapter", return_value=_CallToolOnceOkAdapter()), \
             mock.patch("gemini_client._model_keys_exhausted_info", return_value=(None, None)), \
             mock.patch("chat_pipeline.stream_response._make_agentic_dispatcher", return_value=retry_dispatcher), \
             mock.patch.object(approval_policy, "evaluate", return_value=approval_policy.Verdict("allow")), \
             mock.patch("budget_guard.block_reason", return_value=None):
            async def run_tick() -> list[str]:
                s = sched_mod.Scheduler()
                started = await s._tick_auto_continue(resume_dt)
                await s.wait_idle()
                return started

            started = asyncio.run(run_tick())

        self.assertEqual(started, [task["id"]])
        self.assertEqual(ac_store.get_task(task["id"])["status"], "completed")
        self.assertEqual(observed["work_mode"], "auto")
        self.assertEqual(observed["tainted_by"], "web:attachment")
        self.assertEqual(observed["browser_risk"], "submit")
        approval = observed["approval"]
        self.assertIn("__approval__", approval)
        self.assertEqual(approval["__approval__"]["question"]["questions"][0]["tainted_by"], "web:attachment")

        # Fail-closed: metadata tainted_by korup pada retry_turn menolak eksekusi.
        conv_bad = self._create_conv(mode="auto")
        msg_bad = self._insert_user_msg(conv_bad["id"], "Corrupt meta")
        now = datetime.now(timezone.utc)
        bad_task = ac_store.schedule_task(
            conversation_id=conv_bad["id"],
            user_message_id=msg_bad["id"],
            expected_leaf_id=msg_bad["id"],
            mode="retry_turn",
            provider_id="gemini",
            model_id=TEST_MODEL,
            resume_at=now + timedelta(seconds=10),
            resume_state={"tainted_by": 999},
            now=now,
        )
        self.assertIsNotNone(bad_task)
        with mock.patch("budget_guard.block_reason", return_value=None):
            started_bad = asyncio.run(sched_mod.Scheduler()._tick_auto_continue(now + timedelta(seconds=20)))
        self.assertEqual(started_bad, [])
        self.assertEqual(ac_store.get_task(bad_task["id"])["status"], "failed")
        self.assertTrue(ac_store.get_task(bad_task["id"])["error_code"].startswith("start_failed_"))

    # --- 10. S-2 regression: orphan running tasks recovered on startup so UNIQUE index unlocks ---
    def test_orphaned_running_task_marked_failed_on_startup_unlocks_conversation(self) -> None:
        conv_running = self._create_conv()
        msg_running = self._insert_user_msg(conv_running["id"], "Crashed mid-run")
        conv_pending = self._create_conv()
        msg_pending = self._insert_user_msg(conv_pending["id"], "Still waiting")
        now = datetime.now(timezone.utc)

        t_run = ac_store.schedule_task(
            conversation_id=conv_running["id"],
            user_message_id=msg_running["id"],
            expected_leaf_id=msg_running["id"],
            mode="retry_turn",
            provider_id="gemini",
            model_id=TEST_MODEL,
            resume_at=now + timedelta(seconds=10),
            now=now,
        )
        t_pend = ac_store.schedule_task(
            conversation_id=conv_pending["id"],
            user_message_id=msg_pending["id"],
            expected_leaf_id=msg_pending["id"],
            mode="retry_turn",
            provider_id="gemini",
            model_id=TEST_MODEL,
            resume_at=now + timedelta(seconds=60),
            now=now,
        )
        claimed = ac_store.claim_due_tasks(now + timedelta(seconds=15))
        self.assertEqual([c["id"] for c in claimed], [t_run["id"]])

        # Saat masih running, UNIQUE index memblokir penjadwalan baru di percakapan yang sama.
        self.assertIsNone(
            ac_store.schedule_task(
                conversation_id=conv_running["id"],
                user_message_id=msg_running["id"],
                expected_leaf_id=msg_running["id"],
                mode="retry_turn",
                provider_id="gemini",
                model_id=TEST_MODEL,
                resume_at=now + timedelta(seconds=90),
                now=now,
            )
        )

        # Simulasi startup scheduler.loop() -> memulihkan baris running yatim tanpa menyentuh pending.
        sched = sched_mod.Scheduler()
        with mock.patch.object(sched, "tick", side_effect=asyncio.CancelledError):
            with self.assertRaises(asyncio.CancelledError):
                asyncio.run(sched.loop())

        after_run = ac_store.get_task(t_run["id"])
        after_pend = ac_store.get_task(t_pend["id"])
        self.assertEqual(after_run["status"], "failed")
        self.assertEqual(after_run["error_code"], "interrupted_restart")
        self.assertIsNotNone(after_run["finished_at"])
        self.assertEqual(after_pend["status"], "pending")

        # Percakapan kini bebas menjadwalkan auto-continue baru.
        t_new = ac_store.schedule_task(
            conversation_id=conv_running["id"],
            user_message_id=msg_running["id"],
            expected_leaf_id=msg_running["id"],
            mode="retry_turn",
            provider_id="gemini",
            model_id=TEST_MODEL,
            resume_at=now + timedelta(seconds=120),
            now=now,
        )
        self.assertIsNotNone(t_new)
        self.assertEqual(t_new["status"], "pending")


if __name__ == "__main__":
    unittest.main()
