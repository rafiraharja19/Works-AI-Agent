"""Konteks rute FastAPI dibangun sebelum backend siap, bukan pada permintaan pertama."""

from __future__ import annotations

import unittest
from unittest import mock

import fastapi.routing
from fastapi import APIRouter, FastAPI
from fastapi.testclient import TestClient

import main


def _app() -> FastAPI:
    inner = APIRouter()

    @inner.get("/b")
    def read_b() -> dict[str, int]:
        return {"b": 1}

    outer = APIRouter()
    outer.include_router(inner, prefix="/a")
    app = FastAPI()
    app.include_router(outer)
    return app


def _count_builds() -> mock._patch:
    real = fastapi.routing._IncludedRouter._build_effective_context
    return mock.patch.object(fastapi.routing._IncludedRouter, "_build_effective_context", autospec=True, side_effect=real)


class RoutePrebuildTests(unittest.TestCase):
    def test_first_request_builds_nothing(self) -> None:
        app = _app()
        with _count_builds() as builds:
            main._prebuild_route_contexts(app)
            self.assertGreater(builds.call_count, 0, "fungsi FastAPI tidak lagi membangun konteks")
            builds.reset_mock()
            self.assertEqual(TestClient(app).get("/a/b").json(), {"b": 1})
            self.assertEqual(builds.call_count, 0)

    def test_missing_fastapi_function_only_logs(self) -> None:
        with mock.patch.object(fastapi.routing, "iter_route_contexts", create=True), self.assertLogs(main.logger, "WARNING"):
            del fastapi.routing.iter_route_contexts
            main._prebuild_route_contexts(_app())

    def test_lifespan_prebuilds_before_ready(self) -> None:
        with mock.patch.object(main, "_prebuild_route_contexts") as prebuild, mock.patch.object(main.store_db, "connection", side_effect=RuntimeError("stop")):
            with self.assertRaises(RuntimeError), TestClient(main.app):
                pass
        prebuild.assert_called_once_with(main.app)


if __name__ == "__main__":
    unittest.main()
