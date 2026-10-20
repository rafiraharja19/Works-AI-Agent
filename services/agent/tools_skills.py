"""Tool skill untuk agent (Fase 7): ``use_skill`` (muat instruksi), ``propose_skill`` (usul skill baru), ``report_skill_outcome``.

* ``use_skill`` hanya memuat skill yang AKTIF dan isinya masih sama dengan yang disetujui pengguna (``skills_store.usable``). Instruksi
  skill bukan data tidak tepercaya (pengguna sudah menyetujuinya), tetapi skill tidak pernah menambah izin: ``run_shell``/``write_file`` dari
  instruksi skill tetap lewat kartu persetujuan.
* ``propose_skill`` TIDAK mengaktifkan apa pun: usulan masuk antrean dan baru aktif bila pengguna menyetujui (``/api/skills/proposals``).
  Dibatasi 3 usulan per tugas dan semuanya masuk ``audit_log``.
"""

from __future__ import annotations

import logging
import os
import re
import tempfile
from collections import OrderedDict
from pathlib import Path
from typing import Any

import yaml

import run_context
import skill_format
import skills_store
from providers.tools import FunctionDeclaration, Tool
from store import audit

logger = logging.getLogger(__name__)

MAX_PROPOSALS_PER_TASK = 3
MAX_INSTRUCTION_CHARS = 20_000
MAX_REFERENCE_FILES = 5
_proposals: "OrderedDict[str, int]" = OrderedDict()

USE_SKILL = FunctionDeclaration(
    name="use_skill",
    description=(
        "Muat instruksi sebuah skill yang sudah disetujui pengguna (lihat daftar SKILL TERSEDIA di instruksi sistem). Tanpa `file`: mengembalikan "
        "isi SKILL.md dan daftar file pendukung. Dengan `file`: isi satu file pendukung (mis. references/REFERENCE.md). Skill tidak menambah izin."
    ),
    parameters={
        "type": "OBJECT",
        "properties": {
            "name": {"type": "STRING", "description": "Nama skill."},
            "file": {"type": "STRING", "description": "Jalur relatif file pendukung (opsional)."},
        },
        "required": ["name"],
    },
)
PROPOSE_SKILL = FunctionDeclaration(
    name="propose_skill",
    description=(
        "Usulkan skill baru setelah menyelesaikan tugas multi-langkah yang kemungkinan berulang. Usulan TIDAK langsung aktif: pengguna harus "
        "menyetujuinya. Tulis prosedur yang umum (bukan data pengguna), tanpa rahasia, dengan description yang menyebut kapan skill dipakai."
    ),
    parameters={
        "type": "OBJECT",
        "properties": {
            "name": {"type": "STRING", "description": "huruf kecil/angka/tanda hubung, maks 64 karakter."},
            "description": {"type": "STRING", "description": "Apa yang dilakukan skill dan kapan dipakai (maks 1024 karakter)."},
            "instructions": {"type": "STRING", "description": "Isi SKILL.md (Markdown): langkah-langkah, contoh, kasus tepi."},
            "references": {"type": "OBJECT", "description": "Opsional: {\"nama.md\": \"isi\"} disimpan di references/ (maks 5 file)."},
        },
        "required": ["name", "description", "instructions"],
    },
)
REPORT_SKILL_OUTCOME = FunctionDeclaration(
    name="report_skill_outcome",
    description="Laporkan apakah skill yang baru dipakai berhasil membantu menyelesaikan tugas (untuk statistik sukses/gagal).",
    parameters={
        "type": "OBJECT",
        "properties": {"name": {"type": "STRING"}, "success": {"type": "BOOLEAN"}},
        "required": ["name", "success"],
    },
)

SKILL_TOOL = Tool(function_declarations=[USE_SKILL, PROPOSE_SKILL, REPORT_SKILL_OUTCOME])
SKILL_TOOL_NAMES = {"use_skill", "propose_skill", "report_skill_outcome"}


def skill_tools_enabled() -> bool:
    return (os.getenv("AGENT_SKILLS") or "on").strip().lower() not in {"off", "0", "false", "no"}


def _audit(tool: str, tier: str, decision: str, summary: str, detail: dict | None = None) -> None:
    context = run_context.current()
    try:
        audit.record(tool, tier, decision, summary=summary, detail=detail, channel=context.channel, task_id=context.task_id, conversation_id=context.conversation_id)
    except Exception:  # noqa: BLE001
        logger.warning("gagal menulis audit_log untuk %s", tool)


