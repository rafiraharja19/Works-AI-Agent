"""Tes Fase 31b.2: rantai N model lintas provider, skip breaker/kunci, invarian pasca-delta, /model K31b-2, resume, clamp token, dan jalur legacy vs non-legacy."""

from __future__ import annotations

import unittest
from types import SimpleNamespace
from unittest import mock

import gemini_client
import key_pool
import model_health
import model_registry
import provider_admin
import provider_router
import resume_guard
import subagents
from providers.base import Delta, GenerateResult, ProviderAdapter, TurnRequest
from providers.errors import ProviderError
from schemas import RouteResult
from store import db


def _text_delta(text: str) -> Delta:
    return Delta(
        text=text,
        parts=[{"type": "text", "text": text}],
        raw=SimpleNamespace(usage_metadata=None, model_version="m"),
    )


def _thought_delta(thought: str) -> Delta:
    return Delta(
        text="",
        thought=thought,
        parts=[],
        raw=SimpleNamespace(usage_metadata=None, model_version="m"),
    )


def _tool_delta(name: str = "ping") -> Delta:
    return Delta(
        text="",
        parts=[{"type": "tool_call", "id": "c1", "name": name, "args": {}}],
        raw=SimpleNamespace(usage_metadata=None, model_version="m"),
    )


class ScriptedAdapter(ProviderAdapter):
    """Adapter palsu yang mencatat panggilan (model, max_output_tokens) dan menjalankan skenario deterministik."""

    def __init__(self, name: str, script: dict[str, list], calls: list[tuple[str, str, int | None]]) -> None:
        self.name = name
        self._script = script
        self._calls = calls

    def stream(self, request: TurnRequest):
        self._calls.append((self.name, request.model, request.max_output_tokens))
        queue = self._script.get(request.model)
        if not queue:
            raise AssertionError(f"panggilan tak terduga: {self.name}:{request.model}")
        behavior = queue.pop(0) if len(queue) > 1 else queue[0]
        if isinstance(behavior, BaseException):
            raise behavior
        if callable(behavior):
            yield from behavior()
            return
        yield from behavior

    def generate(self, request: TurnRequest) -> GenerateResult:
        self._calls.append((self.name, request.model, request.max_output_tokens))
        queue = self._script.get(request.model)
        if not queue:
            raise AssertionError(f"panggilan generate tak terduga: {self.name}:{request.model}")
        behavior = queue.pop(0) if len(queue) > 1 else queue[0]
        if isinstance(behavior, BaseException):
            raise behavior
        return GenerateResult(text=str(behavior), raw=SimpleNamespace(usage_metadata=None))

    def embed(self, model: str, texts: list[str], dimensions: int) -> list[list[float]]:
        raise NotImplementedError


def _broken_after(deltas: list[Delta], exc: BaseException):
    def gen():
        for d in deltas:
            yield d
        raise exc

    return gen


class FallbackChainBase(unittest.TestCase):
    def setUp(self) -> None:
        db.reset(":memory:")
        self.addCleanup(db.close)
        provider_router.invalidate_role_cache()
        self.addCleanup(provider_router.invalidate_role_cache)
        model_health.reset_memory()
        key_pool.reset_memory()
        self.addCleanup(model_health.reset_memory)
        self.addCleanup(key_pool.reset_memory)
        self.original_sleep = gemini_client.TRANSIENT_RETRY_DELAY_SECONDS
        gemini_client.TRANSIENT_RETRY_DELAY_SECONDS = 0
        self.addCleanup(setattr, gemini_client, "TRANSIENT_RETRY_DELAY_SECONDS", self.original_sleep)

    def _register_three_providers(self) -> None:
        provider_router.upsert_provider("gem", "gemini", "Gemini", api_key_ref="env:GEM_K")
        provider_router.upsert_provider("ant", "anthropic", "Anthropic", base_url="https://ant.test", api_key_ref="env:ANT_K")
        provider_router.upsert_provider("oai", "openai_compat", "OpenAI", base_url="https://oai.test/v1", api_key_ref="env:OAI_K")
        provider_router.upsert_model("gem-1", "gem", capabilities={"max_output_tokens": 65536, "vision": True})
        provider_router.upsert_model("ant-2", "ant", capabilities={"max_output_tokens": 16384, "vision": True})
        provider_router.upsert_model("oai-3", "oai", capabilities={"max_output_tokens": 4096, "vision": True})
        provider_router.upsert_model("oai-4", "oai", capabilities={"max_output_tokens": 8192, "vision": False})

    def _patch_adapters(self, mapping: dict[str, ProviderAdapter]):
        def fake_adapter(model_id: str = ""):
            return mapping[model_id]

        return mock.patch.object(gemini_client, "_adapter", side_effect=fake_adapter)


