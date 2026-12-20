"""Tes Fase 31b.3: event ``model_switch``, retry 1x model default pada ``model_unavailable``,
persistensi ``messages.model_switches`` + ``fallback_from``, perbaikan ``messages.model``,
pause/resume tanpa duplikasi, dan pembacaan API percakapan.
"""

from __future__ import annotations

import asyncio
import json
import sqlite3
import unittest
from types import SimpleNamespace
from unittest import mock

from fastapi.testclient import TestClient

import conversations
import gemini_client
import key_pool
import model_health
import provider_router
import response_telemetry
import resume_guard
from chat_pipeline import resume_response, stream_response
from chat_pipeline.finalize import ResponseFinalizer
from providers.base import Delta, GenerateResult, ProviderAdapter, TurnRequest
from providers.errors import ProviderError
from response_telemetry import (
    MAX_MODEL_SWITCHES,
    MODEL_SWITCH_REASONS,
    ResponseTelemetry,
    sanitize_model_switch,
)
from schemas import RouteResult
from store import db, rpc
from store.migrate import current_version, latest_version


def _text_delta(text: str, *, model_version: str | None = None, in_tok: int = 10, out_tok: int = 5) -> Delta:
    usage = SimpleNamespace(
        prompt_token_count=in_tok,
        candidates_token_count=out_tok,
        total_token_count=in_tok + out_tok,
        thoughts_token_count=None,
        cached_content_token_count=None,
        tool_use_prompt_token_count=None,
    )
    return Delta(
        text=text,
        parts=[{"type": "text", "text": text}],
        raw=SimpleNamespace(
            usage_metadata=usage,
            model_version=model_version,
            candidates=[SimpleNamespace(finish_reason="STOP")],
        ),
    )


class ScriptedAdapter(ProviderAdapter):
    def __init__(self, provider_id: str, script: dict[str, list], calls: list[tuple[str, str]]) -> None:
        self.provider_id = provider_id
        self._script = script
        self._calls = calls

    def stream(self, request: TurnRequest):
        self._calls.append((self.provider_id, request.model))
        queue = self._script.get(request.model)
        if not queue:
            raise AssertionError(f"panggilan tak terduga: {self.provider_id}:{request.model}")
        behavior = queue.pop(0) if len(queue) > 1 else queue[0]
        if isinstance(behavior, BaseException):
            raise behavior
        if callable(behavior):
            yield from behavior()
            return
        yield from behavior

    def generate(self, request: TurnRequest) -> GenerateResult:
        raise NotImplementedError

    def embed(self, model: str, texts: list[str], dimensions: int) -> list[list[float]]:
        raise NotImplementedError


def _parse_sse(raw_chunks: list[str]) -> list[dict]:
    events: list[dict] = []
    for chunk in raw_chunks:
        for line in chunk.splitlines():
            if line.startswith("data: "):
                events.append(json.loads(line[6:]))
    return events


async def _collect_async(gen) -> list[str]:
    out: list[str] = []
    async for chunk in gen:
        out.append(chunk)
    return out


def _seed_providers() -> None:
    provider_router.upsert_provider("p_gem", "gemini", "Gemini", enabled=1)
    provider_router.upsert_provider("p_ant", "anthropic", "Anthropic", base_url="https://ant.test", enabled=1)
    provider_router.upsert_provider("p_oai", "openai_compat", "OpenAI", base_url="https://oai.test/v1", enabled=1)
    provider_router.upsert_model("old-404", "p_gem", "old-404", {"max_output_tokens": 8192})
    provider_router.upsert_model("role-primary", "p_gem", "role-primary", {"max_output_tokens": 8192})
    provider_router.upsert_model("fb-ant", "p_ant", "fb-ant", {"max_output_tokens": 4096})
    provider_router.upsert_model("fb-oai", "p_oai", "fb-oai", {"max_output_tokens": 4096})


