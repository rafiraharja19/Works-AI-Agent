"""Uji resume ask_user_question dengan klien palsu dan konfigurasi offline."""

import json
import time
import os
import unittest
from test_support_patching import patch_main
from contextlib import ExitStack
from typing import Any
from unittest import mock

from fastapi import HTTPException
from fastapi.testclient import TestClient

import model_registry
from resume_guard import validate_resumable_state


_OFFLINE_ENV = {
    "GEMINI_API_KEY": "offline-dummy-key",
    "TAVILY_API_KEY": "",
    "HTTP_PROXY": "http://127.0.0.1:9",
    "HTTPS_PROXY": "http://127.0.0.1:9",
    "NO_PROXY": "",
    "PYTHONDONTWRITEBYTECODE": "1",
    "AI_RESPONSE_TELEMETRY_ENABLED": "false",
}
_fake_gemini = mock.Mock()
_fake_gemini.models.generate_content_stream.side_effect = AssertionError(
    "Panggilan Gemini belum dipalsukan."
)

# Config tidak membaca .env; konstruksi klien saat import juga dipalsukan.
with (
    mock.patch.dict(os.environ, _OFFLINE_ENV),
    mock.patch("dotenv.load_dotenv", return_value=False),
    mock.patch("google.genai.Client", return_value=_fake_gemini),
):
    import main
    import conversations
    import pending_tool_calls


def valid_state() -> dict[str, Any]:
    """Buat state terpisah agar setiap test tidak berbagi mutasi."""

    return {
        "tool_name": "ask_user_question",
        "model": next(iter(model_registry.MODELS)),
        "fallback_model": None,
        "system_instruction": "Lanjutkan sesuai jawaban pengguna.",
        "contents": [{"role": "user", "parts": [{"text": "Pilih waktu."}]}],
        "max_output_tokens": max(model_registry.OUTPUT_BUDGET_TOKENS.values()),
        "quality_gate": None,
    }


class ResumeGuardTests(unittest.TestCase):
    def assert_invalid(self, state: Any) -> None:
        with self.assertRaises(ValueError) as caught:
            validate_resumable_state(state)
        self.assertEqual(
            str(caught.exception),
            "Pertanyaan ini sudah tidak valid. Kirim ulang pertanyaanmu.",
        )

    def test_valid_state_is_copied_and_defaults_ask_round(self) -> None:
        state = valid_state()
        state["quality_gate"] = {"level": "direct", "reasons": ["uji"]}
        result = validate_resumable_state(state)
        self.assertEqual(result, {**state, "ask_round": 0})
        self.assertIsNot(result, state)
        result["contents"][0]["parts"][0]["text"] = "Berubah"
        result["quality_gate"]["reasons"].append("lain")
        self.assertEqual(state["contents"][0]["parts"][0]["text"], "Pilih waktu.")
        self.assertEqual(state["quality_gate"]["reasons"], ["uji"])
        self.assertNotIn("ask_round", state)

    def test_registered_models_and_fallbacks_are_accepted(self) -> None:
        for model in model_registry.MODELS:
            with self.subTest(model=model):
                state = valid_state()
                state.update(model=model, fallback_model=model, ask_round=2)
                self.assertEqual(validate_resumable_state(state), state)

    def test_invalid_model(self) -> None:
        for model in ("model-palsu", None, [], {}):
            with self.subTest(model=model):
                self.assert_invalid({**valid_state(), "model": model})

    def test_invalid_fallback_model(self) -> None:
        for model in ("model-palsu", False, [], {}):
            with self.subTest(fallback_model=model):
                self.assert_invalid({**valid_state(), "fallback_model": model})

    def test_output_token_boundaries_are_accepted(self) -> None:
        for value in (None, 1, max(model_registry.OUTPUT_BUDGET_TOKENS.values())):
            with self.subTest(max_output_tokens=value):
                state = {**valid_state(), "max_output_tokens": value}
                self.assertEqual(validate_resumable_state(state)["max_output_tokens"], value)

    def test_invalid_output_token_values(self) -> None:
        for value in (0, -1, max(model_registry.OUTPUT_BUDGET_TOKENS.values()) + 1, "1", 1.5):
            with self.subTest(max_output_tokens=value):
                self.assert_invalid({**valid_state(), "max_output_tokens": value})

    def test_boolean_output_tokens_are_rejected(self) -> None:
        for value in (False, True):
            with self.subTest(max_output_tokens=value):
                self.assert_invalid({**valid_state(), "max_output_tokens": value})

    def test_invalid_ask_round(self) -> None:
        for value in (-1, False, True, None, "0", 1.5):
            with self.subTest(ask_round=value):
                self.assert_invalid({**valid_state(), "ask_round": value})

    def test_other_tool_name_is_rejected(self) -> None:
        self.assert_invalid({**valid_state(), "tool_name": "web_search"})

    def test_invalid_contents(self) -> None:
        for contents in (None, {}, "teks", [], ["teks"], [{}, None]):
            with self.subTest(contents=contents):
                self.assert_invalid({**valid_state(), "contents": contents})

    def test_non_dict_state_is_rejected(self) -> None:
        for state in (None, [], "state", 1):
            with self.subTest(state=state):
                self.assert_invalid(state)

    def test_missing_required_fields_are_rejected(self) -> None:
        for key in ("tool_name", "model", "contents", "system_instruction"):
            with self.subTest(key=key):
                state = valid_state()
                del state[key]
                self.assert_invalid(state)

    def test_invalid_system_instruction(self) -> None:
        for value in (None, [], 1):
            with self.subTest(system_instruction=value):
                self.assert_invalid({**valid_state(), "system_instruction": value})

    def test_invalid_quality_gate(self) -> None:
        for value in ([], "direct", False):
            with self.subTest(quality_gate=value):
                self.assert_invalid({**valid_state(), "quality_gate": value})

    def test_text_is_preserved_without_length_limit(self) -> None:
        state = valid_state()
        text = "teks panjang " * 20_000
        state["system_instruction"] = text
        state["contents"][0]["parts"][0]["text"] = text
        result = validate_resumable_state(state)
        self.assertEqual(result["system_instruction"], text)
        self.assertEqual(result["contents"][0]["parts"][0]["text"], text)


