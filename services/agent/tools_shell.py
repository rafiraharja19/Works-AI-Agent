"""Jalankan shell untuk tool lokal: proses, keluaran, berkas baru, dan proses latar.

Dipecah dari ``tools_local`` (31e.13), yang tetap menjadi pintu lama. Modul ini tidak mengimpor apa pun dari lingkaran impor: ``tools_local`` mengisi
``core`` dengan dirinya, dan setiap nama bersama dibaca sebagai ``core.X`` saat dipanggil, sehingga ``mock.patch("tools_local.X")`` tetap berpengaruh.
"""

from __future__ import annotations

import os
from pathlib import Path
from typing import Any, Callable, Optional
from types import ModuleType

core: ModuleType  # diisi tools_local


SCAN_MAX_DEPTH = 2
SCAN_MAX_ENTRIES = 500
SCAN_MAX_NEW = 50
SCAN_SKIP_DIRS = frozenset({"node_modules", ".git", ".venv", "__pycache__"})


def snapshot_dir(cwd: Path, *, allow_truncated: bool = False) -> Optional[dict[str, int]]:
    """Nama berkas -> mtime di ``cwd`` (kedalaman <= 2, <= 500 entri, tanpa folder dependensi/cache dan tautan).

    ``None`` bila pindai gagal, atau terpotong batas entri kecuali ``allow_truncated``: snapshot SEBELUM yang tidak lengkap membuat berkas lama
    tampak baru di snapshot SESUDAH, dan Roll back akan menghapusnya."""
    seen: dict[str, int] = {}
    count = 0
    truncated = False
    try:
        stack = [(Path(cwd), 0)]
        while stack:
            if count >= core.SCAN_MAX_ENTRIES:
                truncated = True
                break
            folder, depth = stack.pop()
            with os.scandir(folder) as entries:
                for entry in entries:
                    count += 1
                    if count > core.SCAN_MAX_ENTRIES:
                        truncated = True
                        break
                    if core.permissions_module.is_link_like(entry.path):
                        continue
                    if entry.is_dir(follow_symlinks=False):
                        if depth < core.SCAN_MAX_DEPTH and entry.name not in core.SCAN_SKIP_DIRS:
                            stack.append((Path(entry.path), depth + 1))
                    elif entry.is_file(follow_symlinks=False):
                        seen[entry.path] = entry.stat(follow_symlinks=False).st_mtime_ns
                if truncated:
                    break
    except OSError as exc:
        core.logger.warning("pindai cwd gagal: %s", type(exc).__name__)
        return None
    if truncated and not allow_truncated:
        core.logger.warning("pindai cwd terpotong batas %d entri; berkas baru tidak dicatat", core.SCAN_MAX_ENTRIES)
        return None
    return seen


def record_new_files(tool: str, cwd: Path, before: Optional[dict[str, int]], created: Optional[list[Path]] = None) -> int:
    """Catat berkas yang muncul di ``cwd`` sejak ``before`` (maks 50) sebagai ``existed`` = 0. Tidak mencatat apa pun bila ``before`` tidak lengkap. Tidak pernah melempar.

    ``created`` (opsional) diisi jalur berkas baru yang sama, untuk kartu berkas (25c.7); terisi juga bila pencatatan checkpoint gagal."""
    if before is None:
        return 0
    try:
        after = core.snapshot_dir(cwd, allow_truncated=True)
        if after is None:
            return 0
        new = [Path(p) for p in after if p not in before]
        new = [p for p in new if not core.permissions_module.is_protected(p) and core.permissions_module.stays_inside(p, cwd)][:core.SCAN_MAX_NEW]
        if not new:
            return 0
        if created is not None:
            created.extend(new)
        context = core.run_context.current()
        label = "side chat" if (context.is_side_chat or context.side_chat_id) else None
        return core.checkpoints.record_created(
            new, tool=tool, conversation_id=context.conversation_id, task_id=context.task_id,
            channel=context.channel, side_chat_id=context.side_chat_id, label=label,
        )
    except Exception as exc:  # noqa: BLE001 - mencatat tidak boleh menggagalkan alat
        core.logger.warning("catat berkas baru gagal: %s", type(exc).__name__)
        return 0


