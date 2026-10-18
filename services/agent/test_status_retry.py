"""Phase 285b: penulisan status percakapan mengulang SEKALI untuk galat jaringan sesaat (temuan log produksi: httpx.ReadError)."""

import unittest
from unittest import mock

import httpx

import conversation_status


class FakeClient:
    def __init__(self, failures: list[Exception]) -> None:
        self.failures = list(failures)
        self.executed = 0

    def table(self, name):
        assert name == "conversations"
        return self

    def update(self, payload):
        self.payload = payload
        return self

    def eq(self, *args):
        return self

    def execute(self):
        if self.failures:
            raise self.failures.pop(0)
        self.executed += 1
        return mock.Mock()


class SetAiStatusRetryTests(unittest.TestCase):
    def setUp(self) -> None:
        patcher = mock.patch.object(conversation_status, "RETRY_DELAY_SECONDS", 0)
        patcher.start()
        self.addCleanup(patcher.stop)
        warn = mock.patch.object(conversation_status, "_warn")
        self.warn = warn.start()
        self.addCleanup(warn.stop)

    def test_transient_error_is_retried_once_and_succeeds(self) -> None:
        client = FakeClient([httpx.ReadError("koneksi diputus")])
        self.assertTrue(conversation_status.set_ai_status("c1", "u1", "idle", client=client))
        self.assertEqual(client.executed, 1)
        self.warn.assert_not_called()

    def test_two_transient_errors_give_up_softly(self) -> None:
        client = FakeClient([httpx.ReadError("a"), httpx.ConnectError("b")])
        self.assertFalse(conversation_status.set_ai_status("c1", "u1", "idle", client=client))
        self.assertEqual(client.executed, 0)
        self.warn.assert_called_once()
        self.assertIn("ConnectError", self.warn.call_args.args[0])

    def test_non_network_errors_are_not_retried(self) -> None:
        client = FakeClient([RuntimeError("kolom tidak ada")])
        self.assertFalse(conversation_status.set_ai_status("c1", "u1", "idle", client=client))
        self.assertEqual(client.failures, [])
        self.assertEqual(client.executed, 0)  # tidak ada percobaan kedua yang berhasil: galat langsung dilepas

    def test_no_conversation_id_never_touches_the_client(self) -> None:
        client = FakeClient([])
        self.assertFalse(conversation_status.set_ai_status(None, "u1", "idle", client=client))
        self.assertEqual(client.executed, 0)

    def test_payload_is_unchanged_by_the_retry(self) -> None:
        client = FakeClient([httpx.ReadError("x")])
        conversation_status.set_ai_status("c1", "u1", "idle", unread=True, client=client)
        self.assertEqual(client.payload, {"ai_status": "idle", "unread": True})


if __name__ == "__main__":
    unittest.main()