def _error(code: str, message: str) -> dict[str, Any]:
    return {"error": code, "message": message}


def dispatch_skill_tool_call(name: str, args: dict[str, Any]) -> tuple[dict[str, Any], None]:
    args = args if isinstance(args, dict) else {}
    try:
        if name == "use_skill":
            skill = str(args.get("name") or "")
            file = args.get("file")
            result = skills_store.load(skill, str(file) if file else None)
            _audit("use_skill", "read", "allowed", f"{skill}" + (f"/{file}" if file else ""))
            return {**result, "approved_by_user": True}, None
        if name == "report_skill_outcome":
            ok = skills_store.record_outcome(str(args.get("name") or ""), bool(args.get("success")))
            return ({"ok": True} if ok else _error("not_found", "Skill tidak ditemukan.")), None
        if name == "propose_skill":
            return _propose(args), None
    except skills_store.SkillError as exc:
        return _error("skill_unavailable", str(exc)), None
    except Exception as exc:  # noqa: BLE001
        logger.warning("tool skill gagal: %s", type(exc).__name__)
        return _error("skill_failed", "Skill tidak dapat diproses."), None
    return _error("unknown_tool", f"Tool skill tidak dikenal: {name}"), None


def _propose(args: dict[str, Any]) -> dict[str, Any]:
    context = run_context.current()
    key = context.task_id or ""
    if _proposals.get(key, 0) >= MAX_PROPOSALS_PER_TASK:
        _audit("propose_skill", "write", "blocked", "batas usulan per tugas")
        return _error("limit_reached", f"Maksimal {MAX_PROPOSALS_PER_TASK} usulan skill per tugas.")
    name = str(args.get("name") or "")
    description = str(args.get("description") or "").strip()
    instructions = str(args.get("instructions") or "")
    if not skill_format.valid_name(name):
        return _error("invalid_arguments", "name tidak valid (huruf kecil/angka/tanda hubung, tidak diawali/diakhiri/berurutan '-').")
    if not description or len(instructions.strip()) == 0:
        return _error("invalid_arguments", "description dan instructions wajib diisi.")
    if len(instructions) > MAX_INSTRUCTION_CHARS:
        return _error("too_large", f"instructions lebih dari {MAX_INSTRUCTION_CHARS} karakter.")
    references = args.get("references") or {}
    if not isinstance(references, dict) or len(references) > MAX_REFERENCE_FILES or not all(
        isinstance(k, str) and re.fullmatch(r"[\w.-]{1,60}\.md", k) and isinstance(v, str) for k, v in references.items()
    ):
        return _error("invalid_arguments", f"references harus {{nama.md: isi}} (maks {MAX_REFERENCE_FILES} file .md).")
    frontmatter = yaml.safe_dump({"name": name, "description": description, "metadata": {"proposed-by": "agent"}}, allow_unicode=True, sort_keys=False)
    with tempfile.TemporaryDirectory(prefix="works-propose-") as scratch:
        folder = Path(scratch) / name
        (folder / "references").mkdir(parents=True)
        (folder / skill_format.SKILL_FILE).write_text(f"---\n{frontmatter}---\n{instructions.strip()}\n", encoding="utf-8")
        for file_name, content in references.items():
            (folder / "references" / file_name).write_text(content, encoding="utf-8")
        if not references:
            (folder / "references").rmdir()
        result = skills_store.stage(folder, source="proposed", origin="agent", proposed_by="agent", task_id=context.task_id)
    if not result["ok"]:
        errors = result["report"].get("errors", [])
        _audit("propose_skill", "write", "blocked", "usulan tidak valid", {"errors": errors[:3]})
        return _error("invalid_skill", "; ".join(errors[:3]) or "Skill tidak valid.")
    _proposals[key] = _proposals.get(key, 0) + 1
    while len(_proposals) > 500:
        _proposals.popitem(last=False)
    if result.get("unchanged"):
        return {"ok": True, "status": "tidak_berubah"}
    _audit("propose_skill", "write", "asked", f"usulan {name}", {"kind": result["proposal"]["kind"]})
    return {"ok": True, "status": "menunggu_persetujuan_pengguna", "kind": result["proposal"]["kind"]}