class RouteResultSyncTests(FallbackChainBase):
    def test_route_result_syncs_fallback_model_and_fallback_models(self) -> None:
        r1 = RouteResult("CHAT", "LOW", "m1", fallback_models=("m2", "m3", "m2", "m1"))
        self.assertEqual(r1.fallback_models, ("m2", "m3"))
        self.assertEqual(r1.fallback_model, "m2")

        r2 = RouteResult("CHAT", "LOW", "m1", fallback_model="m2")
        self.assertEqual(r2.fallback_models, ("m2",))
        self.assertEqual(r2.fallback_model, "m2")

        r3 = RouteResult("CHAT", "LOW", "m1", fallback_model="m1")
        self.assertEqual(r3.fallback_models, ())
        self.assertIsNone(r3.fallback_model)

    def test_role_override_preserves_full_n_model_chain(self) -> None:
        self._register_three_providers()
        provider_router.set_role_route("agent_step", ["gem-1", "ant-2", "oai-3", "oai-4"])
        routed = provider_router.apply_role_override(RouteResult("CHAT", "LOW", "legacy-m", max_output_tokens=8000))
        self.assertEqual(routed.model, "gem-1")
        self.assertEqual(routed.fallback_models, ("ant-2", "oai-3", "oai-4"))
        self.assertEqual(routed.fallback_model, "ant-2")


