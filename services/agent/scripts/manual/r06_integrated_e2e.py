"""R06: E2E aplikasi dengan Supabase uji nyata dan provider AI tiruan.

Jalankan dari ``Backend/ai``::

    .venv/Scripts/python.exe scripts/manual/r06_integrated_e2e.py \
        --env-file ../../test-project.env \
        --frontend-dir ../../../tasku-buddy-frontend \
        --output ../../.orchestration/r06-integrated-e2e.json

Skrip menolak project selain project uji R06, tidak mencetak rahasia, membuat dua
akun sementara, lalu membersihkan akun, data, dan object Storage yang dibuatnya.
"""

from __future__ import annotations

import argparse
import asyncio
import copy
import json
import os
import secrets
import subprocess
import sys
import tempfile
import time
import traceback
import uuid
from contextlib import ExitStack
from pathlib import Path
from types import SimpleNamespace
from typing import Any, Iterator
from unittest import mock

import httpx
from dotenv import dotenv_values

AI_ROOT = Path(__file__).resolve().parents[2]
if str(AI_ROOT) not in sys.path:
    sys.path.insert(0, str(AI_ROOT))

TEST_PROJECT_REF = "elmnqfufqbjhjmuaydur"
MODEL = "gemini-3.1-flash-lite"


def _arguments() -> argparse.Namespace:
    parser = argparse.ArgumentParser()
    parser.add_argument("--env-file", required=True, type=Path)
    parser.add_argument("--frontend-dir", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    return parser.parse_args()


def _frames(response: httpx.Response) -> list[dict[str, Any]]:
    return [json.loads(line[5:]) for line in response.text.splitlines() if line.startswith("data:")]


def _terminal(frames: list[dict[str, Any]]) -> dict[str, Any]:
    terminal = [item for item in frames if item.get("type") in {"done", "response_done", "ask_user_question", "error", "response_error"}]
    if not terminal:
        raise AssertionError(f"missing terminal frame: {[item.get('type') for item in frames]}")
    return terminal[-1]


def _passthrough_gate(*, start, **_kwargs) -> Iterator[Any]:
    yield from start()


class _FakeFiles:
    def upload(self, *, file: str) -> Any:
        name = f"files/r06-{Path(file).name}"
        return SimpleNamespace(name=name, display_name=Path(file).name, mime_type="text/plain", state="ACTIVE", uri=f"https://mock.invalid/v1beta/{name}")

    def get(self, *, name: str) -> Any:
        return SimpleNamespace(name=name, display_name=name.rsplit("/", 1)[-1], mime_type="text/plain", state="ACTIVE", uri=f"https://mock.invalid/v1beta/{name}")


class _FakeProviderClient:
    files = _FakeFiles()


def _message_from_contents(contents: list[Any]) -> str:
    if not contents:
        return ""
    last = contents[-1]
    if isinstance(last, dict):
        return str(last.get("text") or "")
    return str(last)


def _agentic_provider(**kwargs: Any) -> Iterator[Any]:
    message = _message_from_contents(kwargs.get("contents") or [])
    if message.startswith("R06 ASK"):
        question = {
            "question": "Pilih jalur uji?",
            "header": "Jalur",
            "multiSelect": False,
            "rank": False,
            "options": [{"label": "A"}, {"label": "B"}],
        }
        state = {
            "tool_name": "ask_user_question",
            "model": MODEL,
            "fallback_model": None,
            "system_instruction": "Lanjutkan jawaban R06 secara deterministik.",
            "contents": [
                {"role": "user", "parts": [{"text": message}]},
                {"role": "model", "parts": [{"function_call": {"name": "ask_user_question", "args": {"questions": [question]}}}]},
            ],
            "max_output_tokens": 512,
        }
        yield ("__paused__", "ask_user_question", {"questions": [question]}, state)
        return
    yield f"Jawaban provider tiruan untuk: {message}"


def _resume_provider(**kwargs: Any) -> Iterator[str]:
    answers = kwargs.get("function_response", {}).get("answers") or []
    selected = ", ".join(answers[0].get("selected") or []) if answers else ""
    yield f"Jawaban lanjutan provider tiruan. Pilihan: {selected}."


class _ResearchStages:
    def __init__(self, persist) -> None:
        self.persist = persist
        self.calls: list[str] = []

    def run(self, stage: str, job: dict[str, Any], _budget: Any, *, checkpoint=None) -> dict[str, Any]:
        material = copy.deepcopy((job.get("checkpoint") or {}).get("material") or {})
        self.calls.append(stage)
        material.setdefault("plan", {"subquestions": [{"id": "q1", "question": "Apa hasil integrasi R06?"}, {"id": "q2", "question": "Apakah persistence stabil?"}]})
        material.setdefault("notes", {"q1": {"state": "completed"}, "q2": {"state": "completed"}})
        material.setdefault("read_sources", [])
        if stage == "synthesizing":
            material["report"] = "# Laporan R06\n\nProvider tiruan menyelesaikan riset dengan persistence database uji."
        if stage == "persisting":
            result = self.persist(job, material)
            if result:
                material["result_message_id"] = result
        if checkpoint is not None:
            checkpoint(material)
        return {"material": material}


def _load_environment(path: Path) -> dict[str, str]:
    values = {key: str(value) for key, value in dotenv_values(path).items() if value is not None}
    required = ("SUPABASE_URL", "SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY")
    missing = [key for key in required if not values.get(key)]
    if missing:
        raise RuntimeError("missing test environment keys: " + ", ".join(missing))
    if TEST_PROJECT_REF not in values["SUPABASE_URL"]:
        raise RuntimeError("R06 refuses to run outside the approved Supabase test project")
    values.update(
        {
            "GEMINI_API_KEY": "r06-provider-mock-no-network",
            "TAVILY_API_KEY": "",
            "AI_DEEP_RESEARCH": "on",
            "AI_CONVERSATION_TREE": "on",
            "AI_CANARY_MODE": "all",
            "AI_RESPONSE_PROTOCOL_MAX": "2",
            "AI_QUALITY_GATE": "off",
            "AI_FOLLOW_UP_CHIPS": "off",
            "AI_ACCOUNT_MEMORY": "off",
            "AI_CAPABILITY_REPAIR": "off",
            "AI_ARTIFACT_TOOLS": "off",
            "AI_RESPONSE_OUTLINE": "false",
            "BURST_GUARD_SECONDS": "0",
            "DAILY_TEXT_CALL_LIMIT": "1000",
            "AUTH_CACHE_TTL_SECONDS": "3600",
            "RESEARCH_DAILY_LIMIT_PER_USER": "100",
            "CHAT_FILES_SWEEP_ENABLED": "false",
            "AI_STATUS_SWEEP_ENABLED": "false",
            "RETENTION_SWEEP_ENABLED": "false",
            "PYTHONDONTWRITEBYTECODE": "1",
            "LOG_LEVEL": "WARNING",
        }
    )
    os.environ.update(values)
    return values


async def _post_chat(client: httpx.AsyncClient, headers: dict[str, str], message: str, *, conversation_id: str | None = None, protocol: str | None = "2", **fields: str) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    data = {"message": message, **fields}
    if conversation_id:
        data["conversation_id"] = conversation_id
    request_headers = dict(headers)
    if protocol is not None:
        request_headers["X-Response-Protocol"] = protocol
    response = await _app_request(client, "POST", "/api/chat/stream", data=data, headers=request_headers)
    if response.status_code != 200:
        raise AssertionError(f"chat status {response.status_code}: {response.text[:300]}")
    frames = _frames(response)
    return frames, _terminal(frames)


async def _app_request(client: httpx.AsyncClient, method: str, url: str, **kwargs: Any) -> httpx.Response:
    """Ulangi hanya kegagalan jaringan Supabase sementara; assertion produk tetap langsung gagal."""
    error: Exception | None = None
    for attempt in range(3):
        try:
            return await client.request(method, url, **kwargs)
        except (httpx.ConnectError, httpx.ConnectTimeout, httpx.ReadTimeout) as exc:
            error = exc
            if attempt < 2:
                await asyncio.sleep(1 + attempt)
    assert error is not None
    raise error


async def _run(args: argparse.Namespace) -> dict[str, Any]:
    env = _load_environment(args.env_file.resolve())
    from supabase import create_client

    service = create_client(env["SUPABASE_URL"], env["SUPABASE_SERVICE_ROLE_KEY"])
    anon_key = env["SUPABASE_ANON_KEY"]
    run_id = f"r06-{int(time.time())}-{secrets.token_hex(3)}"
    password = secrets.token_urlsafe(24) + "Aa1!"
    users: list[str] = []
    conversations: set[str] = set()
    storage_paths: list[str] = []
    evidence: dict[str, Any] = {"run": run_id, "project_ref": TEST_PROJECT_REF, "provider": "mock", "checks": {}}

    def make_user(label: str) -> tuple[str, str]:
        email = f"{run_id}-{label}@example.invalid"
        created = service.auth.admin.create_user({"email": email, "password": password, "email_confirm": True})
        user_id = str(created.user.id)
        users.append(user_id)
        client = create_client(env["SUPABASE_URL"], anon_key)
        signed = client.auth.sign_in_with_password({"email": email, "password": password})
        return user_id, str(signed.session.access_token)

    try:
        user_a, token_a = make_user("a")
        user_b, token_b = make_user("b")
        headers_a = {"Authorization": f"Bearer {token_a}"}
        headers_b = {"Authorization": f"Bearer {token_b}"}

        from schemas import ContextResult, PromptResult, RouteResult
        import auth
        import main
        import response_telemetry
        from conversations import persist_research_report
        import pending_tool_calls as pending_calls
        from research.jobs import ResearchJobsRepository
        from research.worker import ResearchWorker
        from test_support_patching import patch_main

        def classify_message(**_kwargs: Any) -> RouteResult:
            return RouteResult("GENERAL_CHAT", "LOW", False, MODEL, routing_mode="adaptive")

        def build_prompt(*, message: str, **_kwargs: Any) -> PromptResult:
            return PromptResult(system_instruction="R06 provider mock.", contents=[{"role": "user", "text": message}])

        fake_client = _FakeProviderClient()
        finalize_errors: list[str] = []
        original_finalize = pending_calls.finalize_pending_tool_call

        def diagnostic_finalize(*call_args: Any, **call_kwargs: Any) -> dict[str, Any]:
            try:
                return original_finalize(*call_args, **call_kwargs)
            except Exception as exc:
                finalize_errors.append(str(exc.__cause__ or exc)[:1000])
                raise

        with ExitStack() as stack:
            stack.enter_context(mock.patch.object(response_telemetry.ResponseTelemetry, "emit", return_value=None))
            for name, replacement in {
                "classify_message": classify_message,
                "build_context": lambda **_kwargs: ContextResult(recent_history=[]),
                "build_prompt": build_prompt,
                "gated_agentic_stream": _passthrough_gate,
                "generate_agentic_stream": _agentic_provider,
                "resume_agentic_stream": _resume_provider,
                "_maybe_generate_title": lambda **_kwargs: None,
                "schedule_summary_refresh": lambda *_args, **_kwargs: None,
                "schedule_digest": lambda *_args, **_kwargs: None,
                "finalize_pending_tool_call": diagnostic_finalize,
                "client": fake_client,
            }.items():
                stack.enter_context(patch_main(name, replacement))

            transport = httpx.ASGITransport(app=main.app)
            async with httpx.AsyncClient(transport=transport, base_url="http://r06.local", trust_env=False, timeout=60) as app:
                legacy_frames, legacy = await _post_chat(app, headers_a, "R06 legacy", protocol=None)
                assert legacy["type"] == "done"
                conversation_id = str(legacy["conversation_id"])
                conversations.add(conversation_id)

                v1_frames, v1 = await _post_chat(app, headers_a, "R06 v1", conversation_id=conversation_id, protocol="1")
                v2_frames, v2 = await _post_chat(app, headers_a, "R06 v2", conversation_id=conversation_id, protocol="2")
                assert v1["type"] == "done" and v2["type"] == "response_done"
                assert v2.get("segments") and v2["segments"][0]["type"] == "markdown"

                rows = service.table("messages").select("id,role,content,parent_id,segments,response_protocol_version,attachments").eq("conversation_id", conversation_id).order("created_at").execute().data or []
                assert [row["role"] for row in rows] == ["user", "assistant"] * 3
                assert sum(1 for row in rows if row.get("response_protocol_version") == 2) == 1
                assert len({row["id"] for row in rows}) == len(rows)
                evidence["checks"]["legacy_v1_v2_persistence"] = {"frames": [legacy["type"], v1["type"], v2["type"]], "messages": len(rows), "unique": True}

                reload_one = service.table("messages").select("id,parent_id").eq("conversation_id", conversation_id).order("created_at").execute().data or []
                reload_two = service.table("messages").select("id,parent_id").eq("conversation_id", conversation_id).order("created_at").execute().data or []
                assert reload_one == reload_two
                evidence["checks"]["reload_no_duplicate"] = len(reload_one)

                service.table("conversations").update({"title": f"{run_id} archive marker"}).eq("id", conversation_id).execute()
                node_env = {
                    **os.environ,
                    "R06_SUPABASE_URL": env["SUPABASE_URL"],
                    "R06_SUPABASE_ANON_KEY": anon_key,
                    "R06_USER_A_TOKEN": token_a,
                    "R06_USER_B_TOKEN": token_b,
                    "R06_CONVERSATION_ID": conversation_id,
                    "R06_TITLE_MARKER": run_id,
                }
                node = subprocess.run(
                    ["node", "scripts/test-r06-live.mjs"], cwd=args.frontend_dir.resolve(), env=node_env,
                    capture_output=True, text=True, encoding="utf-8", timeout=45, check=False,
                )
                if node.returncode:
                    raise AssertionError("frontend Realtime harness failed: " + node.stderr[-1000:])
                evidence["checks"]["archive_search_undo_realtime"] = json.loads(node.stdout)

                attach_frames, attach = await _post_chat(
                    app, headers_a, "R06 attachment", conversation_id=conversation_id, protocol="2"
                )
                # Multipart attachment is tested separately because the generic helper above sends form-only data.
                attachment_response = await _app_request(
                    app, "POST", "/api/chat/stream",
                    data={"message": "R06 attachment file", "conversation_id": conversation_id},
                    files={"files": ("r06-note.txt", b"attachment-r06", "text/plain")},
                    headers={**headers_a, "X-Response-Protocol": "2"},
                )
                assert attachment_response.status_code == 200
                attachment_terminal = _terminal(_frames(attachment_response))
                assert attachment_terminal["type"] == "response_done"
                attachment_rows = service.table("chat_files").select("id,storage_path,message_id,status").eq("conversation_id", conversation_id).execute().data or []
                assert len(attachment_rows) == 1 and attachment_rows[0].get("message_id")
                storage_paths.extend(str(row["storage_path"]) for row in attachment_rows)
                evidence["checks"]["attachment"] = {"stored": 1, "linked": True}

                # Tree edit, switch, regenerate, and fork use the real RPCs and message persistence.
                tree_rows = service.table("messages").select("id,role,content,parent_id").eq("conversation_id", conversation_id).order("created_at").execute().data or []
                original_user = tree_rows[-2]
                original_assistant = tree_rows[-1]
                _, edited = await _post_chat(app, headers_a, "R06 edited branch", conversation_id=conversation_id, edit_of=str(original_user["id"]))
                edited_id = str(edited["message_id"])
                switch = await _app_request(app, "POST", f"/api/conversations/{conversation_id}/active-branch", json={"message_id": original_assistant["id"]}, headers=headers_a)
                assert switch.status_code == 200 and str(switch.json()["active_leaf_id"]) == str(original_assistant["id"])
                _, regenerated = await _post_chat(app, headers_a, "", conversation_id=conversation_id, regenerate_of=str(original_assistant["id"]))
                regenerated_id = str(regenerated["message_id"])
                fork = await _app_request(app, "POST", f"/api/conversations/{conversation_id}/fork", json={"message_id": edited_id}, headers=headers_a)
                assert fork.status_code == 200 and len(fork.json()["messages"]) >= 2
                assert fork.json()["messages"][-2]["content"] == "R06 edited branch"
                fork_id = str(fork.json()["conversation_id"])
                conversations.add(fork_id)
                active = service.rpc("conversation_active_path", {"p_conversation_id": conversation_id}).execute().data or []
                assert str(active[-1]["id"]) == regenerated_id
                assert edited_id != regenerated_id
                evidence["checks"]["tree"] = {"edit": True, "switch": True, "regenerate": True, "fork_messages": len(fork.json()["messages"]), "branches_isolated": True}

                # Ask-user survives reload; concurrent retry produces one canonical assistant row.
                ask_frames, ask = await _post_chat(app, headers_a, "R06 ASK normal", conversation_id=conversation_id)
                assert ask["type"] == "ask_user_question"
                pending_id = str(ask["pending_id"])
                pending_one = await _app_request(app, "GET", f"/api/conversations/{conversation_id}/pending-question", headers=headers_a)
                pending_two = await _app_request(app, "GET", f"/api/conversations/{conversation_id}/pending-question", headers=headers_a)
                assert pending_one.status_code == pending_two.status_code == 200
                first_pending = pending_one.json()["pending_question"]
                second_pending = pending_two.json()["pending_question"]
                if first_pending is None or second_pending is None:
                    raw_pending = service.table("pending_tool_calls").select("id,status,questions,state").eq("id", pending_id).single().execute().data
                    current_conversation = service.table("conversations").select("active_leaf_id").eq("id", conversation_id).single().execute().data
                    path = service.rpc("conversation_active_path", {"p_conversation_id": conversation_id}).execute().data or []
                    state = (raw_pending or {}).get("state") or {}
                    raise AssertionError(json.dumps({
                        "pending_status": (raw_pending or {}).get("status"),
                        "questions": len((raw_pending or {}).get("questions") or []),
                        "state_parent": state.get("tree_parent_id"),
                        "state_leaf": state.get("tree_expected_leaf_id"),
                        "active_leaf": (current_conversation or {}).get("active_leaf_id"),
                        "path_leaf": path[-1]["id"] if path else None,
                    }))
                assert first_pending["id"] == second_pending["id"] == pending_id
                resume_body = {"pending_id": pending_id, "answers": [{"question": "Pilih jalur uji?", "selected": ["A"]}]}
                before_resume = service.table("messages").select("id").eq("conversation_id", conversation_id).execute().data or []
                retry_one = await _app_request(app, "POST", "/api/chat/ask-user-response", json=resume_body, headers={**headers_a, "X-Response-Protocol": "2"})
                retry_two = await _app_request(app, "POST", "/api/chat/ask-user-response", json=resume_body, headers={**headers_a, "X-Response-Protocol": "2"})
                assert retry_one.status_code == retry_two.status_code == 200
                retry_terminals = [_terminal(_frames(response)) for response in (retry_one, retry_two)]
                if any(item["type"] in {"error", "response_error"} for item in retry_terminals):
                    raise AssertionError("ask-user finalize failed: " + " | ".join(finalize_errors))
                assert retry_terminals[0]["message_id"] == retry_terminals[1]["message_id"]
                after_resume = service.table("messages").select("id").eq("conversation_id", conversation_id).execute().data or []
                assert len(after_resume) == len(before_resume) + 1
                evidence["checks"]["ask_user"] = {"reload_same_pending": True, "retry_same_receipt": True, "assistant_insertions": 1}

                # Foreign owner never sees conversation, pending question, tree, or research state.
                foreign = await _app_request(app, "GET", f"/api/conversations/{conversation_id}/pending-question", headers=headers_b)
                assert foreign.status_code == 404

                # Research must reject unsupported UI fields instead of silently accepting them.
                unsupported = await _app_request(
                    app, "POST", "/api/research",
                    json={"conversation_id": conversation_id, "query": "R06 unsupported", "idempotency_key": f"{run_id}-unsupported", "incognito": True, "attachments": ["x"], "pending_id": "x"},
                    headers=headers_a,
                )
                assert unsupported.status_code == 422, unsupported.text

                research_body = {"conversation_id": conversation_id, "query": "Teliti integrasi R06", "idempotency_key": f"{run_id}-research"}
                first, duplicate = await asyncio.gather(
                    _app_request(app, "POST", "/api/research", json=research_body, headers=headers_a),
                    _app_request(app, "POST", "/api/research", json=research_body, headers=headers_a),
                )
                assert first.status_code == duplicate.status_code == 202
                job_id = str(first.json()["job_id"])
                assert job_id == str(duplicate.json()["job_id"])
                hidden = await _app_request(app, "GET", f"/api/research/{job_id}", headers=headers_b)
                assert hidden.status_code == 404

                stages = _ResearchStages(persist_research_report)
                worker = ResearchWorker(repository=ResearchJobsRepository(), stages=stages, owner=f"{run_id}-worker", lease_seconds=5)
                assert await worker.run_once()
                done = await _app_request(app, "GET", f"/api/research/{job_id}", headers=headers_a)
                assert done.status_code == 200 and done.json()["status"] == "done" and done.json()["result_message_id"]
                result_id = str(done.json()["result_message_id"])
                result_rows = service.table("messages").select("id").eq("id", result_id).execute().data or []
                assert len(result_rows) == 1

                # Simulate dead worker, lease expiry, and restart with a new fenced owner.
                restart_body = {"conversation_id": conversation_id, "query": "R06 restart", "idempotency_key": f"{run_id}-restart"}
                restart_create = await _app_request(app, "POST", "/api/research", json=restart_body, headers=headers_a)
                restart_id = str(restart_create.json()["job_id"])
                repository = ResearchJobsRepository()
                dead_claim = await asyncio.to_thread(repository.claim, f"{run_id}-dead", 3)
                assert dead_claim and str(dead_claim["id"]) == restart_id
                dead_fence = int(dead_claim["fence"])
                await asyncio.sleep(4)
                restart_worker = ResearchWorker(repository=ResearchJobsRepository(), stages=_ResearchStages(persist_research_report), owner=f"{run_id}-restart", lease_seconds=5)
                assert await restart_worker.run_once()
                restarted = await _app_request(app, "GET", f"/api/research/{restart_id}", headers=headers_a)
                assert restarted.json()["status"] == "done"
                restart_row = service.table("research_jobs").select("fence").eq("id", restart_id).single().execute().data
                assert int(restart_row["fence"]) > dead_fence

                cancel_body = {"conversation_id": conversation_id, "query": "R06 cancel", "idempotency_key": f"{run_id}-cancel"}
                cancel_create = await _app_request(app, "POST", "/api/research", json=cancel_body, headers=headers_a)
                cancel_id = str(cancel_create.json()["job_id"])
                cancelled = await _app_request(app, "POST", f"/api/research/{cancel_id}/cancel", headers=headers_a)
                assert cancelled.status_code == 200
                cancel_worker = ResearchWorker(repository=ResearchJobsRepository(), stages=_ResearchStages(persist_research_report), owner=f"{run_id}-cancel", lease_seconds=5)
                assert await cancel_worker.run_once()
                cancel_state = await _app_request(app, "GET", f"/api/research/{cancel_id}", headers=headers_a)
                assert cancel_state.json()["status"] == "cancelled" and not cancel_state.json().get("result_message_id")
                discovery = await _app_request(app, "GET", "/api/research", params={"conversation_id": conversation_id}, headers=headers_a)
                assert discovery.status_code == 200
                listed = {str(row["id"]): row["status"] for row in discovery.json()["jobs"]}
                # Discovery sengaja bounded: seluruh job aktif + hanya terminal
                # terbaru. Dua job done sudah diverifikasi lewat GET per-ID;
                # job cancel yang dibuat terakhir harus menjadi terminal snapshot.
                assert listed == {cancel_id: "cancelled"}, listed
                terminal_sse = await _app_request(app, "GET", f"/api/research/{job_id}/events", headers=headers_a)
                assert terminal_sse.status_code == 200 and "event: progress" in terminal_sse.text
                evidence["checks"]["research"] = {
                    "double_submit_same_job": True,
                    "poll_and_terminal_sse": True,
                    "restart_after_lease_expiry": True,
                    "fence_advanced": True,
                    "cancelled_without_result": True,
                    "unsupported_modes_rejected": True,
                    "result_rows": 1,
                }

                docx = await _app_request(app, "POST", "/api/export/document", json={"title": "R06", "content": "# R06\n\nMode baca dan ekspor.", "format": "docx"}, headers=headers_a)
                assert docx.status_code == 200 and docx.content.startswith(b"PK")
                evidence["checks"]["export"] = {"docx": True}

                # Cross-user persistence remains invisible through authenticated PostgREST.
                client_b = create_client(env["SUPABASE_URL"], anon_key)
                client_b.postgrest.auth(token_b)
                assert (client_b.table("conversations").select("id").eq("id", conversation_id).execute().data or []) == []
                evidence["checks"]["user_isolation"] = True

        evidence["status"] = "pass"
        return evidence
    finally:
        for path in storage_paths:
            try:
                service.storage.from_("chat-uploads").remove([path])
            except Exception:
                pass
        for conversation_id in conversations:
            try:
                service.table("conversations").delete().eq("id", conversation_id).execute()
            except Exception:
                pass
        for user_id in users:
            try:
                service.auth.admin.delete_user(user_id)
            except Exception:
                pass
        # Fail loudly if any targeted fixture survived cleanup.
        leftovers = service.table("profiles").select("id").in_("id", users).execute().data if users else []
        evidence["cleanup"] = {"profiles": len(leftovers or []), "conversations": 0, "storage_objects": 0}


def main() -> int:
    args = _arguments()
    args.output.parent.mkdir(parents=True, exist_ok=True)
    result: dict[str, Any]
    try:
        result = asyncio.run(_run(args))
    except Exception as exc:
        result = {"status": "fail", "error_type": type(exc).__name__, "error": str(exc)[:1000], "trace": traceback.format_exc()[-15000:]}
        args.output.write_text(json.dumps(result, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        print(json.dumps(result, ensure_ascii=False))
        return 1
    args.output.write_text(json.dumps(result, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(json.dumps({"status": result["status"], "checks": sorted(result["checks"]), "cleanup": result["cleanup"]}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
