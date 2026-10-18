"""Phase 276: referensi berkas Gemini terikat ke pengguna lewat tanda tangan HMAC (opt-in, kompatibel mundur)."""

import os
import unittest
from contextlib import ExitStack
from types import SimpleNamespace
from unittest import mock

import file_uri_tokens as tokens

_OFFLINE_ENV = {
    "SUPABASE_URL": "http://127.0.0.1:9",
    "SUPABASE_SERVICE_ROLE_KEY": "aaaa.bbbb.cccc",
    "GEMINI_API_KEY": "offline-dummy-key",
    "TAVILY_API_KEY": "",
}

# Impor modul asli tanpa membaca .env atau membangun klien layanan sungguhan.
with (
    mock.patch.dict(os.environ, _OFFLINE_ENV),
    mock.patch("dotenv.load_dotenv", return_value=False),
    mock.patch("supabase.create_client", return_value=mock.Mock(name="supabase_offline")),
    mock.patch("google.genai.Client", return_value=mock.Mock(name="gemini_offline")),
):
    import auth
    import main
    from chat_pipeline import stream_response
    from fastapi.testclient import TestClient
    from test_support_patching import patch_main

URI = "https://generativelanguage.googleapis.com/v1beta/files/abc123"
SECRET_ENV = {"FILE_URI_SIGNING_SECRET": "rahasia-uji-bukan-produksi"}


class TokenTests(unittest.TestCase):
    def setUp(self) -> None:
        patcher = mock.patch.dict(os.environ, SECRET_ENV)
        patcher.start()
        self.addCleanup(patcher.stop)
        os.environ.pop("FILE_URI_SIGNING_ENFORCE", None)

    def test_round_trip_for_the_same_user(self) -> None:
        token = tokens.sign("user-a", URI)
        self.assertTrue(token.startswith(URI + "~sig="))
        self.assertEqual(tokens.verify("user-a", token), URI)

    def test_other_users_tampered_and_truncated_tokens_are_rejected(self) -> None:
        token = tokens.sign("user-a", URI)
        mac = token.rsplit("~sig=", 1)[1]
        bad = (
            ("user-b", token),
            ("user-a", token[:-1] + ("0" if token[-1] != "0" else "1")),
            ("user-a", token[:-4]),
            ("user-a", URI.replace("abc123", "zzz999") + "~sig=" + mac),
            ("user-a", "~sig=" + mac),
            ("user-a", URI + "~sig="),
        )
        for user, candidate in bad:
            with self.subTest(candidate=candidate[-12:], user=user), self.assertRaises(tokens.InvalidFileReference):
                tokens.verify(user, candidate)

    def test_legacy_unsigned_uri_is_accepted_until_enforcement(self) -> None:
        self.assertEqual(tokens.verify("user-a", URI), URI)
        with mock.patch.dict(os.environ, {"FILE_URI_SIGNING_ENFORCE": "true"}):
            with self.assertRaises(tokens.InvalidFileReference):
                tokens.verify("user-a", URI)
            self.assertEqual(tokens.verify("user-a", tokens.sign("user-a", URI)), URI)

    def test_without_a_secret_nothing_changes_and_leftover_suffix_is_stripped(self) -> None:
        token = tokens.sign("user-a", URI)
        with mock.patch.dict(os.environ, {"FILE_URI_SIGNING_SECRET": ""}):
            self.assertFalse(tokens.signing_enabled())
            self.assertEqual(tokens.sign("user-a", URI), URI)
            self.assertIsNone(tokens.sign("user-a", None))
            self.assertEqual(tokens.verify("user-a", URI), URI)
            self.assertEqual(tokens.verify("user-a", token), URI)  # rollback: klien masih membawa token lama
            with mock.patch.dict(os.environ, {"FILE_URI_SIGNING_ENFORCE": "true"}):
                self.assertEqual(tokens.verify("user-a", URI), URI)  # enforce tanpa secret tidak mengunci pengguna

    def test_different_secret_invalidates_old_tokens(self) -> None:
        token = tokens.sign("user-a", URI)
        with mock.patch.dict(os.environ, {"FILE_URI_SIGNING_SECRET": "rahasia-lain"}), self.assertRaises(tokens.InvalidFileReference):
            tokens.verify("user-a", token)

    def test_empty_uri_is_passed_through(self) -> None:
        self.assertIsNone(tokens.sign("user-a", None))
        self.assertEqual(tokens.sign("user-a", ""), "")


