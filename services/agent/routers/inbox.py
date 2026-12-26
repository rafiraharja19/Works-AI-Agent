"""Satu tempat untuk semua yang menunggu keputusan pengguna (Fase 12.6): ``GET /api/inbox`` dan ``GET /api/setup/status``.

Inbox tidak menyetujui apa pun: ia hanya mengumpulkan antrean yang sudah ada (usulan skill, kandidat tool, server MCP, plugin, pertanyaan/
persetujuan yang menunggu di percakapan) beserta tautan ke tempat memutuskannya. Persetujuan tetap lewat rute masing-masing.
"""

import asyncio
import json
from datetime import datetime, timedelta, timezone
from typing import Any, Optional
from urllib.parse import urlsplit

from fastapi import APIRouter, Query

import background
import channel_screening
import executor
import plugin_store
import run_status
import skills_store
import team_runtime
from providers import errors as provider_errors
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
        items.append(_item("tool", card["name"], f"Tool: {card['name']}", detail, created_at=card.get("updated_at") or "", route="knowledge", tab="waiting"))
    return items


JOB_NAME_SQL = "(SELECT j.name FROM job_runs r JOIN scheduled_jobs j ON j.id = r.job_id WHERE r.conversation_id = {c} ORDER BY r.created_at DESC LIMIT 1)"
JOB_ID_SQL = "(SELECT r.job_id FROM job_runs r WHERE r.conversation_id = {c} ORDER BY r.created_at DESC LIMIT 1)"
DONE_WINDOW_HOURS = 24  # 8.4: keputusan yang sudah diambil tetap tampil redup "Done" selama ini


def _question_title(job_name: Any, title: Any, side_chat_id: Any = None, side_title: Any = None) -> str:
    if side_chat_id:
        return f"{title or 'Untitled conversation'} · side: {side_title or 'Side chat'}"
    return f"Scheduled job needs approval: {job_name}" if job_name else f"Chat is waiting for you: {title or 'Untitled conversation'}"


def _decision(pending_id: str, first: dict[str, Any], job_id: Any) -> dict[str, Any] | None:
    """8.4: data tombol keputusan untuk kartu izin (kind `approval`) yang opsinya punya id; selain itu Inbox hanya menautkan ke chat."""
    options = [o for o in first.get("options") or [] if isinstance(o, dict) and o.get("label")]
    if first.get("kind") != "approval" or not options or first.get("input_type"):
        return None
    desktop_only = bool(first.get("desktop_only"))  # paket B: hanya disetujui lewat dialog di kartunya; Inbox hanya menolak
    if desktop_only:
        options = [o for o in options if o.get("id") == "deny"]
        if not options:
            return None
    tool = str(first.get("tool") or "")
    detail = first.get("detail") if isinstance(first.get("detail"), dict) else {}
    grant = None
    if job_id and not desktop_only:  # 8.4b: "Add to job permissions" hanya untuk izin dari job terjadwal
        import job_envelope

        grant = job_envelope.propose_grant(str(job_id), tool, str(first.get("target") or ""), str(detail.get("text") or "") if detail.get("type") == "command" else "")
    return {
        "pending_id": pending_id,
        "question": str(first.get("question") or ""),
        "tool": str(first.get("tool") or ""),
        "target": str(first.get("target") or ""),
        "job_id": job_id or None,
        "grant": grant,
        "options": [{"id": str(o.get("id") or o["label"]), "label": str(o["label"]), "tone": o.get("tone")} for o in options],
    }


def _attach_scope(
    item: dict[str, Any],
    team_id: Optional[str],
    bot_id: Optional[str],
    team_names: dict[str, str],
    bot_names: dict[str, str],
) -> dict[str, Any]:
    if team_id:
        item["team_id"] = team_id
        if team_id in team_names:
            item["team_name"] = team_names[team_id]
    if bot_id:
        item["bot_id"] = bot_id
        if bot_id in bot_names:
            item["bot_name"] = bot_names[bot_id]
    return item


