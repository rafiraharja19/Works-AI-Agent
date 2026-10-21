"""Tool agent untuk mengajukan TOOL baru (Fase 9.6a): ``create_tool``, ``update_tool``, ``delete_tool``.

Seperti skill (9.5), agent hanya menulis PERMINTAAN di ``skill_requests`` (``item_kind='tool'``) dengan calon folder berisi ``manifest.json``,
``server.py`` (entry), dan ``tests/test_tool.py``. Supervisor yang memeriksa (gerbang, uji fungsi di kontainer tanpa jaringan, penilai Claude,
kasus uji independen) lalu mengajukan ke pengguna beserta izin manifest. Tidak ada tool yang aktif atau berjalan sebelum pengguna menyetujui;
9.6a belum menjalankan tool (runtime ada di 9.6b). Modul ini tidak mengimpor ``supervisor``.
"""

from __future__ import annotations

import json
import re
import tempfile
from pathlib import Path
from typing import Any

import run_context
from providers.tools import FunctionDeclaration
from store import audit, db
from store import skill_requests

MAX_CODE_CHARS = 60_000
MAX_TESTS_CHARS = 40_000
MAX_PER_TASK = 2
NAME_RE = re.compile(r"^[a-z0-9][a-z0-9-]{0,63}$")
FUNCTION_RE = re.compile(r"^[a-z][a-z0-9_]{0,63}$")
SIMILARITY_THRESHOLD = 0.5
REQUIREMENT_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]*==[A-Za-z0-9._+!]+$")
_WORD = re.compile(r"[^\W_]{3,}", re.UNICODE)

TOOL_SHAPE = {
    "type": "OBJECT",
    "properties": {
        "name": {"type": "STRING", "description": "Nama tool: huruf kecil/angka/tanda hubung, maks 64 karakter."},
        "description": {"type": "STRING", "description": "Apa yang dilakukan tool (1-500 karakter). Ini spesifikasi yang dinilai."},
        "code": {"type": "STRING", "description": "Isi server.py: modul Python berisi fungsi tingkat-modul. Hanya pustaka standar; tanpa subprocess/eval/exec/jaringan di luar manifest."},
        "tests": {"type": "STRING", "description": "Isi tests/test_tool.py (unittest) yang menguji fungsi di server.py; wajib."},
        "functions": {"type": "ARRAY", "items": {"type": "STRING"}, "description": "Nama fungsi di server.py yang diekspos sebagai tool (1-10). Argumen dan hasil harus berupa JSON."},
        "requirements": {"type": "ARRAY", "items": {"type": "STRING"}, "description": "Opsional: pustaka pihak ketiga persis 'paket==versi' (maks 5; wheel dari PyPI; lisensi MIT/BSD/Apache dll). Supervisor yang mengunci hash dan memeriksa lisensi."},
        "network": {"type": "ARRAY", "items": {"type": "STRING"}, "description": "Domain yang boleh dihubungi (kosong = tanpa jaringan)."},
        "mounts": {"type": "ARRAY", "items": {"type": "OBJECT"}, "description": "Opsional: [{path: relatif, access: ro|rw}] di workspace tool."},
        "env": {"type": "ARRAY", "items": {"type": "STRING"}, "description": "Opsional: nama variabel lingkungan yang dibutuhkan (rahasia host tidak diizinkan)."},
        "memory_mb": {"type": "NUMBER", "description": "Opsional: 32-1024 (bawaan 128)."},
        "timeout_seconds": {"type": "NUMBER", "description": "Opsional: 1-300 (bawaan 30)."},
    },
    "required": ["name", "description", "code", "tests", "functions"],
}
CREATE_TOOL = FunctionDeclaration(
    name="create_tool",
    description=(
        "Ajukan tool Python baru bila kemampuan yang dibutuhkan belum ada (cek dulu skill dan tool yang ada). Tool diperiksa supervisor (gerbang, tes di "
        "kontainer, penilai) lalu menunggu persetujuan pengguna beserta izin yang diminta; tidak ada yang aktif sebelum disetujui. Lihat hasil lewat skill_requests."
    ),
    parameters=TOOL_SHAPE,
)
UPDATE_TOOL = FunctionDeclaration(
    name="update_tool",
    description="Ajukan versi baru tool buatan agent yang sudah aktif (isi lengkap yang baru). Versi aktif tidak berubah sampai pengguna menyetujui; perluasan izin selalu ditinjau.",
    parameters=TOOL_SHAPE,
)
DELETE_TOOL = FunctionDeclaration(
    name="delete_tool",
    description="Minta penarikan tool buatan agent yang tidak berguna lagi (versi sebelumnya, bila ada, aktif kembali).",
    parameters={"type": "OBJECT", "properties": {"name": {"type": "STRING"}, "reason": {"type": "STRING"}}, "required": ["name"]},
)
DECLARATIONS = [CREATE_TOOL, UPDATE_TOOL, DELETE_TOOL]
NAMES = {declaration.name for declaration in DECLARATIONS}