class ModelSwitchBase(unittest.TestCase):
    def setUp(self) -> None:
        db.reset(":memory:")
        self.addCleanup(db.close)
        provider_router.invalidate_role_cache()
        self.addCleanup(provider_router.invalidate_role_cache)
        model_health.reset_memory()
        key_pool.reset_memory()
        self.addCleanup(model_health.reset_memory)
        self.addCleanup(key_pool.reset_memory)
        _seed_providers()


class UnavailableDefaultRetryTests(ModelSwitchBase):
    def test_override_404_retries_primary_role_model_once_and_succeeds(self) -> None:
        calls: list[tuple[str, str]] = []
        adapters = {
            "old-404": ScriptedAdapter("p_gem", {"old-404": [ProviderError("raw secret sk-abc123 not found", status=404, kind="model_unavailable")]}, calls),
            "role-primary": ScriptedAdapter("p_gem", {"role-primary": [[_text_delta("ok-from-primary", model_version="role-primary")]]}, calls),
            "fb-ant": ScriptedAdapter("p_ant", {"fb-ant": [[_text_delta("should-not-hit")]]}, calls),
        }
        with mock.patch.object(gemini_client, "_adapter", side_effect=lambda m: adapters[m]):
            items = list(gemini_client.generate_agentic_stream(
                contents=[{"role": "user", "text": "hai"}],
                model="old-404",
                fallback_models=["fb-ant"],
                primary_role_model="role-primary",
                tool_dispatcher=lambda *a: ({}, None),
            ))
        self.assertEqual(calls, [("p_gem", "old-404"), ("p_gem", "role-primary")])
        switches = [i[1] for i in items if isinstance(i, tuple) and i[0] == "__model_switch__"]
        self.assertEqual(len(switches), 1)
        sw = switches[0]
        self.assertEqual(sw["type"], "model_switch")
        self.assertEqual((sw["from_model"], sw["from_provider"], sw["to_model"], sw["to_provider"]), ("old-404", "p_gem", "role-primary", "p_gem"))
        self.assertEqual(sw["reason"], "model_unavailable")
        self.assertEqual(sw["attempt"], 2)
        self.assertTrue(sw["at"].endswith("Z"))
        self.assertNotIn("sk-abc123", sw["detail"])
        self.assertNotIn("raw secret", sw["detail"])
        self.assertIn("ok-from-primary", [i for i in items if isinstance(i, str)])

    def test_override_404_and_primary_404_fall_through_without_loop(self) -> None:
        calls: list[tuple[str, str]] = []
        adapters = {
            "old-404": ScriptedAdapter("p_gem", {"old-404": [ProviderError("gone", status=404, kind="model_unavailable")]}, calls),
            "role-primary": ScriptedAdapter("p_gem", {"role-primary": [ProviderError("also gone", status=404, kind="model_unavailable")]}, calls),
            "fb-ant": ScriptedAdapter("p_ant", {"fb-ant": [[_text_delta("ok-from-ant", model_version="fb-ant")]]}, calls),
        }
        with mock.patch.object(gemini_client, "_adapter", side_effect=lambda m: adapters[m]):
            items = list(gemini_client.generate_agentic_stream(
                contents=[{"role": "user", "text": "hai"}],
                model="old-404",
                fallback_models=["fb-ant"],
                primary_role_model="role-primary",
                tool_dispatcher=lambda *a: ({}, None),
            ))
        self.assertEqual(calls, [("p_gem", "old-404"), ("p_gem", "role-primary"), ("p_ant", "fb-ant")])
        switches = [i[1] for i in items if isinstance(i, tuple) and i[0] == "__model_switch__"]
        self.assertEqual([(s["from_model"], s["to_model"], s["reason"], s["attempt"]) for s in switches], [
            ("old-404", "role-primary", "model_unavailable", 2),
            ("role-primary", "fb-ant", "model_unavailable", 3),
        ])

    def test_primary_already_in_chain_is_moved_ahead_of_other_fallback(self) -> None:
        calls: list[tuple[str, str]] = []
        adapters = {
            "old-404": ScriptedAdapter("p_gem", {"old-404": [ProviderError("gone", status=404, kind="model_unavailable")]}, calls),
            "role-primary": ScriptedAdapter("p_gem", {"role-primary": [[_text_delta("primary-first")]]}, calls),
            "fb-oai": ScriptedAdapter("p_oai", {"fb-oai": [[_text_delta("oai")]]}, calls),
        }
        with mock.patch.object(gemini_client, "_adapter", side_effect=lambda m: adapters[m]):
            items = list(gemini_client.generate_agentic_stream(
                contents=[{"role": "user", "text": "hai"}],
                model="old-404",
                fallback_models=["fb-oai", "role-primary"],
                primary_role_model="role-primary",
                tool_dispatcher=lambda *a: ({}, None),
            ))
        self.assertEqual(calls, [("p_gem", "old-404"), ("p_gem", "role-primary")])
        self.assertIn("primary-first", [i for i in items if isinstance(i, str)])

    def test_current_is_primary_or_already_tried_or_open_never_loops(self) -> None:
        # 1) M == primary_role_model -> langsung lanjut ke fb-ant
        calls: list[tuple[str, str]] = []
        adapters = {
            "role-primary": ScriptedAdapter("p_gem", {"role-primary": [ProviderError("gone", status=404, kind="model_unavailable")]}, calls),
            "fb-ant": ScriptedAdapter("p_ant", {"fb-ant": [[_text_delta("fb")]]}, calls),
        }
        with mock.patch.object(gemini_client, "_adapter", side_effect=lambda m: adapters[m]):
            list(gemini_client.generate_agentic_stream(
                contents=[{"role": "user", "text": "hai"}],
                model="role-primary",
                fallback_models=["fb-ant"],
                primary_role_model="role-primary",
                tool_dispatcher=lambda *a: ({}, None),
            ))
        self.assertEqual(calls, [("p_gem", "role-primary"), ("p_ant", "fb-ant")])

        # 2) role-primary gagal quota lalu fb-oai gagal 404 -> tidak balik ke role-primary
        calls2: list[tuple[str, str]] = []
        model_health.reset("role-primary")
        adapters2 = {
            "role-primary": ScriptedAdapter("p_gem", {"role-primary": [ProviderError("429", status=429, kind="quota")]}, calls2),
            "fb-oai": ScriptedAdapter("p_oai", {"fb-oai": [ProviderError("404", status=404, kind="model_unavailable")]}, calls2),
            "fb-ant": ScriptedAdapter("p_ant", {"fb-ant": [[_text_delta("done")]]}, calls2),
        }
        with mock.patch.object(gemini_client, "_adapter", side_effect=lambda m: adapters2[m]):
            items = list(gemini_client.generate_agentic_stream(
                contents=[{"role": "user", "text": "hai"}],
                model="role-primary",
                fallback_models=["fb-oai", "fb-ant"],
                primary_role_model="role-primary",
                tool_dispatcher=lambda *a: ({}, None),
            ))
        self.assertEqual(calls2, [("p_gem", "role-primary"), ("p_oai", "fb-oai"), ("p_ant", "fb-ant")])
        switches = [i[1]["reason"] for i in items if isinstance(i, tuple) and i[0] == "__model_switch__"]
        self.assertEqual(switches, ["quota", "model_unavailable"])

        # 3) primary_role_model breaker open -> dilewati
        calls3: list[tuple[str, str]] = []
        model_health.reset("role-primary")
        model_health.record_failure("role-primary", ProviderError("gone", status=404, kind="model_unavailable"))
        adapters3 = {
            "old-404": ScriptedAdapter("p_gem", {"old-404": [ProviderError("gone", status=404, kind="model_unavailable")]}, calls3),
            "role-primary": ScriptedAdapter("p_gem", {"role-primary": [[_text_delta("never")]]}, calls3),
            "fb-ant": ScriptedAdapter("p_ant", {"fb-ant": [[_text_delta("ant")]]}, calls3),
        }
        with mock.patch.object(gemini_client, "_adapter", side_effect=lambda m: adapters3[m]):
            list(gemini_client.generate_agentic_stream(
                contents=[{"role": "user", "text": "hai"}],
                model="old-404",
                fallback_models=["fb-ant"],
                primary_role_model="role-primary",
                tool_dispatcher=lambda *a: ({}, None),
            ))
        self.assertEqual(calls3, [("p_gem", "old-404"), ("p_ant", "fb-ant")])


