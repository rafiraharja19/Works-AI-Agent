"""Uji lifecycle gambar AI yang disimpan di disk lokal (folder files sementara)."""

from __future__ import annotations

import json
import os
import tempfile
import time
import unittest
from test_support_patching import patch_main
import uuid
from contextlib import ExitStack
from pathlib import Path
from typing import Any
from unittest import mock

from fastapi import HTTPException

import main
from chat_pipeline import stream_response
import storage_utils
from schemas import ContextResult, ImageArtifact, RouteResult

USER = str(uuid.UUID(int=1))
CONVERSATION = str(uuid.UUID(int=10))


class FilesDirTestCase(unittest.TestCase):
    def setUp(self) -> None:
        self.data_dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.data_dir.cleanup)
        patcher = mock.patch.dict(os.environ, {"WORKS_DATA_DIR": self.data_dir.name, "WORKS_FILES_DIR": ""})
        patcher.start()
        self.addCleanup(patcher.stop)
        self.files = Path(self.data_dir.name) / "files"

    def stored(self) -> list[Path]:
        return sorted(p for p in self.files.rglob("*") if p.is_file()) if self.files.exists() else []


class UploadTests(FilesDirTestCase):
    def test_saved_conversation_returns_url_and_exact_stored_path(self) -> None:
        url, path = storage_utils.upload_ai_generated_image(USER, CONVERSATION, b"png")
        self.assertEqual(path.split("/")[:2], ["ai-generated", CONVERSATION])
        self.assertTrue(path.endswith(".png"))
        uuid.UUID(path.split("/")[2][:-4])
        self.assertEqual(url, "/api/files/" + path)
        self.assertEqual((self.files / path).read_bytes(), b"png")
        self.assertEqual(ImageArtifact(url=url, storage_path=path).model_dump()["storage_path"], path)

    def test_incognito_uses_its_own_folder(self) -> None:
        _, path = storage_utils.upload_ai_generated_image(USER, None, b"png")
        self.assertEqual(path.split("/")[:2], ["ai-generated", "incognito"])
        uuid.UUID(path.split("/")[2][:-4])

    def test_non_png_content_type_uses_bin_extension(self) -> None:
        _, path = storage_utils.upload_ai_generated_image(USER, CONVERSATION, b"x", content_type="image/webp")
        self.assertTrue(path.endswith(".bin"))

    def test_invalid_retention_falls_back_to_24_hours(self) -> None:
        for value in ("abc", "0", "-5", "", "nan", "inf"):
            with self.subTest(value=value), mock.patch.dict(os.environ, {"AI_IMAGE_INCOGNITO_RETENTION_HOURS": value}):
                self.assertEqual(storage_utils.incognito_retention_hours(), 24)
        with mock.patch.dict(os.environ, {"AI_IMAGE_INCOGNITO_RETENTION_HOURS": "6"}):
            self.assertEqual(storage_utils.incognito_retention_hours(), 6)

    def test_unique_uploads(self) -> None:
        paths = {storage_utils.upload_ai_generated_image(USER, None, b"a")[1] for _ in range(5)}
        self.assertEqual(len(paths), 5)

    def test_write_failure_uses_http_exception(self) -> None:
        with mock.patch("builtins.open", side_effect=OSError("disk penuh")), self.assertRaises(HTTPException) as error:
            storage_utils.upload_ai_generated_image(USER, CONVERSATION, b"png")
        self.assertEqual(error.exception.status_code, 502)

    def test_old_artifact_validates_and_optional_field_dump_matches_other_fields(self) -> None:
        artifact: ImageArtifact = ImageArtifact.model_validate({"type": "image", "url": "url-lama"})
        self.assertIsNone(artifact.storage_path)
        self.assertIsNone(artifact.model_dump()["storage_path"])
        self.assertIsNone(artifact.model_dump()["alt"])
        self.assertNotIn("storage_path", artifact.model_dump(exclude_none=True))


class PurgeIncognitoTests(FilesDirTestCase):
    def make(self, name: str, age_hours: float, folder: str = "incognito") -> Path:
        target = self.files / "ai-generated" / folder / name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(b"png")
        stamp = time.time() - age_hours * 3600
        os.utime(target, (stamp, stamp))
        return target

    def test_removes_only_incognito_images_older_than_retention(self) -> None:
        old, new = self.make("lama.png", 30), self.make("baru.png", 1)
        saved = self.make("tersimpan.png", 500, folder=CONVERSATION)
        self.assertEqual(storage_utils.purge_incognito_images(), 1)
        self.assertEqual((old.exists(), new.exists(), saved.exists()), (False, True, True))

    def test_retention_env_changes_cutoff(self) -> None:
        image = self.make("a.png", 8)
        with mock.patch.dict(os.environ, {"AI_IMAGE_INCOGNITO_RETENTION_HOURS": "6"}):
            self.assertEqual(storage_utils.purge_incognito_images(), 1)
        self.assertFalse(image.exists())

    def test_missing_folder_and_failures_never_raise(self) -> None:
        self.assertEqual(storage_utils.purge_incognito_images(), 0)
        image = self.make("a.png", 100)
        with mock.patch.object(Path, "unlink", side_effect=OSError("terkunci")):
            self.assertEqual(storage_utils.purge_incognito_images(), 0)
        self.assertTrue(image.exists())

    def test_second_run_is_a_noop(self) -> None:
        self.make("a.png", 100)
        self.assertEqual(storage_utils.purge_incognito_images(), 1)
        self.assertEqual(storage_utils.purge_incognito_images(), 0)


