"""Uji lifecycle gambar AI dengan Storage dan Supabase palsu dalam memori."""

from __future__ import annotations

import asyncio
import io
import json
import os
import threading
import unittest
from test_support_patching import patch_main
import uuid
from contextlib import ExitStack, redirect_stdout
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from typing import Any
from unittest import mock

from fastapi import HTTPException

import ai_generated_sweeper as sweeper
import main
from chat_pipeline import stream_response
import storage_utils
from schemas import ContextResult, ImageArtifact, RouteResult

NOW = datetime(2026, 10, 7, 12, tzinfo=timezone.utc)
USER = str(uuid.UUID(int=1))
OTHER_USER = str(uuid.UUID(int=2))
CONVERSATION = str(uuid.UUID(int=10))
ORPHAN = str(uuid.UUID(int=11))
LEGACY_INCOGNITO = str(uuid.UUID(int=12))


def _object(path: str, hours: float = 0) -> tuple[str, dict[str, Any]]:
    return path, {"id": path, "created_at": (NOW - timedelta(hours=hours)).isoformat()}


class FakeStorage:
    """Emulasikan folder virtual, pagination, pengunggahan, dan penghapusan Storage."""

    def __init__(self, objects: dict[str, dict[str, Any]]) -> None:
        self.objects: dict[str, dict[str, Any]] = dict(objects)
        self.calls: list[tuple[str, Any]] = []
        self.uploads: list[str] = []
        self.signed: list[tuple[str, int]] = []
        self.removed: list[str] = []
        self.fail_remove: set[str] = set()
        self.fail_list: set[str] = set()
        self.sign_result: dict[str, str] | None = None

    def from_(self, bucket: str) -> FakeStorage:
        if bucket != "ai-generated":
            raise AssertionError(f"Bucket tidak diharapkan: {bucket}")
        self.calls.append(("bucket", bucket))
        return self

    def upload(self, path: str, file: bytes, file_options: dict[str, str]) -> None:
        self.calls.append(("upload", path))
        if path in self.objects:
            raise AssertionError("Path unggahan harus unik.")
        self.uploads.append(path)
        self.objects[path] = {"id": path, "created_at": NOW.isoformat(), "data": file,
                              "content_type": file_options["content-type"]}

    def create_signed_url(self, path: str, expires_in: int) -> dict[str, str]:
        self.calls.append(("sign", path))
        self.signed.append((path, expires_in))
        if self.sign_result is not None:
            return self.sign_result
        return {"signedURL": f"http://127.0.0.1:9/{path}?token=palsu"}

    def list(self, path: str = "", options: dict[str, Any] | None = None) -> list[dict[str, Any]]:
        self.calls.append(("list", (path, dict(options or {}))))
        if path in self.fail_list:
            raise RuntimeError("Pembacaan folder gagal (palsu).")
        prefix: str = path + "/" if path else ""
        entries: dict[str, dict[str, Any]] = {}
        for key, value in self.objects.items():
            if not key.startswith(prefix):
                continue
            relative: str = key[len(prefix):]
            name: str = relative.split("/", 1)[0]
            if "/" in relative:
                entries[name] = {"name": name, "id": None, "created_at": None}
            else:
                entries[name] = {**value, "name": name}
        ordered: list[dict[str, Any]] = [entries[name] for name in sorted(entries)]
        offset: int = (options or {}).get("offset", 0)
        limit: int = (options or {}).get("limit", 100)
        return ordered[offset:offset + limit]

    def remove(self, paths: list[str]) -> list[dict[str, Any]]:
        self.calls.append(("remove", list(paths)))
        removed: list[dict[str, Any]] = []
        for path in paths:
            if path in self.fail_remove:
                raise RuntimeError("Penghapusan gambar gagal (palsu).")
            value: dict[str, Any] | None = self.objects.pop(path, None)
            if value is not None:
                self.removed.append(path)
                removed.append({"name": path})
        return removed


