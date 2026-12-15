"""Tool ``propose_plan`` dan kartu Rencana (Fase 18.3, docs/design/mode-pengerjaan.md bagian 3.2).

Hanya ditawarkan di mode Plan, hanya untuk agent utama. Agent meneliti (tool baca), lalu memanggil ``propose_plan`` SATU KALI dengan rencana
terstruktur. Pengguna melihat kartu berisi tujuan, langkah bernomor, jalur dan perintah yang akan disentuh, risiko, dan cara membatalkan, lalu memilih:

* **Run in Manual**: mode percakapan menjadi ``manual`` dan agent mengeksekusi langkah; tiap aksi berisiko tetap meminta kartu.
* **Run in Auto**: mode menjadi ``auto`` (desktop dan Telegram; web-remote ditolak).
* **Revise**: tetap di Plan; catatan pengguna (teks bebas) dikirim ke agent untuk merevisi rencana.
* **Cancel** (atau jawaban lain): tidak ada yang dijalankan; tetap di Plan.

Kartu ini tidak memberi izin apa pun: menyetujui rencana hanya mengganti mode. Aksi di luar daftar langkah tetap tunduk pada aturan mode barunya.
"""

from __future__ import annotations

import time
from typing import Any, Optional

import plan_mode
import run_context
import work_mode
from providers.tools import FunctionDeclaration, Tool
from secret_redaction import redact_secrets
from store import audit

TOOL_NAME = "propose_plan"
PLAN_TOOL_NAMES = frozenset({TOOL_NAME})
MAX_STEPS = 20
MAX_TEXT = 300
MAX_LIST = 10

MANUAL_LABEL = "Run in Manual"
AUTO_LABEL = "Run in Auto"
REVISE_LABEL = "Revise"
CANCEL_LABEL = "Cancel"
# 14b.B2a: id opsi kartu Rencana; jawaban boleh memakai id atau label.
MANUAL_ID, AUTO_ID, REVISE_ID, CANCEL_ID = "run_manual", "run_auto", "revise", "cancel"
_ID_TO_LABEL = {MANUAL_ID: MANUAL_LABEL, AUTO_ID: AUTO_LABEL, REVISE_ID: REVISE_LABEL, CANCEL_ID: CANCEL_LABEL}

PROPOSE_PLAN = FunctionDeclaration(
    name=TOOL_NAME,
    description=(
        "Hanya di mode Plan. Setelah meneliti, kirim rencana lengkap SATU KALI agar pengguna menyetujuinya: goal (tujuan), steps (langkah bernomor, tiap langkah text singkat "
        "dan opsional paths dan commands yang akan disentuh), risks (risiko), rollback (cara membatalkan). Jangan menjalankan apa pun; setelah disetujui mode berganti dan Anda "
        "mengeksekusi langkahnya. Bila pengguna memilih Revise, perbaiki rencana sesuai catatannya lalu panggil lagi."
    ),
    parameters={
        "type": "OBJECT",
        "properties": {
            "goal": {"type": "STRING", "description": "Tujuan dalam satu atau dua kalimat."},
            "steps": {
                "type": "ARRAY",
                "description": f"Langkah berurutan (1-{MAX_STEPS}).",
                "items": {
                    "type": "OBJECT",
                    "properties": {
                        "text": {"type": "STRING", "description": "Apa yang dilakukan langkah ini."},
                        "paths": {"type": "ARRAY", "items": {"type": "STRING"}, "description": "Berkas atau folder yang akan disentuh."},
                        "commands": {"type": "ARRAY", "items": {"type": "STRING"}, "description": "Perintah yang akan dijalankan."},
                    },
                    "required": ["text"],
                },
            },
            "risks": {"type": "ARRAY", "items": {"type": "STRING"}, "description": "Risiko yang perlu diketahui pengguna."},
            "rollback": {"type": "STRING", "description": "Cara membatalkan atau mengembalikan bila hasilnya tidak sesuai."},
        },
        "required": ["goal", "steps"],
    },
)
PLAN_TOOL = Tool(function_declarations=[PROPOSE_PLAN])


def _error(code: str, message: str) -> dict[str, Any]:
    return {"error": code, "message": message}


def _clean(value: Any, limit: int = MAX_TEXT) -> str:
    return redact_secrets(str(value or "").strip())[:limit]


def _clean_list(value: Any) -> list[str]:
    if not isinstance(value, list):
        return []
    return [_clean(item) for item in value[:MAX_LIST] if str(item or "").strip()]


def normalize(args: dict[str, Any]) -> tuple[Optional[dict[str, Any]], Optional[dict[str, Any]]]:
    """(rencana bersih, galat). Rahasia di dalam teks disamarkan; panjang dan jumlah dibatasi."""
    goal = _clean(args.get("goal"))
    steps_raw = args.get("steps")
    if not goal:
        return None, _error("invalid_arguments", "goal is required.")
    if not isinstance(steps_raw, list) or not steps_raw or len(steps_raw) > MAX_STEPS:
        return None, _error("invalid_arguments", f"steps must be a list of 1 to {MAX_STEPS} steps.")
    steps = []
    for item in steps_raw:
        if not isinstance(item, dict) or not str(item.get("text") or "").strip():
            return None, _error("invalid_arguments", "Each step needs a text.")
        steps.append({"text": _clean(item.get("text")), "paths": _clean_list(item.get("paths")), "commands": _clean_list(item.get("commands"))})
    return {"goal": goal, "steps": steps, "risks": _clean_list(args.get("risks")), "rollback": _clean(args.get("rollback"), 500)}, None


