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
_fake_supabase = mock.Mock()
_fake_supabase.table.side_effect = AssertionError("Query Supabase belum dipalsukan.")
_fake_supabase.rpc.side_effect = AssertionError("RPC Supabase belum dipalsukan.")
_fake_gemini = mock.Mock()
_fake_gemini.models.generate_content_stream.side_effect = AssertionError(
    "Panggilan Gemini belum dipalsukan."
)

# Config tidak membaca .env; konstruksi klien saat import juga dipalsukan.
with (
    mock.patch.dict(os.environ, _OFFLINE_ENV),
    mock.patch("dotenv.load_dotenv", return_value=False),
    mock.patch("supabase.create_client", return_value=_fake_supabase),
    mock.patch("google.genai.Client", return_value=_fake_gemini),
):
    import main
    import auth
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


class FakeRpcClient:
    """Catat panggilan `supabase.rpc(name, params).execute()` tanpa mengakses Supabase (kontrak generation R02)."""

    def __init__(self, data: Any = None, error: Exception | None = None) -> None:
        self.data = data
        self.error = error
        self.calls: list[tuple[str, dict[str, Any]]] = []

    def rpc(self, name: str, params: dict[str, Any]) -> "FakeRpcClient":
        self.calls.append((name, params))
        return self

    def execute(self) -> Any:
        if self.error is not None:
            raise self.error
        return mock.Mock(data=self.data)


class PendingRpcClaimTests(unittest.TestCase):
    """Adapter klaim memetakan setiap `outcome` RPC `pending_tool_call_claim`; tidak ada fallback ke DELETE/upsert lama.

    Menggantikan dua kelas lama (`PendingClaimTests`/`LeaseClaimTests`, di-skip sejak R02) yang menguji jalur DELETE/UPDATE yang
    sudah dihapus. Kontrak SQL-nya diuji di `supabase/tests/pending_tool_call_generation_fencing.sql`.
    """

    def claim(self, client: FakeRpcClient, **kwargs: Any) -> Any:
        with mock.patch.object(pending_tool_calls, "supabase", client):
            return pending_tool_calls.claim_pending_tool_call("u1", "p1", conversation_id="c1", **kwargs)

    def test_claimed_returns_row_with_attempt_and_sends_owner_scoped_params(self) -> None:
        row = {"outcome": "claimed", "id": "p1", "attempt_id": "a1", "state": valid_state()}
        client = FakeRpcClient([row])
        self.assertIs(self.claim(client), row)
        (name, params), = client.calls
        self.assertEqual(name, "pending_tool_call_claim")
        self.assertEqual((params["p_user_id"], params["p_conversation_id"], params["p_pending_id"]), ("u1", "c1", "p1"))
        self.assertIsNone(params["p_expected_parent"])
        self.assertIsNone(params["p_expected_leaf"])
        self.assertGreaterEqual(params["p_lease_seconds"], 30)

    def test_expected_tree_binding_is_forwarded(self) -> None:
        client = FakeRpcClient([{"outcome": "claimed", "id": "p1"}])
        self.claim(client, expected_tree={"tree_parent_id": "m1", "tree_expected_leaf_id": "m2"})
        params = client.calls[0][1]
        self.assertEqual((params["p_expected_parent"], params["p_expected_leaf"]), ("m1", "m2"))

    def test_running_lease_raises_resume_in_progress(self) -> None:
        with self.assertRaises(pending_tool_calls.ResumeInProgress):
            self.claim(FakeRpcClient([{"outcome": "running", "id": "p1"}]))

    def test_changed_branch_raises_and_is_not_treated_as_missing(self) -> None:
        with self.assertRaises(pending_tool_calls.PendingBranchChanged):
            self.claim(FakeRpcClient([{"outcome": "branch_changed", "id": "p1"}]))

    def test_missing_or_unknown_outcome_returns_none(self) -> None:
        for data in ([], None, [{"outcome": "not_found"}], [{"outcome": "tidak-dikenal"}], ["bukan dict"]):
            with self.subTest(data=data):
                self.assertIsNone(self.claim(FakeRpcClient(data)))

    def test_finalized_returns_receipt_for_idempotent_retry(self) -> None:
        receipt = {"message_id": "m1", "message": "Jawaban"}
        result = self.claim(FakeRpcClient([{"outcome": "finalized", "receipt": receipt}]))
        self.assertEqual(result, {"receipt": receipt, "conversation_id": "c1"})

    def test_rpc_failure_is_not_swallowed_and_never_falls_back_to_delete(self) -> None:
        client = FakeRpcClient(error=RuntimeError("koneksi putus"))
        with self.assertRaises(pending_tool_calls.PendingResumeCapabilityUnavailable) as raised:
            self.claim(client)
        self.assertIsInstance(raised.exception.__cause__, RuntimeError)
        self.assertEqual([name for name, _ in client.calls], ["pending_tool_call_claim"])

    def test_lease_seconds_clamped_and_invalid_env_falls_back(self) -> None:
        for raw, expected in (("10", 30), ("900", 900), ("abc", 300)):
            with self.subTest(raw=raw), mock.patch.dict(os.environ, {"PENDING_RESUME_LEASE_SECONDS": raw}):
                client = FakeRpcClient([{"outcome": "claimed", "id": "p1"}])
                self.claim(client)
                self.assertEqual(client.calls[0][1]["p_lease_seconds"], expected)


