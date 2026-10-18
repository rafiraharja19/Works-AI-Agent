"""Phase 260: pemanggil internal Gemini (judul, chip) tidak menyimpan teks maaf dan tidak mencoba model di luar registry."""

import os
import unittest
from unittest import mock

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
    import follow_up_chips
    import gemini_client
    import main
    from chat_pipeline import helpers as chat_helpers

APOLOGY = "Maaf, saya sedang mengalami kendala saat memproses permintaan tersebut."


class GenerateFailureModeTests(unittest.TestCase):
    def test_default_mode_still_returns_apology_after_trying_legacy_fallbacks(self) -> None:
        with mock.patch.object(gemini_client, "_generate_once", side_effect=RuntimeError("down")) as once, \
                mock.patch("builtins.print"):
            result = gemini_client.generate(contents=[{"role": "user", "text": "halo"}], model="m-utama")
        self.assertEqual(result, APOLOGY)
        self.assertGreater(once.call_count, 1)
        tried = [call.kwargs["model"] for call in once.call_args_list]
        self.assertTrue(set(gemini_client.FALLBACK_MODELS) & set(tried))

    def test_raise_on_failure_raises_and_skips_legacy_models(self) -> None:
        with mock.patch.object(gemini_client, "_generate_once", side_effect=RuntimeError("down")) as once, \
                mock.patch("builtins.print"):
            with self.assertRaises(gemini_client.GeminiUnavailableError):
                gemini_client.generate(
                    contents=[{"role": "user", "text": "halo"}],
                    model="m-utama",
                    fallback_models=[],
                    raise_on_failure=True,
                )
        self.assertEqual([call.kwargs["model"] for call in once.call_args_list], ["m-utama"])

    def test_raise_on_failure_does_not_change_success(self) -> None:
        with mock.patch.object(gemini_client, "_generate_once", return_value="jawaban"):
            self.assertEqual(
                gemini_client.generate(
                    contents=[{"role": "user", "text": "halo"}], model="m", fallback_models=[], raise_on_failure=True
                ),
                "jawaban",
            )


class InternalCallersTests(unittest.TestCase):
    def test_title_not_set_when_gemini_fails_and_no_legacy_models_tried(self) -> None:
        with mock.patch.object(gemini_client, "_generate_once", side_effect=RuntimeError("down")) as once, \
                mock.patch.object(chat_helpers, "set_conversation_title") as set_title, \
                mock.patch("builtins.print"):
            chat_helpers._maybe_generate_title("c1", "pertanyaan", "jawaban")
        set_title.assert_not_called()
        self.assertEqual([call.kwargs["model"] for call in once.call_args_list], ["gemini-3.5-flash-lite"])

    def test_title_is_saved_on_success(self) -> None:
        with mock.patch.object(gemini_client, "_generate_once", return_value='"Judul Baru"'), \
                mock.patch.object(chat_helpers, "set_conversation_title") as set_title:
            chat_helpers._maybe_generate_title("c1", "pertanyaan", "jawaban")
        set_title.assert_called_once_with("c1", "Judul Baru")

    def test_chips_request_raise_mode_without_legacy_models(self) -> None:
        captured: dict = {}

        def fake_generate(**kwargs):
            captured.update(kwargs)
            return '["Apa contohnya?", "Bagaimana caranya?"]'

        follow_up_chips.generate_follow_ups("q", "a" * 400, generate_fn=fake_generate, redact=lambda text: text)
        self.assertIs(captured.get("raise_on_failure"), True)
        self.assertEqual(captured.get("fallback_models"), [])

    def test_chips_are_empty_when_gemini_unavailable(self) -> None:
        def unavailable(**kwargs):
            raise gemini_client.GeminiUnavailableError("down")

        with mock.patch("builtins.print"):
            self.assertEqual(
                follow_up_chips.generate_follow_ups("q", "a" * 400, generate_fn=unavailable, redact=lambda text: text), []
            )


if __name__ == "__main__":
    unittest.main()
