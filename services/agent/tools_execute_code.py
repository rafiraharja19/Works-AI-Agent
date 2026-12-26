"""Tool ``execute_code`` (15.8-c): Python buatan model dijalankan di kontainer Docker terisolasi dan boleh memanggil sebagian tool Works lewat RPC.

Aturan yang tidak boleh ditawar:

* Mati bawaan (``app_settings['execute_code']``); hanya ditawarkan bila menyala. Tidak di incognito dan tidak untuk subagent.
* Setiap eksekusi lewat kartu persetujuan yang menampilkan kodenya UTUH (tier exec, seperti ``run_shell``).
* Kontainer: ``DockerExecutor`` (citra ``python:3.12-slim``), ``--network none``, root read-only, tanpa capability, memori 512 MB (swap = memori), 1 CPU, batas waktu 120 dtk.
  Hanya folder sementara berisi pembungkus yang di-mount (read-only); berkas pengguna TIDAK di-mount. Satu-satunya jalan ke data pengguna adalah RPC di bawah.
* RPC lewat stdin/stdout kontainer (jaringan mati, jadi tidak ada port yang dibuka). Setiap permintaan membawa nonce acak per eksekusi. Hanya tool BACA berkas yang tersedia
  (``list_dir``, ``read_file``, ``search_files``), lewat jalur izin yang sama dengan panggilan langsung (hanya folder yang diizinkan; keluaran akhir disamarkan dari rahasia). Tool yang butuh kartu,
  jaringan, atau menulis ditolak dengan pesan "panggil langsung"; maksimal 50 panggilan RPC per eksekusi.
* Keluaran dipotong dan selalu ditandai tidak tepercaya; audit hanya mencatat nama tool RPC dan ringkasan, tidak isi kode atau hasil.
"""

from __future__ import annotations

import json
import logging
import os
import queue
import secrets
import shutil
import subprocess
import tempfile
import threading
import time
import uuid
from pathlib import Path
from typing import Any, Callable, Optional

import executor
import run_context
import tool_registry
import untrusted
from providers.tools import FunctionDeclaration, Tool
from secret_redaction import redact_secrets
from store import db

logger = logging.getLogger(__name__)

SETTING_KEY = "execute_code"
TIMEOUT_SECONDS = 120
MEMORY = "512m"
MAX_CODE_CHARS = 20000
MAX_OUTPUT_CHARS = 20000
MAX_BUFFER_CHARS = 200000  # batas memori host selama kode berjalan: baris sesudahnya dibuang (tetap dibaca agar proses tidak macet)
MAX_RPC_CALLS = 50
MAX_RPC_RESULT_CHARS = 200000
RPC_TOOLS = tool_registry.marked("code_rpc")
MARK = chr(1) + "WORKS-RPC "
IMAGE = "python:3.12-slim"

RUNNER = '''import json
import os
import sys

_MARK = chr(1) + "WORKS-RPC "
_NONCE = os.environ.get("WORKS_RPC_NONCE", "")
_out, _inp = sys.__stdout__, sys.__stdin__


class _Works:
    """works.call(name, args) memanggil tool Works yang diizinkan (hanya baca berkas) dan mengembalikan hasilnya."""

    def call(self, name, args=None):
        _out.write(_MARK + json.dumps({"nonce": _NONCE, "name": name, "args": args or {}}) + chr(10))
        _out.flush()
        line = _inp.readline()
        if not line:
            raise RuntimeError("Works closed the connection")
        reply = json.loads(line)
        if "error" in reply:
            raise RuntimeError(str(reply["error"]) + ": " + str(reply.get("message", "")))
        return reply["result"]


works = _Works()
first = json.loads(_inp.readline())
exec(compile(first["code"], "<code>", "exec"), {"works": works, "__name__": "__main__"})
'''

EXECUTE_CODE = FunctionDeclaration(
    name="execute_code",
    description=(
        "Jalankan kode Python 3.12 (hanya pustaka standar) di kontainer terisolasi: tanpa jaringan, tanpa akses ke berkas pengguna, memori 512 MB, maksimal 120 detik. "
        "Cetak hasil dengan print(); keluaran dipotong. Untuk membaca berkas pengguna pakai works.call(nama, argumen) dengan nama 'list_dir', 'read_file', atau 'search_files' "
        "(argumen sama seperti tool aslinya; hanya di folder yang diizinkan). Tool lain tidak tersedia dari kode: panggil langsung. Berguna untuk menghitung, memproses data, "
        "atau mengubah format dalam jumlah besar. SELALU butuh persetujuan pengguna yang melihat kodenya."
    ),
    parameters={
        "type": "OBJECT",
        "properties": {"code": {"type": "STRING", "description": f"Kode Python (maks {MAX_CODE_CHARS} karakter)."}},
        "required": ["code"],
    },
)
EXECUTE_CODE_TOOL = Tool(function_declarations=[EXECUTE_CODE])
EXECUTE_CODE_TOOL_NAMES = {"execute_code"}


def _error(code: str, message: str) -> dict[str, Any]:
    return {"error": code, "message": message}


# --- pengaturan --------------------------------------------------------------------------------------------------------