class PendingStoreTestCase(unittest.TestCase):
    """Checkpoint ask_user pada SQLite :memory: sungguhan: percakapan, pesan user sebagai induk, dan daun aktif."""

    def setUp(self) -> None:
        from store import db

        db.reset(":memory:")
        self.addCleanup(db.close)
        self.db = db
        self.cid = db.insert("conversations", {})["id"]
        self.user_message = db.insert("messages", {"conversation_id": self.cid, "role": "user", "content": "tanya"})["id"]
        self.assertTrue(conversations.advance_active_leaf(self.cid, None, self.user_message))
        self.state = {**valid_state(), "tree_parent_id": self.user_message, "tree_expected_leaf_id": self.user_message}

    def save(self, **kwargs: Any) -> str:
        return pending_tool_calls.save_pending_tool_call(self.cid, "ask_user_question", self.state, **kwargs)

    def claim(self, pending_id: str, **kwargs: Any) -> Any:
        return pending_tool_calls.claim_pending_tool_call(pending_id, conversation_id=self.cid, **kwargs)

    def expected_tree(self) -> dict[str, str]:
        return {"tree_parent_id": self.user_message, "tree_expected_leaf_id": self.user_message}


class PendingClaimTests(PendingStoreTestCase):
    """Klaim memetakan setiap `outcome` pending_tool_call_claim; tidak ada fallback ke DELETE/upsert lama."""

    def test_claimed_returns_row_with_attempt_and_lease(self) -> None:
        pending_id = self.save()
        claimed = self.claim(pending_id)
        self.assertEqual((claimed["outcome"], claimed["id"], claimed["conversation_id"]), ("claimed", pending_id, self.cid))
        self.assertTrue(claimed["attempt_id"])
        self.assertEqual(claimed["state"]["tree_parent_id"], self.user_message)
        row = self.db.row("SELECT * FROM pending_tool_calls WHERE id = ?", (pending_id,))
        self.assertEqual((row["status"], row["attempt_id"]), ("running", claimed["attempt_id"]))
        self.assertGreater(row["lease_expires_at"], self.db.now_iso(25))

    def test_double_claim_is_rejected_with_resume_in_progress(self) -> None:
        pending_id = self.save()
        self.claim(pending_id)
        with self.assertRaises(pending_tool_calls.ResumeInProgress):
            self.claim(pending_id)

    def test_expired_lease_can_be_claimed_again(self) -> None:
        pending_id = self.save()
        first = self.claim(pending_id)
        self.db.execute("UPDATE pending_tool_calls SET lease_expires_at = ? WHERE id = ?", (self.db.now_iso(-1), pending_id))
        second = self.claim(pending_id)
        self.assertNotEqual(first["attempt_id"], second["attempt_id"])

    def test_expected_tree_binding_matches_or_raises_branch_changed(self) -> None:
        pending_id = self.save()
        self.assertEqual(self.claim(pending_id, expected_tree=self.expected_tree())["outcome"], "claimed")
        self.db.execute("UPDATE pending_tool_calls SET status = 'pending', attempt_id = NULL, lease_expires_at = NULL")
        with self.assertRaises(pending_tool_calls.PendingBranchChanged):
            self.claim(pending_id, expected_tree={"tree_parent_id": "m1", "tree_expected_leaf_id": self.user_message})
        with self.assertRaises(pending_tool_calls.PendingBranchChanged):
            self.claim(pending_id, expected_tree={"tree_parent_id": self.user_message, "tree_expected_leaf_id": "m2"})

    def test_moved_leaf_is_branch_changed_not_missing(self) -> None:
        pending_id = self.save()
        newer = self.db.insert("messages", {"conversation_id": self.cid, "role": "assistant", "content": "x", "parent_id": self.user_message})["id"]
        self.assertTrue(conversations.advance_active_leaf(self.cid, self.user_message, newer))
        with self.assertRaises(pending_tool_calls.PendingBranchChanged):
            self.claim(pending_id, expected_tree=self.expected_tree())

    def test_unknown_pending_or_conversation_returns_none(self) -> None:
        pending_id = self.save()
        self.assertIsNone(self.claim("tidak-ada"))
        self.assertIsNone(pending_tool_calls.claim_pending_tool_call(pending_id, conversation_id="tidak-ada"))

    def test_finalized_returns_receipt_for_idempotent_retry(self) -> None:
        pending_id = self.save()
        claimed = self.claim(pending_id)
        pending_tool_calls.finalize_pending_tool_call(
            self.cid, pending_id, claimed["attempt_id"], self.user_message, {"content": "Jawaban"}, {"message": "Jawaban"}, unread=True)
        result = self.claim(pending_id)
        self.assertEqual(result["conversation_id"], self.cid)
        self.assertEqual(result["receipt"]["message"], "Jawaban")
        self.assertEqual(pending_tool_calls.load_pending_receipt(pending_id)["message"], "Jawaban")
        self.assertIsNone(pending_tool_calls.load_pending_receipt("tidak-ada"))

    def test_database_failure_is_not_swallowed_and_never_falls_back_to_delete(self) -> None:
        pending_id = self.save()
        with mock.patch.object(pending_tool_calls.rpc, "pending_tool_call_claim", side_effect=RuntimeError("koneksi putus")):
            with self.assertRaises(pending_tool_calls.PendingResumeCapabilityUnavailable) as raised:
                self.claim(pending_id)
        self.assertIsInstance(raised.exception.__cause__, RuntimeError)
        self.assertIsNotNone(pending_tool_calls.load_pending_tool_call(pending_id))

    def test_lease_seconds_clamped_and_invalid_env_falls_back(self) -> None:
        for raw, expected in (("10", 30), ("900", 900), ("abc", 300)):
            with self.subTest(raw=raw), mock.patch.dict(os.environ, {"PENDING_RESUME_LEASE_SECONDS": raw}):
                self.assertEqual(pending_tool_calls._lease_seconds(), expected)


