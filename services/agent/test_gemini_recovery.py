"""Tes recovery Phase 5: batas attempt, fallback satu model, dan larangan replay (tanpa jaringan).

Jalankan: python -m unittest test_gemini_recovery (dari Backend/ai)
"""

import sys
import types as module_types
import unittest
from types import SimpleNamespace
from unittest.mock import patch

config_module = module_types.ModuleType("config")
config_module.GEMINI_API_KEY = "test-gemini-key"

from google.genai import types  # noqa: E402

from response_telemetry import ResponseTelemetry  # noqa: E402
import key_pool  # noqa: E402
import model_health  # noqa: E402

# Konfigurasi palsu hanya berlaku selama impor modul yang diuji.
with patch.dict(sys.modules, {"config": config_module}):
    import gemini_client  # noqa: E402

PRIMARY = "model-primary"
ALT = "model-alt"

TOOL = types.Tool(
    function_declarations=[
        types.FunctionDeclaration(name="side_effect", description="x", parameters={"type": "OBJECT", "properties": {}})
    ]
)


class StatusError(Exception):
    def __init__(self, code, message="boom"):
        super().__init__(f"{code} {message}")
        self.code = code


def text_chunk(text):
    return SimpleNamespace(
        text=text,
        candidates=[SimpleNamespace(content=None, finish_reason="STOP")],
        usage_metadata=None,
        model_version="m",
    )


def call_chunk():
    part = types.Part.from_function_call(name="side_effect", args={})
    return SimpleNamespace(
        text=None,
        candidates=[SimpleNamespace(content=types.Content(role="model", parts=[part]), finish_reason=None)],
        usage_metadata=None,
        model_version="m",
    )


def broken_after(chunks, exc):
    def gen():
        for chunk in chunks:
            yield chunk
        raise exc

    return gen()


class FakeModels:
    """`script[model]` = daftar perilaku per panggilan: Exception (dilempar saat panggil),
    list chunk, atau generator."""

    def __init__(self, script):
        self.script = {k: list(v) for k, v in script.items()}
        self.calls = []

    def generate_content_stream(self, *, model, contents, config):
        self.calls.append(model)
        behaviors = self.script[model]
        behavior = behaviors.pop(0) if len(behaviors) > 1 else behaviors[0]
        if isinstance(behavior, BaseException):
            raise behavior
        return iter(behavior) if isinstance(behavior, list) else behavior


