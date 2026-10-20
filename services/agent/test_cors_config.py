"""Daftar origin CORS: default hanya renderer lokal, env eksplisit menang."""

import os
import unittest
from unittest import mock

import config


class CorsResolutionTests(unittest.TestCase):
    def test_explicit_env_is_used_as_is(self) -> None:
        origins = config.resolve_cors_origins(" https://a.example , https://b.example ,")
        self.assertEqual(origins, ["https://a.example", "https://b.example"])

    def test_default_is_local_renderer_only(self) -> None:
        for raw in (None, ""):
            origins = config.resolve_cors_origins(raw)
            self.assertIn("http://localhost:5173", origins)
            self.assertIn("app://works", origins)
            self.assertFalse([origin for origin in origins if origin.startswith("https://")])

    def test_production_detection(self) -> None:
        with mock.patch.dict(os.environ, {"RENDER": "true"}, clear=True):
            self.assertFalse(config.is_production_environment())
        with mock.patch.dict(os.environ, {"APP_ENV": "Production"}, clear=True):
            self.assertTrue(config.is_production_environment())


if __name__ == "__main__":
    unittest.main()
