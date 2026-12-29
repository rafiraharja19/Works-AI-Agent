"""Kartu izin tool lokal: pratinjau, detail audit, Full access, pembuatan dan jawaban kartu, serta kartu akses di luar folder.

Dipecah dari ``tools_local`` (31e.13), yang tetap menjadi pintu lama. Modul ini tidak mengimpor apa pun dari lingkaran impor: ``tools_local`` mengisi
``core`` dengan dirinya, dan setiap nama bersama dibaca sebagai ``core.X`` saat dipanggil, sehingga ``mock.patch("tools_local.X")`` tetap berpengaruh.
"""

from __future__ import annotations

import contextlib
import contextvars
import hashlib
import json
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Callable, Iterator, Optional
from types import ModuleType

import tool_registry

core: ModuleType  # diisi tools_local


def _paths_of(name: str, args: dict[str, Any]) -> list[str]:
    if name == "apply_patch":
        changes = args.get("changes")
        return [str(item.get("path") or "") for item in changes if isinstance(item, dict)] if isinstance(changes, list) else []
    return [str(args.get("path") or "")]


def _outside_card(name: str, args: dict[str, Any], exc: OutsideFolder) -> dict:
    """Kartu persetujuan untuk akses di luar folder izin. Jalur terlarang tidak sampai sini (``resolve_path`` menolaknya lebih dulu)."""
    if name not in core.OUTSIDE_TOOLS:
        core.audit_event(name, "blocked", str(exc), {"path": exc.path[:200]})
        return core._error("permission_denied", str(exc))
    paths = [item for item in core._paths_of(name, args) if item]
    outside = []
    for item in paths:
        try:
            core.resolve_path(item, "readwrite" if name in core.OUTSIDE_WRITE_TOOLS else "read")
        except core.OutsideFolder as inner:
            outside.append(inner.path)
        except core.PermissionDenied as inner:  # salah satu jalur terlarang: seluruh panggilan ditolak
            core.audit_event(name, "blocked", str(inner), {"path": item[:200]})
            return core._error("permission_denied", str(inner))
    from store import audit

    action = core.OUTSIDE_ACTIONS[name]
    shown = outside or [exc.path]
    summary = f"{action} outside your allowed folders: {shown[0]}" + (f" (+{len(shown) - 1} more)" if len(shown) > 1 else "")
    if any(audit.is_network(item) for item in shown):
        summary += " (on another computer on the network)"
    preview = "These paths are not in an allowed folder:\n" + "\n".join(shown) + f"\n\nTool: {name}\n{core._preview(str(args))}"
    grant_dir = shown[0] if name in core.tool_registry.marked("envelope_folder") else str(Path(shown[0]).parent)
    access = "readwrite" if name in core.OUTSIDE_WRITE_TOOLS else "read"
    card = {"tool": name, "args": args, "paths": shown, "grant_dir": grant_dir, "access": access}
    return core._too_many_outside("outside_access", card) or core.request_approval("outside_access", card, summary, preview)


def _run_outside(args: dict[str, Any]) -> dict[str, Any]:
    """Jalankan tool yang sudah disetujui lewat kartu akses luar folder. Jalur terlarang tetap ditolak ``resolve_path``; tidak ada kartu bersarang."""
    name, inner = args.get("tool"), args.get("args")
    if name not in core.OUTSIDE_TOOLS or not isinstance(inner, dict):
        return core._error("invalid_approval", "The approval is not valid.")
    with core.permissions_module.grant_once(core._paths_of(name, inner)):
        if name in core.OUTSIDE_WRITE_TOOLS:
            return core._execute_approved(name, inner)
        response, _ = core.dispatch_local_tool_call(name, inner)
    return response


def _preview(text: str) -> str:
    return text[:core.PREVIEW_CHARS] + ("…" if len(text) > core.PREVIEW_CHARS else "")


_AUDIT_HIDDEN_ARGS = frozenset({"content", "old_text", "new_text", "changes", "task"})  # isi berkas tidak masuk audit