class RecoveryTests(unittest.TestCase):
    def setUp(self):
        self.original_client = gemini_client.client
        self.original_sleep = gemini_client.TRANSIENT_RETRY_DELAY_SECONDS
        gemini_client.TRANSIENT_RETRY_DELAY_SECONDS = 0
        self.dispatched = []
        key_pool.reset("gemini")
        model_health.reset_for_provider("gemini")

    def tearDown(self):
        gemini_client.client = self.original_client
        gemini_client.TRANSIENT_RETRY_DELAY_SECONDS = self.original_sleep
        key_pool.reset("gemini")
        model_health.reset_for_provider("gemini")

    def run_stream(self, script, *, fallback=ALT, retries=1, tools=None, telemetry=None, patient=0.0, items_out=None):
        fake = FakeModels(script)
        gemini_client.client = SimpleNamespace(models=fake)

        def dispatcher(name, _args):
            self.dispatched.append(name)
            return {"ok": True}, None

        items = []
        error = None
        try:
            for item in gemini_client.generate_agentic_stream(
                contents=[{"role": "user", "text": "hi"}],
                model=PRIMARY,
                tool_dispatcher=dispatcher,
                tools=tools,
                telemetry=telemetry,
                fallback_model=fallback,
                transient_retries=retries,
                patient_window_seconds=patient,
            ):
                items.append(item)
        except Exception as exc:  # noqa: BLE001
            error = exc
        if items_out is not None:
            items_out.extend(items)
        text = "".join(i for i in items if isinstance(i, str))
        return fake, text, error

    # --- klasifikasi ---
    def test_classify_error(self):
        self.assertEqual(gemini_client.classify_error(StatusError(429)), "quota")
        self.assertEqual(gemini_client.classify_error(StatusError(503)), "transient")
        self.assertEqual(gemini_client.classify_error(StatusError(500)), "transient")
        self.assertEqual(gemini_client.classify_error(TimeoutError("x")), "transient")
        self.assertEqual(gemini_client.classify_error(StatusError(400)), "permanent")
        self.assertEqual(gemini_client.classify_error(ValueError("bad")), "permanent")

    # --- retry model yang sama ---
    def test_transient_error_retries_same_model_once_then_succeeds(self):
        fake, text, error = self.run_stream({PRIMARY: [StatusError(503), [text_chunk("ok")]], ALT: [[text_chunk("alt")]]})
        self.assertIsNone(error)
        self.assertEqual(text, "ok")
        self.assertEqual(fake.calls, [PRIMARY, PRIMARY])

    def test_second_transient_error_moves_to_single_alternative(self):
        fake, text, error = self.run_stream(
            {PRIMARY: [StatusError(503), StatusError(503)], ALT: [[text_chunk("alt")]]}
        )
        self.assertIsNone(error)
        self.assertEqual(text, "alt")
        self.assertEqual(fake.calls, [PRIMARY, PRIMARY, ALT])

    def test_too_large_or_missing_model_moves_to_the_alternative_without_retrying(self):
        for code in (413, 404):
            fake, text, error = self.run_stream({PRIMARY: [StatusError(code)], ALT: [[text_chunk("alt")]]})
            self.assertIsNone(error)
            self.assertEqual(text, "alt")
            self.assertEqual(fake.calls, [PRIMARY, ALT])
        model_health.reset(PRIMARY)
        fake, _text, error = self.run_stream({PRIMARY: [StatusError(400)], ALT: [[text_chunk("alt")]]})
        self.assertIsNotNone(error)
        self.assertEqual(fake.calls, [PRIMARY])

    def test_quota_error_skips_same_model_retry(self):
        fake, text, error = self.run_stream({PRIMARY: [StatusError(429)], ALT: [[text_chunk("alt")]]})
        self.assertIsNone(error)
        self.assertEqual(text, "alt")
        self.assertEqual(fake.calls, [PRIMARY, ALT])

    def test_permanent_error_neither_retries_nor_falls_back(self):
        fake, _text, error = self.run_stream({PRIMARY: [StatusError(400)], ALT: [[text_chunk("alt")]]})
        self.assertIsInstance(error, StatusError)
        self.assertEqual(fake.calls, [PRIMARY])

    # --- batas attempt ---
    def test_alternative_failure_is_final_no_third_model(self):
        fake, _text, error = self.run_stream(
            {PRIMARY: [StatusError(503)], ALT: [StatusError(503), StatusError(503)]}
        )
        self.assertIsNotNone(error)
        # primary(1) + retry(1) + alternatif(1) + retry alternatif(1); tidak ada model ketiga
        self.assertEqual(set(fake.calls), {PRIMARY, ALT})
        self.assertLessEqual(len(fake.calls), 4)

    def test_no_fallback_configured_keeps_legacy_behaviour(self):
        fake, _text, error = self.run_stream({PRIMARY: [StatusError(503)]}, fallback=None, retries=0)
        self.assertIsInstance(error, StatusError)
        self.assertEqual(fake.calls, [PRIMARY])

    def test_fallback_equal_to_primary_is_ignored(self):
        fake, _text, error = self.run_stream({PRIMARY: [StatusError(429)]}, fallback=PRIMARY, retries=0)
        self.assertIsInstance(error, StatusError)
        self.assertEqual(fake.calls, [PRIMARY])

    # --- keluaran parsial ---
    def test_error_after_partial_output_is_not_retried(self):
        fake, text, error = self.run_stream(
            {PRIMARY: [broken_after([text_chunk("sebagian")], StatusError(503))], ALT: [[text_chunk("alt")]]}
        )
        self.assertIsInstance(error, StatusError)
        self.assertEqual(text, "sebagian")
        self.assertEqual(fake.calls, [PRIMARY])

    def test_partial_output_attempt_is_marked_partial_in_telemetry(self):
        telemetry = ResponseTelemetry(enabled=True)
        self.run_stream(
            {PRIMARY: [broken_after([text_chunk("sebagian")], StatusError(503))]}, telemetry=telemetry
        )
        payload = telemetry.to_payload()
        self.assertEqual(len(payload["attempts"]), 1)
        attempt = payload["attempts"][0]
        self.assertEqual(attempt["requested_model"], PRIMARY)
        self.assertNotEqual(attempt["status"], "in_progress")
        self.assertEqual(attempt["fallback"], False)

    def test_fallback_attempt_is_flagged_in_telemetry(self):
        telemetry = ResponseTelemetry(enabled=True)
        self.run_stream({PRIMARY: [StatusError(429)], ALT: [[text_chunk("alt")]]}, telemetry=telemetry)
        payload = telemetry.to_payload()
        self.assertTrue(payload["fallback_used"])
        self.assertEqual([a["requested_model"] for a in payload["attempts"]], [PRIMARY, ALT])
        self.assertEqual([a["fallback"] for a in payload["attempts"]], [False, True])

    # --- tool berefek samping tidak diulang ---
    def test_side_effect_tool_is_never_replayed_by_recovery(self):
        # Iterasi 1: function_call -> tool dieksekusi sekali. Iterasi 2: error transien lalu sukses.
        fake, text, error = self.run_stream(
            {PRIMARY: [[call_chunk()], StatusError(503), [text_chunk("selesai")]]},
            tools=[TOOL],
        )
        self.assertIsNone(error)
        self.assertEqual(text, "selesai")
        self.assertEqual(self.dispatched, ["side_effect"])
        self.assertEqual(fake.calls, [PRIMARY, PRIMARY, PRIMARY])

    def test_tool_error_free_path_does_not_touch_alternative(self):
        fake, text, error = self.run_stream({PRIMARY: [[text_chunk("langsung")]], ALT: [[text_chunk("alt")]]})
        self.assertIsNone(error)
        self.assertEqual(text, "langsung")
        self.assertEqual(fake.calls, [PRIMARY])