def render(plan: dict[str, Any]) -> str:
    """Teks kartu: tujuan, langkah bernomor dengan jalur/perintah, risiko, cara membatalkan."""
    lines = [f"Goal: {plan['goal']}", "", "Steps:"]
    for number, step in enumerate(plan["steps"], 1):
        lines.append(f"{number}. {step['text']}")
        lines += [f"   path: {path}" for path in step["paths"]]
        lines += [f"   run: {command}" for command in step["commands"]]
    if plan["risks"]:
        lines += ["", "Risks:"] + [f"- {risk}" for risk in plan["risks"]]
    if plan["rollback"]:
        lines += ["", f"Rollback: {plan['rollback']}"]
    return "\n".join(lines)


def question(plan: dict[str, Any], revision: int = 1) -> dict[str, Any]:
    return {
        "questions": [
            {
                "question": "Review this plan. Nothing has been changed yet.\n\n" + render(plan),
                "header": "Plan",
                "multiSelect": False,
                "options": [
                    {"id": MANUAL_ID, "label": MANUAL_LABEL, "description": "Switch to Manual and run the steps; every risky action still asks you.", "tone": "primary"},
                    {"id": AUTO_ID, "label": AUTO_LABEL, "description": "Switch to Auto and run the steps; actions that must ask still ask.", "tone": "neutral"},
                    {"id": REVISE_ID, "label": REVISE_LABEL, "description": "Stay in Plan. Type what to change as your answer.", "tone": "neutral"},
                    {"id": CANCEL_ID, "label": CANCEL_LABEL, "description": "Do nothing and stay in Plan.", "tone": "neutral"},
                ],
                "kind": "plan",
                "summary": f"Plan: {plan['goal'][:150]}",
                "tool": TOOL_NAME,
                "detail": {"type": "text", "text": render(plan)},
                "revision": revision,
            }
        ]
    }


# shortcut: hitungan di memori, hilang saat backend restart; naikkan ke DB bila revisi perlu bertahan.
_revisions: dict[str, int] = {}


def dispatch(name: str, args: dict[str, Any]) -> tuple[dict[str, Any], None]:
    context = run_context.current()
    if context.subagent:
        return _error("not_available", "Subagents cannot propose plans."), None
    if not plan_mode.is_active(context.conversation_id):
        return _error("not_in_plan_mode", "propose_plan only works in Plan mode."), None
    plan, error = normalize(args if isinstance(args, dict) else {})
    if error or plan is None:
        return error or _error("invalid_arguments", "Invalid plan."), None
    audit.record(TOOL_NAME, "read", "asked", summary=f"rencana {len(plan['steps'])} langkah", detail={"steps": len(plan["steps"]), "risks": len(plan["risks"])}, channel=context.channel, task_id=context.task_id, conversation_id=context.conversation_id)
    approval = {"tool": TOOL_NAME, "args": plan, "tier": "read", "summary": f"Plan: {plan['goal'][:150]}", "preview": render(plan), "asked_at": time.time(), "question": question(plan, _revisions.get(context.conversation_id or "", 0) + 1)}
    return {"__approval__": approval}, None


def resolve(approval: dict[str, Any], answers: Any) -> dict[str, Any]:
    """Hasil tool untuk model setelah pengguna menjawab kartu Rencana. Tidak pernah melempar; jawaban tak dikenal = Cancel."""
    context = run_context.current()
    selected, other = None, ""
    if isinstance(answers, list) and len(answers) == 1 and isinstance(answers[0], dict):
        chosen = answers[0].get("selected")
        if isinstance(chosen, list) and len(chosen) == 1 and isinstance(chosen[0], str):
            selected = _ID_TO_LABEL.get(chosen[0], chosen[0])
        other = _clean(answers[0].get("other_text"), 1000)
    conversation_id = context.conversation_id

    def record(decision: str, mode: Optional[str] = None) -> None:
        audit.record(TOOL_NAME, "read", "approved" if decision == "approved" else "denied", summary=f"keputusan rencana: {decision}", detail={"mode": mode}, channel=context.channel, task_id=context.task_id, conversation_id=conversation_id, actor="user")

    if selected not in (REVISE_LABEL,) and not (selected is None and other):
        _revisions.pop(conversation_id or "", None)
    if selected in (MANUAL_LABEL, AUTO_LABEL) and conversation_id:
        target = "manual" if selected == MANUAL_LABEL else "auto"
        if context.is_side_chat or context.side_chat_id:
            # D-3 + O-1 (Fase 34.1): side chat mengeksekusi rencana hanya untuk Run ini tanpa mengubah mode percakapan induk.
            record("approved", target)
            return {
                "decision": "approved",
                "mode": target,
                "side_chat_scoped": True,
                "message": f"The user approved the plan for this side chat run ({target.capitalize()} mode). Execute the steps in order without altering the parent conversation mode; risky actions still ask the user.",
            }
        try:
            work_mode.set_mode(conversation_id, target, channel=context.channel)
        except work_mode.WorkModeError as exc:
            record("denied", target)
            return {"decision": "not_applied", "mode": "plan", "message": f"{exc} The conversation stays in Plan mode."}
        record("approved", target)
        return {"decision": "approved", "mode": target, "message": f"The user approved the plan and the conversation is now in {target.capitalize()} mode. Execute the steps in order; risky actions still ask the user. Do not do anything outside the plan without asking."}
    if selected == REVISE_LABEL or (selected is None and other):
        record("revise")
        if conversation_id:
            _revisions[conversation_id] = _revisions.get(conversation_id, 0) + 1
        return {"decision": "revise", "mode": "plan", "notes": other, "message": "The user wants changes. Revise the plan according to the notes and call propose_plan again. Stay in Plan mode."}
    record("cancelled")
    return {"decision": "cancelled", "mode": "plan", "message": "The user did not approve the plan. Nothing was run. Stay in Plan mode and ask what to change."}
