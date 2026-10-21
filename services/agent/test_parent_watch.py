"""Anti-yatim backend: keluar sendiri bila proses induk (Electron) mati."""

import os
import subprocess
import sys
import threading
import unittest
from unittest import mock

import parent_watch


def finished_process_pid() -> int:
    child = subprocess.Popen([sys.executable, "-c", "pass"])
    child.wait()
    return child.pid


class ParentAliveTests(unittest.TestCase):
    def test_current_process_is_alive_and_invalid_pids_are_not(self):
        self.assertTrue(parent_watch.parent_alive(os.getpid()))
        self.assertFalse(parent_watch.parent_alive(0))
        self.assertFalse(parent_watch.parent_alive(-5))

    def test_finished_process_is_not_alive_and_checking_never_kills_anything(self):
        sleeper = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(30)"])
        try:
            self.assertTrue(parent_watch.parent_alive(sleeper.pid))
            self.assertIsNone(sleeper.poll())  # memeriksa tidak boleh membunuh (os.kill(pid, 0) di Windows membunuh)
        finally:
            sleeper.kill()
            sleeper.wait()
        self.assertFalse(parent_watch.parent_alive(sleeper.pid))


class WatchTests(unittest.TestCase):
    def test_on_dead_is_called_once_after_the_parent_exits(self):
        sleeper = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(30)"])
        fired = threading.Event()
        calls = []
        stop = parent_watch.watch(sleeper.pid, lambda: (calls.append(1), fired.set()), interval=0.05)
        self.addCleanup(stop.set)
        self.assertFalse(fired.wait(0.3))  # induk masih hidup
        sleeper.kill()
        sleeper.wait()
        self.assertTrue(fired.wait(5))
        self.assertEqual(calls, [1])

    def test_stop_event_prevents_the_callback(self):
        sleeper = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(30)"])
        fired = threading.Event()
        stop = parent_watch.watch(sleeper.pid, fired.set, interval=0.05)
        stop.set()
        sleeper.kill()
        sleeper.wait()
        self.assertFalse(fired.wait(0.5))


class StartFromEnvTests(unittest.TestCase):
    def start(self, value, **kwargs):
        with mock.patch.dict(os.environ, {parent_watch.ENV_NAME: value} if value is not None else {}, clear=False):
            if value is None:
                os.environ.pop(parent_watch.ENV_NAME, None)
            return parent_watch.start_from_env(**kwargs)

    def test_disabled_without_the_variable_or_with_garbage(self):
        for value in (None, "", "abc", "-1", "1.5"):
            self.assertIsNone(self.start(value), value)

    def test_stale_pid_disables_watching_instead_of_killing_the_backend_at_start(self):
        self.assertIsNone(self.start(str(finished_process_pid())))
        self.assertIsNone(self.start(str(os.getpid())))  # induk = diri sendiri tidak masuk akal

    def test_valid_live_parent_starts_a_watcher(self):
        sleeper = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(30)"])
        fired = threading.Event()
        try:
            stop = self.start(str(sleeper.pid), on_dead=fired.set, interval=0.05)
            self.assertIsNotNone(stop)
            sleeper.kill()
            sleeper.wait()
            self.assertTrue(fired.wait(5))
        finally:
            if stop is not None:
                stop.set()
            sleeper.kill()


if __name__ == "__main__":
    unittest.main()
