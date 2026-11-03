"""/model per percakapan (15.3-d): kolom override, routing, API, dan peringatan cache direset."""

import asyncio
import json
import os
import tempfile
import unittest
import uuid
from contextlib import ExitStack
from unittest import mock

from fastapi.testclient import TestClient

import main
import model_registry
import provider_router
from chat_pipeline import stream_response
from schemas import ContextResult, RouteResult
from store import audit, chat_data, db
from test_support_patching import patch_main

BUILTIN = next(iter(model_registry.MODELS))


def route(model="gemini-3.1-flash-lite"):
    return RouteResult("GENERAL_CHAT", "LOW", model, max_output_tokens=8000, fallback_model="gemini-3.5-flash-lite", fallback_verified=True)


class ModelCase(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        provider_router.invalidate_role_cache()
        self.addCleanup(provider_router.invalidate_role_cache)
        provider_router.upsert_provider("p", "openai_compat", "P", base_url="https://p.test")
        provider_router.upsert_model("claude-x", "p", "claude-x", {"max_output_tokens": 4000, "vision": True})
        provider_router.upsert_model("text-only", "p", "text-only", {"vision": False})
        provider_router.upsert_provider("off", "openai_compat", "Off", base_url="https://o.test", enabled=False)
        provider_router.upsert_model("off-model", "off")


class RoutingTests(ModelCase):
    def test_no_override_leaves_the_route_alone(self):  # C13-06
        original = route()
        self.assertIs(provider_router.apply_conversation_model(original, None), original)
        self.assertIs(provider_router.apply_conversation_model(original, ""), original)

    def test_a_registered_model_replaces_the_route_model_without_a_stale_fallback(self):  # C13-06
        routed = provider_router.apply_conversation_model(route(), "claude-x")
        self.assertEqual((routed.model, routed.fallback_model, routed.fallback_verified), ("claude-x", None, False))
        self.assertIn("[model:override]", routed.route_reason)
        self.assertEqual(routed.max_output_tokens, 4000)  # dijepit ke kapabilitas model

    def test_builtin_gemini_models_are_valid_overrides(self):  # C13-06
        self.assertEqual(provider_router.apply_conversation_model(route(), BUILTIN).model, BUILTIN)

    def test_unknown_removed_or_disabled_models_are_ignored(self):  # C13-06
        original = route()
        for model in ("tidak-ada", "off-model", "../x", 5):
            self.assertIs(provider_router.apply_conversation_model(original, model), original, model)

    def test_image_turns_skip_an_override_that_cannot_see_images(self):  # C13-06
        original = route()
        self.assertIs(provider_router.apply_conversation_model(original, "text-only", has_image=True), original)
        self.assertEqual(provider_router.apply_conversation_model(original, "text-only", has_image=False).model, "text-only")
        self.assertEqual(provider_router.apply_conversation_model(original, "claude-x", has_image=True).model, "claude-x")

    def test_availability_lists_registered_and_builtin_models(self):  # C13-06
        ids = {item["id"] for item in provider_router.selectable_models()}
        self.assertTrue({"claude-x", "text-only", BUILTIN} <= ids)
        self.assertNotIn("off-model", ids)  # provider dimatikan


class ApiTests(ModelCase):
    def setUp(self):
        super().setUp()
        self.client = TestClient(main.app)
        self.a = chat_data.create_conversation()["id"]
        self.b = chat_data.create_conversation()["id"]

    def put(self, conversation, model):
        return self.client.put(f"/api/conversations/{conversation}/model", json={"model": model})

    def test_column_defaults_to_null(self):  # C13-06
        self.assertIsNone(db.row("SELECT model_override FROM conversations WHERE id = ?", (self.a,))["model_override"])

    def test_override_applies_only_to_the_conversation_it_was_set_on(self):  # C13-06
        self.assertEqual(self.put(self.a, "claude-x").status_code, 200)
        from conversations import get_or_create_conversation

        self.assertEqual(get_or_create_conversation(self.a)["model_override"], "claude-x")
        self.assertIsNone(get_or_create_conversation(self.b)["model_override"])
        self.assertEqual(self.client.get(f"/api/conversations/{self.b}/model").json()["model"], None)

    def test_changing_the_model_warns_that_the_cache_resets(self):  # C13-06
        first = self.put(self.a, "claude-x").json()
        self.assertEqual((first["model"], first["cache_reset"]), ("claude-x", True))
        same = self.put(self.a, "claude-x").json()
        self.assertFalse(same["cache_reset"])
        cleared = self.put(self.a, None).json()
        self.assertEqual((cleared["model"], cleared["cache_reset"]), (None, True))
        self.assertFalse(self.put(self.a, None).json()["cache_reset"])

    def test_unknown_models_are_rejected_and_nothing_changes(self):  # C13-06
        self.put(self.a, "claude-x")
        bad = self.put(self.a, "model-ngawur")
        self.assertEqual((bad.status_code, bad.json()["detail"]["code"]), (400, "unknown_model"))
        self.assertEqual(self.put(self.a, "off-model").status_code, 400)
        self.assertEqual(self.client.get(f"/api/conversations/{self.a}/model").json()["model"], "claude-x")

    def test_validation_and_missing_conversations(self):  # C13-06
        self.assertEqual(self.put("nope", "claude-x").status_code, 404)
        self.assertEqual(self.client.get("/api/conversations/nope/model").status_code, 404)
        self.assertEqual(self.client.put(f"/api/conversations/{self.a}/model", json={"model": 5}).status_code, 422)
        self.assertEqual(self.client.put(f"/api/conversations/{self.a}/model", json={"model": "x" * 200}).status_code, 422)
        self.assertEqual(self.client.put(f"/api/conversations/{self.a}/model", json={"model": "a", "extra": 1}).status_code, 422)

    def test_get_lists_what_can_be_chosen_and_changes_are_audited(self):  # C13-06
        self.put(self.a, "claude-x")
        listing = self.client.get(f"/api/conversations/{self.a}/model").json()
        self.assertEqual(listing["model"], "claude-x")
        self.assertTrue({"claude-x", BUILTIN} <= {item["id"] for item in listing["available"]})
        entry = audit.recent(1, "conversation:model")[0]
        self.assertEqual(entry["decision"], "approved")
        self.assertIn("claude-x", str(entry["detail"]))


class PipelineTests(unittest.TestCase):
    def test_stream_response_applies_the_conversation_override_to_text_turns(self):  # C13-06
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        conversation_id = str(uuid.UUID(int=88))
        text_route = RouteResult("GENERAL_CHAT", "LOW", "model-palsu", task_kind="TEXT")
        seen = {}

        def spy(route_arg, override, has_image=False):
            seen["args"] = (override, has_image)
            import dataclasses

            return dataclasses.replace(route_arg, model="model-override")

        used = {}

        def fake_stream(*args, **kwargs):
            used["model"] = kwargs.get("model")
            yield "Halo."

        with ExitStack() as stack:
            stack.enter_context(mock.patch.dict(os.environ, {"WORKS_DATA_DIR": tmp.name, "WORKS_FILES_DIR": "", "AI_CANARY_MODE": "all", "AI_FOLLOW_UP_CHIPS": "off", "AI_RESPONSE_TELEMETRY_ENABLED": "false"}))
            stack.enter_context(mock.patch.object(provider_router, "apply_conversation_model", spy))
            patches = {
                "classify_message": mock.Mock(return_value=text_route),
                "generate_agentic_stream": fake_stream,
                "get_recent_messages": mock.Mock(return_value=[]),
                "build_context": mock.Mock(return_value=ContextResult(recent_history=[])),
                "prefers_brief_for_user": mock.Mock(return_value=False),
                "list_conversation_files": mock.Mock(return_value=[]),
                "preferences_block_for": mock.Mock(return_value=""),
                "account_memory_enabled": mock.Mock(return_value=False),
                "set_ai_status": mock.Mock(return_value=True),
                "insert_message": lambda **kw: {"id": str(uuid.uuid4()), "created_at": "2026-10-07T12:00:00+00:00"},
                "touch_conversation": mock.Mock(),
                "schedule_summary_refresh": mock.Mock(),
                "_maybe_generate_title": mock.Mock(),
            }
            for name, replacement in patches.items():
                stack.enter_context(patch_main(name, replacement))

            async def run():
                return [
                    json.loads(frame.strip()[5:])
                    async for frame in stream_response._stream_chat_response(
                        message="Halo", conversation={"id": conversation_id, "running_summary": None, "model_override": "claude-x"},
                        user_name="Uji", file_refs=[], file_context=None, temporary_file_paths=[], incognito=False, client_history=[], protocol_version=2,
                    )
                ]

            asyncio.run(run())
        self.assertEqual(seen["args"], ("claude-x", False))
        self.assertEqual(used.get("model"), "model-override")


class InitialModelTests(ModelCase):
    """Model pilihan di halaman awal (14b.10a-R): field ``model`` pada pesan pertama menjadi override percakapan baru."""

    def prepare(self, **extra):
        args = dict(message="halo", conversation_id=None, incognito="false", history="[]", files=[], file_url=None, file_references=None,
                    user_name="Uji", repair_hint=None, x_response_protocol=None)
        args.update(extra)
        return stream_response._prepare_chat_stream(**args)

    def test_a_selectable_model_becomes_the_override_of_the_new_conversation(self):
        prepared = self.prepare(model="claude-x")
        self.assertEqual(prepared["conversation"]["model_override"], "claude-x")
        self.assertEqual(db.row("SELECT model_override FROM conversations WHERE id = ?", (prepared["conversation"]["id"],))["model_override"], "claude-x")

    def test_unknown_or_disabled_models_are_ignored(self):
        for model in ("tidak-ada", "off-model", "", None):
            prepared = self.prepare(model=model)
            self.assertIsNone(prepared["conversation"].get("model_override"), model)

    def test_an_existing_conversation_keeps_its_own_model(self):
        first = self.prepare()
        prepared = self.prepare(conversation_id=first["conversation"]["id"], model="claude-x")
        self.assertIsNone(prepared["conversation"].get("model_override"))

    def test_the_choice_is_audited(self):
        self.prepare(model="claude-x")
        rows = audit.recent(5, "conversation:model")
        self.assertEqual(len(rows), 1)


if __name__ == "__main__":
    unittest.main()
