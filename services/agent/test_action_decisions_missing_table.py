"""Phase 247 (rilis aman): tabel action_decisions belum ada → approve/reject tetap jalan seperti perilaku lama."""

import os
import unittest
from unittest import mock

_OFFLINE_ENV = {
    "SUPABASE_URL": "http://127.0.0.1:9",
    "SUPABASE_SERVICE_ROLE_KEY": "aaaa.bbbb.cccc",
    "GEMINI_API_KEY": "offline-dummy-key",
    "TAVILY_API_KEY": "",
}

with (
    mock.patch.dict(os.environ, _OFFLINE_ENV),
    mock.patch("dotenv.load_dotenv", return_value=False),
    mock.patch("supabase.create_client", return_value=mock.Mock(name="supabase_offline")),
):
    import action_decisions
    import rag
    from postgrest.exceptions import APIError


def _failing_client(code: str, message: str = "boom"):
    client = mock.Mock()
    query = mock.Mock()
    for method in ("upsert", "update", "delete", "select", "eq", "limit"):
        getattr(query, method).return_value = query
    query.execute.side_effect = APIError({"code": code, "message": message})
    client.table.return_value = query
    return client


class MissingTableTests(unittest.TestCase):
    def setUp(self) -> None:
        patcher = mock.patch.object(action_decisions, "_missing_table_warned", False)
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_claim_fails_open_when_table_missing(self) -> None:
        with mock.patch.object(rag, "supabase", _failing_client("PGRST205")), self.assertLogs("action_decisions", "WARNING") as logs:
            self.assertTrue(action_decisions.claim_decision("u", "m", "op-1", "approve"))
        self.assertIn("migrasi 246", logs.output[0])

    def test_finish_and_release_tolerate_missing_table(self) -> None:
        with mock.patch.object(rag, "supabase", _failing_client("42P01")):
            action_decisions.finish_decision("u", "m", "op-1", "applied", None)
            action_decisions.release_decision("u", "m", "op-1")

    def test_other_database_errors_still_propagate(self) -> None:
        with mock.patch.object(rag, "supabase", _failing_client("57014")):
            with self.assertRaises(APIError):
                action_decisions.claim_decision("u", "m", "op-1", "approve")
            with self.assertRaises(APIError):
                action_decisions.finish_decision("u", "m", "op-1", "applied", None)
            with self.assertRaises(APIError):
                action_decisions.release_decision("u", "m", "op-1")

    def test_warning_is_logged_only_once(self) -> None:
        with mock.patch.object(rag, "supabase", _failing_client("PGRST205")):
            with self.assertLogs("action_decisions", "WARNING") as logs:
                action_decisions.claim_decision("u", "m", "op-1", "approve")
                action_decisions.claim_decision("u", "m", "op-2", "approve")
        self.assertEqual(len(logs.output), 1)


if __name__ == "__main__":
    unittest.main()
