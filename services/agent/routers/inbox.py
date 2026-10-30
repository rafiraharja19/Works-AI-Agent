"""Satu tempat untuk semua yang menunggu keputusan pengguna (Fase 12.6): ``GET /api/inbox`` dan ``GET /api/setup/status``.

Inbox tidak menyetujui apa pun: ia hanya mengumpulkan antrean yang sudah ada (usulan skill, kandidat tool, server MCP, plugin, pertanyaan/
persetujuan yang menunggu di percakapan) beserta tautan ke tempat memutuskannya. Persetujuan tetap lewat rute masing-masing.
"""

import asyncio
import json
from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi import APIRouter

import background
import executor
import plugin_store
import skills_store
from store import audit, db, mcp as mcp_store, skill_requests, subagent_proposals

router = APIRouter()

REJECTED_WINDOW_DAYS = 7
MAX_PER_KIND = 50


def _item(kind: str, key: str, title: str, detail: str = "", *, created_at: str = "", actionable: bool = True, **link: Any) -> dict[str, Any]:
    return {"id": f"{kind}:{key}", "kind": kind, "title": title[:200], "detail": detail[:400], "created_at": created_at, "actionable": actionable, "link": link}


def _tool_waiting() -> list[dict[str, Any]]:
    from routers.supervisor import waiting_tool_cards

    items = []
    for card in waiting_tool_cards()[:MAX_PER_KIND]:
        detail = card.get("description") or ""
        if card.get("blockers"):
            detail = "Not ready yet: " + ", ".join(card["blockers"])
        items.append(_item("tool", card["name"], f"Tool: {card['name']}", detail, created_at=card.get("updated_at") or "", route="knowledge", tab="skills"))
    return items


def _questions() -> list[dict[str, Any]]:
    rows = db.rows(
        "SELECT p.id, p.conversation_id, p.tool_name, p.questions, p.created_at, c.title, "
        "(SELECT j.name FROM job_runs r JOIN scheduled_jobs j ON j.id = r.job_id WHERE r.conversation_id = p.conversation_id ORDER BY r.created_at DESC LIMIT 1) AS job_name "
        "FROM pending_tool_calls p JOIN conversations c ON c.id = p.conversation_id WHERE p.status = 'pending' ORDER BY p.created_at DESC LIMIT ?",
        (MAX_PER_KIND,),
    )
    items = []
    for row in rows:
        try:
            questions = json.loads(row["questions"]) if isinstance(row["questions"], str) else (row["questions"] or [])
        except ValueError:
            questions = []
        first = (questions[0] if questions else {}) or {}
        prompt = str(first.get("question") or "The agent is waiting for your decision.")
        title = f"Scheduled job needs approval: {row['job_name']}" if row.get("job_name") else f"Question in: {row['title'] or 'Untitled conversation'}"
        items.append(_item("question", row["id"], title, prompt, created_at=row["created_at"], route="chat", conversation=row["conversation_id"]))
    return items


def _rejected_requests() -> list[dict[str, Any]]:
    cutoff = (datetime.now(timezone.utc) - timedelta(days=REJECTED_WINDOW_DAYS)).strftime("%Y-%m-%dT%H:%M:%S.%f+00:00")
    items = []
    for request in skill_requests.recent(MAX_PER_KIND):
        if request["status"] in ("ditolak", "gagal") and (request.get("updated_at") or "") >= cutoff:
            report = request.get("report") or {}
            findings = report.get("findings") or report.get("last_findings") or []
            reason = str(report.get("note") or (findings[0] if findings else "") or "No reason recorded.")
            verb = "rejected" if request["status"] == "ditolak" else "failed"
            items.append(_item("request", request["id"], f"Agent {request['item_kind']} request {verb}: {request['name']}", reason, created_at=request.get("updated_at") or "", actionable=False, route="knowledge", tab="skills"))
    return items


def _background() -> list[dict[str, Any]]:
    """Tugas latar (15.5-f): yang sedang jalan, dan yang selesai/gagal/menunggu dalam 3 hari terakhir sampai ditandai dibaca."""
    cutoff = (datetime.now(timezone.utc) - timedelta(days=background.RECENT_DAYS)).strftime("%Y-%m-%dT%H:%M:%S.%f+00:00")
    items = []
    for row in background.list_runs(MAX_PER_KIND):
        running = row["status"] == "running"
        if not running and (row["seen_at"] or row["created_at"] < cutoff):
            continue
        label = {"running": "Running", "completed": "Finished", "needs_approval": "Needs your approval", "cancelled": "Cancelled"}.get(row["status"], "Failed")
        link = {"route": "chat", "conversation": row["conversation_id"]} if row["conversation_id"] else {"route": "tasks", "tab": "activity"}
        item = _item("background", row["id"], f"Background task: {row['title']}", label, created_at=row["created_at"], actionable=not running, **link)
        item["background_id"] = row["id"]
        items.append(item)
    return items


def collect() -> dict[str, Any]:
    items: list[dict[str, Any]] = []
    for proposal in skills_store.list_proposals()[:MAX_PER_KIND]:
        items.append(_item("skill", proposal["name"], f"Skill: {proposal['name']}", str(proposal.get("description") or ""), created_at=proposal.get("created_at") or "", route="knowledge", tab="skills"))
    items += _tool_waiting()
    for proposal in subagent_proposals.list_proposals("pending")[:MAX_PER_KIND]:  # 20.3 tahap C: usulan profil subagen dari model utama
        items.append(_item("profile", proposal["id"], f"Suggested subagent profile: {proposal['fields'].get('name') or proposal['profile_id']}", str(proposal.get("reason") or ""), created_at=proposal.get("created_at") or "", route="settings", section="subagents"))
    for server in mcp_store.list_servers("pending")[:MAX_PER_KIND]:
        items.append(_item("mcp", server["id"], f"MCP server: {server['id']}", str(server.get("command") or server.get("url") or ""), created_at=server.get("created_at") or "", route="settings", section="access"))
    for server in mcp_store.list_servers("approved"):
        if server.get("reapproval"):  # 15.9-d: perintah atau daftar tool berubah sejak disetujui
            items.append(_item("mcp", f"{server['id']}:changed", f"MCP server changed: {server['id']}", "Its command or tools changed since you approved it. It stays off until you approve it again.", created_at=server.get("approved_at") or "", route="settings", section="access"))
    for plugin in plugin_store.list_proposals()[:MAX_PER_KIND]:
        items.append(_item("plugin", plugin["name"], f"Plugin: {plugin['name']}", str(plugin.get("description") or ""), created_at=plugin.get("created_at") or "", route="settings", section="plugins"))
    items += _questions()
    items += _rejected_requests()
    items += _background()
    items.sort(key=lambda item: item["created_at"], reverse=True)
    return {"count": sum(1 for item in items if item["actionable"]), "items": items}


@router.get("/api/inbox")
async def get_inbox() -> dict:
    return await asyncio.to_thread(collect)


def setup_status() -> dict[str, Any]:
    import provider_admin

    providers = provider_admin.list_providers()
    usable = [item["id"] for item in providers if item["enabled"] and item["has_key"]]
    folders = len(audit.list_folders())
    docker = executor.docker_available()
    steps = [
        {"id": "provider", "done": bool(usable), "required": True},
        {"id": "folders", "done": folders > 0, "required": False},
        {"id": "docker", "done": docker, "required": False},
    ]
    return {"ready": bool(usable), "providers_with_key": usable, "folders": folders, "docker": docker, "steps": steps}


@router.get("/api/setup/status")
async def get_setup_status() -> dict:
    return await asyncio.to_thread(setup_status)