def _shell_artifacts(created: list[Path], cwd: Path) -> list[dict]:
    """Kartu berkas untuk berkas baru buatan run_shell (maks ``MAX_SHELL_ARTIFACTS`` kartu dan ``MAX_SHELL_ARTIFACT_TOTAL_BYTES`` byte). Berkas yang tidak boleh dibaca (izin ``read``) dilewati, tidak pernah melempar."""
    cards: list[dict] = []
    total = 0
    for path in sorted(created):
        if len(cards) >= core.MAX_SHELL_ARTIFACTS:
            core.logger.info("kartu berkas dibatasi %d per panggilan run_shell", core.MAX_SHELL_ARTIFACTS)
            break
        try:
            core.resolve_path(str(path), "read")
        except Exception:  # noqa: BLE001 - dilarang/terlindungi/di luar folder izin: tanpa kartu, run_shell tetap sukses
            continue
        try:
            size = os.lstat(path).st_size  # cek stat sebelum membaca; berkas yang melewati batas total tidak dimuat
        except OSError:
            continue
        if total + size > core.MAX_SHELL_ARTIFACT_TOTAL_BYTES:
            core.logger.info("kartu berkas dilewati: total melebihi %d byte per panggilan run_shell", core.MAX_SHELL_ARTIFACT_TOTAL_BYTES)
            continue
        if (card := core._file_artifact(path, cwd)) is not None:
            cards.append(card)
            total += card["size"]
    return cards


def scan_new_files(tool: str, run: Callable[[], Any]) -> Any:
    """Jalankan ``run`` dan catat berkas baru di folder kerja bawaan percakapan (execute_code, run_skill_script) sebagai buatan tugas ini. Tanpa folder kerja = hanya jalan. Pemindaian tidak pernah menggagalkan ``run``."""
    try:
        cwd = core.resolve_cwd("")
        before = core.snapshot_dir(cwd)
    except Exception:  # noqa: BLE001 - tanpa folder kerja tidak ada yang dipindai
        return run()
    try:
        return run()
    finally:
        core.record_new_files(tool, cwd, before)


def _do_shell(args: dict) -> dict:
    cwd = core.resolve_cwd(str(args.get("cwd") or ""))
    command = str(args.get("command") or "")
    if (blocked := core._checkpoint("run_shell", core.shell_target_files(command, Path(cwd)))) is not None:
        return blocked
    env: dict[str, str] = {}
    if args.get("secrets"):
        env = core._secret_values(args["secrets"])
        if "error" in env:
            core.audit_event("run_shell", "failed", "secret not available")
            return env
        core.tool_output.mute()  # potongan keluaran tidak bisa disensor dengan andal bila rahasia terbelah antar frame; hasil akhir tetap disensor
    if args.get("background") is True:
        return core._start_background(command, Path(cwd), env)
    before = core.snapshot_dir(Path(cwd))
    try:
        result = core.executor_module.get_executor().run(command, Path(cwd), timeout=args.get("timeout_seconds"), env=env or None)
    except core.executor_module.ExecutorError as exc:
        core.audit_event("run_shell", "failed", "executor not available", {"reason": str(exc)[:200]})
        return core._error("executor_unavailable", f"The executor is not available: {exc}")
    created: list[Path] = []
    core.record_new_files("run_shell", Path(cwd), before, created)
    secret_list = list(env.values())
    stdout, stderr = core.redact_values(result.stdout, secret_list), core.redact_values(result.stderr, secret_list)
    condensed = core.shell_output.condense(stdout, stderr, core.run_context.current().conversation_id)  # disensor lebih dulu: salinan utuh dan ringkasan tidak memuat rahasia
    core.audit_event("run_shell", "executed" if result.ok else "failed", f"exit={result.exit_code}", {"backend": result.backend, "timed_out": result.timed_out, "summarized": condensed is not None})
    body = {"exit_code": result.exit_code, "timed_out": result.timed_out, "cancelled": result.cancelled is True, "truncated": result.truncated, "backend": result.backend}
    if condensed:
        body.update({"summarized": True, **condensed, "note": "Output was long, so this is a summary. Open the full text with read_shell_output."})
    else:
        body.update({"stdout": stdout, "stderr": stderr})
    # Kartu hanya untuk proses yang selesai bersih (berkas setengah jadi bukan hasil) dan tanpa rahasia (isi berkas bisa memuatnya dan salinannya disimpan di chat).
    if created and result.ok and not env and (cards := core._shell_artifacts(created, Path(cwd))):
        body["__artifact__"] = cards
    return core.untrusted.mark(body, f"shell:{cwd}")