def _questions(team_names: dict[str, str], bot_names: dict[str, str]) -> list[dict[str, Any]]:
    rows = db.rows(
        "SELECT p.id, p.conversation_id, p.side_chat_id, p.tool_name, p.questions, p.created_at, c.title, c.team_id, c.bot_id, s.title AS side_title, "
        f"{JOB_NAME_SQL.format(c='p.conversation_id')} AS job_name, {JOB_ID_SQL.format(c='p.conversation_id')} AS job_id "
        "FROM pending_tool_calls p JOIN conversations c ON c.id = p.conversation_id "
        "LEFT JOIN side_chats s ON s.id = p.side_chat_id "
        "WHERE p.status = 'pending' ORDER BY p.created_at DESC LIMIT ?",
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
        side_id = row.get("side_chat_id")
        link_extra = {"side_chat_id": side_id} if side_id else {}
        item = _item("question", row["id"], _question_title(row.get("job_name"), row["title"], side_id, row.get("side_title")), prompt, created_at=row["created_at"], route="chat", conversation=row["conversation_id"], **link_extra)
        _attach_scope(item, row.get("team_id") or "umum", row.get("bot_id"), team_names, bot_names)
        item["waiting_kind"] = run_status.waiting_kind(first)
        if side_id:
            item["side_chat_id"] = side_id
        decision = _decision(row["id"], first, None if side_id else row.get("job_id")) if len(questions) == 1 else None
        if decision:
            if side_id:
                decision["side_chat_id"] = side_id
            item["decision"] = decision
        screening = channel_screening.latest_for_conversation(row["conversation_id"])
        if screening:
            item["screening"] = {k: screening[k] for k in ("channel", "status", "label", "urgency", "injection_score", "regex_hits", "tainted") if k in screening}
        items.append(item)
    return items


def _done_questions(team_names: dict[str, str], bot_names: dict[str, str]) -> list[dict[str, Any]]:
    """Kartu yang sudah dijawab (dari chat atau Inbox): struk finalisasi 24 jam terakhir. Teks pertanyaannya sudah dihapus bersama kartu."""
    cutoff = (datetime.now(timezone.utc) - timedelta(hours=DONE_WINDOW_HOURS)).strftime("%Y-%m-%dT%H:%M:%S.%f+00:00")
    rows = db.rows(
        "SELECT t.pending_id, t.conversation_id, t.side_chat_id, t.created_at, t.response, c.title, c.team_id, c.bot_id, s.title AS side_title, "
        f"{JOB_NAME_SQL.format(c='t.conversation_id')} AS job_name "  # alias luar bukan `r`: bentrok dengan `r` di dalam JOB_NAME_SQL
        "FROM pending_tool_call_receipts t JOIN conversations c ON c.id = t.conversation_id "
        "LEFT JOIN side_chats s ON s.id = t.side_chat_id "
        "WHERE t.created_at >= ? ORDER BY t.created_at DESC LIMIT ?",
        (cutoff, MAX_PER_KIND),
    )
    items = []
    for row in rows:
        response = row.get("response")
        if isinstance(response, str):
            try:
                response = json.loads(response)
            except ValueError:
                response = None
        expired = isinstance(response, dict) and response.get("route") == "approval_expired"  # 14c-4
        side_id = row.get("side_chat_id")
        link_extra = {"side_chat_id": side_id} if side_id else {}
        item = _item("question", row["pending_id"], _question_title(row.get("job_name"), row["title"], side_id, row.get("side_title")), "Expired; the action was not run." if expired else "You decided; the agent continued.", created_at=row["created_at"], actionable=False, route="chat", conversation=row["conversation_id"], **link_extra)
        _attach_scope(item, row.get("team_id") or "umum", row.get("bot_id"), team_names, bot_names)
        if side_id:
            item["side_chat_id"] = side_id
        item["done"] = True
        items.append(item)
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
            items.append(_item("request", request["id"], f"Agent {request['item_kind']} request {verb}: {request['name']}", reason, created_at=request.get("updated_at") or "", actionable=False, route="knowledge", tab="installed"))
    return items


def _background(team_names: dict[str, str], bot_names: dict[str, str]) -> list[dict[str, Any]]:
    """Tugas latar (15.5-f): yang sedang jalan, dan yang selesai/gagal/menunggu dalam 3 hari terakhir sampai ditandai dibaca."""
    cutoff = (datetime.now(timezone.utc) - timedelta(days=background.RECENT_DAYS)).strftime("%Y-%m-%dT%H:%M:%S.%f+00:00")
    items = []
    conv_scopes: dict[str, tuple[Optional[str], Optional[str]]] = {}
    for row in background.list_runs(MAX_PER_KIND):
        running = row["status"] == "running"
        if not running and (row["seen_at"] or row["created_at"] < cutoff):
            continue
        label = {"running": "Running", "completed": "Finished", "needs_approval": "Needs your approval", "cancelled": "Cancelled"}.get(row["status"], "Failed")
        link = {"route": "chat", "conversation": row["conversation_id"]} if row["conversation_id"] else {"route": "tasks", "tab": "activity"}
        item = _item("background", row["id"], f"Background task: {row['title']}", label, created_at=row["created_at"], actionable=not running, **link)
        cid = row.get("conversation_id")
        if cid:
            if cid not in conv_scopes:
                conv = db.row("SELECT team_id, bot_id FROM conversations WHERE id = ?", (cid,))
                conv_scopes[cid] = ((conv.get("team_id") or "umum", conv.get("bot_id")) if conv else ("umum", None))
            _attach_scope(item, conv_scopes[cid][0], conv_scopes[cid][1], team_names, bot_names)
        item["background_id"] = row["id"]
        items.append(item)
    return items


def _budget_alerts(team_names: dict[str, str], bot_names: dict[str, str]) -> list[dict[str, Any]]:
    """Notifikasi ambang budget 80%/100% yang belum dibaca (Fase 35.4; ``actionable=False`` agar tidak menaikkan lencana kartu izin)."""
    rows = db.rows(
        "SELECT id, created_at, title, body, team_id, bot_id FROM notifications "
        "WHERE channel = 'history' AND event = 'budget' AND read_at IS NULL "
        "ORDER BY id DESC LIMIT ?",
        (MAX_PER_KIND,),
    )
    items = []
    for row in rows:
        item = _item("budget", str(row["id"]), str(row["title"]), str(row.get("body") or ""), created_at=str(row.get("created_at") or ""), actionable=False, route="settings", section="usage")
        _attach_scope(item, row.get("team_id"), row.get("bot_id"), team_names, bot_names)
        items.append(item)
    return items


def _screening_items(team_names: Optional[dict[str, str]] = None, bot_names: Optional[dict[str, str]] = None) -> list[dict[str, Any]]:
    """Item Inbox untuk pesan kanal yang ditandai penyaring (26b.3). ``actionable=False`` agar tidak menaikkan jumlah kartu izin."""
    channel_names = {"email": "Gmail", "telegram": "Telegram", "whatsapp": "WhatsApp"}
    items = []
    for entry in channel_screening.recent_labels(MAX_PER_KIND):
        if not channel_screening.is_flagged(entry):
            continue
        status = entry.get("status")
        channel = str(entry.get("channel") or "")
        channel_title = channel_names.get(channel, channel.capitalize() or "Channel")
        label = str(entry.get("label") or ("injection pattern (regex)" if status == "clean" else status) or "flagged")  # 26b R1: status bersih + tainted dari regex tak berlabel
        urgency = entry.get("urgency")
        detail = f"Label: {label}" + (f" · Urgency: {urgency}" if urgency else "")
        conversation_id = entry.get("conversation_id")
        link = {"route": "chat", "conversation": conversation_id} if conversation_id else {"route": "tasks", "tab": "activity"}
        item = _item("screening", str(entry.get("id") or ""), f"{channel_title} message flagged: {label}", detail, created_at=str(entry.get("created_at") or ""), actionable=False, **link)
        if conversation_id:
            conv = db.row("SELECT team_id, bot_id FROM conversations WHERE id = ?", (conversation_id,))
            if conv:
                _attach_scope(item, conv.get("team_id") or "umum", conv.get("bot_id"), team_names or {}, bot_names or {})
        item["screening"] = {k: entry[k] for k in ("channel", "status", "label", "urgency", "injection_score", "regex_hits", "tainted") if k in entry}
        items.append(item)
    return items


def collect(*, team_id: Optional[str] = None, bot_id: Optional[str] = None) -> dict[str, Any]:
    team_names = team_runtime.team_label_map()
    bot_names = team_runtime.bot_label_map()
    items: list[dict[str, Any]] = []
    for proposal in skills_store.list_proposals()[:MAX_PER_KIND]:
        items.append(_item("skill", proposal["name"], f"Supervisor suggests a new skill: {proposal['name']}", str(proposal.get("description") or ""), created_at=proposal.get("created_at") or "", route="knowledge", tab="waiting"))
    items += _tool_waiting()
    for proposal in subagent_proposals.list_proposals("pending")[:MAX_PER_KIND]:  # 20.3 tahap C: usulan profil subagen dari model utama
        items.append(_item("profile", proposal["id"], f"Suggested subagent profile: {proposal['fields'].get('name') or proposal['profile_id']}", str(proposal.get("reason") or ""), created_at=proposal.get("created_at") or "", route="settings", section="subagents"))
    for server in mcp_store.list_servers("pending")[:MAX_PER_KIND]:
        items.append(_item("mcp", server["id"], f"MCP server: {server['id']}", str(server.get("command") or server.get("url") or ""), created_at=server.get("created_at") or "", route="settings", section="access"))
    for server in mcp_store.list_servers("approved"):
        if server.get("reapproval"):  # 15.9-d: perintah atau daftar tool berubah sejak disetujui
            items.append(_item("mcp", f"{server['id']}:changed", f"MCP server changed: {server['id']}", "Its command or tools changed since you approved it. It stays off until you approve it again.", created_at=server.get("approved_at") or "", route="settings", section="access"))
    for plugin in plugin_store.list_proposals()[:MAX_PER_KIND]:
        items.append(_item("plugin", plugin["name"], f"Plugin: {plugin['name']}", str(plugin.get("description") or ""), created_at=plugin.get("created_at") or "", route="knowledge", tab="waiting"))
    items += _questions(team_names, bot_names)
    items += _done_questions(team_names, bot_names)
    items += _rejected_requests()
    items += _background(team_names, bot_names)
    items += _budget_alerts(team_names, bot_names)
    items += _screening_items(team_names, bot_names)
    if team_id:
        items = [item for item in items if item.get("team_id") == team_id]
    if bot_id:
        items = [item for item in items if item.get("bot_id") == bot_id]
    items.sort(key=lambda item: item["created_at"], reverse=True)
    return {"count": sum(1 for item in items if item["actionable"]), "items": items}


@router.get("/api/inbox")
async def get_inbox(
    team_id: Optional[str] = Query(default=None),
    bot_id: Optional[str] = Query(default=None),
) -> dict:
    return await asyncio.to_thread(lambda: collect(team_id=team_id, bot_id=bot_id))


def _is_local_provider(item: dict[str, Any], local_hosts: tuple[str, ...]) -> bool:
    """Provider lokal (tanpa wajib kunci): selain ``gemini`` bawaan (mengabaikan ``base_url``), ber-URL HTTP(S) loopback."""
    if item.get("kind") == "gemini":
        return False
    url = item.get("base_url")
    if not isinstance(url, str) or not url.strip():
        return False
    try:
        parts = urlsplit(url.strip())
    except ValueError:
        return False
    return parts.scheme in ("http", "https") and (parts.hostname or "").lower() in local_hosts


def setup_status(*, check_docker: bool = True) -> dict[str, Any]:
    import provider_admin

    providers = provider_admin.list_providers()
    with_key = [item["id"] for item in providers if item["enabled"] and item["has_key"]]
    ready_providers = [
        item["id"]
        for item in providers
        if item["enabled"] and (item["has_key"] or _is_local_provider(item, provider_admin.LOCAL_HOSTS))
    ]
    folders = len(audit.list_folders())
    docker = executor.docker_available() if check_docker else False
    steps = [
        {"id": "provider", "done": bool(ready_providers), "required": True},
        {"id": "folders", "done": folders > 0, "required": False},
        {"id": "docker", "done": docker, "required": False},
    ]
    return {
        "ready": bool(ready_providers),
        "providers_with_key": with_key,
        "ready_providers": ready_providers,
        "folders": folders,
        "docker": docker,
        "steps": steps,
    }


provider_errors.provider_ready = lambda: bool(setup_status(check_docker=False)["ready"])


@router.get("/api/setup/status")
async def get_setup_status() -> dict:
    return await asyncio.to_thread(setup_status)
