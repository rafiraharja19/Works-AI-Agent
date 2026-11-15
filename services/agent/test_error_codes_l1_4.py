"""14b-L L1.4: kode galat stabil di frame error stream utama dan frame task_status (lihat docs/kode-galat.md)."""

from __future__ import annotations

import asyncio
import json
import unittest
from unittest import mock

from fastapi.testclient import TestClient

import main
import test_stream_offload as offload
from providers.errors import ProviderError
from run_manager import RunManager
from store import db
from store import tasks as task_store


def _frames(text: str) -> list[dict]:
    return [json.loads(line[5:]) for line in text.splitlines() if line.startswith("data:")]


class StreamErrorFrameCodeTests(unittest.TestCase):
    def _error_frame(self, classify_exc: Exception, ready: bool = True) -> dict:
        overrides = {"classify_message": mock.Mock(side_effect=classify_exc)}
        with offload._stream_patches(overrides), mock.patch.object(main, "ai_status_sweep_enabled", return_value=False), \
                mock.patch("routers.inbox.setup_status", return_value={"ready": ready}):
            with TestClient(main.app) as client:
                response = client.post("/api/chat/stream", data={"message": "halo", "incognito": "true"})
        return [f for f in _frames(response.text) if f["type"] == "error"][-1]

    def test_rate_limited(self) -> None:
        frame = self._error_frame(ProviderError("HTTP 429: SECRET", status=429, kind="quota"))
        self.assertEqual(frame["code"], "rate_limited")
        self.assertNotIn("SECRET", frame["message"])

    def test_provider_unavailable(self) -> None:
        self.assertEqual(self._error_frame(ProviderError("x", status=503))["code"], "provider_unavailable")

    def test_provider_unconfigured_wins(self) -> None:
        self.assertEqual(self._error_frame(ProviderError("x", status=429, kind="quota"), ready=False)["code"], "provider_unconfigured")

    def test_unknown(self) -> None:
        self.assertEqual(self._error_frame(RuntimeError("bug"))["code"], "unknown")

    def test_http_exception_keeps_its_own_code(self) -> None:
        import gemini_client

        failing = mock.Mock(side_effect=gemini_client.ImageGenerationError("Semua model gambar gagal"))
        route = offload.RouteResult("GENERAL_CHAT", "LOW", "gemini-3.1-flash-lite", task_kind="IMAGE_GEN")
        with offload._stream_patches({"generate_image": failing, "classify_message": mock.Mock(return_value=route)}), \
                mock.patch.object(main, "ai_status_sweep_enabled", return_value=False):
            with TestClient(main.app) as client:
                response = client.post("/api/chat/stream", data={"message": "gambar kucing", "incognito": "true"})
        error = [f for f in _frames(response.text) if f["type"] == "error"][-1]
        self.assertEqual(error["code"], "image_generation_unavailable")


class TaskStatusCodeTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self) -> None:
        db.reset(":memory:")
        self.addCleanup(db.close)
        self.manager = RunManager()
        self.addAsyncCleanup(self.manager.shutdown)

    async def _last(self, stream, **kwargs) -> dict:
        run = await self.manager.start("chat", stream.__aiter__(), **kwargs)
        await asyncio.wait_for(asyncio.shield(run.task), 2)
        return json.loads(run.events[-1][len("data: "):])

    async def test_budget_exceeded(self) -> None:
        async def slow():
            await asyncio.sleep(5)
            yield "data: {}\n\n"

        last = await self._last(slow(), seconds=0.05)
        self.assertEqual((last["status"], last["code"]), ("budget_exceeded", "budget_exceeded"))

    async def test_timeout_inside_stream(self) -> None:
        async def boom():
            raise TimeoutError("provider")
            yield  # pragma: no cover

        last = await self._last(boom())
        self.assertEqual((last["status"], last["code"]), ("failed", "timeout"))

    async def test_provider_error_inside_stream(self) -> None:
        async def boom():
            raise ProviderError("x", status=503)
            yield  # pragma: no cover

        with mock.patch("routers.inbox.setup_status", return_value={"ready": True}):
            last = await self._last(boom())
        self.assertEqual((last["status"], last["code"]), ("failed", "provider_unavailable"))

    async def test_cancelled(self) -> None:
        async def slow():
            await asyncio.sleep(5)
            yield "data: {}\n\n"

        run = await self.manager.start("chat", slow().__aiter__())
        await asyncio.sleep(0.02)
        self.manager.stop(run.id)
        await asyncio.wait_for(asyncio.shield(run.task), 2)
        self.assertEqual(json.loads(run.events[-1][len("data: "):])["code"], "cancelled")

    async def test_interrupted_on_replay_after_restart(self) -> None:
        task_store.create("old", "chat", "c1")
        task_store.mark_interrupted()
        chunks = []
        async for chunk in self.manager.subscribe("old", last_event_id=0):
            chunks.append(chunk)
        terminal = json.loads(chunks[-1].split("\n", 1)[1][len("data: "):])
        self.assertEqual((terminal["status"], terminal["code"]), ("interrupted", "interrupted"))


if __name__ == "__main__":
    unittest.main()
