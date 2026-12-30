"""Menjalankan skrip milik skill di sandbox Docker (15.9-d): tool ``run_skill_script``.

Skrip sebuah skill tidak lagi harus berjalan di host lewat ``run_shell``. Satu panggilan = satu kontainer pakai-buang (``DockerExecutor``: root read-only,
non-root, tanpa capability, batas memori/proses/waktu) dengan SALINAN folder skill yang dipasang read-only di ``/workspace``; tidak ada folder pengguna,
tidak ada kunci API, tidak ada variabel lingkungan host.

* **Citra** hanya dari ``executor.ALLOWED_IMAGES``: bawaan menurut runtime (Python/Bash: ``python:3.12-slim``, Node: ``node:22-slim``); item katalog yang
  disetujui boleh memilih salah satunya.
* **Jaringan** mati, kecuali skill punya item katalog BERSTATUS ``approved`` untuk isi yang sama persis (hash) dan item itu mendeklarasikan host API: hanya host itu yang
  terjangkau, lewat proxy allowlist (``tool_net``). Skill yang dipasang tanpa item katalog tidak pernah mendapat jaringan.
* Hanya berkas di ``scripts/`` dengan ekstensi yang dikenal (``.py``, ``.sh``/``.bash``, ``.js``/``.mjs``/``.cjs``). PowerShell dan batch tidak didukung (bukan Linux).
* Sebelum jalan, hash folder dicocokkan dengan yang disetujui (``skills_store.usable``); skill ``disable-model-invocation`` ditolak. Keluaran adalah DATA tidak
  tepercaya. Setiap panggilan masuk ``audit_log`` (nama, skrip, hasil; tanpa argumen penuh).
"""

from __future__ import annotations

import contextlib
import shlex
import shutil
import tempfile
from pathlib import Path
from typing import Any, Optional

import executor as host_executor
import permissions
import secret_redaction
import skill_secrets
import skills_store
import tool_net
import untrusted
from store import audit, catalog

RUNTIMES = {".py": ("python", ["python", "-B"]), ".sh": ("bash", ["bash"]), ".bash": ("bash", ["bash"]), ".js": ("node", ["node"]), ".mjs": ("node", ["node"]), ".cjs": ("node", ["node"])}
DEFAULT_IMAGES = {"python": "python:3.12-slim", "bash": "python:3.12-slim", "node": "node:22-slim"}
MAX_ARGS = 20
MAX_ARG_CHARS = 2000
DEFAULT_TIMEOUT_SECONDS = 60.0
MAX_TIMEOUT_SECONDS = 300.0
MAX_RESULT_CHARS = 20_000


def _error(code: str, message: str) -> dict[str, Any]:
    return {"error": code, "message": message}


def _audit(name: str, decision: str, summary: str) -> None:
    try:
        audit.record("run_skill_script", "exec", decision, summary=f"{name}: {summary}"[:300])
    except Exception:  # noqa: BLE001 - audit gagal tidak boleh menjatuhkan panggilan
        pass


def runnable_scripts(folder: Path) -> list[dict[str, str]]:
    """Skrip di ``scripts/`` yang bisa dijalankan sandbox: ``[{"path", "runtime"}]`` (tanpa tautan/junction)."""
    base = Path(folder) / "scripts"
    found = []
    if base.is_dir() and not permissions.is_link_like(base):
        for path in sorted(p for p in base.rglob("*") if p.is_file() and not permissions.is_link_like(p)):
            runtime = RUNTIMES.get(path.suffix.lower())
            if runtime:
                found.append({"path": path.relative_to(folder).as_posix(), "runtime": runtime[0]})
    return found


def _approved_item(name: str, content_hash: str) -> Optional[dict[str, Any]]:
    """Item katalog yang disetujui untuk isi PERSIS ini (hash sama); isi yang sudah berubah tidak mewarisi persetujuan."""
    item = catalog.latest("skill", name)
    if item and item["review_status"] == "approved" and item["tree_hash"] == content_hash:
        return item
    return None


def _reachable_hosts(hosts: Any) -> list[str]:
    """Host yang boleh dijangkau proxy: yang tidak valid untuk ``tool_net`` (localhost, IP, ``.local``) dibuang satu per satu, bukan menggagalkan seluruh panggilan."""
    keep = []
    for host in hosts if isinstance(hosts, list) else []:
        try:
            keep += tool_net.valid_hosts([host])
        except tool_net.ToolNetError:
            continue
    return sorted(set(keep))[:10]  # batas proxy (tool_net.valid_hosts)


