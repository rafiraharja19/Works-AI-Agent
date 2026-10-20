"""Phase 268: cache blok preferensi akun (60 dtk) menghemat panggilan DB per pesan, tulis-tembus, dan tidak pernah basi setelah penulisan."""

import os
import unittest
from unittest import mock

import account_memory
from account_memory import AccountMemory, preferences_block_for
from test_account_memory import FakeStore


class CountingStore(FakeStore):
    def __init__(self) -> None:
        super().__init__()
        self.list_calls = 0

    def list(self):
        self.list_calls += 1
        return super().list()


class PreferencesCacheTests(unittest.TestCase):
    def setUp(self) -> None:
        self.store = CountingStore()
        self.memory = AccountMemory(self.store)
        for patcher in (
            mock.patch.object(account_memory, "SqliteStore", return_value=self.store),
            mock.patch.dict(os.environ, {"AI_ACCOUNT_MEMORY": "on"}),
            mock.patch("rollout.is_legacy_request", return_value=False),
        ):
            patcher.start()
            self.addCleanup(patcher.stop)
        os.environ.pop(account_memory.CACHE_TTL_ENV, None)
        account_memory.invalidate_preferences_cache()
        self.addCleanup(account_memory.invalidate_preferences_cache)

    def test_second_call_within_ttl_does_not_touch_the_store(self) -> None:
        self.memory.set("response_length", "brief")
        first = preferences_block_for()
        calls_after_first = self.store.list_calls
        second = preferences_block_for()
        self.assertEqual(first, second)
        self.assertTrue(first)
        self.assertEqual(self.store.list_calls, calls_after_first)

    def test_set_delete_and_undo_invalidate_immediately(self) -> None:
        self.assertEqual(preferences_block_for(), "")
        self.memory.set("response_length", "brief")
        after_set = preferences_block_for()
        self.assertIn("brief", after_set.lower())

        self.memory.set("response_length", "detailed")
        after_change = preferences_block_for()
        self.assertNotEqual(after_set, after_change)

        self.memory.delete("response_length")
        self.assertEqual(preferences_block_for(), "")

        saved = self.memory.set("response_length", "brief")
        self.assertTrue(preferences_block_for())
        self.memory.undo("response_length", saved.version, None)
        self.assertEqual(preferences_block_for(), "")

    def test_cache_hit_survives_a_write_by_another_process(self) -> None:
        self.memory.set("response_length", "brief")
        first = preferences_block_for()
        self.assertTrue(first)
        self.store.upsert("response_length", "detailed", 2, None, None)  # penulisan lintas proses (tanpa invalidasi)
        self.assertEqual(preferences_block_for(), first)  # basi paling lama TTL

    def test_entry_expires_after_ttl(self) -> None:
        clock = {"now": 1000.0}
        with mock.patch.object(account_memory.time, "monotonic", lambda: clock["now"]), mock.patch.dict(os.environ, {account_memory.CACHE_TTL_ENV: "60"}):
            preferences_block_for()
            calls = self.store.list_calls
            clock["now"] += 59
            preferences_block_for()
            self.assertEqual(self.store.list_calls, calls)
            clock["now"] += 2
            preferences_block_for()
            self.assertEqual(self.store.list_calls, calls + 1)

    def test_ttl_zero_disables_the_cache(self) -> None:
        with mock.patch.dict(os.environ, {account_memory.CACHE_TTL_ENV: "0"}):
            preferences_block_for()
            preferences_block_for()
        self.assertEqual(self.store.list_calls, 2)

    def test_invalid_ttl_falls_back_to_default(self) -> None:
        with mock.patch.dict(os.environ, {account_memory.CACHE_TTL_ENV: "abc"}):
            self.assertEqual(account_memory._cache_ttl_seconds(), 60.0)

    def test_explicit_memory_argument_bypasses_the_cache(self) -> None:
        self.memory.set("response_length", "brief")
        self.store.list_calls = 0
        preferences_block_for(self.memory)
        preferences_block_for(self.memory)
        self.assertEqual(self.store.list_calls, 2)

    def test_failures_are_not_cached(self) -> None:
        with mock.patch.object(self.store, "list", side_effect=RuntimeError("db down")), self.assertLogs("account_memory", "WARNING"):
            self.assertEqual(preferences_block_for(), "")
        self.memory.set("response_length", "brief")
        self.assertTrue(preferences_block_for())

    def test_disabled_feature_never_reads_or_fills_the_cache(self) -> None:
        with mock.patch.dict(os.environ, {"AI_ACCOUNT_MEMORY": "off"}):
            self.assertEqual(preferences_block_for(), "")
        self.assertEqual(self.store.list_calls, 0)
        self.assertEqual(account_memory._block_cache, None)


if __name__ == "__main__":
    unittest.main()
