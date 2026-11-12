"""Phase 260: pemanggil internal Gemini (judul, chip) tidak menyimpan teks maaf dan tidak mencoba model di luar registry."""

import os
import unittest
from unittest import mock

_OFFLINE_ENV = {
    "GEMINI_API_KEY": "offline-dummy-key",
    "TAVILY_API_KEY": "",
}

# Impor modul asli tanpa membaca .env atau membangun klien layanan sungguhan.
with (
    mock.patch.dict(os.environ, _OFFLINE_ENV),
    mock.patch("dotenv.load_dotenv", return_value=False),
    mock.patch("google.genai.Client", return_value=mock.Mock(name="gemini_offline")),
):
    import gemini_client
    import main
    from chat_pipeline import helpers as chat_helpers

APOLOGY = "Sorry, I ran into a problem while handling that request."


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
    def test_title_falls_back_to_the_first_words_when_gemini_fails_and_no_legacy_models_tried(self) -> None:
        with mock.patch.object(gemini_client, "_generate_once", side_effect=RuntimeError("down")) as once, \
                mock.patch.object(chat_helpers, "set_conversation_title") as set_title, \
                mock.patch("builtins.print"):
            chat_helpers._maybe_generate_title("c1", "pertanyaan", "jawaban")
        set_title.assert_called_once_with("c1", "pertanyaan")  # 14b.B1d: tidak pernah tanpa judul; teks maaf tidak pernah menjadi judul
        self.assertEqual([call.kwargs["model"] for call in once.call_args_list], ["gemini-3.5-flash-lite"])

    def test_title_is_saved_on_success(self) -> None:
        with mock.patch.object(gemini_client, "_generate_once", return_value='"Judul Baru"'), \
                mock.patch.object(chat_helpers, "set_conversation_title") as set_title:
            chat_helpers._maybe_generate_title("c1", "pertanyaan", "jawaban")
        set_title.assert_called_once_with("c1", "Judul Baru")


if __name__ == "__main__":
    unittest.main()