def _audit_args(args: dict) -> dict:
    if "tool" in args and set(args) == {"tool", "args"}:  # kartu umum hook (15.5-h): hanya nama tool, argumen bisa memuat isi/rahasia
        return {"tool": str(args.get("tool"))[:64]}
    detail = {key: value for key, value in args.items() if key not in core._AUDIT_HIDDEN_ARGS}
    if isinstance(args.get("task"), str):  # prompt agent coding: hanya hash yang dicatat (isinya bisa panjang dan sensitif)
        import hashlib

        detail["prompt_hash"] = hashlib.sha256(args["task"].encode("utf-8", errors="replace")).hexdigest()
    changes = args.get("changes")
    if isinstance(changes, list):
        detail["files"] = sorted({str(change.get("path"))[:200] for change in changes if isinstance(change, dict)})
    return detail


def _card_only(channel: str, tool: str) -> bool:
    """WhatsApp (21.8, 21.9-1): tool tingkat exec hanya jalan lewat kartu per aksi; aturan izinkan, izin sesi, dan persetujuan pintar tidak berlaku."""
    return channel == "whatsapp" and core.TIERS.get(tool) == core.TIER_EXEC


# Keputusan 2 (ADR 31d): giliran yang sudah membaca isi luar tidak boleh menjalankan perintah atau mengirim data keluar tanpa kartu.
# ``browser_manage`` ikut: ``allow_site`` dan ``set_mode`` melonggarkan batas browser secara permanen.
_TAINT_BLOCKED_TOOLS = frozenset(tool_registry.marked("taint"))
# Keputusan pemilik: aksi ``browser_manage`` yang menambah kemampuan menetap (situs, profil, menyalakan) selalu berkartu, sama seperti menghubungkan server MCP baru.
_LASTING_BROWSER_ACTIONS = frozenset({"allow_site", "enable", "set_mode"})


def _full_access_refusal(tool: str, args: dict, taint: Optional[str]) -> Optional[str]:
    """Alasan aksi ini ditolak di Full access, atau None bila boleh jalan. ``taint``: isi luar menurut pemanggil (dipakai juga mesin CLI)."""
    if tool == "outside_access" or (tool == "move_files" and core.approval_policy.touches_outside(args)):
        return "It touches a path outside your allowed folders. Full access never goes outside them."
    if tool == "tool_gate" or core.tool_hooks.forced():
        return "A hook asks for confirmation, and Full access has no approval cards."
    if taint and (
        tool in core._TAINT_BLOCKED_TOOLS
        or (tool == "mcp_call" and not core.approval_policy.is_browser_call(tool, args))
        or (tool == "schedule_manage" and args.get("action") != "pause")  # run_now menjalankan job dengan giliran bersih; resume dan delete sama permanennya
    ):
        return (
            f"This turn has read untrusted outside content ({taint}), so commands, sending data out, and browser permission or schedule changes are refused until the turn ends. "
            "Other work can continue. The owner can send a new message to do this step."
        )
    return None


def _run_full_access(tool: str, args: dict, summary: str) -> dict:
    context = core.run_context.current()
    tainted = core.run_context.turn_taint()
    refusal = core._full_access_refusal(tool, args, tainted)
    detail = {"source": "full_access", "mode": "full_access", "tainted_by": tainted, **core._audit_args(args)}
    if refusal:
        core.audit_event(tool, "blocked", refusal, {**detail, "channel": context.channel})
        return core._error("denied_in_full_access", f"Refused: {refusal} Tell the owner why this step did not run.")
    if not core.audit_event(tool, "approved", summary, detail, actor="system"):  # tanpa kartu, audit satu-satunya jejak
        return core._error("audit_unavailable", "Refused: the audit log could not be written, so nothing was run.")
    return core._mark_auto(core._execute_approved(tool, args), "full_access")


def _args_sha(tool: Any, args: Any) -> str:
    """Sidik tool + argumen pada saat kartu dibuat (26.1). Dinormalkan lewat JSON karena state jeda disimpan sebagai JSON."""
    # shortcut: sidik tanpa kunci; tidak menahan penulis works.db yang menghitung ulang. Pakai HMAC bila ada kunci di luar DB.
    plain = json.loads(json.dumps([tool, args], default=str))
    return hashlib.sha256(json.dumps(plain, sort_keys=True).encode("ascii")).hexdigest()


