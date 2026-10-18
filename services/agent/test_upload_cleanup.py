"""Uji cleanup sebelum SSE, validasi referensi, dan urutan percakapan tanpa jaringan."""

from __future__ import annotations

import json
import os
import tempfile
import unittest
from test_support_patching import patch_main
from contextlib import ExitStack
from pathlib import Path
from types import SimpleNamespace
from typing import Any, AsyncIterator, BinaryIO, Callable
from unittest import mock

from fastapi import HTTPException
from fastapi.testclient import TestClient
from httpx import Response


_OFFLINE_ENV: dict[str, str] = {
    "SUPABASE_URL": "http://127.0.0.1:9",
    "SUPABASE_SERVICE_ROLE_KEY": "aaaa.bbbb.cccc",
    "GEMINI_API_KEY": "offline-dummy-key",
    "TAVILY_API_KEY": "",
    "HTTP_PROXY": "http://127.0.0.1:9",
    "HTTPS_PROXY": "http://127.0.0.1:9",
    "NO_PROXY": "",
    "PYTHONDONTWRITEBYTECODE": "1",
    "PYTHON_DOTENV_DISABLED": "1",
    "CHAT_FILE_SWEEP_ENABLED": "false",
    "AI_STATUS_SWEEP_ENABLED": "false",
    "AI_BRIEF_HABIT": "off",
    "AI_ACCOUNT_MEMORY": "off",
    "AI_CONVERSATION_SUMMARY": "off",
    "AI_RESPONSE_TELEMETRY_ENABLED": "false",
}
_USER_ID: str = "offline-user"
_REAL_NAMED_TEMPORARY_FILE: Callable[..., Any] = tempfile.NamedTemporaryFile
_fake_supabase: mock.Mock = mock.Mock(name="supabase_offline")
_fake_supabase.table.side_effect = AssertionError("Query Supabase belum dipalsukan.")
_fake_supabase.rpc.side_effect = AssertionError("RPC Supabase belum dipalsukan.")
_fake_supabase.auth.get_user.side_effect = AssertionError("Autentikasi belum dipalsukan.")
_fake_gemini: mock.Mock = mock.Mock(name="gemini_offline")
_fake_gemini.files.upload.side_effect = AssertionError("Unggah Gemini belum dipalsukan.")
_fake_gemini.files.get.side_effect = AssertionError("Pembacaan Gemini belum dipalsukan.")
_fake_gemini.models.generate_content.side_effect = AssertionError("Generasi belum dipalsukan.")
_fake_gemini.models.generate_content_stream.side_effect = AssertionError("Stream belum dipalsukan.")

# Impor modul asli dengan konfigurasi dummy, tanpa membaca .env atau klien sungguhan.
with (
    mock.patch.dict(os.environ, _OFFLINE_ENV),
    mock.patch("dotenv.load_dotenv", return_value=False),
    mock.patch("supabase.create_client", return_value=_fake_supabase),
    mock.patch("google.genai.Client", return_value=_fake_gemini),
):
    import conversations
    import main
    import shutil
    import auth
    from chat_pipeline import files as file_helpers
    from upload_limits import MAX_FILES_PER_MESSAGE