class SwitchReasonAndSafetyTests(ModelSwitchBase):
    def test_all_reasons_emit_and_no_secret_or_raw_error_leaks(self) -> None:
        # circuit_open
        model_health.record_failure("old-404", ProviderError("gone", status=404, kind="model_unavailable"))
        # auth, transient, payload_too_large, quota
        calls: list[tuple[str, str]] = []
        adapters = {
            "old-404": ScriptedAdapter("p_gem", {"old-404": [[_text_delta("skip")]]}, calls),
            "role-primary": ScriptedAdapter("p_gem", {"role-primary": [ProviderError("Bearer sk-SUPERSECRET", status=401, kind="auth")]}, calls),
            "fb-oai": ScriptedAdapter("p_oai", {"fb-oai": [ProviderError("request too large AIzaSySECRET", status=413, kind="permanent")]}, calls),
            "fb-ant": ScriptedAdapter("p_ant", {"fb-ant": [[_text_delta("final")]]}, calls),
        }
        with mock.patch.object(gemini_client, "_adapter", side_effect=lambda m: adapters[m]):
            items = list(gemini_client.generate_agentic_stream(
                contents=[{"role": "user", "text": "hai"}],
                model="old-404",
                fallback_models=["role-primary", "fb-oai", "fb-ant"],
                tool_dispatcher=lambda *a: ({}, None),
            ))
        switches = [i[1] for i in items if isinstance(i, tuple) and i[0] == "__model_switch__"]
        self.assertEqual([s["reason"] for s in switches], ["circuit_open", "auth", "payload_too_large"])
        for sw in switches:
            self.assertIn(sw["reason"], MODEL_SWITCH_REASONS)
            self.assertNotIn("sk-SUPERSECRET", sw["detail"])
            self.assertNotIn("AIzaSySECRET", sw["detail"])
            self.assertNotIn("request too large AIza", sw["detail"])

    def test_keys_exhausted_reports_quota_for_cooldown_and_auth_for_disabled(self) -> None:
        with mock.patch.object(gemini_client, "_model_keys_exhausted_reason", side_effect=lambda m: "auth" if m == "old-404" else None):
            calls: list[tuple[str, str]] = []
            adapters = {"fb-ant": ScriptedAdapter("p_ant", {"fb-ant": [[_text_delta("ok")]]}, calls)}
            with mock.patch.object(gemini_client, "_adapter", side_effect=lambda m: adapters[m]):
                items = list(gemini_client.generate_agentic_stream(
                    contents=[{"role": "user", "text": "hai"}],
                    model="old-404",
                    fallback_models=["fb-ant"],
                    tool_dispatcher=lambda *a: ({}, None),
                ))
        switches = [i[1] for i in items if isinstance(i, tuple) and i[0] == "__model_switch__"]
        self.assertEqual(switches[0]["reason"], "auth")

        with mock.patch.object(gemini_client, "_model_keys_exhausted_reason", side_effect=lambda m: "quota" if m == "old-404" else None):
            calls2: list[tuple[str, str]] = []
            adapters2 = {"fb-ant": ScriptedAdapter("p_ant", {"fb-ant": [[_text_delta("ok")]]}, calls2)}
            with mock.patch.object(gemini_client, "_adapter", side_effect=lambda m: adapters2[m]):
                items2 = list(gemini_client.generate_agentic_stream(
                    contents=[{"role": "user", "text": "hai"}],
                    model="old-404",
                    fallback_models=["fb-ant"],
                    tool_dispatcher=lambda *a: ({}, None),
                ))
        switches2 = [i[1] for i in items2 if isinstance(i, tuple) and i[0] == "__model_switch__"]
        self.assertEqual(switches2[0]["reason"], "quota")

    def test_post_delta_error_emits_no_model_switch(self) -> None:
        def broken():
            yield _text_delta("partial")
            raise ProviderError("boom", status=503, kind="transient")

        calls: list[tuple[str, str]] = []
        adapters = {
            "role-primary": ScriptedAdapter("p_gem", {"role-primary": [broken]}, calls),
            "fb-ant": ScriptedAdapter("p_ant", {"fb-ant": [[_text_delta("never")]]}, calls),
        }
        with mock.patch.object(gemini_client, "_adapter", side_effect=lambda m: adapters[m]):
            gen = gemini_client.generate_agentic_stream(
                contents=[{"role": "user", "text": "hai"}],
                model="role-primary",
                fallback_models=["fb-ant"],
                tool_dispatcher=lambda *a: ({}, None),
            )
            collected = []
            with self.assertRaises(ProviderError):
                for item in gen:
                    collected.append(item)
        self.assertEqual(calls, [("p_gem", "role-primary")])
        self.assertEqual([i for i in collected if isinstance(i, tuple) and i[0] == "__model_switch__"], [])

    def test_sanitizer_strips_raw_detail_and_caps_at_8(self) -> None:
        telemetry = ResponseTelemetry()
        finalizer = ResponseFinalizer(protocol_version=2, telemetry=telemetry)
        for i in range(12):
            frames = finalizer.accept_item(("__model_switch__", {
                "type": "model_switch",
                "from_model": f"m{i}",
                "from_provider": "p_gem",
                "to_model": f"m{i + 1}",
                "to_provider": "p_ant",
                "reason": "quota",
                "detail": "LEAKED_SECRET_KEY_sk-99999",
                "attempt": i + 2,
                "at": "2026-12-20T04:12:03Z",
            }))
            self.assertEqual(frames[0]["type"], "model_switch")
            self.assertNotIn("LEAKED_SECRET_KEY", frames[0]["detail"])
            self.assertEqual(frames[0]["detail"], response_telemetry.MODEL_SWITCH_DETAILS["quota"])
        self.assertEqual(len(finalizer.model_switches), MAX_MODEL_SWITCHES)
        self.assertEqual(len(telemetry.model_switches), MAX_MODEL_SWITCHES)
        payload = telemetry.to_payload()
        self.assertEqual(len(payload["model_switches"]), MAX_MODEL_SWITCHES)
        self.assertNotIn("LEAKED_SECRET_KEY", json.dumps(payload))
        usage = telemetry.message_usage()
        self.assertEqual(usage["fallback_from"], "m0")
        self.assertEqual(len(usage["model_switches"]), MAX_MODEL_SWITCHES)


