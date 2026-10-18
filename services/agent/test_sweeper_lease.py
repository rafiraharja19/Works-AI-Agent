"""Phase 273: lease penyapu — hanya pemenang lease menyapu, fail-open bila RPC belum ada, sakelar mematikan lease."""

import asyncio
import os
import unittest
from types import SimpleNamespace
from unittest import mock

import ai_generated_sweeper
import chat_files_sweeper
import conversation_status
import retention_sweeper
import sweeper_lease


class FakeClient:
    def __init__(self, data=True, error: Exception | None = None) -> None:
        self.data, self.error, self.calls = data, error, []

    def rpc(self, name, params):
        self.calls.append((name, params))
        outer = self

        class Call:
            def execute(self):
                if outer.error:
                    raise outer.error
                return SimpleNamespace(data=outer.data)

        return Call()


class TryAcquireTests(unittest.TestCase):
    def setUp(self) -> None:
        patcher = mock.patch.dict(os.environ, {"SWEEPER_LEASE_ENABLED": "true"})
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_true_when_granted_false_when_held_by_another(self) -> None:
        self.assertTrue(sweeper_lease.try_acquire("x", 3600, FakeClient(True)))
        self.assertFalse(sweeper_lease.try_acquire("x", 3600, FakeClient(False)))

    def test_rpc_arguments_use_90_percent_of_the_interval_and_a_stable_holder(self) -> None:
        client = FakeClient(True)
        sweeper_lease.try_acquire("retention", 21600, client)
        sweeper_lease.try_acquire("retention", 21600, client)
        name, params = client.calls[0]
        self.assertEqual(name, "try_acquire_sweeper_lease")
        self.assertEqual(params, {"p_name": "retention", "p_holder": sweeper_lease.HOLDER, "p_ttl_seconds": 19440})
        self.assertEqual(client.calls[0][1]["p_holder"], client.calls[1][1]["p_holder"])
        self.assertNotRegex(sweeper_lease.HOLDER, r"\s")

    def test_ttl_is_clamped(self) -> None:
        client = FakeClient(True)
        sweeper_lease.try_acquire("a", 0.1, client)
        sweeper_lease.try_acquire("b", 10**9, client)
        self.assertEqual([call[1]["p_ttl_seconds"] for call in client.calls], [1, 86400])

    def test_missing_rpc_or_network_failure_fails_open_and_warns_once(self) -> None:
        client = FakeClient(error=RuntimeError("function public.try_acquire_sweeper_lease does not exist"))
        with mock.patch.object(sweeper_lease, "_last_warn_at", 0.0), self.assertLogs("sweeper_lease", "WARNING") as logs:
            self.assertTrue(sweeper_lease.try_acquire("x", 60, client))
            self.assertTrue(sweeper_lease.try_acquire("x", 60, client))
        self.assertEqual(len(logs.output), 1)
        self.assertNotIn("does not exist", logs.output[0])

    def test_unexpected_payload_is_treated_as_allowed(self) -> None:
        for data in (None, "ya", 1, mock.Mock()):
            with self.subTest(data=type(data).__name__):
                self.assertTrue(sweeper_lease.try_acquire("x", 60, FakeClient(data)))

    def test_switch_disables_the_lease_without_touching_the_database(self) -> None:
        client = FakeClient(False)
        with mock.patch.dict(os.environ, {"SWEEPER_LEASE_ENABLED": "false"}):
            self.assertTrue(sweeper_lease.try_acquire("x", 60, client))
        self.assertEqual(client.calls, [])


class LoopTests(unittest.TestCase):
    """Setiap loop penyapu hanya memanggil sweep_once bila lease diperoleh, dan tetap hidup bila tidak."""

    CASES = (
        ("chat_files", chat_files_sweeper, "sweep_once", "sweeper_loop", "interval_seconds"),
        ("ai_generated", ai_generated_sweeper, "sweep_once", "sweeper_loop", "interval_seconds"),
        ("ai_status", conversation_status, "reset_stale_ai_status", "stale_sweeper_loop", "stale_sweep_interval_seconds"),
        ("retention", retention_sweeper, "sweep_once", "sweeper_loop", "interval_seconds"),
    )

    def run_loop(self, module, work_name, loop_name, granted: bool):
        async def run():
            work = mock.Mock(return_value={} if work_name == "sweep_once" else 0)
            acquire = mock.Mock(return_value=granted)
            real_sleep = asyncio.sleep
            sleeps = 0

            async def stop_after_first_sleep(_seconds):
                nonlocal sleeps
                sleeps += 1
                if sleeps >= 2:
                    raise asyncio.CancelledError
                await real_sleep(0)

            with mock.patch.object(module, work_name, work), mock.patch.object(sweeper_lease, "try_acquire", acquire), \
                    mock.patch.object(module.asyncio, "sleep", stop_after_first_sleep):
                with self.assertRaises(asyncio.CancelledError):
                    await getattr(module, loop_name)()
            return work, acquire

        return asyncio.run(run())

    def test_work_runs_only_when_the_lease_is_granted(self) -> None:
        for name, module, work_name, loop_name, interval_name in self.CASES:
            for granted in (True, False):
                with self.subTest(sweeper=name, granted=granted):
                    work, acquire = self.run_loop(module, work_name, loop_name, granted)
                    self.assertEqual(work.call_count > 0, granted)
                    self.assertGreaterEqual(acquire.call_count, 2)  # tetap bertanya tiap putaran walau ditolak
                    self.assertEqual(acquire.call_args.args[0], name)
                    self.assertEqual(acquire.call_args.args[1], getattr(module, interval_name)())


if __name__ == "__main__":
    unittest.main()