@dataclass(frozen=True)
class Gate:
    """Keputusan ``gate_request``. ``action``: ``run`` / ``deny`` / ``ask`` / ``full_access``; pemanggil menulis ``audit`` lalu bertindak."""

    action: str
    source: str = ""  # bot_policy / policy / blocklist / rule / session / smart / mode_auto / envelope / card / full_access
    reason: str = ""
    audit: Optional[tuple] = None  # (decision, summary, detail, actor) untuk ``audit_event``
    error: Optional[dict] = None  # hasil tool bila ``deny``


# Fase 37.4 (pilihan A): (pembaca isi luar milik pemanggil,) selama tool berefek dipanggil mesin CLI lewat MCP; None = perilaku chat biasa.
_card_required: contextvars.ContextVar[Optional[tuple]] = contextvars.ContextVar("works_card_required", default=None)


@contextlib.contextmanager
def requiring_card(taint: Optional[Callable[[], Optional[str]]] = None) -> Iterator[None]:
    """Di dalam blok ini gerbang tidak pernah menjawab ``run`` atau ``full_access``: hanya kartu atau tolak."""
    token = core._card_required.set((taint,))
    try:
        yield
    finally:
        core._card_required.reset(token)


def card_required() -> bool:
    return core._card_required.get() is not None


def _judged(tool: str, args: dict) -> tuple[str, dict]:
    """Tool yang sebenarnya dijalankan: ``tool_gate`` hanya pembungkus kartu."""
    if tool == "tool_gate" and isinstance(args.get("tool"), str) and isinstance(args.get("args"), dict):
        return args["tool"], args["args"]
    return tool, args


def build_approval(tool: str, args: dict, summary: str, preview: str, diff: Optional[str] = None) -> dict:
    approval = {"tool": tool, "args": args, "tier": core.TIERS[tool], "summary": summary, "preview": preview, "asked_at": time.time(), "args_sha": core._args_sha(tool, args)}
    approval["question"] = core.approval_question({**approval, "diff": diff} if diff else approval)
    return approval


def request_approval(tool: str, args: dict, summary: str, preview: str, diff: Optional[str] = None) -> dict:
    """Putuskan menurut kebijakan: ditolak langsung, atau minta persetujuan (belum eksekusi)."""
    gate = core.gate_request(tool, args, summary)
    if gate.action == "full_access":
        return core._run_full_access(tool, args, summary)
    if gate.audit:
        core.audit_event(tool, *gate.audit)
    if gate.action == "deny":
        return gate.error
    if gate.action == "run":
        result = core._execute_approved(tool, args)
        return core._mark_auto(result, gate.source) if gate.source in ("mode_auto", "envelope") else result
    return {"__approval__": core.build_approval(tool, args, summary, preview, diff)}


# --- kartu persetujuan dan eksekusi setelah disetujui --------------------------------------------------------------