def run_script(name: str, script: str, args: Optional[list[Any]] = None, *, timeout: Optional[float] = None, executor: Any = None, network_factory: Any = None) -> dict[str, Any]:
    """Jalankan satu skrip skill di sandbox. Mengembalikan dict (galat sebagai ``error``); ``SkillError`` dari ``usable`` dilempar ke pemanggil."""
    row = skills_store.usable(name)
    if row.get("disable_model_invocation"):
        _audit(name, "blocked", "disable-model-invocation")
        return _error("model_invocation_disabled", "This skill is marked disable-model-invocation, so the model cannot run its scripts.")
    arguments = [] if args is None else args
    if not isinstance(arguments, list) or len(arguments) > MAX_ARGS or not all(isinstance(a, (str, int, float)) and not isinstance(a, bool) for a in arguments):
        return _error("invalid_arguments", f"args must be a list of at most {MAX_ARGS} strings or numbers.")
    arguments = [str(a) for a in arguments]
    if any(len(a) > MAX_ARG_CHARS or "\x00" in a for a in arguments):
        return _error("invalid_arguments", f"Each argument is at most {MAX_ARG_CHARS} characters.")
    relative = str(script or "").replace("\\", "/")
    parts = relative.split("/")
    if not relative.startswith("scripts/") or ".." in parts or "" in parts or relative.startswith("/"):
        return _error("invalid_script", "script must be a relative path under scripts/.")
    runtime = RUNTIMES.get(Path(relative).suffix.lower())
    if runtime is None:
        return _error("unsupported_script", "Only .py, .sh, .bash, .js, .mjs and .cjs scripts run in the sandbox.")
    folder = (skills_store.skills_dir() / name).resolve()
    target = (folder / relative).resolve()
    if folder not in target.parents or not target.is_file() or permissions.is_link_like(folder / relative):
        return _error("script_not_found", f"{relative} is not a script of this skill.")
    item = _approved_item(name, row["content_hash"])
    image = (item or {}).get("image") or DEFAULT_IMAGES[runtime[0]]
    if image not in host_executor.ALLOWED_IMAGES:
        return _error("image_not_allowed", "The configured container image is not on the allowed list.")
    links = skills_store.find_links(folder)
    if links:  # tree_hash mengabaikan tautan, jadi tautan yang ditanam setelah persetujuan tidak terdeteksi di ``usable``; isi targetnya tidak boleh masuk sandbox
        _audit(name, "blocked", "symlink in the skill folder")
        return _error("tampered", "The skill folder contains links, so its scripts were not run.")
    hosts = _reachable_hosts((item or {}).get("api_hosts") or [])
    if hosts:  # tanpa host: sandbox tanpa jaringan dan salinan hanya-baca
        import tools_local

        refusal = tools_local.code_refusal("run_skill_script", name)
        if refusal:
            return refusal
    secret_env, withheld = skill_secrets.injectable(row)  # 19.4: hanya untuk item katalog yang disetujui dengan hash yang sama
    limit = min(max(float(timeout or DEFAULT_TIMEOUT_SECONDS), 1.0), MAX_TIMEOUT_SECONDS)
    command = shlex.join([*runtime[1], relative, *arguments])
    with tempfile.TemporaryDirectory(prefix="works-skill-") as scratch:
        copy = Path(scratch) / "skill"
        shutil.copytree(folder, copy, symlinks=True)
        try:
            with (network_factory or tool_net.ToolNetwork)(hosts) if hosts else contextlib.nullcontext() as net:
                runner = executor or host_executor.DockerExecutor(image=image, network=False, network_name=net.name if net else None, env=(net.env if net else None) or None)
                result = runner.run(command, copy, timeout=limit, writable=False, **({"env": secret_env} if secret_env else {}))
        except (host_executor.ExecutorError, tool_net.ToolNetError) as exc:
            _audit(name, "failed", f"{relative}: sandbox unavailable")
            return _error("sandbox_unavailable", f"The sandbox is not available: {exc} Install and start Docker Desktop to run skill scripts.")
    if result.timed_out:
        _audit(name, "failed", f"{relative}: timed out")
        return _error("timeout", "The script ran past its time limit.")
    _audit(name, "executed" if result.exit_code == 0 else "failed", f"{relative} exit {result.exit_code}" + (f", network {','.join(hosts)}" if hosts else "") + (f", secrets {','.join(sorted(secret_env))}" if secret_env else ""))  # hanya nama
    secret_values = list(secret_env.values())
    payload = {
        "ok": result.exit_code == 0,
        "exit_code": result.exit_code,
        "stdout": secret_redaction.redact_values(result.stdout or "", secret_values)[:MAX_RESULT_CHARS],  # samarkan dulu: potongan tidak boleh menyisakan awalan kunci
        "stderr": secret_redaction.redact_values(result.stderr or "", secret_values)[:MAX_RESULT_CHARS],  # samarkan dulu: potongan tidak boleh menyisakan awalan kunci
        "truncated": bool(result.truncated) or len(result.stdout or "") > MAX_RESULT_CHARS,
        "image": image,
        "network": hosts,
        "secrets": {"injected": sorted(secret_env), "withheld": withheld},
        "skill": name,
        "script": relative,
    }
    return untrusted.mark(payload, f"skill:{name}")