class PatientRetryTests(unittest.TestCase):
    def setUp(self):
        self.original_client = gemini_client.client
        self.original_interval = gemini_client.PATIENT_RETRY_INTERVAL_SECONDS
        gemini_client.PATIENT_RETRY_INTERVAL_SECONDS = 0.01
        self.dispatched = []
        key_pool.reset("gemini")
        model_health.reset_for_provider("gemini")

    def tearDown(self):
        gemini_client.client = self.original_client
        gemini_client.PATIENT_RETRY_INTERVAL_SECONDS = self.original_interval
        key_pool.reset("gemini")
        model_health.reset_for_provider("gemini")

    run_stream = RecoveryTests.run_stream

    def test_503_is_retried_until_success_and_signals_waits(self):
        items = []
        fake, text, error = self.run_stream(
            {PRIMARY: [StatusError(503), StatusError(503), StatusError(503), [text_chunk("ok")]]},
            fallback=None, retries=0, patient=5.0, items_out=items,
        )
        self.assertIsNone(error)
        self.assertEqual(text, "ok")
        self.assertEqual(fake.calls, [PRIMARY] * 4)
        waits = [i for i in items if isinstance(i, tuple) and i[0] == "__retry_wait__"]
        self.assertEqual([w[2] for w in waits], [1, 2, 3])
        self.assertTrue(all(w[1] == 0.01 for w in waits))

    def test_window_expires_then_raises(self):
        fake, _text, error = self.run_stream(
            {PRIMARY: [StatusError(503)]}, fallback=None, retries=0, patient=0.05,
        )
        self.assertIsInstance(error, StatusError)
        self.assertGreaterEqual(len(fake.calls), 1)

    def test_switches_to_fallback_after_two_failures(self):
        fake, text, error = self.run_stream(
            {PRIMARY: [StatusError(503)], ALT: [[text_chunk("alt")]]}, patient=5.0,
        )
        self.assertIsNone(error)
        self.assertEqual(text, "alt")
        self.assertEqual(fake.calls, [PRIMARY, PRIMARY, ALT])

    def test_permanent_error_is_never_waited(self):
        fake, _text, error = self.run_stream({PRIMARY: [StatusError(400)]}, fallback=None, patient=5.0)
        self.assertIsInstance(error, StatusError)
        self.assertEqual(fake.calls, [PRIMARY])

    def test_partial_output_is_not_retried(self):
        fake, text, error = self.run_stream(
            {PRIMARY: [broken_after([text_chunk("sebagian")], StatusError(503))]}, fallback=None, patient=5.0,
        )
        self.assertIsInstance(error, StatusError)
        self.assertEqual(text, "sebagian")
        self.assertEqual(fake.calls, [PRIMARY])

    def test_disabled_by_default_keeps_old_behaviour(self):
        items = []
        fake, _text, error = self.run_stream({PRIMARY: [StatusError(503)]}, fallback=None, retries=0, items_out=items)
        self.assertIsInstance(error, StatusError)
        self.assertEqual(fake.calls, [PRIMARY])
        self.assertFalse([i for i in items if isinstance(i, tuple)])


class NonStreamFallbackTests(unittest.TestCase):
    def setUp(self):
        self.original_client = gemini_client.client
        key_pool.reset("gemini")
        model_health.reset_for_provider("gemini")

    def tearDown(self):
        gemini_client.client = self.original_client
        key_pool.reset("gemini")
        model_health.reset_for_provider("gemini")

    def test_explicit_single_alternative_replaces_legacy_list(self):
        calls = []

        class Models:
            def generate_content(self, *, model, contents, config):
                calls.append((model, getattr(config, "max_output_tokens", None)))
                if model != ALT:
                    raise StatusError(503)
                return SimpleNamespace(text="dari-alt", candidates=[], usage_metadata=None, model_version="m")

        gemini_client.client = SimpleNamespace(models=Models())
        answer = gemini_client.generate(
            contents=[{"role": "user", "text": "hi"}],
            model=PRIMARY,
            max_output_tokens=2048,
            fallback_models=[ALT],
        )
        self.assertEqual(answer, "dari-alt")
        self.assertEqual([m for m, _ in calls], [PRIMARY, ALT])
        self.assertTrue(all(tokens == 2048 for _, tokens in calls))

    def test_empty_fallback_list_means_no_fallback(self):
        class Models:
            def generate_content(self, *, model, contents, config):
                raise StatusError(503)

        gemini_client.client = SimpleNamespace(models=Models())
        answer = gemini_client.generate(
            contents=[{"role": "user", "text": "hi"}], model=PRIMARY, fallback_models=[]
        )
        self.assertIn("ran into a problem", answer)


if __name__ == "__main__":
    unittest.main()