def _error(code: str, message: str) -> dict[str, Any]:
    return {"error": code, "message": message}


def _audit(tool: str, decision: str, summary: str, detail: dict | None = None) -> None:
    context = run_context.current()
    try:
        audit.record(tool, "write", decision, summary=summary, detail=detail, channel=context.channel, task_id=context.task_id, conversation_id=context.conversation_id)
    except Exception:  # noqa: BLE001
        pass


def _words(text: str) -> set[str]:
    return {w.lower() for w in _WORD.findall(text or "")}


def _registry_item(name: str) -> dict[str, Any] | None:
    return db.row("SELECT kind FROM registry_items WHERE name = ?", (name,))


def _active_tool_descriptions() -> list[tuple[str, str]]:
    rows = db.rows(
        "SELECT i.name AS name, json_extract(v.manifest, '$.description') AS description FROM registry_items i "
        "JOIN registry_versions v ON v.name = i.name AND v.status = 'aktif' WHERE i.kind = 'tool'"
    )
    return [(r["name"], r["description"] or "") for r in rows]


def similar_tools(name: str, description: str) -> list[str]:
    mine = _words(name.replace("-", " ") + " " + description)
    found = []
    for other, text in _active_tool_descriptions():
        if other == name:
            continue
        theirs = _words(other.replace("-", " ") + " " + text)
        if mine and theirs and len(mine & theirs) / len(mine | theirs) >= SIMILARITY_THRESHOLD:
            found.append(other)
    return found


def _manifest(args: dict[str, Any]) -> tuple[dict[str, Any] | None, str | None]:
    functions = args.get("functions")
    if not isinstance(functions, list) or not 1 <= len(functions) <= 10 or not all(isinstance(f, str) and FUNCTION_RE.match(f) for f in functions) or len(set(functions)) != len(functions):
        return None, "functions harus daftar 1-10 nama fungsi unik (huruf kecil/angka/_)."
    manifest: dict[str, Any] = {
        "name": str(args["name"]),
        "description": str(args["description"]).strip(),
        "entry": "server.py",
        "functions": [{"name": f, "callable": f"server:{f}"} for f in functions],
        "network": args.get("network") or [],
        "mounts": args.get("mounts") or [],
        "env": args.get("env") or [],
    }
    for key in ("memory_mb", "timeout_seconds", "cpu"):
        if args.get(key) is not None:
            manifest[key] = args[key]
    return manifest, None


def dispatch(name: str, args: dict[str, Any]) -> dict[str, Any]:
    if name == "delete_tool":
        return _delete(args)
    return _submit(args, "create" if name == "create_tool" else "update")


