"""Uji keputusan action dan override payload melalui HTTP dengan klien offline."""

import os
import sqlite3
import threading
import unittest
from concurrent.futures import ThreadPoolExecutor
from contextlib import ExitStack
from types import SimpleNamespace
from typing import Any
from unittest import mock

from fastapi.testclient import TestClient


_OFFLINE_ENV = {
    "SUPABASE_URL": "http://127.0.0.1:9",
    "SUPABASE_SERVICE_ROLE_KEY": "aaaa.bbbb.cccc",
    "GEMINI_API_KEY": "offline-dummy-key",
    "TAVILY_API_KEY": "",
    "HTTP_PROXY": "http://127.0.0.1:9",
    "HTTPS_PROXY": "http://127.0.0.1:9",
    "NO_PROXY": "",
    "PYTHONDONTWRITEBYTECODE": "1",
    "AI_RESPONSE_TELEMETRY_ENABLED": "false",
}
_import_gemini = mock.Mock()
_import_gemini.models.generate_content_stream.side_effect = AssertionError(
    "Panggilan Gemini belum dipalsukan."
)

# Import aplikasi asli tanpa membaca .env atau membangun klien layanan nyata.
with (
    mock.patch.dict(os.environ, _OFFLINE_ENV),
    mock.patch("dotenv.load_dotenv", return_value=False),
    mock.patch("google.genai.Client", return_value=_import_gemini),
):
    import action_decisions
    import main
    import auth
    from routers import chat_actions as action_routes
    from store import db


def break_table(operation: str) -> None:
    """Pasang trigger yang membuat `operation` (INSERT/UPDATE/DELETE) pada action_decisions gagal: galat database sungguhan."""
    db.execute(
        f"CREATE TRIGGER break_{operation.lower()} BEFORE {operation} ON action_decisions "
        "BEGIN SELECT RAISE(ABORT, 'Database palsu gagal.'); END"
    )


def repair_table(operation: str) -> None:
    db.execute(f"DROP TRIGGER break_{operation.lower()}")


def decision_rows() -> dict[tuple[str, str], dict[str, Any]]:
    return {(row["message_id"], row["op_id"]): row for row in db.rows("SELECT * FROM action_decisions")}