class UploadCleanupTests(unittest.TestCase):
    def setUp(self) -> None:
        stack: ExitStack = ExitStack()
        self.addCleanup(stack.close)
        stack.enter_context(mock.patch.dict(os.environ, _OFFLINE_ENV))
        self.temp_dir: str = stack.enter_context(tempfile.TemporaryDirectory(prefix="phase251-"))
        self.events: list[str] = []
        self.inserted: list[dict[str, Any]] = []
        self.queries: list[mock.Mock] = []
        self.uploaded_paths: list[Path] = []
        self.stream_arguments: list[dict[str, Any]] = []
        self.fail_upload_number: int | None = None
        self.fail_create: bool = False
        self.rows: list[dict[str, Any]] = [
            {"id": "own-c1", "user_id": _USER_ID, "running_summary": None},
            {"id": "other-c1", "user_id": "other-user", "running_summary": None},
        ]
        self.supabase: mock.Mock = mock.Mock(name="supabase_conversations")
        self.supabase.table.side_effect = self._conversation_query
        self.supabase.rpc.side_effect = AssertionError("RPC tidak boleh dipanggil.")
        stack.enter_context(mock.patch.object(conversations, "supabase", self.supabase))
        self.conversation: mock.Mock = stack.enter_context(
            patch_main("get_or_create_conversation", wraps=conversations.get_or_create_conversation)
        )
        self.gemini: mock.Mock = mock.Mock(name="gemini_files")
        self.gemini.files.upload.side_effect = self._upload_file
        self.gemini.files.get.side_effect = self._get_file
        stack.enter_context(mock.patch.object(file_helpers, "client", self.gemini))
        self.wait_readable: mock.Mock = stack.enter_context(
            patch_main("wait_until_readable", side_effect=self._readable)
        )
        self.fetch: mock.Mock = stack.enter_context(
            mock.patch.object(
                file_helpers,
                "fetch_allowed_file",
                side_effect=AssertionError("Unduhan URL belum dipalsukan."),
            )
        )
        self.tempfile: mock.Mock = stack.enter_context(
            mock.patch.object(tempfile, "NamedTemporaryFile", side_effect=self._temporary_file)
        )
        self.burst: mock.Mock = stack.enter_context(
            patch_main("check_burst_guard", side_effect=self._allow_burst)
        )
        self.quota: mock.Mock = stack.enter_context(
            patch_main("check_and_increment", side_effect=self._allow_quota)
        )
        self.stream: mock.Mock = stack.enter_context(
            patch_main("_stream_chat_response", side_effect=self._stream_offline)
        )
        stack.enter_context(
            mock.patch.dict(main.app.dependency_overrides, {auth.get_current_user: self._current_user})
        )
        stack.enter_context(mock.patch.object(main, "sweep_enabled", return_value=False))
        stack.enter_context(mock.patch.object(main, "ai_status_sweep_enabled", return_value=False))
        self.client: TestClient = stack.enter_context(TestClient(main.app, raise_server_exceptions=False))

    def _current_user(self) -> dict[str, str]:
        return {"user_id": _USER_ID}

    def _conversation_query(self, table_name: str) -> mock.Mock:
        """Tiru query asli dan wajibkan filter pemilik pada pembacaan percakapan."""
        self.assertEqual(table_name, "conversations")
        query: mock.Mock = mock.Mock(name="conversation_query")
        filters: dict[str, Any] = {}
        payload: dict[str, Any] | None = None
        query.select.return_value = query
        query.limit.return_value = query

        def add_filter(key: str, value: Any) -> mock.Mock:
            filters[key] = value
            return query

        def insert(values: dict[str, Any]) -> mock.Mock:
            nonlocal payload
            self.assertEqual(values, {"user_id": _USER_ID})
            payload = dict(values)
            self.inserted.append(payload)
            self.events.append("create")
            return query

        def execute() -> SimpleNamespace:
            if payload is not None:
                data: list[dict[str, Any]] = [] if self.fail_create else [
                    {"id": "new-c1", "user_id": _USER_ID, "running_summary": None}
                ]
                return SimpleNamespace(data=data)
            self.assertIn("user_id", filters, "Query harus memfilter pemilik secara eksplisit.")
            self.assertEqual(filters["user_id"], _USER_ID)
            self.events.append("ownership")
            return SimpleNamespace(
                data=[row for row in self.rows if all(row.get(key) == value for key, value in filters.items())]
            )

        query.eq.side_effect = add_filter
        query.insert.side_effect = insert
        query.execute.side_effect = execute
        self.queries.append(query)
        return query

    def _temporary_file(self, *args: Any, **kwargs: Any) -> Any:
        kwargs["dir"] = self.temp_dir
        return _REAL_NAMED_TEMPORARY_FILE(*args, **kwargs)

    def _gemini_file(self, name: str) -> SimpleNamespace:
        return SimpleNamespace(
            name=name,
            display_name="berkas.txt",
            mime_type="text/plain",
            uri="https://generativelanguage.googleapis.com/v1beta/" + name,
            state=SimpleNamespace(name="ACTIVE"),
        )

    def _upload_file(self, *, file: str) -> SimpleNamespace:
        path: Path = Path(file)
        self.assertTrue(path.is_file(), "Berkas harus ada selama unggah berlangsung.")
        self.assertEqual(path.parent, Path(self.temp_dir))
        self.uploaded_paths.append(path)
        self.events.append("upload")
        if len(self.uploaded_paths) == self.fail_upload_number:
            raise RuntimeError("Unggah palsu gagal.")
        return self._gemini_file(f"files/upload-{len(self.uploaded_paths)}")

    def _get_file(self, *, name: str) -> SimpleNamespace:
        self.events.append("resolve")
        return self._gemini_file(name)

    def _readable(self, refs: list[Any], fetch: Any) -> list[str]:
        self.assertTrue(refs)
        self.events.append("readable")
        return []

    def _allow_burst(self, user_id: str) -> bool:
        self.assertEqual(user_id, _USER_ID)
        self.events.append("burst")
        return True

    def _allow_quota(self, user_id: str, call_type: str) -> bool:
        self.assertEqual((user_id, call_type), (_USER_ID, "text_calls"))
        self.events.append("quota")
        return True

    async def _stream_offline(self, **kwargs: Any) -> AsyncIterator[str]:
        """Tiru kepemilikan cleanup generator tanpa menjalankan model atau database."""
        paths: list[str] = kwargs["temporary_file_paths"]
        self.stream_arguments.append(kwargs)
        self.events.append("stream")
        try:
            for path in paths:
                self.assertTrue(Path(path).is_file(), "Cleanup belum boleh terjadi sebelum stream.")
            yield 'data: {"type": "done"}\n\n'
        finally:
            for path in paths:
                file_helpers.cleanup_temp_file(path)

    def _post(
        self,
        *,
        data: dict[str, str] | None = None,
        filenames: tuple[str, ...] = ("berkas.txt",),
    ) -> Response:
        payload: dict[str, str] = {"message": "Baca berkas ini.", **(data or {})}
        uploads: list[tuple[str, tuple[str, bytes, str]]] = [
            ("files", (name, b"Isi berkas uji.", "text/plain")) for name in filenames
        ]
        return self.client.post("/api/chat/stream", data=payload, files=uploads or None)

    def _assert_temp_empty(self) -> None:
        self.assertEqual(list(Path(self.temp_dir).iterdir()), [], "Berkas sementara tertinggal.")

    def _assert_before_stream_failure(self, response: Response, status_code: int) -> None:
        self.assertEqual(response.status_code, status_code, response.text)
        self._assert_temp_empty()
        self.assertEqual(self.inserted, [], "Kegagalan berkas tidak boleh membuat percakapan.")
        self.conversation.assert_not_called()
        self.stream.assert_not_called()

    def test_second_upload_failure_cleans_both_files_without_new_conversation(self) -> None:
        self.fail_upload_number = 2
        response: Response = self._post(filenames=("pertama.txt", "kedua.txt"))
        self._assert_before_stream_failure(response, 502)
        self.assertEqual(response.json()["detail"], "Gagal mengunggah berkas ke layanan AI. Coba lagi.")
        self.assertEqual(self.gemini.files.upload.call_count, 2)
        self.assertEqual(self.tempfile.call_count, 2)
        self.wait_readable.assert_not_called()

    def test_unreadable_upload_cleans_file_without_new_conversation(self) -> None:
        self.wait_readable.side_effect = None
        self.wait_readable.return_value = ["berkas.txt"]
        response: Response = self._post()
        self._assert_before_stream_failure(response, 422)
        self.assertIn("berkas.txt", response.json()["detail"])
        self.gemini.files.upload.assert_called_once()

    def test_invalid_reference_shapes_are_400_before_upload(self) -> None:
        values: tuple[Any, ...] = (
            5, {"a": 1}, [1], ["files/x"] * (MAX_FILES_PER_MESSAGE + 1), False, None, "files/x",
        )
        for value in values:
            with self.subTest(value=value):
                response: Response = self._post(data={"file_references": json.dumps(value)})
                self._assert_before_stream_failure(response, 400)
                self.assertIn("file_references", response.json()["detail"])
        self.gemini.files.upload.assert_not_called()
        self.gemini.files.get.assert_not_called()
        self.tempfile.assert_not_called()
        self.wait_readable.assert_not_called()
        self.supabase.table.assert_not_called()
        self.assertEqual(self.quota.call_count, len(values))

    def test_foreign_conversation_is_404_before_upload(self) -> None:
        response: Response = self._post(data={"conversation_id": "other-c1"})
        self.assertEqual(response.status_code, 404, response.text)
        self.assertEqual(response.json()["detail"], "Percakapan tidak ditemukan.")
        self.conversation.assert_called_once_with(conversation_id="other-c1", user_id=_USER_ID)
        self.gemini.files.upload.assert_not_called()
        self.tempfile.assert_not_called()
        self.wait_readable.assert_not_called()
        self.assertEqual(self.inserted, [])
        self.stream.assert_not_called()
        self._assert_temp_empty()
        self.assertEqual(self.events, ["burst", "quota", "ownership"])

    def test_temporary_suffix_is_sanitized(self) -> None:
        cases: tuple[tuple[str, str], ...] = (
            ("../../evil/x.p/df", ""),
            ("../../evil/report.PDF", ".PDF"),
            ("report.a-b", ""),
            ("report." + "a" * 16, ""),
            ("report." + "a" * 15, "." + "a" * 15),
        )
        for name, expected_suffix in cases:
            with self.subTest(name=name):
                response: Response = self._post(filenames=(name,))
                self.assertEqual(response.status_code, 200, response.text)
                suffix: str = self.tempfile.call_args.kwargs["suffix"]
                self.assertEqual(suffix, expected_suffix)
                self.assertNotIn("/", suffix)
                self.assertNotIn("\\", suffix)
                self.assertLessEqual(len(suffix), 16)
                self._assert_temp_empty()

    def test_success_creates_conversation_once_after_upload_and_readability(self) -> None:
        response: Response = self._post()
        self.assertEqual(response.status_code, 200, response.text)
        self.assertTrue(response.headers["content-type"].startswith("text/event-stream"))
        self.assertIn('"type": "done"', response.text)
        self.assertEqual(self.events, ["burst", "quota", "upload", "readable", "create", "stream"])
        self.assertEqual(self.inserted, [{"user_id": _USER_ID}])
        self.conversation.assert_called_once_with(conversation_id=None, user_id=_USER_ID)
        self.gemini.files.upload.assert_called_once()
        self.wait_readable.assert_called_once()
        self.assertEqual(self.stream_arguments[0]["conversation"]["id"], "new-c1")
        self.assertEqual(self.stream_arguments[0]["file_context"].instruction, "Baca berkas ini.")
        self._assert_temp_empty()

    def test_second_temporary_creation_failure_cleans_first_file(self) -> None:
        attempts: int = 0

        def create_or_fail(*args: Any, **kwargs: Any) -> Any:
            nonlocal attempts
            attempts += 1
            if attempts == 2:
                raise OSError("Direktori sementara palsu penuh.")
            return self._temporary_file(*args, **kwargs)

        self.tempfile.side_effect = create_or_fail
        response: Response = self._post(filenames=("pertama.txt", "kedua.txt"))
        self._assert_before_stream_failure(response, 502)
        self.gemini.files.upload.assert_called_once()
        self.assertEqual(attempts, 2)

    def test_second_copy_failure_cleans_partial_file_and_previous_file(self) -> None:
        real_copy: Callable[..., None] = shutil.copyfileobj
        copies: int = 0

        def copy_or_fail(source: BinaryIO, target: BinaryIO, length: int = 0) -> None:
            nonlocal copies
            copies += 1
            if copies == 2:
                target.write(b"Isi sebagian.")
                raise OSError("Penyalinan palsu gagal.")
            real_copy(source, target, length)

        with mock.patch.object(shutil, "copyfileobj", side_effect=copy_or_fail):
            response: Response = self._post(filenames=("pertama.txt", "kedua.txt"))
        self._assert_before_stream_failure(response, 502)
        self.assertEqual(self.tempfile.call_count, 2)
        self.gemini.files.upload.assert_called_once()

    def test_file_url_http_error_is_preserved_and_previous_upload_is_cleaned(self) -> None:
        self.fetch.side_effect = HTTPException(400, "URL berkas tidak diizinkan.")
        response: Response = self._post(data={"file_url": "https://example.invalid/berkas.txt"})
        self._assert_before_stream_failure(response, 400)
        self.assertEqual(response.json()["detail"], "URL berkas tidak diizinkan.")
        self.gemini.files.upload.assert_called_once()
        self.fetch.assert_called_once_with("https://example.invalid/berkas.txt")

    def test_file_url_upload_failure_cleans_download_and_previous_upload(self) -> None:
        self.fetch.side_effect = None
        self.fetch.return_value = (b"Isi unduhan.", "text/plain", "unduhan.txt")
        self.fail_upload_number = 2
        response: Response = self._post(data={"file_url": "https://example.invalid/berkas.txt"})
        self._assert_before_stream_failure(response, 502)
        self.assertEqual(self.tempfile.call_count, 2)
        self.assertEqual(self.gemini.files.upload.call_count, 2)

    def test_file_url_write_failure_cleans_partial_download_and_previous_upload(self) -> None:
        self.fetch.side_effect = None
        self.fetch.return_value = (b"Isi unduhan.", "text/plain", "unduhan.txt")
        attempts: int = 0

        def create_with_failed_write(*args: Any, **kwargs: Any) -> Any:
            nonlocal attempts
            attempts += 1
            actual: Any = self._temporary_file(*args, **kwargs)
            if attempts == 1:
                return actual
            wrapper: mock.MagicMock = mock.MagicMock(name="temporary_download", wraps=actual)
            wrapper.name = actual.name
            wrapper.__enter__.return_value = wrapper
            wrapper.__exit__.side_effect = actual.__exit__

            def partial_write(content: bytes) -> int:
                actual.write(content[:2])
                raise OSError("Penulisan unduhan palsu gagal.")

            wrapper.write.side_effect = partial_write
            return wrapper

        self.tempfile.side_effect = create_with_failed_write
        response: Response = self._post(data={"file_url": "https://example.invalid/berkas.txt"})
        self._assert_before_stream_failure(response, 502)
        self.assertEqual(attempts, 2)
        self.gemini.files.upload.assert_called_once()

    def test_conversation_creation_failure_cleans_ready_upload(self) -> None:
        self.fail_create = True
        response: Response = self._post()
        self.assertEqual(response.status_code, 500, response.text)
        self.assertEqual(response.json()["detail"], "Gagal membuat percakapan baru.")
        self.assertEqual(self.events, ["burst", "quota", "upload", "readable", "create"])
        self.assertEqual(self.inserted, [{"user_id": _USER_ID}])
        self.conversation.assert_called_once_with(conversation_id=None, user_id=_USER_ID)
        self.stream.assert_not_called()
        self._assert_temp_empty()

    def test_readability_exception_cleans_upload_before_stream(self) -> None:
        self.wait_readable.side_effect = RuntimeError("Pembacaan berkas palsu gagal.")
        response: Response = self._post()
        self._assert_before_stream_failure(response, 500)
        self.gemini.files.upload.assert_called_once()

    def test_unresolved_reference_does_not_upload_or_create_conversation(self) -> None:
        response: Response = self._post(data={"file_references": '["bukan-uri-gemini"]'})
        self._assert_before_stream_failure(response, 400)
        self.gemini.files.upload.assert_not_called()
        self.gemini.files.get.assert_not_called()
        self.tempfile.assert_not_called()

    def test_valid_references_create_conversation_after_readability_without_upload(self) -> None:
        references: list[str] = [
            f"https://generativelanguage.googleapis.com/v1beta/files/ref-{index}"
            for index in range(MAX_FILES_PER_MESSAGE)
        ]
        response: Response = self._post(data={"file_references": json.dumps(references)})
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(self.gemini.files.get.call_count, MAX_FILES_PER_MESSAGE)
        self.gemini.files.upload.assert_not_called()
        self.tempfile.assert_not_called()
        self.assertLess(self.events.index("readable"), self.events.index("create"))
        self.conversation.assert_called_once_with(conversation_id=None, user_id=_USER_ID)
        self.assertEqual(len(self.stream_arguments[0]["file_refs"]), MAX_FILES_PER_MESSAGE)
        self._assert_temp_empty()

    def test_invalid_json_references_are_ignored_and_upload_continues(self) -> None:
        response: Response = self._post(data={"file_references": "[JSON-rusak"})
        self.assertEqual(response.status_code, 200, response.text)
        self.gemini.files.upload.assert_called_once()
        self.gemini.files.get.assert_not_called()
        self.conversation.assert_called_once_with(conversation_id=None, user_id=_USER_ID)
        self._assert_temp_empty()

    def test_incognito_ignores_conversation_id_without_lookup_or_creation(self) -> None:
        response: Response = self._post(data={"incognito": "true", "conversation_id": "other-c1"})
        self.assertEqual(response.status_code, 200, response.text)
        self.conversation.assert_not_called()
        self.supabase.table.assert_not_called()
        self.gemini.files.upload.assert_called_once()
        self.assertTrue(self.stream_arguments[0]["incognito"])
        self.assertIsNone(self.stream_arguments[0]["conversation"]["id"])
        self._assert_temp_empty()

    def test_existing_owned_conversation_is_checked_before_upload_without_insert(self) -> None:
        response: Response = self._post(data={"conversation_id": "own-c1"})
        self.assertEqual(response.status_code, 200, response.text)
        self.conversation.assert_called_once_with(conversation_id="own-c1", user_id=_USER_ID)
        self.assertEqual(self.events, ["burst", "quota", "ownership", "upload", "readable", "stream"])
        self.assertEqual(self.inserted, [])
        self.assertEqual(self.stream_arguments[0]["conversation"]["id"], "own-c1")
        self._assert_temp_empty()

    def test_quota_rejection_prevents_upload_and_conversation_creation(self) -> None:
        self.quota.side_effect = None
        self.quota.return_value = False
        response: Response = self._post()
        self._assert_before_stream_failure(response, 429)
        self.burst.assert_called_once_with(_USER_ID)
        self.quota.assert_called_once_with(_USER_ID, "text_calls")
        self.gemini.files.upload.assert_not_called()
        self.tempfile.assert_not_called()


if __name__ == "__main__":
    unittest.main()