def enabled() -> bool:
    rows = db.rows("SELECT value FROM app_settings WHERE key = ?", (SETTING_KEY,))
    if not rows:
        return False
    try:
        return json.loads(rows[0]["value"]).get("enabled") is True
    except (ValueError, AttributeError, TypeError):
        return False


def set_enabled(value: bool) -> bool:
    db.execute(
        "INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
        (SETTING_KEY, json.dumps({"enabled": bool(value)}), db.now_iso()),
    )
    return enabled()


_docker_cache: tuple[float, bool] = (0.0, False)


def docker_ready(force: bool = False) -> bool:
    """Daemon Docker menjawab (di-cache 60 dtk agar tidak memanggil ``docker version`` di setiap giliran chat)."""
    global _docker_cache
    now = time.monotonic()
    if not force and now - _docker_cache[0] < 60:
        return _docker_cache[1]
    ready = executor.docker_available()
    _docker_cache = (now, ready)
    return ready


def available() -> bool:
    try:
        return enabled() and docker_ready()
    except Exception:  # noqa: BLE001
        return False


def status() -> dict[str, Any]:
    return {"enabled": enabled(), "docker_ready": docker_ready(force=True), "image": IMAGE, "timeout_seconds": TIMEOUT_SECONDS, "memory": MEMORY, "rpc_tools": list(RPC_TOOLS)}


# --- dispatch ----------------------------------------------------------------------------------------------------------------


def dispatch_execute_code_tool_call(name: str, args: dict[str, Any]) -> tuple[dict[str, Any], None]:
    args = args if isinstance(args, dict) else {}
    if name != "execute_code":
        return _error("unknown_tool", f"Unknown tool: {name}"), None
    if run_context.current().subagent:
        return _error("not_available", "Subagents cannot run code."), None
    if not enabled():
        return _error("disabled", "Running code is turned off. The user can turn it on in Settings > Developer."), None
    if set(args) - {"code"}:
        return _error("invalid_arguments", "Only a code argument is accepted."), None
    code = args.get("code")
    if not isinstance(code, str) or not code.strip() or len(code) > MAX_CODE_CHARS or chr(0) in code:
        return _error("invalid_arguments", f"code must be non-empty text of at most {MAX_CODE_CHARS} characters."), None
    if not docker_ready():
        return _error("docker_unavailable", "Docker is not running. Start Docker Desktop and try again."), None
    import tools_local

    preview = f"Image: {IMAGE} · no network · {MEMORY} memory · {TIMEOUT_SECONDS} s limit · no access to your files except read-only list_dir/read_file/search_files in allowed folders" + chr(10) + chr(10) + code
    return tools_local.request_approval("execute_code", {"code": code}, "Run Python code in an isolated container", preview), None


# --- eksekusi setelah disetujui ---------------------------------------------------------------------------------------------


def _rpc_reply(request: dict[str, Any], nonce: str, calls: int) -> dict[str, Any]:
    if request.get("nonce") != nonce:
        return _error("bad_nonce", "The request was not recognised.")
    name, call_args = request.get("name"), request.get("args")
    if name not in RPC_TOOLS:
        return _error("not_allowed", "Only list_dir, read_file and search_files can be called from code. Other tools need your approval: call them directly, not from code.")
    if calls > MAX_RPC_CALLS:
        return _error("too_many_calls", f"At most {MAX_RPC_CALLS} works.call requests per run.")
    if not isinstance(call_args, dict):
        return _error("invalid_arguments", "args must be an object.")
    import tools_local

    try:
        result, _ = tools_local.dispatch_local_tool_call(name, call_args)
    except Exception as exc:  # noqa: BLE001
        return _error("tool_failed", type(exc).__name__)
    if isinstance(result, dict) and "__approval__" in result:  # jalur di luar folder izin (16b): kode tidak bisa meminta kartu, hanya folder izin yang bisa dibaca
        if result["__approval__"].get("tool") == tools_local.SECRET_CARD:
            return _error("secret_file", "This file may hold secrets and needs the owner's approval, which code cannot ask for. Call read_file directly instead.")
        return _error("outside_allowed_folders", "Code can only read files inside your allowed folders.")
    text = json.dumps(result, ensure_ascii=False, default=str)
    if len(text) > MAX_RPC_RESULT_CHARS:
        return _error("result_too_large", f"The result is larger than {MAX_RPC_RESULT_CHARS} characters; narrow the request.")
    if isinstance(result, dict) and result.get("error"):
        return {"error": result.get("error"), "message": str(result.get("message") or "")[:300]}
    return {"result": result}


def _argv(workspace: Path, container: str, env_file: str) -> list[str]:
    argv = executor.build_docker_argv("python -u /workspace/runner.py", workspace, container=container, image=IMAGE, env_file=env_file, memory=MEMORY, writable=False)
    argv.insert(argv.index("--rm") + 1, "-i")  # stdin terbuka untuk RPC; hardening lain tidak berubah
    problems = executor.hardening_problems(argv)
    if problems:
        raise executor.ExecutorError("; ".join(problems))
    return argv


