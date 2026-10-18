"""Phase 265: daftar origin CORS — produksi tanpa localhost, dev tetap lengkap, env eksplisit menang."""

import os
import unittest
from unittest import mock

import config


class CorsResolutionTests(unittest.TestCase):
    def test_explicit_env_is_used_as_is(self) -> None:
        origins = config.resolve_cors_origins(" https://a.example , https://b.example ,", production=True)
        self.assertEqual(origins, ["https://a.example", "https://b.example"])
        self.assertEqual(config.resolve_cors_origins("http://localhost:1234", production=False), ["http://localhost:1234"])

    def test_production_default_has_no_localhost(self) -> None:
        with mock.patch("builtins.print"):
            origins = config.resolve_cors_origins("", production=True)
        self.assertTrue(origins)
        self.assertFalse([origin for origin in origins if "localhost" in origin or "127.0.0.1" in origin])
        self.assertIn("https://taskuhub.app", origins)

    def test_development_default_includes_localhost_and_production_origins(self) -> None:
        origins = config.resolve_cors_origins(None, production=False)
        self.assertIn("http://localhost:5173", origins)
        self.assertIn("https://taskuhub.app", origins)

    def test_production_detection(self) -> None:
        with mock.patch.dict(os.environ, {"RENDER": "true"}, clear=False):
            self.assertTrue(config.is_production_environment())
        with mock.patch.dict(os.environ, {"APP_ENV": "Production"}, clear=False):
            self.assertTrue(config.is_production_environment())
        with mock.patch.dict(os.environ, {}, clear=True):
            self.assertFalse(config.is_production_environment())


if __name__ == "__main__":
    unittest.main()
