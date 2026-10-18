"""Kontrak endpoint riset tanpa DB/jaringan nyata."""

import asyncio
import json
import unittest
from unittest import mock

from fastapi import HTTPException
from fastapi.testclient import TestClient
from pydantic import ValidationError
import main
from routers import research
from schemas import ResearchCreateRequest
from test_support_patching import patch_main


class _Repository:
    def __init__(self):
        self.existing = None
        self.created = []
        self.owned = {"id": "job-1", "status": "queued", "progress": {}, "checkpoint": {}, "budget": {}}

    def get_existing(self, *_args):
        return self.existing

    def create(self, payload):
        self.created.append(payload)
        return {"id": "job-1", **payload}

    def get_owned(self, job_id, _user):
        return self.owned if job_id == "job-1" else None

    def request_cancel(self, job_id, _user):
        return job_id == "job-1"

    def list_owned(self, conversation_id, user_id):
        self.list_scope = (conversation_id, user_id)
        return [self.owned] if self.owned else []


class ResearchRouteTests(unittest.TestCase):
    def setUp(self):
        self.repo = _Repository()
        self.body = ResearchCreateRequest(conversation_id="c-1", request_message_id="m-request", query="Teliti energi", idempotency_key="idem-1")

    def test_flag_off_returns_404_before_any_db_access(self):
        with patch_main("_enabled", lambda: False):
            with self.assertRaises(HTTPException) as raised:
                asyncio.run(research.create_research_job(self.body, {"user_id": "u-1"}))
        self.assertEqual(raised.exception.status_code, 404)

    def test_create_request_rejects_unsupported_ui_fields(self):
        payload = self.body.model_dump()
        payload.update(incognito=True, attachments=["file"], pending_id="pending")
        with self.assertRaises(ValidationError) as raised:
            ResearchCreateRequest.model_validate(payload)
        self.assertEqual(
            {tuple(error["loc"]) for error in raised.exception.errors()},
            {("incognito",), ("attachments",), ("pending_id",)},
        )

    def test_idempotency_returns_existing_without_quota_increment(self):
        self.repo.existing = {"id": "old-job"}
        with patch_main("_enabled", lambda: True), patch_main("repository", self.repo), patch_main("get_or_create_conversation", lambda *_args: {"id": "c-1"}), patch_main("check_and_increment", mock.Mock()):
            result = asyncio.run(research.create_research_job(self.body, {"user_id": "u-1"}))
        self.assertEqual(result, {"job_id": "old-job", "idempotent": True})
        self.assertEqual(self.repo.created, [])

    def test_new_job_uses_research_quota_and_is_bound_to_owner(self):
        quota = mock.Mock(return_value=True)
        touch = mock.Mock()
        with patch_main("_enabled", lambda: True), patch_main("repository", self.repo), patch_main("get_or_create_conversation", lambda *_args: {"id": "c-1"}), patch_main("get_owned_message", lambda *_args: {"id": "m-request", "role": "user"}), patch_main("check_and_increment", quota), patch_main("touch_conversation", touch):
            result = asyncio.run(research.create_research_job(self.body, {"user_id": "u-1"}))
        self.assertEqual(result, {"job_id": "job-1"})
        quota.assert_called_once_with("u-1", "research_jobs")
        self.assertEqual(self.repo.created[0]["user_id"], "u-1")
        touch.assert_called_once_with("c-1")

    def test_metadata_failure_does_not_reject_an_already_durable_job(self):
        with patch_main("_enabled", lambda: True), patch_main("repository", self.repo), patch_main("get_or_create_conversation", lambda *_args: {"id": "c-1"}), patch_main("get_owned_message", lambda *_args: {"role": "user"}), patch_main("check_and_increment", lambda *_args: True), patch_main("touch_conversation", mock.Mock(side_effect=RuntimeError("metadata unavailable"))):
            result = asyncio.run(research.create_research_job(self.body, {"user_id": "u-1"}))
        self.assertEqual(result, {"job_id": "job-1"})
        self.assertEqual(len(self.repo.created), 1)

    def test_foreign_job_is_404_and_cancel_never_updates_it(self):
        self.repo.owned = None
        with patch_main("_enabled", lambda: True), patch_main("repository", self.repo):
            with self.assertRaises(HTTPException) as raised:
                asyncio.run(research.cancel_research_job("foreign", {"user_id": "u-1"}))
        self.assertEqual(raised.exception.status_code, 404)

    def test_sse_emits_owned_progress_snapshot(self):
        self.repo.owned.update({"updated_at": "2026-10-09T11:00:00Z", "status": "done"})

        async def first_frame():
            stream = research._events("job-1", "u-1", None)
            return await anext(stream)

        with patch_main("repository", self.repo):
            frame = asyncio.run(first_frame())
        self.assertIn("event: progress", frame)
        self.assertIn('"status": "done"', frame)

    def test_discovery_flag_off_performs_no_query(self):
        owner = mock.Mock()
        with mock.patch.object(research, "_enabled", return_value=False), mock.patch.object(research, "get_or_create_conversation", owner):
            with self.assertRaises(HTTPException) as raised:
                asyncio.run(research.list_research_jobs("c-1", {"user_id": "u-1"}))
        self.assertEqual(raised.exception.status_code, 404)
        owner.assert_not_called()

    def test_discovery_checks_conversation_and_passes_owner_to_repository(self):
        owner = mock.Mock(return_value={"id": "c-1"})
        with mock.patch.object(research, "_enabled", return_value=True), mock.patch.object(research, "repository", self.repo), mock.patch.object(research, "get_or_create_conversation", owner):
            result = asyncio.run(research.list_research_jobs("c-1", {"user_id": "u-1"}))
        owner.assert_called_once_with("c-1", "u-1")
        self.assertEqual(self.repo.list_scope, ("c-1", "u-1"))
        self.assertEqual(result["jobs"][0]["id"], "job-1")

    def test_discovery_foreign_conversation_does_not_query_jobs(self):
        repo = mock.Mock()
        with mock.patch.object(research, "_enabled", return_value=True), mock.patch.object(research, "repository", repo), mock.patch.object(research, "get_or_create_conversation", side_effect=HTTPException(404, "not found")):
            with self.assertRaises(HTTPException) as raised:
                asyncio.run(research.list_research_jobs("foreign", {"user_id": "u-1"}))
        self.assertEqual(raised.exception.status_code, 404)
        repo.list_owned.assert_not_called()

    def test_discovery_database_error_is_503(self):
        repo = mock.Mock()
        repo.list_owned.side_effect = TimeoutError("offline")
        with mock.patch.object(research, "_enabled", return_value=True), mock.patch.object(research, "repository", repo), mock.patch.object(research, "get_or_create_conversation", return_value={"id": "c-1"}):
            with self.assertRaises(HTTPException) as raised:
                asyncio.run(research.list_research_jobs("c-1", {"user_id": "u-1"}))
        self.assertEqual(raised.exception.detail["code"], "research_unavailable")
        self.assertEqual(raised.exception.status_code, 503)

    def test_discovery_requires_bearer_auth(self):
        response = TestClient(main.app).get("/api/research?conversation_id=c-1")
        self.assertEqual(response.status_code, 401)

    def test_get_snapshot_has_scope_and_preserves_owned_checkpoint(self):
        self.repo.owned.update(conversation_id="c-1", request_message_id="m-1", query="Energi", checkpoint={"material": {"claims": ["owned claim"]}}, fence=9, lease_owner="private")
        with mock.patch.object(research, "_enabled", return_value=True), mock.patch.object(research, "repository", self.repo):
            result = asyncio.run(research.get_research_job("job-1", {"user_id": "u-1"}))
        self.assertEqual(result["conversation_id"], "c-1")
        self.assertEqual(result["request_message_id"], "m-1")
        self.assertEqual(result["query"], "Energi")
        self.assertEqual(result["checkpoint"]["material"]["claims"], ["owned claim"])
        self.assertNotIn("fence", result)
        self.assertNotIn("lease_owner", result)

    def test_sse_sends_compact_checkpoint_without_excerpts_or_claims(self):
        self.repo.owned.update(status="done", conversation_id="c-1", request_message_id="m-1", query="Energi", checkpoint={"completed_stages": ["planning"], "material": {
            "plan": {"subquestions": [{"id": "q1", "question": "Apa?", "keywords": ["private keyword"]}]},
            "notes": {"q1": {"state": "reserved", "claims": ["secret claim"]}},
            "read_sources": [{"url": "https://example.com", "title": "Sumber", "excerpt": "private excerpt", "included": True}],
            "search_candidates": [{"url": "https://example.org", "content": "private result"}],
            "report": "private report", "passages": {"p1": "private passage"}}})
        async def collect():
            return [frame async for frame in research._events("job-1", "u-1", None)]
        with mock.patch.object(research, "repository", self.repo):
            frames = asyncio.run(collect())
        self.assertEqual(len(frames), 1)
        payload = json.loads(frames[0].split("data: ", 1)[1])
        material = payload["checkpoint"]["material"]
        self.assertEqual(payload["conversation_id"], "c-1")
        self.assertEqual(material["notes"]["q1"]["state"], "reserved")
        self.assertEqual(material["plan"]["subquestions"], [{"id": "q1", "question": "Apa?"}])
        self.assertNotIn("private", frames[0])
        self.assertNotIn("secret claim", frames[0])

    def test_sse_last_event_id_suppresses_unchanged_terminal(self):
        self.repo.owned.update(status="done", updated_at="stamp")
        async def collect():
            return [frame async for frame in research._events("job-1", "u-1", "stamp:done")]
        with mock.patch.object(research, "repository", self.repo):
            self.assertEqual(asyncio.run(collect()), [])

    def test_health_capability_matches_flag_without_database_query(self):
        from routers import health
        for enabled in (False, True):
            with self.subTest(enabled=enabled), mock.patch.object(health, "AI_DEEP_RESEARCH", enabled):
                self.assertIs(asyncio.run(health.health())["features"]["deep_research"], enabled)


if __name__ == "__main__":
    unittest.main()