def _submit(args: dict[str, Any], kind: str) -> dict[str, Any]:
    context = run_context.current()
    tool_name = str(args.get("name") or "")
    description = str(args.get("description") or "").strip()
    code, tests = args.get("code"), args.get("tests")
    if not NAME_RE.match(tool_name):
        return _error("invalid_arguments", "name tidak valid (huruf kecil/angka/tanda hubung, maks 64).")
    if not description or len(description) > 500:
        return _error("invalid_arguments", "description wajib 1-500 karakter.")
    if not isinstance(code, str) or not code.strip() or not isinstance(tests, str) or not tests.strip():
        return _error("invalid_arguments", "code dan tests wajib diisi.")
    if len(code) > MAX_CODE_CHARS or len(tests) > MAX_TESTS_CHARS:
        return _error("too_large", "code atau tests terlalu panjang.")
    manifest, problem = _manifest(args)
    if manifest is None:
        return _error("invalid_arguments", problem or "manifest tidak valid.")
    requirements = args.get("requirements") or []
    if not isinstance(requirements, list) or len(requirements) > 5 or not all(isinstance(r, str) and REQUIREMENT_RE.match(r.strip()) for r in requirements):
        return _error("invalid_arguments", "requirements harus daftar maks 5 item 'paket==versi'.")
    if context.task_id and skill_requests.count_for_task(context.task_id, "tool") >= MAX_PER_TASK:
        _audit("create_tool", "blocked", "batas permintaan tool per tugas")
        return _error("limit_reached", f"Maksimal {MAX_PER_TASK} permintaan tool per tugas.")
    if skill_requests.count_last_day() >= skill_requests.MAX_PER_DAY:
        return _error("limit_reached", f"Batas {skill_requests.MAX_PER_DAY} permintaan per 24 jam tercapai.")
    existing = _registry_item(tool_name)
    if kind == "create" and existing is not None:
        return _error("already_exists", f"{tool_name} sudah terdaftar: pakai update_tool (atau nama lain).")
    if kind == "update" and (existing is None or existing["kind"] != "tool"):
        return _error("not_found", f"Tool {tool_name} belum ada: pakai create_tool.")
    if kind == "create":
        similar = similar_tools(tool_name, description)
        if similar:
            _audit("create_tool", "blocked", f"mirip tool yang ada: {tool_name}", {"similar": similar[:5]})
            return _error("similar_exists", "Sudah ada tool yang mirip: " + ", ".join(similar[:5]) + ". Pakai/perbarui itu daripada membuat baru.")
    if skill_requests.open_for(tool_name) is not None:
        return _error("request_open", f"Sudah ada permintaan terbuka untuk {tool_name}; tunggu hasilnya (skill_requests).")
    with tempfile.TemporaryDirectory(prefix="works-tool-") as scratch:
        folder = Path(scratch) / tool_name
        (folder / "tests").mkdir(parents=True)
        (folder / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
        (folder / "server.py").write_text(code, encoding="utf-8")
        (folder / "tests" / "test_tool.py").write_text(tests, encoding="utf-8")
        if requirements:
            (folder / "requirements.txt").write_text(chr(10).join(r.strip() for r in requirements) + chr(10), encoding="utf-8")
        row = skill_requests.create(tool_name, kind, task_id=context.task_id, source_folder=folder, item_kind="tool")
    _audit(f"{kind}_tool", "asked", f"permintaan {kind} tool {tool_name}", {"request": row["id"]})
    return {"ok": True, "status": "diterima_supervisor", "request_id": row["id"], "kind": kind, "next": "Supervisor memeriksa dan menjalankan tes di kontainer; lihat skill_requests."}


def _delete(args: dict[str, Any]) -> dict[str, Any]:
    tool_name = str(args.get("name") or "")
    existing = _registry_item(tool_name)
    if existing is None or existing["kind"] != "tool":
        return _error("not_found", "Tool tidak ditemukan.")
    if skill_requests.open_for(tool_name) is not None:
        return _error("request_open", f"Sudah ada permintaan terbuka untuk {tool_name}.")
    created = skill_requests.create(tool_name, "delete", task_id=run_context.current().task_id, reason=str(args.get("reason") or ""), item_kind="tool")
    _audit("delete_tool", "asked", f"permintaan tarik tool {tool_name}", {"request": created["id"]})
    return {"ok": True, "status": "diterima_supervisor", "request_id": created["id"], "kind": "delete"}