class PendingReleaseFinalizeTests(PendingStoreTestCase):
    """Release dan finalize hanya sah untuk attempt yang sama (fencing lewat attempt_id)."""

    def release(self, pending_id: str, attempt_id: str | None) -> bool:
        return pending_tool_calls.release_pending_tool_call(self.cid, pending_id, attempt_id)

    def finalize(self, pending_id: str, attempt_id: str, leaf: str | None = None) -> dict[str, Any]:
        return pending_tool_calls.finalize_pending_tool_call(
            self.cid, pending_id, attempt_id, leaf or self.user_message,
            {"content": "Jawaban", "parent_id": self.user_message}, {"message": "Jawaban"}, unread=True)

    def test_release_without_attempt_does_nothing(self) -> None:
        pending_id = self.save()
        claimed = self.claim(pending_id)
        self.assertFalse(self.release(pending_id, None))
        self.assertEqual(self.db.row("SELECT status FROM pending_tool_calls WHERE id = ?", (pending_id,))["status"], "running")
        self.assertTrue(self.release(pending_id, claimed["attempt_id"]))

    def test_release_is_fenced_by_attempt_id_and_reports_whether_it_applied(self) -> None:
        pending_id = self.save()
        claimed = self.claim(pending_id)
        self.assertFalse(self.release(pending_id, "attempt-lain"))
        self.assertTrue(self.release(pending_id, claimed["attempt_id"]))
        self.assertFalse(self.release(pending_id, claimed["attempt_id"]))  # sudah dilepas
        row = self.db.row("SELECT status, attempt_id FROM pending_tool_calls WHERE id = ?", (pending_id,))
        self.assertEqual((row["status"], row["attempt_id"]), ("pending", None))

    def test_release_failure_is_reported_not_swallowed(self) -> None:
        with mock.patch.object(pending_tool_calls.rpc, "pending_tool_call_release", side_effect=RuntimeError("db mati")):
            with self.assertRaises(pending_tool_calls.PendingResumeCapabilityUnavailable):
                self.release("p1", "a1")

    def test_finalize_is_one_atomic_step_with_leaf_message_and_receipt(self) -> None:
        pending_id = self.save()
        claimed = self.claim(pending_id)
        result = self.finalize(pending_id, claimed["attempt_id"])
        self.assertEqual(result["outcome"], "finalized")
        message = self.db.row("SELECT * FROM messages WHERE id = ?", (result["message_id"],))
        self.assertEqual((message["content"], message["parent_id"]), ("Jawaban", self.user_message))
        self.assertEqual(self.db.row("SELECT active_leaf_id, ai_status FROM conversations WHERE id = ?", (self.cid,)),
                         {"active_leaf_id": message["id"], "ai_status": "idle"})
        self.assertIsNone(pending_tool_calls.load_pending_tool_call(pending_id))
        self.assertEqual(result["receipt"], {"message": "Jawaban", "message_id": message["id"]})

    def test_finalize_with_stale_attempt_is_stale_and_changes_nothing(self) -> None:
        pending_id = self.save()
        self.claim(pending_id)
        self.assertEqual(self.finalize(pending_id, "attempt-lain")["outcome"], "stale")
        self.assertEqual(self.finalize(pending_id, "attempt-lain", leaf="lain")["outcome"], "stale")
        self.assertEqual(self.db.scalar("SELECT count(*) FROM messages WHERE role = 'assistant'"), 0)
        self.assertIsNotNone(pending_tool_calls.load_pending_tool_call(pending_id))

    def test_finalize_failure_is_capability_unavailable(self) -> None:
        with mock.patch.object(pending_tool_calls.rpc, "pending_tool_call_finalize", side_effect=RuntimeError("timeout")):
            with self.assertRaises(pending_tool_calls.PendingResumeCapabilityUnavailable):
                self.finalize("p1", "a1")