class PendingRpcReleaseFinalizeTests(unittest.TestCase):
    """Release dan finalize hanya sah untuk attempt yang sama (fencing lewat RPC), bukan UPDATE/DELETE langsung."""

    def release(self, client: FakeRpcClient, attempt_id: str | None = "a1") -> bool:
        with mock.patch.object(pending_tool_calls, "supabase", client):
            return pending_tool_calls.release_pending_tool_call("u1", "c1", "p1", attempt_id)

    def test_release_without_attempt_does_nothing(self) -> None:
        client = FakeRpcClient(True)
        self.assertFalse(self.release(client, attempt_id=None))
        self.assertEqual(client.calls, [])

    def test_release_is_fenced_by_attempt_id_and_reports_whether_it_applied(self) -> None:
        client = FakeRpcClient(True)
        self.assertTrue(self.release(client))
        name, params = client.calls[0]
        self.assertEqual(name, "pending_tool_call_release")
        self.assertEqual(params, {"p_user_id": "u1", "p_conversation_id": "c1", "p_pending_id": "p1", "p_attempt_id": "a1"})
        self.assertFalse(self.release(FakeRpcClient(False)))  # attempt lain sudah mengambil alih: tidak ada yang dilepas

    def test_release_failure_is_reported_not_swallowed(self) -> None:
        with self.assertRaises(pending_tool_calls.PendingResumeCapabilityUnavailable):
            self.release(FakeRpcClient(error=RuntimeError("db mati")))

    def finalize(self, client: FakeRpcClient) -> dict[str, Any]:
        with mock.patch.object(pending_tool_calls, "supabase", client):
            return pending_tool_calls.finalize_pending_tool_call(
                "u1", "c1", "p1", "a1", "leaf-1", {"content": "Jawaban"}, {"message": "Jawaban"}, unread=True,
            )

    def test_finalize_sends_one_atomic_rpc_with_leaf_message_and_receipt(self) -> None:
        row = {"outcome": "finalized", "message_id": "m1", "receipt": {"message": "Jawaban"}}
        client = FakeRpcClient([row])
        self.assertIs(self.finalize(client), row)
        name, params = client.calls[0]
        self.assertEqual(name, "pending_tool_call_finalize")
        self.assertEqual(params["p_attempt_id"], "a1")
        self.assertEqual(params["p_expected_leaf"], "leaf-1")
        self.assertEqual(params["p_message"], {"content": "Jawaban"})
        self.assertEqual(params["p_receipt"], {"message": "Jawaban"})
        self.assertIs(params["p_unread"], True)

    def test_finalize_without_result_means_generation_changed(self) -> None:
        for data in ([], None, ["bukan dict"]):
            with self.subTest(data=data), self.assertRaises(pending_tool_calls.PendingGenerationChanged):
                self.finalize(FakeRpcClient(data))

    def test_finalize_rpc_failure_is_capability_unavailable(self) -> None:
        with self.assertRaises(pending_tool_calls.PendingResumeCapabilityUnavailable):
            self.finalize(FakeRpcClient(error=RuntimeError("timeout")))