class EndpointTests(unittest.TestCase):
    def setUp(self) -> None:
        stack = ExitStack()
        self.addCleanup(stack.close)
        stack.enter_context(mock.patch.dict(os.environ, {**_OFFLINE_ENV, **SECRET_ENV}))
        os.environ.pop("FILE_URI_SIGNING_ENFORCE", None)
        self.user = {"user_id": "user-a"}
        stack.enter_context(mock.patch.dict(main.app.dependency_overrides, {auth.get_current_user: lambda: dict(self.user)}))
        stack.enter_context(mock.patch.object(main, "sweep_enabled", return_value=False))
        stack.enter_context(mock.patch.object(main, "ai_status_sweep_enabled", return_value=False))
        stack.enter_context(patch_main("check_burst_guard", return_value=True))
        stack.enter_context(patch_main("check_and_increment", return_value=True))
        self.resolve = stack.enter_context(patch_main("resolve_file_reference", return_value=None))
        self.client = stack.enter_context(TestClient(main.app))

    def post(self, references: list[str]):
        import json

        return self.client.post("/api/chat/stream", data={"message": "Halo", "incognito": "true", "file_references": json.dumps(references)})

    def test_foreign_or_tampered_reference_is_rejected_before_any_gemini_call(self) -> None:
        foreign = tokens.sign("user-b", URI)
        response = self.post([foreign])
        self.assertEqual(response.status_code, 400)
        self.assertIn("tidak valid", response.json()["detail"])
        self.assertNotIn("sig=", response.text)
        self.resolve.assert_not_called()

    def test_valid_token_resolves_the_bare_uri(self) -> None:
        response = self.post([tokens.sign("user-a", URI)])
        self.assertEqual(response.status_code, 400)  # resolve palsu mengembalikan None -> 400 'tidak dapat di-resolve'
        self.assertIn("di-resolve", response.json()["detail"])
        self.resolve.assert_called_once_with(URI)

    def test_enforcement_rejects_plain_uri(self) -> None:
        with mock.patch.dict(os.environ, {"FILE_URI_SIGNING_ENFORCE": "true"}):
            response = self.post([URI])
        self.assertEqual(response.status_code, 400)
        self.assertIn("tidak valid", response.json()["detail"])
        self.resolve.assert_not_called()

    def test_done_frame_carries_signed_uris_bound_to_the_user(self) -> None:
        import json

        import test_stream_offload as offload

        refs = ([SimpleNamespace(uri=URI)], [], [])
        with offload._stream_patches({"prepare_file_contexts": mock.Mock(return_value=refs)}):
            os.environ.update(SECRET_ENV)
            response = self.client.post("/api/chat/stream", data=offload._CHAT_BODY)
        self.assertEqual(response.status_code, 200)
        frames = [json.loads(line[5:]) for line in response.text.splitlines() if line.startswith("data:")]
        done = next(frame for frame in frames if frame["type"] == "done")
        self.assertEqual(len(done["file_uris"]), 1)
        self.assertTrue(done["file_uris"][0].startswith(URI + "~sig="))
        self.assertEqual(tokens.verify("user-1", done["file_uris"][0]), URI)
        with self.assertRaises(tokens.InvalidFileReference):
            tokens.verify("user-2", done["file_uris"][0])


class SigningModeTests(unittest.TestCase):
    """Phase 284 M4 (AUD-008): mode tanda tangan terlihat dan diperingatkan di produksi bila belum ditegakkan."""

    def env(self, secret, enforce):
        values = {tokens.SECRET_ENV: secret, tokens.ENFORCE_ENV: enforce}
        return mock.patch.dict(os.environ, values)

    def test_mode_matrix(self) -> None:
        cases = (("", "", "off"), ("", "true", "off"), ("rahasia", "", "compat"), ("rahasia", "false", "compat"),
                 ("rahasia", "true", "enforced"))
        for secret, enforce, expected in cases:
            with self.subTest(secret=bool(secret), enforce=enforce), self.env(secret, enforce):
                self.assertEqual(tokens.mode(), expected)

    def test_warning_only_in_production_without_enforcement(self) -> None:
        with self.env("", ""):
            self.assertIsNone(tokens.warn_if_unsafe(False))
            with self.assertLogs("file_uri_tokens", level="WARNING"):
                message = tokens.warn_if_unsafe(True)
            self.assertIn("mode=off", message)
        with self.env("rahasia", "true"):
            self.assertIsNone(tokens.warn_if_unsafe(True))

    def test_warning_and_health_never_leak_the_secret(self) -> None:
        import main
        from fastapi.testclient import TestClient

        with self.env("nilai-rahasia-284", ""):
            with self.assertLogs("file_uri_tokens", level="WARNING"):
                message = tokens.warn_if_unsafe(True)
            body = TestClient(main.app).get("/health").json()
        self.assertNotIn("nilai-rahasia-284", message)
        self.assertEqual(body["file_uri_signing"], "compat")
        self.assertNotIn("nilai-rahasia-284", str(body))

if __name__ == "__main__":
    unittest.main()