class PendingSaveAndDeleteTests(PendingStoreTestCase):
    def test_save_stores_questions_next_to_state_and_marks_conversation_awaiting_input(self) -> None:
        pending_id = self.save()
        row = self.db.row("SELECT * FROM pending_tool_calls WHERE id = ?", (pending_id,))
        self.assertEqual(row["questions"], pending_tool_calls.extract_questions(self.state))
        self.assertEqual(row["state"], self.state)
        self.assertEqual(self.db.row("SELECT ai_status FROM conversations WHERE id = ?", (self.cid,))["ai_status"], "awaiting_input")

    def test_approval_card_questions_are_stored_so_the_card_can_be_recovered(self) -> None:
        card = [{"question": "Allow the agent to do this?", "header": "Approval", "kind": "approval", "multiSelect": False, "options": [{"id": "approve", "label": "Allow once"}, {"id": "deny", "label": "Deny"}]}]
        state = {**self.state, "contents": [{"role": "assistant", "parts": [{"type": "tool_call", "name": "send_message", "args": {"text": "x"}, "id": "c1"}]}]}
        pending_id = pending_tool_calls.save_pending_tool_call(self.cid, "ask_user_question", state, questions=card)
        row = self.db.row("SELECT questions FROM pending_tool_calls WHERE id = ?", (pending_id,))
        self.assertEqual(row["questions"], card)

    def test_second_save_without_expected_generation_is_rejected(self) -> None:
        self.save()
        with self.assertRaises(pending_tool_calls.PendingGenerationChanged):
            self.save()
        self.assertEqual(self.db.scalar("SELECT count(*) FROM pending_tool_calls"), 1)

    def test_repause_rotates_the_generation_for_the_claiming_attempt_only(self) -> None:
        old_id = self.save()
        claimed = self.claim(old_id)
        with self.assertRaises(pending_tool_calls.PendingGenerationChanged):
            self.save(expected_pending_id=old_id, attempt_id="attempt-lain")
        new_id = self.save(expected_pending_id=old_id, attempt_id=claimed["attempt_id"])
        self.assertNotEqual(new_id, old_id)
        self.assertIsNone(pending_tool_calls.load_pending_tool_call(old_id))

    def test_save_for_moved_leaf_is_rejected(self) -> None:
        self.state["tree_expected_leaf_id"] = "daun-lama"
        with self.assertRaises(pending_tool_calls.PendingGenerationChanged):
            self.save()

    def test_database_error_becomes_capability_unavailable(self) -> None:
        with mock.patch.object(pending_tool_calls.rpc, "pending_tool_call_replace", side_effect=RuntimeError("disk penuh")):
            with self.assertRaises(pending_tool_calls.PendingResumeCapabilityUnavailable):
                self.save()

    def test_load_and_delete(self) -> None:
        pending_id = self.save()
        loaded = pending_tool_calls.load_pending_tool_call(pending_id)
        self.assertEqual((loaded["id"], loaded["conversation_id"], loaded["tool_name"]), (pending_id, self.cid, "ask_user_question"))
        conversation_row = pending_tool_calls.load_conversation_pending_question(self.cid)
        self.assertEqual((conversation_row["id"], conversation_row["status"]), (pending_id, "pending"))
        self.assertNotIn("attempt_id", conversation_row)
        pending_tool_calls.delete_pending_tool_call(pending_id)
        self.assertIsNone(pending_tool_calls.load_pending_tool_call(pending_id))
        self.assertIsNone(pending_tool_calls.load_conversation_pending_question(self.cid))