class CrossProviderChainTests(FallbackChainBase):
    def test_three_and_four_model_cross_provider_fallback_and_token_clamping(self) -> None:
        self._register_three_providers()
        calls: list[tuple[str, str, int | None]] = []
        script = {
            "gem-1": [ProviderError("rate limit", status=429, kind="quota")],
            "oai-3": [ProviderError("overloaded", status=503, kind="transient"), ProviderError("still down", status=503, kind="transient")],
            "ant-2": [[_text_delta("hello from anthropic")]],
            "oai-4": [[_text_delta("hello from fourth")]],
        }
        gem_a = ScriptedAdapter("gemini", script, calls)
        oai_a = ScriptedAdapter("openai_compat", script, calls)
        ant_a = ScriptedAdapter("anthropic", script, calls)
        mapping = {"gem-1": gem_a, "oai-3": oai_a, "ant-2": ant_a, "oai-4": oai_a}

        with self._patch_adapters(mapping):
            items = list(
                gemini_client.generate_agentic_stream(
                    contents=[{"role": "user", "text": "hai"}],
                    model="gem-1",
                    fallback_models=("oai-3", "ant-2"),
                    max_output_tokens=65536,
                    transient_retries=1,
                    tool_dispatcher=lambda *a: ({}, None),
                )
            )
        self.assertEqual("".join(i for i in items if isinstance(i, str)), "hello from anthropic")
        # Per-hop clamp: gem-1 -> 65536, oai-3 -> 4096 (retried once), ant-2 -> 16384 (tidak terjepit di 4096!).
        self.assertEqual(
            calls,
            [
                ("gemini", "gem-1", 65536),
                ("openai_compat", "oai-3", 4096),
                ("openai_compat", "oai-3", 4096),
                ("anthropic", "ant-2", 16384),
            ],
        )

        # Rantai 4 model sampai model ke-4
        calls.clear()
        script2 = {
            "gem-1": [ProviderError("429", status=429, kind="quota")],
            "ant-2": [ProviderError("404", status=404, kind="model_unavailable")],
            "oai-3": [ProviderError("401", status=401, kind="auth")],
            "oai-4": [[_text_delta("fourth wins")]],
        }
        mapping2 = {
            "gem-1": ScriptedAdapter("gemini", script2, calls),
            "ant-2": ScriptedAdapter("anthropic", script2, calls),
            "oai-3": ScriptedAdapter("openai_compat", script2, calls),
            "oai-4": ScriptedAdapter("openai_compat", script2, calls),
        }
        with self._patch_adapters(mapping2):
            items2 = list(
                gemini_client.generate_agentic_stream(
                    contents=[{"role": "user", "text": "hai"}],
                    model="gem-1",
                    system_instruction="sys",
                    fallback_models=("ant-2", "oai-3", "oai-4"),
                    max_output_tokens=32000,
                    transient_retries=0,
                    tool_dispatcher=lambda *a: ({}, None),
                )
            )
        self.assertEqual("".join(i for i in items2 if isinstance(i, str)), "fourth wins")
        self.assertEqual(
            calls,
            [
                ("gemini", "gem-1", 32000),
                ("anthropic", "ant-2", 16384),
                ("openai_compat", "oai-3", 4096),
                ("openai_compat", "oai-4", 8192),
            ],
        )

    def test_skips_open_breakers_and_exhausted_key_pools_without_network(self) -> None:
        self._register_three_providers()
        # gem-1: breaker open; ant-2: semua kunci cooldown; oai-3: sehat
        model_health.record_failure("gem-1", ProviderError("gone", status=404))
        key_pool.cooldown("ant", "env:ANT_K", 120.0)

        calls: list[tuple[str, str, int | None]] = []
        script = {
            "gem-1": [AssertionError("gem-1 tidak boleh dipanggil")],
            "ant-2": [AssertionError("ant-2 tidak boleh dipanggil")],
            "oai-3": [[_text_delta("healthy-hit")]],
        }
        mapping = {
            "gem-1": ScriptedAdapter("gemini", script, calls),
            "ant-2": ScriptedAdapter("anthropic", script, calls),
            "oai-3": ScriptedAdapter("openai_compat", script, calls),
        }
        with self._patch_adapters(mapping):
            items = list(
                gemini_client.generate_agentic_stream(
                    contents=[{"role": "user", "text": "hai"}],
                    model="gem-1",
                    fallback_models=("ant-2", "oai-3"),
                    tool_dispatcher=lambda *a: ({}, None),
                )
            )
        self.assertEqual("".join(i for i in items if isinstance(i, str)), "healthy-hit")
        self.assertEqual([m for _, m, _ in calls], ["oai-3"])

    def test_all_breakers_open_tries_earliest_open_once_then_stops(self) -> None:
        self._register_three_providers()
        now = 1_000_000.0
        with mock.patch.object(model_health, "_now", return_value=now):
            model_health.record_failure("gem-1", ProviderError("404", status=404))  # +900s -> 1000900
        with mock.patch.object(model_health, "_now", return_value=now - 500.0):
            model_health.record_failure("ant-2", ProviderError("404", status=404))  # +900s -> 1000400 (paling cepat!)
        with mock.patch.object(model_health, "_now", return_value=now - 100.0):
            model_health.record_failure("oai-3", ProviderError("404", status=404))  # +900s -> 1000800

        calls: list[tuple[str, str, int | None]] = []
        script = {
            "gem-1": [AssertionError("gem-1 tidak boleh dipanggil")],
            "ant-2": [[_text_delta("probe-recovered")]],
            "oai-3": [AssertionError("oai-3 tidak boleh dipanggil")],
        }
        mapping = {
            "gem-1": ScriptedAdapter("gemini", script, calls),
            "ant-2": ScriptedAdapter("anthropic", script, calls),
            "oai-3": ScriptedAdapter("openai_compat", script, calls),
        }
        with mock.patch.object(model_health, "_now", return_value=now), self._patch_adapters(mapping):
            items = list(
                gemini_client.generate_agentic_stream(
                    contents=[{"role": "user", "text": "hai"}],
                    model="gem-1",
                    fallback_models=("ant-2", "oai-3"),
                    tool_dispatcher=lambda *a: ({}, None),
                )
            )
        self.assertEqual("".join(i for i in items if isinstance(i, str)), "probe-recovered")
        self.assertEqual([m for _, m, _ in calls], ["ant-2"])

        # Kasus gagal pada percobaan tunggal semua-terbuka: langsung lempar, jangan pindah ke model terbuka lain.
        model_health.reset_for_provider("ant")
        with mock.patch.object(model_health, "_now", return_value=now - 500.0):
            model_health.record_failure("ant-2", ProviderError("404", status=404))
        calls.clear()
        fail_script = {
            "ant-2": [ProviderError("still broken", status=503, kind="transient")],
        }
        mapping_fail = {
            "gem-1": ScriptedAdapter("gemini", fail_script, calls),
            "ant-2": ScriptedAdapter("anthropic", fail_script, calls),
            "oai-3": ScriptedAdapter("openai_compat", fail_script, calls),
        }
        with mock.patch.object(model_health, "_now", return_value=now), self._patch_adapters(mapping_fail):
            with self.assertRaises(ProviderError):
                list(
                    gemini_client.generate_agentic_stream(
                        contents=[{"role": "user", "text": "hai"}],
                        model="gem-1",
                        fallback_models=("ant-2", "oai-3"),
                        transient_retries=1,
                        tool_dispatcher=lambda *a: ({}, None),
                    )
                )
        self.assertEqual([m for _, m, _ in calls], ["ant-2"])

    def test_no_retry_or_fallback_after_first_text_thought_or_tool_delta(self) -> None:
        self._register_three_providers()
        cases = [
            ("text", _text_delta("partial")),
            ("thought", _thought_delta("thinking...")),
            ("tool_call", _tool_delta("ping")),
        ]
        for label, first_delta in cases:
            with self.subTest(delta_kind=label):
                calls: list[tuple[str, str, int | None]] = []
                err = ProviderError("mid-stream boom", status=503, kind="transient")
                script = {
                    "gem-1": [_broken_after([first_delta], err)],
                    "ant-2": [AssertionError("dilarang fallback setelah delta pertama")],
                }
                mapping = {
                    "gem-1": ScriptedAdapter("gemini", script, calls),
                    "ant-2": ScriptedAdapter("anthropic", script, calls),
                }
                with self._patch_adapters(mapping):
                    with self.assertRaises(ProviderError) as caught:
                        list(
                            gemini_client.generate_agentic_stream(
                                contents=[{"role": "user", "text": "hai"}],
                                model="gem-1",
                                fallback_models=("ant-2",),
                                transient_retries=2,
                                tool_dispatcher=lambda *a: ({"ok": True}, None),
                            )
                        )
                self.assertIs(caught.exception, err)
                self.assertEqual([m for _, m, _ in calls], ["gem-1"])

    def test_iteration_stays_on_switched_model_with_remaining_chain(self) -> None:
        self._register_three_providers()
        from providers.tools import FunctionDeclaration, Tool

        tool = Tool(function_declarations=[FunctionDeclaration(name="ping", description="x", parameters={"type": "OBJECT", "properties": {}})])
        calls: list[tuple[str, str, int | None]] = []
        script = {
            "gem-1": [ProviderError("429", status=429, kind="quota")],
            "ant-2": [[_tool_delta("ping")], ProviderError("503", status=503, kind="transient")],
            "oai-3": [[_text_delta("done-by-oai")]],
        }
        mapping = {
            "gem-1": ScriptedAdapter("gemini", script, calls),
            "ant-2": ScriptedAdapter("anthropic", script, calls),
            "oai-3": ScriptedAdapter("openai_compat", script, calls),
        }
        dispatched: list[str] = []
        with self._patch_adapters(mapping):
            items = list(
                gemini_client.generate_agentic_stream(
                    contents=[{"role": "user", "text": "hai"}],
                    model="gem-1",
                    fallback_models=("ant-2", "oai-3"),
                    tools=[tool],
                    transient_retries=0,
                    tool_dispatcher=lambda name, _args: (dispatched.append(name) or {"ok": True}, None),
                )
            )
        self.assertEqual(dispatched, ["ping"])
        self.assertEqual("".join(i for i in items if isinstance(i, str)), "done-by-oai")
        # Iter 0: gem-1 gagal -> ant-2 (tool_call); Iter 1: tetap di ant-2 (tidak mundur ke gem-1) -> gagal -> oai-3.
        self.assertEqual([m for _, m, _ in calls], ["gem-1", "ant-2", "ant-2", "oai-3"])