class MigrationAndPersistenceTests(ModelSwitchBase):
    def test_migration_0087_check_constraint_and_api_roundtrip(self) -> None:
        self.assertGreaterEqual(current_version(db.connection()), 87)
        self.assertEqual(current_version(db.connection()), latest_version())
        cid = db.insert("conversations", {})["id"]
        with self.assertRaises(sqlite3.IntegrityError):
            db.execute(
                "INSERT INTO messages (id, conversation_id, role, content, model_switches) VALUES (?, ?, 'assistant', 'hi', ?)",
                ("bad-json", cid, "{not json"),
            )
        with self.assertRaises(sqlite3.IntegrityError):
            db.execute(
                "INSERT INTO messages (id, conversation_id, role, content, model_switches) VALUES (?, ?, 'assistant', 'hi', ?)",
                ("not-array", cid, '{"from_model": "a"}'),
            )
        with self.assertRaises(sqlite3.IntegrityError):
            db.execute(
                "INSERT INTO messages (id, conversation_id, role, content, model_switches) VALUES (?, ?, 'assistant', 'hi', ?)",
                ("too-long", cid, json.dumps(["x" * 17000])),
            )

        sw = sanitize_model_switch({
            "from_model": "old-404",
            "from_provider": "p_gem",
            "to_model": "fb-ant",
            "to_provider": "p_ant",
            "reason": "quota",
            "at": "2026-12-20T04:12:03Z",
        })
        assert sw is not None
        m_plain = conversations.insert_message(cid, "user", "halo")
        conversations.advance_active_leaf(cid, None, m_plain["id"])
        m_sw = conversations.insert_message(
            cid, "assistant", "jawab", model="fb-ant",
            usage={"fallback_from": "old-404", "model_switches": [sw], "final_status": "done"},
        )
        conversations.advance_active_leaf(cid, m_plain["id"], m_sw["id"])

        import main
        client = TestClient(main.app)
        resp_msgs = client.get(f"/api/conversations/{cid}/messages")
        self.assertEqual(resp_msgs.status_code, 200)
        by_id = {m["id"]: m for m in resp_msgs.json()["messages"]}
        self.assertIsNone(by_id[m_plain["id"]]["model_switches"])
        self.assertEqual(by_id[m_sw["id"]]["model_switches"], [sw])
        self.assertEqual(by_id[m_sw["id"]]["fallback_from"], "old-404")
        self.assertEqual(by_id[m_sw["id"]]["model"], "fb-ant")

        resp_path = client.get(f"/api/conversations/{cid}/active-path")
        self.assertEqual(resp_path.status_code, 200)
        path_by_id = {m["id"]: m for m in resp_path.json()["messages"]}
        self.assertEqual(path_by_id[m_sw["id"]]["model_switches"], [sw])

    def test_stream_response_emits_model_switch_and_saves_actual_model(self) -> None:
        conv = conversations.get_or_create_conversation(None)
        route = RouteResult(
            intent="general",
            complexity="simple",
            task_kind="TEXT",
            model="old-404",
            fallback_model="fb-ant",
            fallback_models=("fb-ant",),
            routing_mode="role",
            task_class="chat",
            gate_level="direct",
            gate_reasons=(),
        )
        calls: list[tuple[str, str]] = []
        adapters = {
            "old-404": ScriptedAdapter("p_gem", {"old-404": [ProviderError("429 sk-raw", status=429, kind="quota")]}, calls),
            "fb-ant": ScriptedAdapter("p_ant", {"fb-ant": [[_text_delta("hello-from-ant", model_version="fb-ant")]]}, calls),
        }

        def _fake_stream(**kwargs):
            return gemini_client.generate_agentic_stream(**kwargs)

        with (
            mock.patch.object(gemini_client, "_adapter", side_effect=lambda m: adapters[m]),
            mock.patch.object(stream_response, "classify_message", return_value=route),
            mock.patch.object(stream_response, "generate_agentic_stream", side_effect=_fake_stream),
            mock.patch.object(stream_response, "begin_rollout_request", return_value="canary"),
            mock.patch.object(stream_response, "schedule_summary_refresh"),
            mock.patch.object(stream_response, "learning_turn") as mock_learning,
            mock.patch.object(stream_response, "_maybe_generate_title"),
            mock.patch.object(stream_response.explain_notes, "enabled", return_value=False),
            mock.patch.object(stream_response, "PATIENT_RETRY_WINDOW_SECONDS", 0.0),
        ):
            mock_learning.schedule.return_value = None
            mock_learning.update_frame = mock.AsyncMock(return_value=None)
            raw = asyncio.run(_collect_async(stream_response._stream_chat_response(
                message="tes",
                conversation=conv,
                user_name="User",
                file_refs=[],
                file_context=None,
                temporary_file_paths=[],
                protocol_version=2,
            )))

        events = _parse_sse(raw)
        switch_events = [e for e in events if e.get("type") == "model_switch"]
        self.assertEqual(len(switch_events), 1)
        self.assertEqual(switch_events[0]["from_model"], "old-404")
        self.assertEqual(switch_events[0]["to_model"], "fb-ant")
        self.assertEqual(switch_events[0]["reason"], "quota")
        self.assertNotIn("sk-raw", switch_events[0]["detail"])

        done = next(e for e in events if e.get("type") == "response_done")
        self.assertEqual(done["model"], "fb-ant")
        saved = db.row("SELECT model, fallback_from, model_switches FROM messages WHERE id = ?", (done["message_id"],))
        self.assertEqual(saved["model"], "fb-ant")
        self.assertEqual(saved["fallback_from"], "old-404")
        self.assertEqual(len(saved["model_switches"]), 1)
        self.assertEqual(saved["model_switches"][0]["to_model"], "fb-ant")
        # model_switch dikirim sebelum response_done
        self.assertLess(events.index(switch_events[0]), events.index(done))

    def test_save_partial_persists_actual_model_and_switches(self) -> None:
        conv = conversations.get_or_create_conversation(None)
        telemetry = ResponseTelemetry()
        a1 = telemetry.start_generation_attempt(model="old-404", mode="agentic_stream", fallback=False)
        telemetry.fail_generation_attempt(a1, ProviderError("429", status=429, kind="quota"))
        telemetry.record_model_switch({
            "from_model": "old-404",
            "from_provider": "p_gem",
            "to_model": "fb-ant",
            "to_provider": "p_ant",
            "reason": "quota",
            "at": "2026-12-20T04:12:03Z",
        })
        a2 = telemetry.start_generation_attempt(model="fb-ant", mode="agentic_stream", fallback=True)
        telemetry.observe_generation_chunk(a2, SimpleNamespace(model_version="fb-ant", usage_metadata=None), text="sebagian")
        finalizer = ResponseFinalizer(protocol_version=2, telemetry=telemetry)
        finalizer.accumulated = "sebagian"
        route = RouteResult(intent="general", complexity="simple", task_kind="TEXT", model="old-404")
        msg = stream_response._save_partial(
            conv, finalizer, route, telemetry,
            status="stopped", error_code=None, parent_id=None, expected_leaf=None,
        )
        assert msg is not None
        saved = db.row("SELECT model, fallback_from, model_switches, final_status FROM messages WHERE id = ?", (msg["id"],))
        self.assertEqual(saved["model"], "fb-ant")
        self.assertEqual(saved["fallback_from"], "old-404")
        self.assertEqual(saved["final_status"], "stopped")
        self.assertEqual(saved["model_switches"][0]["to_model"], "fb-ant")