class AskUserResponseEndpointTests(unittest.TestCase):
    def setUp(self) -> None:
        stack = ExitStack()
        self.addCleanup(stack.close)
        stack.enter_context(mock.patch.dict(os.environ, _OFFLINE_ENV))
        self.pending = {
            "id": "p1",
            "conversation_id": "c1",
            "tool_name": "ask_user_question",
            "state": valid_state(),
        }
        self.body = {"pending_id": "p1", "answers": [{"question": "Pilih waktu?", "selected": ["Pagi"]}]}
        self.load = stack.enter_context(patch_main("load_pending_tool_call", side_effect=lambda *a: self.pending))
        self.receipt = stack.enter_context(patch_main("load_pending_receipt", return_value=None))
        self.claim = stack.enter_context(
            patch_main("claim_pending_tool_call", side_effect=lambda *a, **k: {**self.pending, "attempt_id": "a1"})
        )
        self.finalize = stack.enter_context(patch_main("finalize_pending_tool_call", return_value={
            "outcome": "finalized",
            "receipt": {"message_id": "m1", "conversation_id": "c1", "message": "Jawaban uji.", "save_failed": False},
        }))
        self.release = stack.enter_context(patch_main("release_pending_tool_call"))
        self.conversation = stack.enter_context(
            patch_main("get_or_create_conversation", return_value={"id": "c1", "user_id": "u1"})
        )
        self.resume = stack.enter_context(patch_main("resume_agentic_stream", return_value=iter(["Jawaban uji."])))
        stack.enter_context(patch_main("set_ai_status", return_value=True))
        stack.enter_context(mock.patch.object(main, "ai_status_sweep_enabled", return_value=False))
        # create=True: sejak phase 238 `main` tidak lagi mengimpor fungsi ini; mock tetap memastikan ia tidak dipanggil.
        self.delete = stack.enter_context(mock.patch.object(main, "delete_pending_tool_call", create=True))
        self.save = stack.enter_context(patch_main("save_pending_tool_call", return_value="p2"))
        self.client = stack.enter_context(TestClient(main.app))

    def frames(self, response: Any) -> list[dict[str, Any]]:
        return [json.loads(line[5:]) for line in response.text.splitlines() if line.startswith("data:")]

    def test_missing_pending_returns_404_without_resume(self) -> None:
        self.load.side_effect = lambda *a: None
        response = self.client.post("/api/chat/ask-user-response", json=self.body)
        self.assertEqual(response.status_code, 404)
        self.assertEqual(response.json()["detail"]["message"], "This question was not found or is no longer valid.")
        self.load.assert_called_once_with("p1")
        self.claim.assert_not_called()
        self.conversation.assert_not_called()
        self.resume.assert_not_called()

    def test_failed_claim_after_validation_returns_404_without_resume(self) -> None:
        self.claim.side_effect = lambda *a, **k: None
        response = self.client.post("/api/chat/ask-user-response", json=self.body)
        self.assertEqual(response.status_code, 404)
        self.claim.assert_called_once_with("p1", conversation_id="c1")
        self.resume.assert_not_called()

    def test_claim_in_progress_returns_409(self) -> None:
        def busy(*args, **kwargs):
            raise pending_tool_calls.ResumeInProgress("p1")
        self.claim.side_effect = busy
        response = self.client.post("/api/chat/ask-user-response", json=self.body)
        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.json()["detail"]["code"], "resume_in_progress")
        self.resume.assert_not_called()

    def test_missing_pending_with_unavailable_receipt_store_returns_503(self) -> None:
        self.load.side_effect = lambda *a: None
        self.receipt.side_effect = pending_tool_calls.PendingResumeCapabilityUnavailable("r02 tidak ada")
        response = self.client.post("/api/chat/ask-user-response", json=self.body)
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.json()["detail"]["code"], "pending_resume_generation_unavailable")
        self.claim.assert_not_called()
        self.resume.assert_not_called()

    def test_invalid_state_is_never_claimed(self) -> None:
        self.pending["state"]["model"] = "model-palsu"
        response = self.client.post("/api/chat/ask-user-response", json=self.body)
        self.assertEqual(response.status_code, 400)
        self.claim.assert_not_called()

    def test_save_failure_releases_checkpoint(self) -> None:
        with patch_main("finalize_pending_tool_call", side_effect=RuntimeError("db mati")):
            response = self.client.post("/api/chat/ask-user-response", json=self.body)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.frames(response)[-1]["type"], "error")
        self.release.assert_called_once_with("c1", "p1", "a1")
        # The failure is injected at the transactional finalizer itself; the
        # fixture-level mock is deliberately bypassed by this test.
        self.finalize.assert_not_called()

    def test_model_error_releases_checkpoint(self) -> None:
        def broken(**kwargs):
            raise RuntimeError("provider gagal")
            yield  # pragma: no cover
        self.resume.side_effect = broken
        response = self.client.post("/api/chat/ask-user-response", json=self.body)
        self.assertEqual(self.frames(response)[-1]["type"], "error")
        deadline = time.monotonic() + 2
        while not self.release.called and time.monotonic() < deadline:
            time.sleep(0.01)
        self.release.assert_called_once_with("c1", "p1", "a1")
        self.finalize.assert_not_called()

    def test_invalid_model_returns_400_without_resume(self) -> None:
        self.pending["state"]["model"] = "model-palsu"
        response = self.client.post("/api/chat/ask-user-response", json=self.body)
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()["detail"]["message"], "This question is no longer valid. Please send your question again.")
        self.conversation.assert_not_called()
        self.resume.assert_not_called()

    def test_other_tool_returns_400_without_resume(self) -> None:
        self.pending["tool_name"] = "web_search"
        response = self.client.post("/api/chat/ask-user-response", json=self.body)
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()["detail"]["message"], "This pending tool call is not an ask_user_question.")
        self.conversation.assert_not_called()
        self.resume.assert_not_called()

    def test_non_dict_state_returns_400_without_resume(self) -> None:
        self.pending["state"] = None
        response = self.client.post("/api/chat/ask-user-response", json=self.body)
        self.assertEqual(response.status_code, 400)
        self.conversation.assert_not_called()
        self.resume.assert_not_called()

    def test_unowned_conversation_returns_404_without_resume(self) -> None:
        self.conversation.side_effect = HTTPException(status_code=404, detail="Percakapan tidak ditemukan.")
        response = self.client.post("/api/chat/ask-user-response", json=self.body)
        self.assertEqual(response.status_code, 404)
        self.conversation.assert_called_once_with(conversation_id="c1")
        self.resume.assert_not_called()

    def test_empty_conversation_never_creates_a_conversation(self) -> None:
        for value in (None, ""):
            with self.subTest(conversation_id=value):
                self.pending["conversation_id"] = value
                response = self.client.post("/api/chat/ask-user-response", json=self.body)
                self.assertEqual(response.status_code, 404)
        self.conversation.assert_not_called()
        self.resume.assert_not_called()

    def test_valid_request_resumes_once_with_validated_copy(self) -> None:
        original_state = self.pending["state"]
        response = self.client.post("/api/chat/ask-user-response", json=self.body)
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.headers["content-type"].startswith("text/event-stream"))
        self.conversation.assert_called_once_with(conversation_id="c1")
        self.resume.assert_called_once()
        state = self.resume.call_args.kwargs["resumable_state"]
        self.assertIsNot(state, original_state)
        self.assertEqual(state["model"], original_state["model"])
        self.assertIn(state["model"], model_registry.MODELS)
        self.assertEqual(state["ask_round"], 0)
        self.assertNotIn("ask_round", original_state)
        self.assertEqual([frame["type"] for frame in self.frames(response)], ["status", "token", "status", "done"])
        self.delete.assert_not_called()
        self.finalize.assert_called_once()
        self.release.assert_not_called()

    def test_second_post_with_same_pending_id_returns_404(self) -> None:
        results = iter([{**self.pending, "attempt_id": "a1"}, None])
        self.claim.side_effect = lambda *a, **k: next(results)
        first = self.client.post("/api/chat/ask-user-response", json=self.body)
        second = self.client.post("/api/chat/ask-user-response", json=self.body)
        self.assertEqual(first.status_code, 200)
        self.assertEqual(second.status_code, 404)
        self.assertEqual(self.claim.call_args_list, [mock.call("p1", conversation_id="c1"), mock.call("p1", conversation_id="c1")])
        # Kepemilikan dicek sebelum klaim, jadi request kedua juga memeriksanya.
        self.assertEqual(self.conversation.call_count, 2)
        self.resume.assert_called_once()

    def test_pause_again_sends_new_pending_id(self) -> None:
        self.resume.return_value = iter([
            ("__paused__", "ask_user_question", {"questions": [{"question": "Lagi?"}]}, valid_state())
        ])
        response = self.client.post("/api/chat/ask-user-response", json=self.body)
        self.assertEqual(response.status_code, 200)
        frames = self.frames(response)
        self.assertEqual([frame["type"] for frame in frames], ["status", "ask_user_question"])
        self.assertEqual(frames[-1]["pending_id"], "p2")
        self.save.assert_called_once()
        self.delete.assert_not_called()
        self.finalize.assert_not_called()


if __name__ == "__main__":
    unittest.main()
