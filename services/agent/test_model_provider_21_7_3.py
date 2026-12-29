"""Fase 21.7-3 (AB-02-03, AB-04-05): pekerjaan latar membawa contextvars pemanggil dan pool kunci provider aman antar-thread."""

import asyncio
import contextvars
import threading
import unittest
from unittest import mock

import key_pool
import stream_runtime
from store import db

MARKER: contextvars.ContextVar = contextvars.ContextVar("marker_21_7_3", default="kosong")


class ContextCarryTests(unittest.TestCase):
    def test_background_work_sees_the_callers_context_variables(self):  # AB-02-03
        seen = []

        async def go():
            MARKER.set("giliran-ini")
            loop = asyncio.get_running_loop()
            await stream_runtime.run_in_executor_with_context(loop, lambda: seen.append(MARKER.get()))

        asyncio.run(go())
        self.assertEqual(seen, ["giliran-ini"])

    def test_arguments_are_passed_through(self):
        seen = []

        async def go():
            await stream_runtime.run_in_executor_with_context(asyncio.get_running_loop(), lambda a, b: seen.append((a, b)), 1, 2)

        asyncio.run(go())
        self.assertEqual(seen, [(1, 2)])

    def test_the_chat_pipeline_uses_the_context_carrying_helper(self):
        import inspect

        from chat_pipeline import resume_response, stream_response
        from chat_pipeline.turn import compose, finish, prepare, resume_card, resume_common, resume_loop, run, save, stream_items

        for module in (resume_response, stream_response, compose, finish, prepare, run, save, resume_card, resume_common, resume_loop, stream_items):
            self.assertNotIn("run_in_executor(None", inspect.getsource(module).replace("run_in_executor_with_context", ""), module.__name__)


class KeyPoolLockTests(unittest.TestCase):
    def setUp(self):
        db.reset(":memory:")
        self.addCleanup(db.close)
        key_pool.reset_memory()
        self.addCleanup(key_pool.reset_memory)

    def test_rotation_and_cooldown_state_are_mutated_under_one_lock(self):  # AB-04-05
        self.assertTrue(hasattr(key_pool, "_lock"))
        seen = {}
        real = key_pool.cooldown_remaining

        def probe(provider_id, ref):
            outcome = []

            def other():
                got = key_pool._lock.acquire(blocking=False)
                if got:
                    key_pool._lock.release()
                outcome.append(got)

            thread = threading.Thread(target=other)
            thread.start()
            thread.join(5)
            seen["free"] = outcome[0]
            return real(provider_id, ref)

        with mock.patch.object(key_pool, "cooldown_remaining", probe):
            key_pool.candidates("p1", ["secret:a", "secret:b"])
        self.assertIs(seen.get("free"), False, "candidates() harus memegang kunci selama memilih")

    def test_parallel_selection_never_loses_a_rotation_step(self):
        total = 0

        def worker():
            for _ in range(200):
                key_pool.candidates("p1", ["secret:a", "secret:b", "secret:c"])

        threads = [threading.Thread(target=worker) for _ in range(6)]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join(30)
        self.assertEqual(key_pool._rotation["p1"], 6 * 200)


if __name__ == "__main__":
    unittest.main()