class PauseResumeModelSwitchTests(ModelSwitchBase):
    def test_resume_guard_validates_model_switches(self) -> None:
        base_state = {
            "tool_name": "ask_user_question",
            "contents": [{"role": "user", "parts": [{"type": "text", "text": "hai"}]}],
            "model": "fb-ant",
            "system_instruction": "sys",
        }
        valid_sw = {
            "from_model": "old-404",
            "from_provider": "p_gem",
            "to_model": "fb-ant",
            "to_provider": "p_ant",
            "reason": "quota",
            "detail": "Rate limit reached; switched to next available model.",
            "at": "2026-12-20T04:12:03Z",
        }
        validated = resume_guard.validate_resumable_state({**base_state, "model_switches": [valid_sw]})
        self.assertEqual(validated["model_switches"], [valid_sw])

        with self.assertRaises(ValueError):
            resume_guard.validate_resumable_state({**base_state, "model_switches": "not-a-list"})
        with self.assertRaises(ValueError):
            resume_guard.validate_resumable_state({**base_state, "model_switches": [valid_sw] * (MAX_MODEL_SWITCHES + 1)})
        with self.assertRaises(ValueError):
            resume_guard.validate_resumable_state({**base_state, "model_switches": [{**valid_sw, "reason": "bogus"}]})
        with self.assertRaises(ValueError):
            resume_guard.validate_resumable_state({**base_state, "model_switches": [{"from_model": "a"}]})

    def test_resume_preserves_and_appends_model_switches_without_duplication(self) -> None:
        conv = conversations.get_or_create_conversation(None)
        u = conversations.insert_message(conv["id"], "user", "halo")
        conversations.advance_active_leaf(conv["id"], None, u["id"])

        pre_switch = sanitize_model_switch({
            "from_model": "old-404",
            "from_provider": "p_gem",
            "to_model": "role-primary",
            "to_provider": "p_gem",
            "reason": "model_unavailable",
            "at": "2026-12-20T04:12:00Z",
        })
        assert pre_switch is not None
        resumable_state = {
            "tool_name": "ask_user_question",
            "contents": [{"role": "user", "parts": [{"type": "text", "text": "halo"}]}],
            "model": "role-primary",
            "fallback_models": ["fb-ant"],
            "fallback_model": "fb-ant",
            "system_instruction": "sys",
            "ask_round": 1,
            "tree_parent_id": u["id"],
            "tree_expected_leaf_id": u["id"],
            "model_switches": [pre_switch],
        }
        replaced = rpc.pending_tool_call_replace(conv["id"], "ask_user_question", resumable_state, [{"question": "Q?"}])
        pending_id = replaced["id"]
        claimed = rpc.pending_tool_call_claim(conv["id"], pending_id)
        claimed["state"] = resume_guard.validate_resumable_state(claimed["state"])

        calls: list[tuple[str, str]] = []
        adapters = {
            "role-primary": ScriptedAdapter("p_gem", {"role-primary": [ProviderError("503", status=503, kind="transient")]}, calls),
            "fb-ant": ScriptedAdapter("p_ant", {"fb-ant": [[_text_delta("resumed-answer", model_version="fb-ant")]]}, calls),
        }

        with (
            mock.patch.object(gemini_client, "_adapter", side_effect=lambda m: adapters[m]),
            mock.patch.object(resume_response, "begin_rollout_request", return_value="canary"),
            mock.patch.object(resume_response, "PATIENT_RETRY_WINDOW_SECONDS", 0.0),
            mock.patch.object(resume_response, "learning_turn") as mock_learning,
        ):
            mock_learning.last_owner_message.return_value = "halo"
            mock_learning.schedule.return_value = None
            mock_learning.update_frame = mock.AsyncMock(return_value=None)
            raw = asyncio.run(_collect_async(resume_response._stream_ask_user_response(
                claimed,
                answers=[{"question": "Q?", "selected": ["A"]}],
                protocol_version=2,
            )))

        events = _parse_sse(raw)
        switch_events = [e for e in events if e.get("type") == "model_switch"]
        self.assertEqual(len(switch_events), 1)
        self.assertEqual((switch_events[0]["from_model"], switch_events[0]["to_model"]), ("role-primary", "fb-ant"))

        done = next(e for e in events if e.get("type") == "response_done")
        self.assertEqual(done["model"], "fb-ant")
        saved = db.row("SELECT model, fallback_from, model_switches FROM messages WHERE id = ?", (done["message_id"],))
        self.assertEqual(saved["model"], "fb-ant")
        self.assertEqual(saved["fallback_from"], "old-404")
        self.assertEqual(
            [(s["from_model"], s["to_model"], s["reason"]) for s in saved["model_switches"]],
            [("old-404", "role-primary", "model_unavailable"), ("role-primary", "fb-ant", "transient")],
        )


if __name__ == "__main__":
    unittest.main()
