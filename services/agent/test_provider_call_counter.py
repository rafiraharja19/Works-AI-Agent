"""Phase 284 M2 (AUD-006): penghitung panggilan provider per giliran (observasi, bukan pembatas)."""

import asyncio
import contextvars
import unittest

import request_context
from request_context import (
    begin_provider_call_count,
    provider_call_counts,
    provider_call_purpose,
    record_provider_call,
)


class ProviderCallCounterTests(unittest.TestCase):
    def run_isolated(self, func):
        return contextvars.copy_context().run(func)

    def test_without_begin_nothing_is_counted(self) -> None:
        def body():
            record_provider_call("generate")
            return provider_call_counts()

        self.assertIsNone(self.run_isolated(body))

    def test_counts_by_call_site_and_purpose(self) -> None:
        def body():
            begin_provider_call_count()
            record_provider_call("agentic_stream")
            record_provider_call("agentic_stream")
            with provider_call_purpose("follow_up_chips"):
                record_provider_call("generate")
            with provider_call_purpose("title"):
                record_provider_call("generate")
            record_provider_call("generate")
            return provider_call_counts()

        self.assertEqual(
            self.run_isolated(body),
            {"total": 5, "agentic_stream": 2, "follow_up_chips": 1, "generate": 1, "title": 1},
        )

    def test_purpose_is_reset_after_block(self) -> None:
        def body():
            begin_provider_call_count()
            with provider_call_purpose("summary"):
                pass
            record_provider_call("generate")
            return provider_call_counts()

        self.assertEqual(self.run_isolated(body), {"total": 1, "generate": 1})

    def test_calls_in_worker_threads_share_the_counter(self) -> None:
        async def scenario():
            begin_provider_call_count()
            await asyncio.gather(*(asyncio.to_thread(record_provider_call, "stream") for _ in range(5)))
            return provider_call_counts()

        self.assertEqual(self.run_isolated(lambda: asyncio.run(scenario())), {"total": 5, "stream": 5})

    def test_new_turn_starts_from_zero(self) -> None:
        def body():
            begin_provider_call_count()
            record_provider_call("generate")
            begin_provider_call_count()
            return provider_call_counts()

        self.assertEqual(self.run_isolated(body), {"total": 0})

    def test_module_exports_are_stable(self) -> None:
        for name in ("begin_provider_call_count", "record_provider_call", "provider_call_counts", "provider_call_purpose"):
            self.assertTrue(callable(getattr(request_context, name)))


if __name__ == "__main__":
    unittest.main()
