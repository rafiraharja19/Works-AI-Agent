"""31e.1b (T6): backend meminta kecepatan penuh selama ada pekerjaan, lalu kembali ke pengaturan Windows."""

import asyncio
import ctypes
import sys
import unittest
from unittest import mock

import full_speed

SYSTEM_MANAGED, FULL_SPEED = (0, 0), (1, 0)


def read_state():
    """(ControlMask, StateMask) proses ini lewat GetProcessInformation; None bila Windows tidak mendukungnya."""
    if sys.platform != "win32":
        return None
    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel32.GetCurrentProcess.restype = ctypes.c_void_p
    kernel32.GetProcessInformation.argtypes = [ctypes.c_void_p, ctypes.c_int, ctypes.c_void_p, ctypes.c_ulong]
    state = (ctypes.c_ulong * 3)(1, 0, 0)
    ok = kernel32.GetProcessInformation(kernel32.GetCurrentProcess(), 4, state, ctypes.sizeof(state))
    return (state[1], state[2]) if ok else None


@unittest.skipIf(read_state() is None, "ProcessPowerThrottling tidak bisa dibaca di sistem ini")
class RealProcessTest(unittest.TestCase):
    def test_overlapping_work_keeps_full_speed_until_the_last_one_ends(self):
        self.assertEqual(read_state(), SYSTEM_MANAGED)
        full_speed.acquire()
        full_speed.acquire()
        self.assertEqual(read_state(), FULL_SPEED)
        full_speed.release()
        self.assertEqual(read_state(), FULL_SPEED)
        full_speed.release()
        self.assertEqual(read_state(), SYSTEM_MANAGED)

    def test_failed_work_releases(self):
        with self.assertRaises(RuntimeError), full_speed.active():
            self.assertEqual(read_state(), FULL_SPEED)
            raise RuntimeError("boom")
        self.assertEqual(read_state(), SYSTEM_MANAGED)

    def test_startup_hold_releases_once(self):
        full_speed.hold_startup()
        full_speed.hold_startup()
        with full_speed.active():
            full_speed.release_startup()
            full_speed.release_startup()
            self.assertEqual(read_state(), FULL_SPEED)
        self.assertEqual(read_state(), SYSTEM_MANAGED)

    def test_runs_that_finish_fail_or_are_cancelled_release(self):
        from run_manager import RunManager

        async def scenario():
            manager = RunManager()
            gate = asyncio.Event()

            async def waits():
                await gate.wait()
                yield "data: {}\n\n"

            async def fails():
                raise RuntimeError("boom")
                yield ""  # pragma: no cover

            done = await manager.start("chat", waits(), persistent=False)
            stopped = await manager.start("chat", waits(), persistent=False)
            failed = await manager.start("chat", fails(), persistent=False)
            self.assertEqual(read_state(), FULL_SPEED)
            stopped.task.cancel()  # batal sebelum coroutine sempat berjalan
            await asyncio.gather(stopped.task, failed.task, return_exceptions=True)
            self.assertEqual(read_state(), FULL_SPEED)
            gate.set()
            await done.task
            await asyncio.sleep(0)
            self.assertEqual(read_state(), SYSTEM_MANAGED)
            await manager.shutdown()

        asyncio.run(scenario())


class FailureTest(unittest.TestCase):
    def test_failed_api_call_logs_once_and_does_not_raise(self):
        with mock.patch.object(full_speed, "_set_state", side_effect=OSError("denied")), mock.patch.object(full_speed, "_warned", False):
            with self.assertLogs("full_speed", "WARNING") as logs:
                with full_speed.active():
                    pass
                with full_speed.active():
                    pass
        self.assertEqual(len(logs.records), 1)

    def test_other_platforms_run_normally(self):
        with mock.patch.object(sys, "platform", "linux"), mock.patch.object(full_speed, "_warned", False):
            with self.assertLogs("full_speed", "WARNING"), full_speed.active():
                pass


if __name__ == "__main__":
    unittest.main()