class AskUserResponseEndpointTests(unittest.TestCase):
    def setUp(self) -> None:
        stack = ExitStack()
        self.addCleanup(stack.close)
        stack.enter_context(mock.patch.dict(os.environ, _OFFLINE_ENV))
        stack.enter_context(
            mock.patch.dict(main.app.dependency_overrides, {auth.get_current_user: lambda: {"user_id": "u1"}})
        )
        self.pending = {
            "id": "p1",
            "conversation_id": "c1",
            "tool_name": "ask_user_question",
            "state": valid_state(),
        }
        self.body = {"pending_id": "p1", "answers": [{"question": "Pilih waktu?", "selected": ["Pagi"]}]}
        self.load = stack.enter_context(patch_main("load_pending_tool_call", side_effect=lambda *a: self.pending))
        self.receipt = stack.enter_context(patch_main("load_pending_receipt", return_value=None))
        self.quota = stack.enter_context(patch_main("check_and_increment", return_value=True))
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
        stack.enter_context(mock.patch.object(main, "sweep_enabled", return_value=False))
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
        self.assertEqual(response.json()["detail"], "Pertanyaan ini tidak ditemukan atau sudah tidak berlaku.")
        self.load.assert_called_once_with("u1", "p1")
        self.claim.assert_not_called()
        self.conversation.assert_not_called()
        self.resume.assert_not_called()

    def test_failed_claim_after_validation_returns_404_without_resume(self) -> None:
        self.claim.side_effect = lambda *a, **k: None
        response = self.client.post("/api/chat/ask-user-response", json=self.body)
        self.assertEqual(response.status_code, 404)
        self.claim.assert_called_once_with("u1", "p1", conversation_id="c1")
        self.resume.assert_not_called()

    def test_claim_in_progress_returns_409(self) -> None:
        def busy(*args, **kwargs):
            raise pending_tool_calls.ResumeInProgress("p1")
        self.claim.side_effect = busy
        response = self.client.post("/api/chat/ask-user-response", json=self.body)
        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.json()["detail"]["code"], "resume_in_progress")
        self.resume.assert_not_called()

    def test_resume_quota_exhausted_returns_429_without_claim(self) -> None:
        self.quota.return_value = False
        response = self.client.post("/api/chat/ask-user-response", json=self.body)
        self.assertEqual(response.status_code, 429)
        self.quota.assert_called_once_with("u1", "text_calls")
        self.claim.assert_not_called()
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
        self.release.assert_called_once_with("u1", "c1", "p1", "a1")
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
        self.release.assert_called_once_with("u1", "c1", "p1", "a1")
        self.finalize.assert_not_called()

    def test_invalid_model_returns_400_without_resume(self) -> None:
        self.pending["state"]["model"] = "model-palsu"
        response = self.client.post("/api/chat/ask-user-response", json=self.body)
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()["detail"], "Pertanyaan ini sudah tidak valid. Kirim ulang pertanyaanmu.")
        self.conversation.assert_not_called()
        self.resume.assert_not_called()

    def test_other_tool_returns_400_without_resume(self) -> None:
        self.pending["tool_name"] = "web_search"
        response = self.client.post("/api/chat/ask-user-response", json=self.body)
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()["detail"], "Pending tool call ini bukan ask_user_question.")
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
        self.conversation.assert_called_once_with(conversation_id="c1", user_id="u1")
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
        self.conversation.assert_called_once_with(conversation_id="c1", user_id="u1")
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
        self.assertEqual(self.claim.call_args_list, [mock.call("u1", "p1", conversation_id="c1"), mock.call("u1", "p1", conversation_id="c1")])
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