class StartupPurgeTests(unittest.IsolatedAsyncioTestCase):
    async def test_lifespan_purges_incognito_images_once_at_startup(self) -> None:
        with mock.patch.object(main, "purge_incognito_images") as purge, \
                mock.patch.object(main, "ai_status_sweep_enabled", return_value=False):
            async with main.lifespan(main.app):
                purge.assert_called_once_with()


class ImageStreamTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self) -> None:
        self.data_dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.data_dir.cleanup)
        patcher = mock.patch.dict(os.environ, {"WORKS_DATA_DIR": self.data_dir.name, "WORKS_FILES_DIR": ""})
        patcher.start()
        self.addCleanup(patcher.stop)
        self.files = Path(self.data_dir.name) / "files"

    async def _stream(self, conversation_id: str | None,
                      protocol: int) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
        saved: list[dict[str, Any]] = []

        def insert(**kwargs: Any) -> dict[str, str]:
            saved.append(kwargs)
            return {"id": str(uuid.uuid4()), "created_at": "2026-10-07T12:00:00+00:00"}

        route: RouteResult = RouteResult("GENERAL_CHAT", "LOW", False, "model-palsu", task_kind="IMAGE_GEN")
        with ExitStack() as stack:
            stack.enter_context(mock.patch.dict(os.environ, {
                "AI_CANARY_MODE": "all", "AI_IMAGE_INCOGNITO_RETENTION_HOURS": "6",
                "AI_FOLLOW_UP_CHIPS": "off", "AI_RESPONSE_TELEMETRY_ENABLED": "false",
            }))
            patches: dict[str, Any] = {
                "classify_message": mock.Mock(return_value=route),
                "generate_image": mock.Mock(return_value=b"png-palsu"),
                "get_recent_messages": mock.Mock(return_value=[]),
                "build_context": mock.Mock(return_value=ContextResult(recent_history=[])),
                "prefers_brief_for_user": mock.Mock(return_value=False),
                "list_conversation_files": mock.Mock(return_value=[]),
                "preferences_block_for": mock.Mock(return_value=""),
                "account_memory_enabled": mock.Mock(return_value=False),
                "set_ai_status": mock.Mock(return_value=True),
                "insert_message": insert,
                "touch_conversation": mock.Mock(),
                "schedule_summary_refresh": mock.Mock(),
                "_maybe_generate_title": mock.Mock(),
            }
            for name, replacement in patches.items():
                stack.enter_context(patch_main(name, replacement))
            frames: list[dict[str, Any]] = [json.loads(frame.strip()[5:]) async for frame in stream_response._stream_chat_response(
                message="Buatkan gambar kucing", conversation={"id": conversation_id, "running_summary": None},
                user_name="Uji", file_refs=[], file_context=None, current_user={"user_id": USER},
                temporary_file_paths=[], incognito=conversation_id is None, client_history=[], protocol_version=protocol,
            )]
            if conversation_id is None:
                patches["get_recent_messages"].assert_not_called()
                patches["preferences_block_for"].assert_not_called()
                patches["list_conversation_files"].assert_not_called()
        return frames, saved

    async def test_saved_image_artifact_stream_and_history_include_uploaded_path(self) -> None:
        for protocol in (1, 2):
            with self.subTest(protocol=protocol):
                frames, saved = await self._stream(CONVERSATION, protocol)
                self.assertNotIn("error", [frame["type"] for frame in frames])
                self.assertNotIn("response_error", [frame["type"] for frame in frames])
                artifacts: list[dict[str, Any]] = next(frame["artifacts"] for frame in frames if frame.get("artifacts"))
                path: str = artifacts[0]["storage_path"]
                self.assertEqual(path.split("/")[:2], ["ai-generated", CONVERSATION])
                self.assertEqual((self.files / path).read_bytes(), b"png-palsu")
                self.assertEqual(artifacts[0]["url"], "/api/files/" + path)
                self.assertEqual(next(row for row in saved if row["role"] == "assistant")["artifacts"], artifacts)
                if protocol == 2:
                    image_event: dict[str, Any] = next(frame for frame in frames if frame.get("artifact", {}).get("type") == "image")
                    self.assertEqual(image_event["artifact"]["storage_path"], path)
                    image_ref: dict[str, Any] = next(segment for segment in frames[-1]["segments"] if segment.get("artifact_type") == "image")
                    self.assertEqual(artifacts[image_ref["artifact_index"]]["storage_path"], path)
                    self.assertEqual(next(row for row in saved if row["role"] == "assistant")["segments"], frames[-1]["segments"])

    async def test_incognito_image_has_temporary_path_and_no_history_or_storage_path(self) -> None:
        for protocol in (1, 2):
            with self.subTest(protocol=protocol):
                frames, saved = await self._stream(None, protocol)
                self.assertEqual(frames[-1]["type"], "response_done" if protocol == 2 else "done")
                artifact: dict[str, Any] = next(frame["artifacts"][0] for frame in frames if frame.get("artifacts"))
                self.assertIsNone(artifact["storage_path"])
                self.assertEqual(saved, [])
                incognito_files = list((self.files / "ai-generated" / "incognito").iterdir())
                self.assertEqual({p.read_bytes() for p in incognito_files}, {b"png-palsu"})
                self.assertTrue(artifact["url"].startswith("/api/files/ai-generated/incognito/"))


if __name__ == "__main__":
    unittest.main()