class ConversationOverrideAndResumeTests(FallbackChainBase):
    def test_conversation_model_override_inherits_role_chain_and_filters_vision(self) -> None:
        self._register_three_providers()
        provider_router.set_role_route("agent_step", ["gem-1", "ant-2", "oai-3", "oai-4"])
        base = RouteResult("CHAT", "LOW", "gem-1", max_output_tokens=65536)

        overridden = provider_router.apply_conversation_model(base, "ant-2", has_image=False)
        self.assertEqual(overridden.model, "ant-2")
        self.assertEqual(overridden.fallback_models, ("gem-1", "oai-3", "oai-4"))
        self.assertEqual(overridden.fallback_model, "gem-1")
        self.assertEqual(overridden.max_output_tokens, 16384)

        vision_overridden = provider_router.apply_conversation_model(base, "ant-2", has_image=True)
        self.assertEqual(vision_overridden.model, "ant-2")
        # oai-4 punya vision=False sehingga harus disaring pada giliran bergambar.
        self.assertEqual(vision_overridden.fallback_models, ("gem-1", "oai-3"))
        self.assertEqual(vision_overridden.fallback_model, "gem-1")

        # role_models eksplisit menang atas DB.
        explicit = provider_router.apply_conversation_model(
            base, "oai-3", has_image=True, role_models=["oai-3", "oai-4", "gem-1", "gem-1"]
        )
        self.assertEqual(explicit.fallback_models, ("gem-1",))
        self.assertEqual(explicit.fallback_model, "gem-1")

    def test_resumable_state_persists_remaining_chain_and_resume_guard_validates_it(self) -> None:
        self._register_three_providers()
        from providers.tools import FunctionDeclaration, Tool

        ask_tool = Tool(
            function_declarations=[
                FunctionDeclaration(name="ask_user_question", description="ask", parameters={"type": "OBJECT", "properties": {}})
            ]
        )
        ask_delta = Delta(
            text="",
            parts=[{
                "type": "tool_call",
                "id": "q1",
                "name": "ask_user_question",
                "args": {
                    "questions": [{
                        "question": "Pilih opsi mana?",
                        "header": "Pilihan",
                        "multiSelect": False,
                        "options": [
                            {"label": "A", "description": "Opsi pertama"},
                            {"label": "B", "description": "Opsi kedua"},
                        ],
                    }]
                },
            }],
            raw=SimpleNamespace(usage_metadata=None, model_version="m"),
        )
        calls: list[tuple[str, str, int | None]] = []
        script = {
            "gem-1": [ProviderError("429", status=429, kind="quota")],
            "ant-2": [[ask_delta], ProviderError("429", status=429, kind="quota")],
            "oai-3": [ProviderError("503", status=503, kind="transient")],
            "oai-4": [[_text_delta("resumed-final")]],
        }
        mapping = {
            "gem-1": ScriptedAdapter("gemini", script, calls),
            "ant-2": ScriptedAdapter("anthropic", script, calls),
            "oai-3": ScriptedAdapter("openai_compat", script, calls),
            "oai-4": ScriptedAdapter("openai_compat", script, calls),
        }
        with self._patch_adapters(mapping):
            items = list(
                gemini_client.generate_agentic_stream(
                    contents=[{"role": "user", "text": "hai"}],
                    model="gem-1",
                    system_instruction="sys",
                    fallback_models=("ant-2", "oai-3", "oai-4"),
                    tools=[ask_tool],
                    transient_retries=0,
                    tool_dispatcher=lambda *a: ({}, None),
                )
            )
        paused = next(i for i in items if isinstance(i, tuple) and i[0] == "__paused__")
        state = paused[3]
        self.assertEqual(state["model"], "ant-2")
        self.assertEqual(state["fallback_models"], ["oai-3", "oai-4"])
        self.assertEqual(state["fallback_model"], "oai-3")

        validated = resume_guard.validate_resumable_state(state)
        self.assertEqual(validated["fallback_models"], ["oai-3", "oai-4"])

        # Tolak panjang > MAX_ROLE_MODELS, tipe salah, dan model tak dikenal.
        too_many = ["gem-1"] * (provider_admin.MAX_ROLE_MODELS + 1)
        for bad in (too_many, "ant-2", ["tidak-terdaftar"], [123]):
            with self.subTest(bad=bad):
                with self.assertRaises(ValueError):
                    resume_guard.validate_resumable_state({**state, "fallback_models": bad})

        # Tepat MAX_ROLE_MODELS diterima.
        max_ok = ["gem-1"] * provider_admin.MAX_ROLE_MODELS
        self.assertEqual(resume_guard.validate_resumable_state({**state, "fallback_models": max_ok})["fallback_models"], max_ok)

        # Resume lanjut dari ant-2 -> oai-3 -> oai-4 tanpa mengulang gem-1.
        calls.clear()
        with self._patch_adapters(mapping):
            resumed = list(
                gemini_client.resume_agentic_stream(
                    resumable_state=validated,
                    function_response={"answers": [{"question": "Pilih opsi mana?", "selected": ["A"]}]},
                    tool_dispatcher=lambda *a: ({}, None),
                    tools=[ask_tool],
                    transient_retries=0,
                )
            )
        self.assertEqual("".join(i for i in resumed if isinstance(i, str)), "resumed-final")
        self.assertEqual([m for _, m, _ in calls], ["ant-2", "oai-3", "oai-4"])

        # Rantai kosong (exhausted) di resumable_state tidak menyisipkan fallback lama.
        exhausted_state = resume_guard.validate_resumable_state(
            {**validated, "fallback_models": [], "fallback_model": "gem-1"}
        )
        calls.clear()
        fail_only = {"ant-2": [ProviderError("429", status=429, kind="quota")]}
        with self._patch_adapters({"ant-2": ScriptedAdapter("anthropic", fail_only, calls)}):
            with self.assertRaises(ProviderError):
                list(
                    gemini_client.resume_agentic_stream(
                        resumable_state=exhausted_state,
                        function_response={"answers": [{"question": "Pilih opsi mana?", "selected": ["A"]}]},
                        tool_dispatcher=lambda *a: ({}, None),
                        tools=[ask_tool],
                        transient_retries=0,
                    )
                )
        self.assertEqual([m for _, m, _ in calls], ["ant-2"])


