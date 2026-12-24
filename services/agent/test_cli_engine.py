"""Fase 37.1 (K-24): kerangka mesin CLI netral vendor, diuji dengan mesin palsu (tanpa CLI asli, tanpa jaringan)."""

from __future__ import annotations

import ast
import asyncio
import json
import os
import sys
import unittest
from pathlib import Path
from unittest import mock

from fastapi.testclient import TestClient

import automation_pause
import main
import run_context
from cli_engine import auth_env, registry as registry_module, session_manager
from cli_engine.base import Availability, EngineCapabilities, EngineError, ModelInfo, SessionSpec
from cli_engine.events import EngineEvent, to_frames
from cli_engine.registry import Registry
from cli_engine.testing.contract import FAKE_SECRETS, EngineContract, set_enabled
from cli_engine.testing.fake_engine import FakeEngine
from cli_engine.transport.agent_sdk import env_overrides
from store import db
from tool_activity import ActivityTracker

PACKAGE = Path(__file__).parent / "cli_engine"


class FakeEngineContractTests(EngineContract, unittest.IsolatedAsyncioTestCase):
    def make_engine(self) -> FakeEngine:
        return FakeEngine()

    async def test_hard_stop_closes_only_full_access_sessions(self) -> None:
        await self.turn("hi", mode="full_access")
        await self.turn("hi", conversation="manual")
        with mock.patch.object(session_manager, "sessions", self.manager):
            await asyncio.to_thread(automation_pause.set_paused, True, channel="test")  # rute jeda jalan di thread lain
            await asyncio.sleep(0.2)
        self.assertEqual(list(self.manager._entries), ["manual"])


class RegistryTests(unittest.TestCase):
    def setUp(self) -> None:
        db.reset(":memory:")

    def test_application_registry_ships_empty(self) -> None:
        self.assertEqual(registry_module.registry.enabled(), [])

    def test_capability_flags_must_match_methods(self) -> None:
        for capabilities in (
            EngineCapabilities(permission_callback=True, resume=True, interrupt=True, list_models=True, fork=True),
            EngineCapabilities(permission_callback=True, resume=True, list_models=True),
        ):
            engine = FakeEngine()
            engine.capabilities = capabilities
            with self.assertRaises(ValueError):
                Registry().register(engine)

    def test_engine_without_permission_callback_cannot_be_enabled(self) -> None:
        engine = FakeEngine()
        registry = Registry()
        registry.register(engine)
        set_enabled("fake")
        self.assertTrue(registry.is_enabled("fake"))
        engine.capabilities = EngineCapabilities()
        self.assertFalse(registry.is_enabled("fake"))

    def test_session_spec_never_defaults_the_permission_mode(self) -> None:
        with self.assertRaises(TypeError):
            SessionSpec()  # type: ignore[call-arg]
        with self.assertRaises(TypeError):
            SessionSpec(mode="manual")  # type: ignore[call-arg]
        for mode, read_only in (("full", False), ("bypassPermissions", False), ("manual", None)):
            with self.assertRaises(EngineError):
                SessionSpec(mode=mode, read_only=read_only)


class EventTests(unittest.TestCase):
    def test_engine_output_taints_the_run_and_maps_to_chat_frames(self) -> None:
        token = run_context.set_current(run_context.RunContext(task_id="t1"))
        self.addCleanup(run_context._current.reset, token)
        tracker = ActivityTracker()
        self.assertEqual(to_frames(EngineEvent("usage", {}), tracker), [])
        self.assertIsNone(run_context.tainted_by())
        self.assertEqual(to_frames(EngineEvent("text_delta", {"text": "hi"}), tracker), [{"type": "token", "text": "hi"}])
        self.assertEqual(run_context.tainted_by(), "cli_engine")
        started = to_frames(EngineEvent("tool_started", {"call_id": "a", "name": "x", "kind": "shell", "input": {}}), tracker)
        self.assertEqual(started[0]["type"], "tool_activity")
        self.assertEqual(to_frames(EngineEvent("error", {"code": "engine_error"}), tracker), [{"type": "response_error", "code": "engine_error"}])

    def test_unknown_event_type_is_rejected(self) -> None:
        with self.assertRaises(ValueError):
            EngineEvent("shell_exec", {})