class FakeQuery:
    def __init__(self, client: FakeClient) -> None:
        self.client: FakeClient = client
        self.user_id: str | None = None
        self.ids: list[str] = []

    def select(self, columns: str) -> FakeQuery:
        if columns != "id":
            raise AssertionError("Hanya pemeriksaan ID yang diperlukan.")
        return self

    def eq(self, column: str, value: str) -> FakeQuery:
        if column != "user_id":
            raise AssertionError("Pemeriksaan harus difilter pemilik.")
        self.user_id = value
        return self

    def in_(self, column: str, values: list[str]) -> FakeQuery:
        if column != "id":
            raise AssertionError("Pemeriksaan ID harus berupa batch.")
        self.ids = list(values)
        return self

    def execute(self) -> SimpleNamespace:
        if self.user_id is None:
            raise AssertionError("Filter pemilik wajib.")
        self.client.queries.append({"user_id": self.user_id, "ids": self.ids})
        if self.user_id in self.client.fail_queries:
            raise RuntimeError("Pemeriksaan percakapan gagal (palsu).")
        if self.client.invalid_query_result:
            return SimpleNamespace(data=None)
        existing: set[str] = self.client.conversations.get(self.user_id, set())
        return SimpleNamespace(data=[{"id": value} for value in self.ids if value in existing])


class FakeClient:
    def __init__(self, objects: dict[str, dict[str, Any]] | None = None,
                 conversations: dict[str, set[str]] | None = None) -> None:
        self.storage: FakeStorage = FakeStorage(objects or {})
        self.conversations: dict[str, set[str]] = conversations or {}
        self.queries: list[dict[str, Any]] = []
        self.fail_queries: set[str] = set()
        self.invalid_query_result: bool = False

    def table(self, name: str) -> FakeQuery:
        if name != "conversations":
            raise AssertionError(f"Tabel tidak diharapkan: {name}")
        return FakeQuery(self)


class UploadTests(unittest.TestCase):
    def test_saved_conversation_returns_url_and_exact_uploaded_path(self) -> None:
        client: FakeClient = FakeClient()
        with mock.patch.object(storage_utils, "supabase", client):
            url, path = storage_utils.upload_ai_generated_image(USER, CONVERSATION, b"png")
        self.assertEqual(path, client.storage.uploads[0])
        self.assertEqual(path.split("/")[:2], [USER, CONVERSATION])
        self.assertTrue(path.endswith(".png"))
        uuid.UUID(path.split("/")[2][:-4])
        self.assertEqual(client.storage.signed, [(path, 7 * 24 * 3600)])
        self.assertEqual(ImageArtifact(url=url, storage_path=path).model_dump()["storage_path"], path)

    def test_incognito_uses_retention_even_if_expires_in_is_overridden(self) -> None:
        client: FakeClient = FakeClient()
        with (mock.patch.object(storage_utils, "supabase", client),
              mock.patch.dict(os.environ, {"AI_IMAGE_INCOGNITO_RETENTION_HOURS": "6"})):
            url, path = storage_utils.upload_ai_generated_image(USER, None, b"png", expires_in=7)
        self.assertEqual(path.split("/")[:2], [USER, "incognito"])
        uuid.UUID(path.split("/")[2][:-4])
        self.assertEqual(client.storage.signed, [(path, 6 * 3600)])
        self.assertTrue(url)

    def test_invalid_retention_falls_back_to_24_hours(self) -> None:
        for value in ("abc", "0", "-5", "", "nan", "inf"):
            with self.subTest(value=value), mock.patch.dict(
                os.environ, {"AI_IMAGE_INCOGNITO_RETENTION_HOURS": value}
            ):
                client: FakeClient = FakeClient()
                with mock.patch.object(storage_utils, "supabase", client):
                    _, path = storage_utils.upload_ai_generated_image(USER, None, b"png")
                self.assertEqual(storage_utils.incognito_retention_hours(), 24)
                self.assertEqual(client.storage.signed, [(path, 24 * 3600)])

    def test_default_retention_and_unique_uploads(self) -> None:
        client: FakeClient = FakeClient()
        with mock.patch.dict(os.environ), mock.patch.object(storage_utils, "supabase", client):
            os.environ.pop("AI_IMAGE_INCOGNITO_RETENTION_HOURS", None)
            storage_utils.upload_ai_generated_image(USER, None, b"a")
            storage_utils.upload_ai_generated_image(USER, None, b"b")
        self.assertEqual(len(set(client.storage.uploads)), 2)
        self.assertTrue(all(expiry == 24 * 3600 for _, expiry in client.storage.signed))

    def test_missing_signed_url_uses_http_exception(self) -> None:
        client: FakeClient = FakeClient()
        client.storage.sign_result = {}
        with mock.patch.object(storage_utils, "supabase", client), self.assertRaises(HTTPException) as error:
            storage_utils.upload_ai_generated_image(USER, CONVERSATION, b"png")
        self.assertEqual(error.exception.status_code, 502)

    def test_old_artifact_validates_and_optional_field_dump_matches_other_fields(self) -> None:
        artifact: ImageArtifact = ImageArtifact.model_validate({"type": "image", "url": "url-lama"})
        self.assertIsNone(artifact.storage_path)
        self.assertIsNone(artifact.model_dump()["storage_path"])
        self.assertIsNone(artifact.model_dump()["alt"])
        self.assertNotIn("storage_path", artifact.model_dump(exclude_none=True))


