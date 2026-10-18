"""Contract test Gemini client memakai fake SDK response, tanpa jaringan."""

import sys
import types as module_types
import unittest
from types import SimpleNamespace
from unittest.mock import patch


class FakePart:
    @classmethod
    def from_text(cls, *, text):
        return SimpleNamespace(text=text)


class FakeContent:
    def __init__(self, *, role, parts):
        self.role = role
        self.parts = parts


class FakeGenerateContentConfig:
    def __init__(self, **kwargs):
        for key, value in kwargs.items():
            setattr(self, key, value)


google_module = module_types.ModuleType("google")
genai_module = module_types.ModuleType("google.genai")
genai_module.Client = lambda **_kwargs: SimpleNamespace(models=None)
genai_module.types = SimpleNamespace(
    Content=FakeContent,
    Part=FakePart,
    GenerateContentConfig=FakeGenerateContentConfig,
)
google_module.genai = genai_module

config_module = module_types.ModuleType("config")
config_module.GEMINI_API_KEY = "test-gemini-key"

from response_telemetry import ResponseTelemetry

# Impor salinan privat agar SDK palsu berlaku walau modul aplikasi sudah dicache.
# patch.dict memulihkan seluruh cache, termasuk modul gemini_client sebelumnya.
with patch.dict(
    sys.modules,
    {"google": google_module, "google.genai": genai_module, "config": config_module},
):
    sys.modules.pop("gemini_client", None)
    import gemini_client


def response_chunk(text, finish_reason="STOP", model_version="actual-model"):
    return SimpleNamespace(
        text=text,
        model_version=model_version,
        usage_metadata=SimpleNamespace(
            prompt_token_count=12,
            candidates_token_count=8,
            total_token_count=20,
            thoughts_token_count=None,
            cached_content_token_count=None,
            tool_use_prompt_token_count=None,
        ),
        candidates=[
            SimpleNamespace(
                finish_reason=finish_reason,
                content=None,
            )
        ],
    )


class FakeModels:
    def __init__(self, streams=None, response=None):
        self.streams = streams or {}
        self.response = response
        self.calls = []

    def generate_content_stream(self, *, model, contents, config):
        del contents, config
        self.calls.append(model)
        result = self.streams[model]
        if isinstance(result, BaseException):
            raise result
        return iter(result)

    def generate_content(self, *, model, contents, config):
        del contents
        self.calls.append((model, getattr(config, "max_output_tokens", None)))
        if isinstance(self.response, BaseException):
            raise self.response
        return self.response


class GeminiClientTelemetryTests(unittest.TestCase):
    def setUp(self):
        self.original_client = gemini_client.client

    def tearDown(self):
        gemini_client.client = self.original_client

    def test_stream_fallback_sebelum_token_pertama_tercatat(self):
        primary = "primary-model"
        fallback = gemini_client.FALLBACK_MODELS[0]
        models = FakeModels(
            streams={
                primary: RuntimeError("primary unavailable"),
                fallback: [response_chunk("jawaban")],
            }
        )
        gemini_client.client = SimpleNamespace(models=models)
        telemetry = ResponseTelemetry(enabled=False)

        output = "".join(
            gemini_client.generate_stream(
                contents=[{"role": "user", "text": "uji"}],
                model=primary,
                telemetry=telemetry,
            )
        )
        telemetry.mark_final(output)
        payload = telemetry.to_payload()

        self.assertEqual(output, "jawaban")
        self.assertTrue(payload["fallback_used"])
        self.assertEqual(len(payload["attempts"]), 2)
        self.assertEqual(payload["attempts"][0]["status"], "error")
        self.assertEqual(payload["attempts"][1]["finish_reason"], "STOP")

    def test_stream_gagal_setelah_partial_tidak_mencampur_fallback(self):
        class PartialFailure:
            def __iter__(self):
                yield response_chunk("sebagian", finish_reason=None)
                raise ConnectionError("putus")

        primary = "primary-model"
        models = FakeModels(streams={primary: PartialFailure()})
        gemini_client.client = SimpleNamespace(models=models)
        telemetry = ResponseTelemetry(enabled=False)

        with self.assertRaises(ConnectionError):
            list(
                gemini_client.generate_stream(
                    contents=[{"role": "user", "text": "uji"}],
                    model=primary,
                    telemetry=telemetry,
                )
            )

        payload = telemetry.to_payload()
        self.assertEqual(models.calls, [primary])
        self.assertEqual(payload["attempts"][0]["status"], "interrupted")

    def test_diagnostic_budget_opt_in_tidak_mengubah_default(self):
        models = FakeModels(response=response_chunk("hasil"))
        gemini_client.client = SimpleNamespace(models=models)

        default_output = gemini_client._generate_once(
            contents=[{"role": "user", "text": "uji"}],
            model="model-a",
        )
        diagnostic_output = gemini_client._generate_once(
            contents=[{"role": "user", "text": "uji"}],
            model="model-a",
            max_output_tokens=512,
        )

        self.assertEqual(default_output, "hasil")
        self.assertEqual(diagnostic_output, "hasil")
        self.assertEqual(models.calls, [("model-a", None), ("model-a", 512)])


if __name__ == "__main__":
    unittest.main(verbosity=2)
