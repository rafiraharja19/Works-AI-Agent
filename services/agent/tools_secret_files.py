"""Rahasia pada tool lokal: kartu berkas rahasia sekali jalan dan referensi rahasia vault untuk ``run_shell``.

``secret_targets`` dan ``_secret_refusal`` tetap di ``tools_local`` (pengecualian aturan 7 dan impor malas ke dalam lingkaran impor).

Dipecah dari ``tools_local`` (31e.13), yang tetap menjadi pintu lama. Modul ini tidak mengimpor apa pun dari lingkaran impor: ``tools_local`` mengisi
``core`` dengan dirinya, dan setiap nama bersama dibaca sebagai ``core.X`` saat dipanggil, sehingga ``mock.patch("tools_local.X")`` tetap berpengaruh.
"""

from __future__ import annotations

import contextvars
import os
import re
from typing import Any, Optional
from types import ModuleType

import tool_registry

core: ModuleType  # diisi tools_local


# --- berkas rahasia: kartu sekali jalan di SEMUA mode, termasuk Full access ----------------------------------------------

SECRET_CARD = "secret_file_access"
SECRET_READS = frozenset(tool_registry.marked("secret_read"))
SECRET_ACTIONS = {name: row.secret for name, row in tool_registry.TOOLS.items() if row.secret}
SECRET_ELSEWHERE = frozenset(tool_registry.marked("secret_elsewhere"))  # diperiksa di _prepare_shell/_prepare_write; mcp_call di kartu MCP
_secret_once: contextvars.ContextVar[frozenset] = contextvars.ContextVar("works_secret_once", default=frozenset())


def secret_approved(path: str) -> bool:
    """Apakah kartu yang sedang dijalankan mengizinkan jalur ini."""
    return core.audit.normalize(path) in core._secret_once.get()


def _moves(args: dict[str, Any]) -> list[dict]:
    moves = args.get("moves")
    return [item for item in moves if isinstance(item, dict)] if isinstance(moves, list) else []


def _secret_card(tool: str, args: dict[str, Any], paths: list[str], detail: Optional[str] = None) -> dict:
    """Satu kartu untuk satu tindakan: menyebut nama berkas, tidak pernah isinya."""
    refused = core._secret_refusal(tool, args)
    if refused is not None:
        return refused
    names = ", ".join(dict.fromkeys(os.path.basename(path) for path in paths))
    summary = f"{core.SECRET_ACTIONS[tool]} a file that may hold secrets: {names}"
    lines = [f"{item.get('from')} -> {item.get('to')}" for item in core._moves(args)] if tool == "move_files" else paths
    preview = "It may hold passwords, API keys or private keys.\nAllow only if you want Works to do this once.\n\n" + (detail or "\n".join(lines))
    core.audit_event(core.SECRET_CARD, "asked", summary, {"tool": tool})
    return {"__approval__": core.build_approval(core.SECRET_CARD, {"tool": tool, "args": args, "paths": paths}, summary, preview)}


def _run_secret(args: dict[str, Any]) -> dict[str, Any]:
    """Jalankan tindakan yang baru disetujui lewat kartu rahasia; izinnya hanya untuk jalur itu dan panggilan itu."""
    name, inner = args.get("tool"), args.get("args")
    if name not in core.SECRET_ACTIONS or not isinstance(inner, dict):
        return core._error("invalid_approval", "The approval is not valid.")
    refused = core._secret_refusal(name, inner)
    if refused is not None:
        return refused
    if name not in core.SECRET_READS and name != "mcp_call":
        return core._execute_approved(name, inner)
    token = core._secret_once.set(core._secret_once.get() | {core.audit.normalize(str(path)) for path in args.get("paths") or []})
    try:
        return core._execute_approved(name, inner) if name == "mcp_call" else core.dispatch_local_tool_call(name, inner)[0]
    finally:
        core._secret_once.reset(token)


MAX_SECRET_REFS = 8
MIN_SECRET_CHARS = 4
_SECRET_REF = re.compile(r"^secret:([a-z][a-z0-9_]{0,63})$")


def _secret_env_name(ref: str) -> str:
    return ref.split(":", 1)[1].upper()


def _reserved_env_name(name: str) -> bool:
    return name in {item.upper() for item in core.executor_module.SAFE_ENV_NAMES} or name.startswith(("LD_", "DYLD_", "PYTHON", "NODE_", "COMSPEC", "SYSTEM"))


def _check_secret_refs(refs: Any) -> Any:
    """Validasi bentuk dan keberadaan referensi; mengembalikan list ref yang sah atau dict galat. Nilai tidak disimpan di sini."""
    if not isinstance(refs, list) or len(refs) > core.MAX_SECRET_REFS or not all(isinstance(ref, str) and core._SECRET_REF.match(ref) for ref in refs):
        return core._error("invalid_arguments", f'secrets must be a list of at most {core.MAX_SECRET_REFS} references like "secret:name".')
    for ref in refs:
        if core._reserved_env_name(core._secret_env_name(ref)):
            return core._error("secret_name_reserved", f"{ref} would replace a system environment variable. Use another name.")
    values = core._secret_values(refs)
    if "error" in values:
        return values
    return list(dict.fromkeys(refs))


def _secret_values(refs: list) -> dict:
    """{ENV_NAME: nilai} atau dict galat. Dipanggil saat eksekusi supaya nilai tidak pernah masuk kartu atau audit."""
    if not isinstance(refs, list) or len(refs) > core.MAX_SECRET_REFS or not all(isinstance(ref, str) and core._SECRET_REF.match(ref) for ref in refs):
        return core._error("invalid_arguments", "secrets is not valid.")
    resolved: dict[str, str] = {}
    for ref in refs:
        if core._reserved_env_name(core._secret_env_name(ref)):
            return core._error("secret_name_reserved", f"{ref} would replace a system environment variable.")
        name = ref.split(":", 1)[1]
        try:
            value = core.secret_store.get(name)
        except Exception:  # noqa: BLE001
            value = None
        if not value:
            return core._error("secret_not_found", f"No saved secret named {name}. Ask the user to add it in Settings.")
        if len(value) < core.MIN_SECRET_CHARS:
            return core._error("secret_too_short", f"The secret {name} is too short to be injected safely.")
        resolved[core._secret_env_name(ref)] = value
    return resolved