class LegacyVsNonLegacyTests(FallbackChainBase):
    def test_non_legacy_with_role_routes_never_injects_gemini_fallback_chain(self) -> None:
        self._register_three_providers()
        provider_router.set_role_route("agent_step", ["ant-2", "oai-3"])
        calls: list[tuple[str, str, int | None]] = []
        script = {"ant-2": [ProviderError("503", status=503, kind="transient")]}
        mapping = {"ant-2": ScriptedAdapter("anthropic", script, calls)}
        with self._patch_adapters(mapping):
            with self.assertRaises(gemini_client.GeminiUnavailableError):
                gemini_client.generate(
                    contents=[{"role": "user", "text": "hai"}],
                    model="ant-2",
                    fallback_models=None,
                    raise_on_failure=True,
                )
        # Tidak ada gemini-3.5-flash / gemini-3.6-flash / gemini-3.5-flash-lite disisipkan.
        self.assertEqual([m for _, m, _ in calls], ["ant-2"])

    def test_legacy_mode_uses_registry_fallback_chain(self) -> None:
        calls: list[tuple[str, str, int | None]] = []
        first_fb = model_registry.FALLBACK_CHAIN[0]
        script = {
            "legacy-m": [ProviderError("503", status=503, kind="transient")],
            first_fb: ["legacy-ok"],
        }
        mapping = {
            "legacy-m": ScriptedAdapter("gemini", script, calls),
            first_fb: ScriptedAdapter("gemini", script, calls),
        }
        with self._patch_adapters(mapping):
            answer = gemini_client.generate(
                contents=[{"role": "user", "text": "hai"}],
                model="legacy-m",
                fallback_models=None,
                routing_mode="legacy",
                raise_on_failure=True,
            )
        self.assertEqual(answer, "legacy-ok")
        self.assertEqual([m for _, m, _ in calls], ["legacy-m", first_fb])

    def test_subagent_forwards_full_fallback_chain(self) -> None:
        self._register_three_providers()
        provider_router.set_role_route("subagent", ["gem-1", "ant-2", "oai-3", "oai-4"])
        subagents.store.ensure_defaults()
        profile = subagents.store.get_profile("peneliti")
        self.assertEqual(subagents.choose_model_chain(profile), ("gem-1", ("ant-2", "oai-3", "oai-4")))
        self.assertEqual(subagents.choose_models(profile), ("gem-1", "ant-2"))

        seen: list[tuple[str, str | None, tuple[str, ...]]] = []

        def fake_runner(**kwargs):
            seen.append((kwargs["model"], kwargs["fallback_model"], tuple(kwargs.get("fallback_models") or ())))
            yield "ok"

        import run_context

        outcome = subagents.run_subagent(profile, "uji rantai", run_context.RunContext(), runner=fake_runner)
        self.assertEqual(outcome["status"], "completed")
        self.assertEqual(seen, [("gem-1", "ant-2", ("ant-2", "oai-3", "oai-4"))])


if __name__ == "__main__":
    unittest.main()