class ActionIdempotencyTests(unittest.TestCase):
    def setUp(self) -> None:
        stack = ExitStack()
        self.addCleanup(stack.close)
        stack.enter_context(mock.patch.dict(os.environ, _OFFLINE_ENV))
        stack.enter_context(
            mock.patch.dict(
                main.app.dependency_overrides,
                {auth.get_current_user: lambda: {"user_id": "u1"}},
            )
        )
        db.reset(":memory:")
        self.addCleanup(db.close)
        db.insert("conversations", {"id": "c1"})
        for message_id in ("m1", "m2"):
            db.insert("messages", {"id": message_id, "conversation_id": "c1", "role": "assistant", "content": "x"})
        self.operation: dict[str, Any] = {
            "id": "op-1",
            "kind": "create",
            "resource": "personal_reminder",
            "summary": "Buat reminder uji.",
            "payload": {
                "title": "Judul asli",
                "detail": "Detail asli",
                "category": "Kuliah",
                "due_at": "2026-10-09T09:00:00+07:00",
            },
        }
        message = {
            "id": "m1",
            "conversation_id": "c1",
            "artifacts": [{"type": "action", "operations": [self.operation]}],
        }
        self.owned_message = stack.enter_context(
            mock.patch.object(action_routes, "get_owned_message", return_value=message)
        )
        self.apply = stack.enter_context(
            mock.patch.object(action_routes, "apply_operation", return_value={"status": "applied"})
        )
        self.insert = stack.enter_context(
            mock.patch.object(action_routes, "insert_message", return_value={"id": "summary1"})
        )
        self.touch = stack.enter_context(mock.patch.object(action_routes, "touch_conversation"))
        stack.enter_context(mock.patch.object(main, "ai_status_sweep_enabled", return_value=False))
        self.client = stack.enter_context(TestClient(main.app))

    def body(self, **decision_fields: Any) -> dict[str, Any]:
        return {
            "conversation_id": "c1",
            "message_id": "m1",
            "decisions": [{"id": "op-1", "decision": "approve", **decision_fields}],
        }

    def post(self, **decision_fields: Any) -> Any:
        return self.client.post("/api/chat/action-response", json=self.body(**decision_fields))

    def assert_one_summary(self) -> None:
        self.insert.assert_called_once()
        self.touch.assert_called_once_with("c1")

    def test_identical_posts_apply_once_and_replay_saved_status(self) -> None:
        first = self.post()
        second = self.post()
        self.assertEqual(first.status_code, 200)
        self.assertEqual(second.status_code, 200)
        self.assertEqual(first.json()["results"][0]["status"], "applied")
        self.assertEqual(
            second.json()["results"],
            [{"id": "op-1", "status": "applied", "detail": "Sudah diproses sebelumnya."}],
        )
        self.assertEqual(first.json()["summary"], second.json()["summary"])
        self.apply.assert_called_once_with("u1", self.operation)
        self.assert_one_summary()

    def test_parallel_posts_apply_once_and_pending_is_failed(self) -> None:
        entered = threading.Event()
        release = threading.Event()

        def blocked_apply(user_id: str, operation: dict[str, Any]) -> dict[str, str]:
            entered.set()
            if not release.wait(timeout=5):
                raise AssertionError("Eksekusi paralel tidak dilepas oleh test.")
            return {"status": "applied"}

        self.apply.side_effect = blocked_apply
        with ThreadPoolExecutor(max_workers=2) as executor:
            first = executor.submit(self.post)
            try:
                self.assertTrue(entered.wait(timeout=5), "Request pertama tidak mulai.")
                second = executor.submit(self.post).result(timeout=5)
                self.assertEqual(second.status_code, 200)
                self.assertEqual(
                    second.json()["results"],
                    [{"id": "op-1", "status": "failed", "detail": "Keputusan ini sedang diproses."}],
                )
                self.insert.assert_not_called()
                self.touch.assert_not_called()
            finally:
                release.set()
            self.assertEqual(first.result(timeout=5).json()["results"][0]["status"], "applied")
        self.apply.assert_called_once()
        self.assert_one_summary()

    def test_reject_then_approve_replays_rejection(self) -> None:
        first = self.post(decision="reject")
        second = self.post()
        expected = [{"id": "op-1", "status": "rejected", "detail": self.operation["summary"]}]
        self.assertEqual(first.status_code, 200)
        self.assertEqual(second.status_code, 200)
        self.assertEqual(first.json()["results"], expected)
        self.assertEqual(second.json()["results"], expected)
        self.apply.assert_not_called()
        self.assertEqual(decision_rows()[("m1", "op-1")]["decision"], "reject")
        self.assert_one_summary()

    def test_failed_outcome_and_detail_are_replayed_without_apply(self) -> None:
        self.apply.return_value = {"status": "failed", "detail": "Pengingat tidak ditemukan."}
        first = self.post()
        second = self.post()
        self.assertEqual(first.status_code, 200)
        self.assertEqual(second.status_code, 200)
        self.assertEqual(first.json()["results"], second.json()["results"])
        self.assertEqual(second.json()["results"][0]["status"], "failed")
        self.assertEqual(second.json()["results"][0]["detail"], "Pengingat tidak ditemukan.")
        self.apply.assert_called_once()
        self.assert_one_summary()

    def test_mixed_duplicate_and_new_decisions_write_one_new_summary(self) -> None:
        self.assertEqual(self.post().status_code, 200)
        self.owned_message.return_value["artifacts"][0]["operations"].append(
            {**self.operation, "id": "op-2"}
        )
        body = self.body()
        body["decisions"].append({"id": "op-2", "decision": "reject"})
        mixed = self.client.post("/api/chat/action-response", json=body)
        repeated = self.client.post("/api/chat/action-response", json=body)
        self.assertEqual(mixed.status_code, 200)
        self.assertEqual(repeated.status_code, 200)
        self.assertEqual([row["status"] for row in mixed.json()["results"]], ["applied", "rejected"])
        self.assertIn("1 berhasil disimpan, 1 dibatalkan", mixed.json()["summary"])
        self.assertEqual(repeated.json()["summary"], mixed.json()["summary"])
        self.apply.assert_called_once()
        self.assertEqual(self.insert.call_count, 2)
        self.assertEqual(self.touch.call_count, 2)

    def test_invalid_override_fields_and_types_return_422(self) -> None:
        for override in (
            {"reminder_id": "r1"},
            {"user_id": "u2"},
            {"title": 123},
            {"title": []},
            {"detail": False},
            {"category": {}},
            {"due_at": 123},
        ):
            with self.subTest(override=override):
                self.assertEqual(self.post(payload_override=override).status_code, 422)
        self.apply.assert_not_called()
        self.owned_message.assert_not_called()
        self.assertEqual(decision_rows(), {})

    def test_invalid_due_at_returns_422_before_claim(self) -> None:
        for due_at in ("bukan tanggal", "2026-02-30T09:00:00Z", "09:00"):
            with self.subTest(due_at=due_at):
                self.assertEqual(self.post(payload_override={"due_at": due_at}).status_code, 422)
        self.apply.assert_not_called()
        self.assertEqual(decision_rows(), {})

    def test_valid_override_reaches_apply_operation(self) -> None:
        override = {
            "title": "Judul baru",
            "detail": "Detail baru",
            "category": "Kerja",
            "due_at": "2026-10-10T10:00:00Z",
        }
        response = self.post(payload_override=override)
        self.assertEqual(response.status_code, 200)
        self.apply.assert_called_once_with("u1", {**self.operation, "payload": override})
        self.assertEqual(self.operation["payload"]["title"], "Judul asli")

    def test_explicit_null_due_at_overrides_original_deadline(self) -> None:
        response = self.post(payload_override={"due_at": None})
        self.assertEqual(response.status_code, 200)
        expected = {**self.operation["payload"], "due_at": None}
        self.apply.assert_called_once_with("u1", {**self.operation, "payload": expected})

    def test_title_only_override_preserves_other_original_fields(self) -> None:
        response = self.post(payload_override={"title": "Judul baru"})
        self.assertEqual(response.status_code, 200)
        expected = {**self.operation["payload"], "title": "Judul baru"}
        self.apply.assert_called_once_with("u1", {**self.operation, "payload": expected})

    def test_override_has_no_new_text_length_limit(self) -> None:
        title = "Judul panjang " * 10_000
        self.assertEqual(self.post(payload_override={"title": title}).status_code, 200)
        self.assertEqual(self.apply.call_args.args[1]["payload"]["title"], title)

    def test_unexpected_apply_exception_releases_claim_and_retry_can_apply(self) -> None:
        failure = RuntimeError("Eksekusi palsu gagal.")
        self.apply.side_effect = [failure, {"status": "applied"}]
        with self.assertRaises(RuntimeError) as caught:
            self.post()
        self.assertIs(caught.exception, failure)
        self.assertEqual(decision_rows(), {})
        self.insert.assert_not_called()
        self.touch.assert_not_called()
        response = self.post()
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["results"][0]["status"], "applied")
        self.assertEqual(self.apply.call_count, 2)
        self.assert_one_summary()

    def test_release_failure_preserves_original_apply_exception(self) -> None:
        failure = RuntimeError("Eksekusi palsu gagal.")
        self.apply.side_effect = failure
        break_table("DELETE")
        with self.assertRaises(RuntimeError) as caught:
            self.post()
        self.assertIs(caught.exception, failure)
        self.assertEqual(decision_rows()[("m1", "op-1")]["status"], "pending")
        repair_table("DELETE")
        retry = self.post()
        self.assertEqual(retry.json()["results"][0]["detail"], "Keputusan ini sedang diproses.")
        self.apply.assert_called_once()
        self.insert.assert_not_called()
        self.touch.assert_not_called()

    def test_unknown_operation_is_failed_without_claim_or_summary(self) -> None:
        response = self.post(id="op-999")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.json()["results"],
            [{"id": "op-999", "status": "failed", "detail": "Operasi tidak ditemukan."}],
        )
        self.assertEqual(decision_rows(), {})
        self.apply.assert_not_called()
        self.insert.assert_not_called()
        self.touch.assert_not_called()

    def test_claim_database_failure_is_500_without_apply(self) -> None:
        break_table("INSERT")
        with TestClient(main.app, raise_server_exceptions=False) as client:
            response = client.post("/api/chat/action-response", json=self.body())
        self.assertEqual(response.status_code, 500)
        self.apply.assert_not_called()
        self.assertEqual(decision_rows(), {})
        self.insert.assert_not_called()
        self.touch.assert_not_called()

    def test_finish_failure_keeps_claim_so_retry_cannot_repeat_apply(self) -> None:
        break_table("UPDATE")
        with self.assertRaises(sqlite3.IntegrityError) as caught:
            self.post()
        self.assertIn("Database palsu gagal.", str(caught.exception))
        self.assertEqual(decision_rows()[("m1", "op-1")]["status"], "pending")
        repair_table("UPDATE")
        retry = self.post()
        self.assertEqual(retry.status_code, 200)
        self.assertEqual(retry.json()["results"][0]["detail"], "Keputusan ini sedang diproses.")
        self.apply.assert_called_once()
        self.assertEqual(decision_rows()[("m1", "op-1")]["status"], "pending")  # klaim tidak dilepas
        self.insert.assert_not_called()
        self.touch.assert_not_called()

    def test_helpers_claim_once_and_release_only_pending_rows(self) -> None:
        self.assertTrue(action_decisions.claim_decision("u1", "m1", "op-1", "approve"))
        self.assertFalse(action_decisions.claim_decision("u1", "m1", "op-1", "reject"))  # PK sama: ditolak, keputusan pertama menang
        self.assertEqual(action_decisions.get_decision("u1", "m1", "op-1")["decision"], "approve")
        action_decisions.release_decision("u1", "m1", "op-1")
        self.assertIsNone(action_decisions.get_decision("u1", "m1", "op-1"))

        for op_id, status in (("op-1", "applied"), ("op-2", "failed"), ("op-3", "rejected")):
            with self.subTest(status=status):
                self.assertTrue(action_decisions.claim_decision("u1", "m1", op_id, "approve"))
                action_decisions.finish_decision("u1", "m1", op_id, status, "Hasil final")
                action_decisions.release_decision("u1", "m1", op_id)  # baris terminal tidak boleh hilang
                action_decisions.finish_decision("u1", "m1", op_id, "failed", "Timpa")  # dan tidak boleh ditimpa
                row = action_decisions.get_decision("u1", "m1", op_id)
                self.assertEqual(row["status"], status)
                self.assertEqual(row["detail"], "Hasil final")
        self.assertTrue(action_decisions.claim_decision("u1", "m2", "op-1", "approve"))

    def test_claim_is_atomic_across_threads(self) -> None:
        with ThreadPoolExecutor(max_workers=8) as executor:
            results = list(executor.map(lambda _: action_decisions.claim_decision("u1", "m1", "op-x", "approve"), range(8)))
        self.assertEqual(results.count(True), 1)

    def test_unknown_message_cannot_be_claimed(self) -> None:
        with self.assertRaises(sqlite3.IntegrityError):
            action_decisions.claim_decision("u1", "tidak-ada", "op-1", "approve")

    def test_deleting_the_message_removes_its_decisions(self) -> None:
        action_decisions.claim_decision("u1", "m1", "op-1", "approve")
        db.execute("DELETE FROM messages WHERE id = 'm1'")
        self.assertEqual(decision_rows(), {})


if __name__ == "__main__":
    unittest.main()