class ImageStreamTests(unittest.IsolatedAsyncioTestCase):
    async def _stream(self, client: FakeClient, conversation_id: str | None,
                      protocol: int) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
        saved: list[dict[str, Any]] = []

        def insert(**kwargs: Any) -> dict[str, str]:
            saved.append(kwargs)
            return {"id": str(uuid.uuid4()), "created_at": NOW.isoformat()}

        route: RouteResult = RouteResult("GENERAL_CHAT", "LOW", False, "model-palsu", task_kind="IMAGE_GEN")
        with ExitStack() as stack:
            stack.enter_context(mock.patch.dict(os.environ, {
                "AI_CANARY_MODE": "all", "AI_IMAGE_INCOGNITO_RETENTION_HOURS": "6",
                "AI_FOLLOW_UP_CHIPS": "off", "AI_RESPONSE_TELEMETRY_ENABLED": "false",
            }))
            stack.enter_context(mock.patch.object(storage_utils, "supabase", client))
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
                client: FakeClient = FakeClient()
                frames, saved = await self._stream(client, CONVERSATION, protocol)
                self.assertNotIn("error", [frame["type"] for frame in frames])
                self.assertNotIn("response_error", [frame["type"] for frame in frames])
                artifacts: list[dict[str, Any]] = next(frame["artifacts"] for frame in frames if frame.get("artifacts"))
                path: str = client.storage.uploads[0]
                self.assertEqual(artifacts[0]["storage_path"], path)
                self.assertIn(path, artifacts[0]["url"])
                self.assertEqual(next(row for row in saved if row["role"] == "assistant")["artifacts"], artifacts)
                self.assertEqual(client.storage.signed, [(path, 7 * 24 * 3600)])
                if protocol == 2:
                    image_event: dict[str, Any] = next(frame for frame in frames if frame.get("artifact", {}).get("type") == "image")
                    self.assertEqual(image_event["artifact"]["storage_path"], path)
                    image_ref: dict[str, Any] = next(segment for segment in frames[-1]["segments"] if segment.get("artifact_type") == "image")
                    self.assertEqual(artifacts[image_ref["artifact_index"]]["storage_path"], path)
                    self.assertEqual(next(row for row in saved if row["role"] == "assistant")["segments"], frames[-1]["segments"])

    async def test_incognito_image_has_temporary_path_and_no_history_or_storage_path(self) -> None:
        for protocol in (1, 2):
            with self.subTest(protocol=protocol):
                client: FakeClient = FakeClient()
                frames, saved = await self._stream(client, None, protocol)
                self.assertEqual(frames[-1]["type"], "response_done" if protocol == 2 else "done")
                artifact: dict[str, Any] = next(frame["artifacts"][0] for frame in frames if frame.get("artifacts"))
                self.assertIsNone(artifact["storage_path"])
                self.assertEqual(saved, [])
                path: str = client.storage.uploads[0]
                self.assertEqual(path.split("/")[:2], [USER, "incognito"])
                self.assertEqual(client.storage.signed, [(path, 6 * 3600)])


