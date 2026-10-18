"""Phase 275: executor I/O (asyncio.to_thread) berukuran eksplisit dan dilepas saat shutdown."""

import asyncio
import os
import threading
import unittest
from unittest import mock

_OFFLINE_ENV = {
    "SUPABASE_URL": "http://127.0.0.1:9",
    "SUPABASE_SERVICE_ROLE_KEY": "aaaa.bbbb.cccc",
    "GEMINI_API_KEY": "offline-dummy-key",
    "TAVILY_API_KEY": "",
}

# Impor modul asli tanpa membaca .env atau membangun klien layanan sungguhan.
with (
    mock.patch.dict(os.environ, _OFFLINE_ENV),
    mock.patch("dotenv.load_dotenv", return_value=False),
    mock.patch("supabase.create_client", return_value=mock.Mock(name="supabase_offline")),
    mock.patch("google.genai.Client", return_value=mock.Mock(name="gemini_offline")),
):
    import main


class PoolSizeTests(unittest.TestCase):
    def test_default_and_configured_sizes_are_clamped(self) -> None:
        cases = (("", 64), ("100", 100), ("2", 4), ("0", 4), ("-5", 4), ("999", 256), ("abc", 64), (" 32 ", 32))
        for raw, expected in cases:
            with self.subTest(raw=raw), mock.patch.dict(os.environ, {"ASYNC_THREAD_POOL_SIZE": raw}):
                self.assertEqual(main.io_pool_size(), expected)
        with mock.patch.dict(os.environ):
            os.environ.pop("ASYNC_THREAD_POOL_SIZE", None)
            self.assertEqual(main.io_pool_size(), 64)


class LifespanPoolTests(unittest.TestCase):
    def run_lifespan(self, size: str):
        async def run():
            with mock.patch.dict(os.environ, {"ASYNC_THREAD_POOL_SIZE": size, "RETENTION_SWEEP_ENABLED": "false"}), \
                    mock.patch.object(main, "sweep_enabled", return_value=False), \
                    mock.patch.object(main, "ai_status_sweep_enabled", return_value=False), \
                    mock.patch("ai_generated_sweeper.sweep_enabled", return_value=False):
                async with main.lifespan(main.app):
                    executor = asyncio.get_running_loop()._default_executor
                    name = await asyncio.to_thread(lambda: threading.current_thread().name)
                    workers = executor._max_workers
            return executor, name, workers

        return asyncio.run(run())

    def test_to_thread_uses_the_sized_executor_and_shutdown_releases_it(self) -> None:
        executor, name, workers = self.run_lifespan("48")
        self.assertEqual(workers, 48)
        self.assertTrue(name.startswith("app-io"), name)
        with self.assertRaises(RuntimeError):
            executor.submit(lambda: None)

    def test_many_blocking_calls_run_in_parallel_up_to_the_pool_size(self) -> None:
        async def run() -> float:
            import time

            with mock.patch.dict(os.environ, {"ASYNC_THREAD_POOL_SIZE": "32", "RETENTION_SWEEP_ENABLED": "false"}), \
                    mock.patch.object(main, "sweep_enabled", return_value=False), \
                    mock.patch.object(main, "ai_status_sweep_enabled", return_value=False), \
                    mock.patch("ai_generated_sweeper.sweep_enabled", return_value=False):
                async with main.lifespan(main.app):
                    started = time.perf_counter()
                    await asyncio.gather(*(asyncio.to_thread(time.sleep, 0.2) for _ in range(32)))
                    return time.perf_counter() - started

        self.assertLess(asyncio.run(run()), 1.0)  # 32 x 0,2 dtk berurutan = 6,4 dtk; paralel penuh ~0,2 dtk


if __name__ == "__main__":
    unittest.main()