def run_code(code: str, *, launch: Optional[Callable[[Path, str, str], tuple[subprocess.Popen, Callable[[], None]]]] = None, timeout: float = TIMEOUT_SECONDS) -> dict[str, Any]:
    """Jalankan ``code``. ``launch(workspace, container, nonce)`` mengembalikan (proses, fungsi_bunuh); bawaan = Docker. Tidak pernah melempar."""
    import tools_local

    nonce = secrets.token_hex(16)
    container = f"works-code-{uuid.uuid4().hex[:12]}"
    workspace = Path(tempfile.mkdtemp(prefix="works-code-"))
    env_file: Optional[str] = None
    started = time.monotonic()
    out: list[str] = []
    errors: list[str] = []
    buffered = {"out": 0, "err": 0}
    dropped = False
    rpc_calls = 0
    timed_out = False
    try:
        (workspace / "runner.py").write_text(RUNNER, encoding="utf-8", newline=chr(10))
        if launch is None:
            env_file = executor.write_env_file({"WORKS_RPC_NONCE": nonce})
            argv = _argv(workspace, container, env_file)
            process = subprocess.Popen(argv, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding="utf-8", errors="replace", bufsize=1)  # noqa: S603 - argv dikeraskan di atas

            def kill() -> None:
                try:
                    subprocess.run(["docker", "kill", container], capture_output=True, timeout=15)  # noqa: S603,S607
                except Exception:  # noqa: BLE001
                    pass
                process.kill()
        else:
            process, kill = launch(workspace, container, nonce)
        lines: "queue.Queue[tuple[str, Optional[str]]]" = queue.Queue()

        def pump(stream: Any, tag: str) -> None:
            try:
                for line in stream:
                    lines.put((tag, line))
            finally:
                lines.put((tag + "_end", None))

        for stream, tag in ((process.stdout, "out"), (process.stderr, "err")):
            threading.Thread(target=pump, args=(stream, tag), daemon=True).start()
        assert process.stdin is not None
        process.stdin.write(json.dumps({"code": code}) + chr(10))
        process.stdin.flush()
        ended = 0
        deadline = started + timeout
        while ended < 2:
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                timed_out = True
                kill()
                break
            try:
                tag, line = lines.get(timeout=min(remaining, 0.5))
            except queue.Empty:
                continue
            if tag.endswith("_end"):
                ended += 1
                continue
            assert line is not None
            if tag == "err":
                if buffered["err"] < MAX_BUFFER_CHARS:
                    errors.append(line)
                    buffered["err"] += len(line)
                else:
                    dropped = True
            elif line.startswith(MARK):
                rpc_calls += 1
                try:
                    request = json.loads(line[len(MARK):])
                except ValueError:
                    request = {}
                reply = _rpc_reply(request if isinstance(request, dict) else {}, nonce, rpc_calls)
                tools_local.audit_event("execute_code", "allowed" if "result" in reply else "blocked", f"works.call {str(request.get('name'))[:40] if isinstance(request, dict) else '?'}")
                try:
                    process.stdin.write(json.dumps(reply, ensure_ascii=False) + chr(10))
                    process.stdin.flush()
                except (OSError, ValueError):
                    pass
            elif buffered["out"] < MAX_BUFFER_CHARS:
                out.append(line)
                buffered["out"] += len(line)
            else:
                dropped = True
        try:
            process.wait(timeout=5)
        except subprocess.TimeoutExpired:
            kill()
        exit_code = None if timed_out else process.returncode
    except executor.ExecutorError as exc:
        return _error("sandbox_refused", str(exc))
    except Exception as exc:  # noqa: BLE001
        logger.warning("execute_code gagal: %s", type(exc).__name__)
        return _error("execution_failed", f"Could not run the code: {type(exc).__name__}")
    finally:
        shutil.rmtree(workspace, ignore_errors=True)
        if env_file:
            try:
                os.unlink(env_file)
            except OSError:
                pass
    stdout = redact_secrets("".join(out))
    stderr = redact_secrets("".join(errors))
    truncated = dropped or len(stdout) > MAX_OUTPUT_CHARS or len(stderr) > MAX_OUTPUT_CHARS
    return {
        "exit_code": exit_code,
        "timed_out": timed_out,
        "stdout": stdout[:MAX_OUTPUT_CHARS],
        "stderr": stderr[-4000:],
        "truncated": truncated,
        "rpc_calls": rpc_calls,
        "seconds": round(time.monotonic() - started, 1),
    }


def apply(args: dict[str, Any]) -> dict[str, Any]:
    """Jalankan setelah kartu disetujui; syarat diperiksa ulang. Tidak pernah melempar."""
    import tools_local

    code = args.get("code")
    if not enabled():
        return _error("disabled", "Running code is turned off.")
    if not isinstance(code, str) or not code.strip() or len(code) > MAX_CODE_CHARS:
        return _error("invalid_arguments", "The code is not valid.")
    if not docker_ready(force=True):
        return _error("docker_unavailable", "Docker is not running. Start Docker Desktop and try again.")
    tools_local.audit_event("execute_code", "executed", f"{len(code)} karakter kode")  # kode penuh tidak dicatat
    return untrusted.mark(run_code(code), "execute_code")