def approval_question(approval: dict[str, Any]) -> dict[str, Any]:
    """Argumen ``ask_user_question`` untuk kartu persetujuan (header maks 12 karakter, tiga opsi).

    14b.B2a: selain ``header``/``question`` lama, kartu membawa ``kind: approval``, ``id`` dan ``tone`` per opsi, ``tool``, ``target``,
    ``reason``, ``expires_at``, ``summary`` (judul satu baris), dan ``detail`` (kode/perintah/diff terstruktur)."""
    preview = approval.get("preview") or ""
    args = approval.get("args") if isinstance(approval.get("args"), dict) else {}
    tool = str(approval.get("tool"))
    text = f"Allow Works to do this?\n{approval['summary']}" + (f"\n\n{preview}" if preview else "")
    dangerous = tool == "run_shell" and core.approval_card.is_destructive_command(str(args.get("command") or ""))
    options = [
        {"id": core.approval_card.APPROVE_ID, "label": core.APPROVE_LABEL, "description": "Run it this once.", "tone": "danger" if dangerous else "primary"},
        {"id": core.approval_card.SESSION_ID, "label": core.SESSION_LABEL, "description": "Allow similar actions in this conversation until the app closes.", "tone": "neutral"},
        {"id": core.approval_card.DENY_ID, "label": core.DENY_LABEL, "description": "Do not do it.", "tone": "neutral"},
    ]
    if tool == "outside_access":
        options[1]["description"] = "Allow this folder for this conversation until the app closes."
    desktop_only = tool == "outside_access" or (tool == "move_files" and core.approval_policy.touches_outside(args))
    if core.approval_policy.is_browser_call(tool, args):  # browser (19.10a): izin sesi hanya per situs dan hanya di kartu yang memang boleh
        site = core.browser_control.grant_host_for(str(args.get("tool") or ""), args.get("arguments") or {})
        hide_session = not site
        if site:
            options[1]["description"] = f"Allow {site} for this conversation only (until the app closes); other sites still ask."
    else:
        # Tanpa "izinkan sesi ini": agent coding (selalu ditanyakan) dan Google tulis (19.7).
        hide_session = tool in core.approval_policy.HIDE_SESSION_OPTION or core.approval_policy.is_google_write(tool, args)
    if hide_session:
        options = [option for option in options if option["id"] != core.approval_card.SESSION_ID]
    item: dict[str, Any] = {
        "question": text,
        "header": "Approval",
        "multiSelect": False,
        "options": options,
        "kind": core.approval_card.KIND_APPROVAL,
        "summary": str(approval["summary"])[:400],
        "tool": tool,
        "reason": core.approval_card.reason_for(approval.get("tier")),
        "expires_at": core.approval_card.expires_at(approval.get("asked_at"), core.approval_policy.timeout_seconds()),
    }
    if desktop_only:
        item["desktop_only"] = True  # paket B: disetujui hanya lewat dialog di komputer; kanal lain hanya bisa menolak
    tainted = core.run_context.tainted_by()
    if tainted:
        item["tainted_by"] = tainted  # UI menandai kartu dari giliran tercemar konten web (34.15)
    target = core.approval_card.target_for(tool, args)
    if target:
        item["target"] = target
    detail = core.approval_card.detail_for(tool, args, preview, approval.get("diff"))
    if detail:
        if tool == core.SECRET_CARD:  # kartu desktop hanya menampilkan detail: tanpa ini Read dan Overwrite tampak sama
            detail = {**detail, "text": f"{approval['summary']}\n\n{detail['text']}"}
        item["detail"] = detail
    if approval.get("diff"):
        item["diff"] = approval["diff"]  # tampilan lama (kartu diff di UI); eksekusi menghitung ulang dari argumen
    return {"questions": [item]}


def approval_choice(answers: Any) -> str:
    """``approve`` / ``session`` / ``deny``. Jawaban = TEPAT satu ``id`` (``approve``/``approve_session``) atau label ("Allow once" / "Allow for this chat");
    teks bebas, kosong, atau jawaban lain = tolak."""
    if not isinstance(answers, list) or len(answers) != 1:
        return "deny"
    selected = answers[0].get("selected") if isinstance(answers[0], dict) else None
    if not isinstance(selected, list) or len(selected) != 1 or not isinstance(selected[0], str):
        return "deny"
    value = selected[0]
    if value in (core.approval_card.APPROVE_ID, core.APPROVE_LABEL):
        return "approve"
    if value in (core.approval_card.SESSION_ID, core.SESSION_LABEL):
        return "session"
    return "deny"


def is_approved(answers: Any) -> bool:
    """Persetujuan hanya bila TEPAT opsi "Allow once" yang dipilih (teks bebas atau jawaban lain = tolak)."""
    return core.approval_choice(answers) == "approve"


def _approval_expired(approval: dict[str, Any]) -> bool:
    asked_at = approval.get("asked_at")
    return isinstance(asked_at, (int, float)) and not isinstance(asked_at, bool) and time.time() - asked_at > core.approval_policy.timeout_seconds()


def _mark_auto(result: dict[str, Any], source: str) -> dict[str, Any]:
    """Tandai hasil aksi yang jalan tanpa kartu karena mode Auto atau amplop izin, supaya chat bisa menampilkan baris ringkas (18.8)."""
    if isinstance(result, dict) and "error" not in result:
        return {**result, "auto_source": source}
    return result


def request_gate(tool: str, args: dict, reason: str, *, summary: str = "") -> dict:
    """Kartu persetujuan umum yang diminta hook (15.5-h) untuk tool yang tidak punya kartu sendiri; tool baru jalan setelah disetujui."""
    preview = f"{reason}\n\nTool: {tool}\nArguments: {core._preview(str(args))}"
    return core.request_approval("tool_gate", {"tool": tool, "args": args}, summary or f"Run tool {tool} (requested by your hook)", preview)