def _start_background(command: str, cwd: Path, env: Optional[dict[str, str]] = None) -> dict:
    if core.executor_module.get_executor().name != "host":
        return core._error("background_unsupported", "Background processes need the host executor (WORKS_EXEC_BACKEND=host).")
    try:
        info = core.process_manager.start(command, cwd, env or None)
    except core.process_manager.TooManyProcesses as exc:
        core.audit_event("run_shell", "failed", "too many background processes")
        return core._error("too_many_processes", str(exc))
    except OSError as exc:
        core.audit_event("run_shell", "failed", "background process failed to start", {"reason": type(exc).__name__})
        return core._error("execution_failed", f"Could not start the process: {type(exc).__name__}")
    core.audit_event("run_shell", "executed", f"latar {info.id}", {"background": True, "process_id": info.id})
    return {"process_id": info.id, "status": "running", "note": "Use process_manage (status, output, wait, stop) to follow it. You are notified when it ends."}


def _shell_family_denied() -> Optional[dict]:
    """Telegram tanpa WORKS_TELEGRAM_EXEC=on tidak boleh menyentuh proses latar atau output shell (keluarga run_shell)."""
    context = core.run_context.current()
    decision = core.decide(core.TIER_EXEC, context.channel)
    if decision.action == core.ACTION_DENY:
        return core._error("denied_by_policy", decision.reason)
    return None


def _read_shell_output(args: dict) -> dict:
    if (denied := core._shell_family_denied()) is not None:
        return denied
    if not core.shell_output.valid_id(args.get("id")):
        return core._error("invalid_arguments", "id must be an output_id from run_shell.")
    try:
        offset, limit = int(args.get("offset") or 0), int(args.get("limit") or core.shell_output.READ_LIMIT)
    except (TypeError, ValueError):
        return core._error("invalid_arguments", "offset and limit must be integers.")
    context = core.run_context.current()
    found = core.shell_output.read(args["id"], offset, min(limit, core.shell_output.READ_LIMIT)) if core.shell_output.readable_by(args["id"], context.conversation_id, context.channel) else None
    if found is None:
        return core._error("output_not_found", "No stored output with that id (it may be older than 30 days).")
    core.audit_event("read_shell_output", "allowed", "buka output shell", {"id": args["id"], "offset": offset})
    return core.untrusted.mark(found, f"shell-output:{args['id']}")


def _process_manage(args: dict) -> dict:
    if (denied := core._shell_family_denied()) is not None:
        return denied
    action = args.get("action")
    if action == "list":
        return {"processes": core.process_manager.list_processes(core.run_context.current().conversation_id, scoped=True)}
    if action not in ("status", "output", "wait", "stop"):
        return core._error("invalid_arguments", "action must be list, status, output, wait, or stop.")
    info = core.process_manager.get(str(args.get("id") or ""))
    if info is None or not core.process_manager.visible_to(info, core.run_context.current().conversation_id):
        return core._error("process_not_found", "No background process with that id.")
    if action == "stop":
        core.process_manager.stop(info)
        core.audit_event("process_manage", "executed", f"stop {info.id}", {"process_id": info.id})
    elif action == "wait":
        core.process_manager.wait(info, args.get("timeout_seconds"))
    result = {**info.view()}
    if action in ("output", "wait", "stop"):
        result.update(core.process_manager.output(info))
    core.process_manager.forget_finished()
    return core.untrusted.mark(result, f"process:{info.id}")