class SweeperTests(unittest.TestCase):
    def setUp(self) -> None:
        patcher: Any = mock.patch.dict(os.environ, {
            "AI_IMAGE_SWEEP_ENABLED": "true", "AI_IMAGE_INCOGNITO_RETENTION_HOURS": "24",
            "AI_IMAGE_SWEEP_INTERVAL_HOURS": "1",
        })
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_old_incognito_and_orphans_removed_and_live_unknown_and_new_images_kept(self) -> None:
        old: str = f"{USER}/incognito/old.png"
        new: str = f"{USER}/incognito/new.png"
        boundary: str = f"{USER}/incognito/boundary.png"
        orphan: str = f"{USER}/{ORPHAN}/orphan.png"
        legacy: str = f"{USER}/{LEGACY_INCOGNITO}/legacy.png"
        live: str = f"{USER}/{CONVERSATION}/live.png"
        unknown: str = f"{USER}/unknown/unknown.png"
        client: FakeClient = FakeClient(dict([
            _object(old, 25), _object(new, 1), _object(boundary, 24), _object(orphan),
            _object(legacy), _object(live, 200), _object(unknown, 200),
        ]), {USER: {CONVERSATION}})
        self.assertEqual(sweeper.sweep_once(client, NOW), {"incognito": 1, "orphaned": 2, "failed": 0})
        self.assertEqual(set(client.storage.removed), {old, orphan, legacy})
        self.assertEqual(set(client.storage.objects), {new, boundary, live, unknown})
        self.assertEqual(len(client.queries), 1)
        self.assertEqual(client.queries[0]["user_id"], USER)
        self.assertEqual(set(client.queries[0]["ids"]), {ORPHAN, LEGACY_INCOGNITO, CONVERSATION})

    def test_retention_env_changes_cutoff_and_supports_utc_z(self) -> None:
        path: str = f"{USER}/incognito/image.png"
        client: FakeClient = FakeClient(dict([_object(path, 7)]))
        client.storage.objects[path]["created_at"] = client.storage.objects[path]["created_at"].replace("+00:00", "Z")
        with mock.patch.dict(os.environ, {"AI_IMAGE_INCOGNITO_RETENTION_HOURS": "6"}):
            self.assertEqual(sweeper.sweep_once(client, NOW)["incognito"], 1)

    def test_failed_delete_does_not_stop_other_images_and_retry_is_idempotent(self) -> None:
        bad: str = f"{USER}/incognito/a.png"
        good: str = f"{USER}/incognito/b.png"
        orphan: str = f"{USER}/{ORPHAN}/c.png"
        client: FakeClient = FakeClient(dict([_object(bad, 25), _object(good, 25), _object(orphan)]))
        client.storage.fail_remove.add(bad)
        with redirect_stdout(io.StringIO()):
            self.assertEqual(sweeper.sweep_once(client, NOW), {"incognito": 1, "orphaned": 1, "failed": 1})
        self.assertEqual(set(client.storage.objects), {bad})
        client.storage.fail_remove.clear()
        self.assertEqual(sweeper.sweep_once(client, NOW), {"incognito": 1, "orphaned": 0, "failed": 0})
        self.assertEqual(sweeper.sweep_once(client, NOW), {"incognito": 0, "orphaned": 0, "failed": 0})

    def test_disabled_sweeper_makes_no_storage_or_database_calls(self) -> None:
        client: FakeClient = FakeClient(dict([_object(f"{USER}/incognito/a.png", 25)]))
        with mock.patch.dict(os.environ, {"AI_IMAGE_SWEEP_ENABLED": "false"}):
            self.assertEqual(sweeper.sweep_once(client, NOW), {"incognito": 0, "orphaned": 0, "failed": 0})
        self.assertEqual(client.storage.calls, [])
        self.assertEqual(client.queries, [])

    def test_batch_limit_and_cursor_eventually_pass_retained_images(self) -> None:
        objects: dict[str, dict[str, Any]] = dict(
            _object(f"{USER}/{CONVERSATION}/{index:04}.png") for index in range(550)
        )
        target: str = f"{USER}/{ORPHAN}/target.png"
        objects.update(dict([_object(target)]))
        client: FakeClient = FakeClient(objects, {USER: {CONVERSATION}})
        first: dict[str, int] = sweeper.sweep_once(client, NOW)
        self.assertEqual(first, {"incognito": 0, "orphaned": 0, "failed": 0})
        self.assertIn(target, client.storage.objects)
        for _ in range(5):
            counts: dict[str, int] = sweeper.sweep_once(client, NOW)
            self.assertLessEqual(counts["incognito"] + counts["orphaned"], sweeper.BATCH)
            if target not in client.storage.objects:
                break
        self.assertNotIn(target, client.storage.objects)
        self.assertEqual(len(client.storage.objects), 550)

    def test_deletions_do_not_skip_later_pages(self) -> None:
        client: FakeClient = FakeClient(dict(
            _object(f"{USER}/incognito/{index:04}.png", 25) for index in range(650)
        ))
        total: int = 0
        for _ in range(6):
            before: int = len(client.storage.calls)
            counts: dict[str, int] = sweeper.sweep_once(client, NOW)
            total += counts["incognito"]
            self.assertLessEqual(counts["incognito"], sweeper.BATCH)
            calls: list[tuple[str, Any]] = client.storage.calls[before:]
            self.assertLessEqual(sum(name == "list" for name, _ in calls), sweeper.LIST_CALL_LIMIT)
            if not client.storage.objects:
                break
        self.assertEqual(total, 650)
        self.assertEqual(client.storage.objects, {})

    def test_conversations_checked_in_batches_and_filtered_per_owner(self) -> None:
        ids: list[str] = [str(uuid.UUID(int=100 + index)) for index in range(130)]
        objects: dict[str, dict[str, Any]] = dict(_object(f"{USER}/{value}/a.png") for value in ids)
        other: str = f"{OTHER_USER}/{CONVERSATION}/b.png"
        objects.update(dict([_object(other)]))
        client: FakeClient = FakeClient(objects, {USER: set(ids), OTHER_USER: {CONVERSATION}})
        with mock.patch.object(sweeper, "LIST_CALL_LIMIT", 500):
            self.assertEqual(sweeper.sweep_once(client, NOW), {"incognito": 0, "orphaned": 0, "failed": 0})
        queries: list[dict[str, Any]] = [query for query in client.queries if query["user_id"] == USER]
        self.assertEqual(sorted(len(query["ids"]) for query in queries), [30, 100])
        self.assertTrue(any(query["user_id"] == OTHER_USER for query in client.queries))

    def test_failed_existence_query_preserves_images_but_other_owner_and_incognito_continue(self) -> None:
        orphan: str = f"{USER}/{ORPHAN}/a.png"
        other: str = f"{OTHER_USER}/{ORPHAN}/b.png"
        incognito: str = f"{USER}/incognito/c.png"
        client: FakeClient = FakeClient(dict([_object(orphan), _object(other), _object(incognito, 25)]))
        client.fail_queries.add(USER)
        with redirect_stdout(io.StringIO()):
            self.assertEqual(sweeper.sweep_once(client, NOW), {"incognito": 1, "orphaned": 1, "failed": 1})
        self.assertEqual(set(client.storage.objects), {orphan})

    def test_unreadable_metadata_and_query_response_do_not_delete_images(self) -> None:
        bad: str = f"{USER}/incognito/bad.png"
        orphan: str = f"{USER}/{ORPHAN}/a.png"
        client: FakeClient = FakeClient(dict([_object(bad), _object(orphan)]))
        client.storage.objects[bad]["created_at"] = "bukan-tanggal"
        client.invalid_query_result = True
        with redirect_stdout(io.StringIO()):
            self.assertEqual(sweeper.sweep_once(client, NOW), {"incognito": 0, "orphaned": 0, "failed": 2})
        self.assertEqual(set(client.storage.objects), {bad, orphan})

    def test_one_folder_list_failure_does_not_stop_other_folders(self) -> None:
        bad: str = f"{USER}/{CONVERSATION}/a.png"
        good: str = f"{USER}/incognito/b.png"
        client: FakeClient = FakeClient(dict([_object(bad), _object(good, 25)]))
        client.storage.fail_list.add(f"{USER}/{CONVERSATION}")
        with redirect_stdout(io.StringIO()):
            self.assertEqual(sweeper.sweep_once(client, NOW), {"incognito": 1, "orphaned": 0, "failed": 1})
        self.assertEqual(set(client.storage.objects), {bad})

    def test_concurrent_storage_removal_is_a_safe_noop(self) -> None:
        path: str = f"{USER}/incognito/a.png"
        client: FakeClient = FakeClient(dict([_object(path, 25)]))
        original_remove: Any = client.storage.remove

        def removed_elsewhere(paths: list[str]) -> list[dict[str, Any]]:
            client.storage.objects.pop(paths[0], None)
            return original_remove(paths)

        with mock.patch.object(client.storage, "remove", side_effect=removed_elsewhere):
            self.assertEqual(sweeper.sweep_once(client, NOW)["failed"], 0)
        self.assertEqual(client.storage.objects, {})
        self.assertEqual(sweeper.sweep_once(client, NOW), {"incognito": 0, "orphaned": 0, "failed": 0})

    def test_sweeper_config_defaults_and_invalid_intervals(self) -> None:
        with mock.patch.dict(os.environ):
            os.environ.pop("AI_IMAGE_SWEEP_ENABLED", None)
            os.environ.pop("AI_IMAGE_SWEEP_INTERVAL_HOURS", None)
            self.assertTrue(sweeper.sweep_enabled())
            self.assertEqual(sweeper.interval_seconds(), 3600)
        for value in ("abc", "0", "-5", "nan", "inf"):
            with self.subTest(value=value), mock.patch.dict(os.environ, {"AI_IMAGE_SWEEP_INTERVAL_HOURS": value}):
                self.assertEqual(sweeper.interval_seconds(), 3600)