class AuthEnvTests(unittest.TestCase):
    def test_secrets_are_never_inherited_or_added(self) -> None:
        with mock.patch.dict(os.environ, FAKE_SECRETS):
            self.assertFalse({name.upper() for name in auth_env.child_env()} & set(FAKE_SECRETS))
            blanked = env_overrides(auth_env.child_env())
            for name in FAKE_SECRETS:
                self.assertEqual(blanked[name], "")
        for name in FAKE_SECRETS:
            with self.assertRaises(ValueError):
                auth_env.child_env({name: "x"})

    def test_framework_never_touches_cli_login_or_config_files(self) -> None:
        """Invarian 3: tidak ada kode yang membuka berkas atau menyebut lokasi login/konfigurasi CLI."""
        forbidden_calls = {"open", "read_text", "read_bytes", "write_text", "write_bytes"}
        forbidden_text = (".claude", ".codex", ".gemini", "auth.json", "credentials.json")
        for path in PACKAGE.rglob("*.py"):
            # Satu pengecualian (37.3): pemeriksa settings PROYEK membaca ``<cwd>/.claude/settings*.json``, bukan login atau konfigurasi pemilik.
            reads_project = path.name == "project_hooks.py"
            banned_calls = forbidden_calls - ({"open"} if reads_project else set())
            banned_text = tuple(item for item in forbidden_text if not (reads_project and item == ".claude"))
            for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
                if isinstance(node, ast.Call):
                    name = getattr(node.func, "id", getattr(node.func, "attr", ""))
                    self.assertNotIn(name, banned_calls, path.name)
                if isinstance(node, ast.Constant) and isinstance(node.value, str):
                    self.assertFalse([item for item in banned_text if item in node.value], path.name)


class EnginesApiTests(unittest.TestCase):
    TOKEN = "engines-test-token"

    def setUp(self) -> None:
        db.reset(":memory:")
        patcher = mock.patch.dict(os.environ, {"WORKS_API_TOKEN": self.TOKEN, "WORKS_DISABLE_LOCAL_ACCESS": ""})
        patcher.start()
        self.addCleanup(patcher.stop)
        self.client = TestClient(main.app, base_url="http://127.0.0.1")
        self.registry = Registry()
        patched = mock.patch("routers.engines.registry", self.registry)
        patched.start()
        self.addCleanup(patched.stop)

    def get(self):
        return self.client.get("/api/engines", headers={"Authorization": f"Bearer {self.TOKEN}"})

    def test_requires_the_local_token(self) -> None:
        self.assertEqual(self.client.get("/api/engines").status_code, 401)

    def test_lists_only_enabled_engines(self) -> None:
        self.registry.register(FakeEngine())
        self.assertEqual(self.get().json(), {"engines": []})
        set_enabled("fake")
        engine = self.get().json()["engines"][0]
        self.assertEqual(engine["id"], "fake")
        self.assertEqual(engine["availability"], {"installed": True, "version": "1.0.0", "signed_in": True, "reason": None})
        self.assertEqual([model["id"] for model in engine["models"]], ["fake-model"])

    def test_availability_reasons(self) -> None:
        set_enabled("fake")
        for engine, reason in ((FakeEngine(version="0.9.0"), "version_too_old"), (FakeEngine(binary=PACKAGE / "missing"), "not_installed")):
            self.registry._engines = {}
            self.registry.register(engine)
            self.assertEqual(self.get().json()["engines"][0]["availability"]["reason"], reason)

    def test_never_leaks_paths_or_secrets(self) -> None:
        class Leaky(FakeEngine):
            async def detect(self) -> Availability:
                return Availability(installed=True, version=sys.executable, reason="C:\\Users\\x")

            async def list_models(self) -> list[ModelInfo]:
                raise RuntimeError(FAKE_SECRETS["ANTHROPIC_API_KEY"])

        self.registry.register(Leaky())
        set_enabled("fake")
        body = json.dumps(self.get().json())
        for leak in ("Users", "python", "sk-ant"):
            self.assertNotIn(leak, body)


if __name__ == "__main__":
    unittest.main()