class StartupAndLoopTests(unittest.IsolatedAsyncioTestCase):
    async def test_startup_registers_task_only_when_enabled(self) -> None:
        previous: Any = getattr(main.app.state, "ai_generated_sweeper", None)
        try:
            with mock.patch.dict(os.environ, {"AI_IMAGE_SWEEP_ENABLED": "false"}), mock.patch.object(sweeper, "sweeper_loop") as loop:
                await main._start_ai_generated_sweeper()
                loop.assert_not_called()
            with mock.patch.dict(os.environ, {"AI_IMAGE_SWEEP_ENABLED": "true"}), mock.patch.object(sweeper, "sweeper_loop") as loop:
                await main._start_ai_generated_sweeper()
                await main.app.state.ai_generated_sweeper
                loop.assert_awaited_once()
        finally:
            if previous is None:
                if hasattr(main.app.state, "ai_generated_sweeper"):
                    del main.app.state.ai_generated_sweeper
            else:
                main.app.state.ai_generated_sweeper = previous

    async def test_loop_runs_sync_sweep_in_another_thread_and_waits_asynchronously(self) -> None:
        loop_thread: int = threading.get_ident()
        workers: list[int] = []

        def sweep() -> dict[str, int]:
            workers.append(threading.get_ident())
            return {"incognito": 0, "orphaned": 0, "failed": 0}

        with mock.patch.object(sweeper, "sweep_once", side_effect=sweep), mock.patch.object(
            sweeper.asyncio, "sleep", side_effect=asyncio.CancelledError
        ) as sleep:
            with self.assertRaises(asyncio.CancelledError):
                await sweeper.sweeper_loop()
        self.assertEqual(len(workers), 1)
        self.assertNotEqual(workers[0], loop_thread)
        sleep.assert_awaited_once()


if __name__ == "__main__":
    unittest.main()
