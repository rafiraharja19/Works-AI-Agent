"""Agent coding eksternal (15.12-b): hanya Claude Code (``claude -p``), dijalankan di worktree terpisah lewat ``process_manager``.

Prinsip (docs/PLAN.md §15.12):
* Token langganan dibuat pemilik (``claude setup-token``), disimpan di ``secret_store`` (``claude_code_oauth_token``, SATU token bersama dengan penilai),
  dan hanya disuntikkan sebagai ``CLAUDE_CODE_OAUTH_TOKEN`` ke lingkungan proses anak. Lingkungan anak = ``executor.minimal_env`` + token itu saja:
  ``ANTHROPIC_API_KEY``, kunci provider Works, dan variabel lain tidak ikut, sehingga pemakaian tidak mungkin tertagih lewat API.
* Prompt dikirim lewat stdin (tidak masuk argumen proses), disamarkan dari rahasia. Tanpa shell.
* ``--restricted`` mengabaikan berkas pengaturan pengguna/proyek/lokal (hook di ``.claude/settings.json`` repo tidak jalan) dan mengurung alat berkas ke worktree;
  alat dipilih eksplisit (``--tools`` dan ``--allowedTools``), mode ``dontAsk``, web dan MCP dimatikan. Bash di dalamnya TIDAK dikurung: Works tidak
  menjanjikan pengurungan proses (dinyatakan di kartu persetujuan).
* Hasil yang tidak sempurna (kode keluar, ``is_error``, ``terminal_reason`` bukan ``completed``) selalu dianggap gagal; galat login/token diberi pesan khusus.
* Keluaran agent adalah data tidak tepercaya; pemanggil (15.12-d) membungkusnya dengan ``untrusted.mark``.
"""

from __future__ import annotations

import json
import re
import shutil
import ssl
import subprocess
import threading
import time
import urllib.request
from pathlib import Path
from typing import Any, Callable, Optional, Sequence

import permissions
import process_manager
import secret_store
import worktrees
from secret_redaction import redact_secrets

AGENT_CLAUDE = "claude"
AGENTS = (AGENT_CLAUDE,)
TOKEN_ENV = "CLAUDE_CODE_OAUTH_TOKEN"
TOKEN_SECRET = secret_store.env_to_name(TOKEN_ENV)  # claude_code_oauth_token
TOOLS = "Read,Grep,Glob,Edit,Write,Bash"
DISALLOWED_TOOLS = "WebFetch,WebSearch,mcp__*"
DEFAULT_BUDGET_USD = 2.0
MAX_BUDGET_USD = 20.0
MAX_PROMPT_CHARS = 6000  # kartu persetujuan menampilkan tugas UTUH; batas ini menjaganya tetap bisa dibaca
TIMEOUT_SECONDS = 30 * 60
MAX_OUTPUT_CHARS = 1_000_000
MAX_SUMMARY_CHARS = 4000
VERSION_TIMEOUT_SECONDS = 15
# Berkas repo yang memengaruhi perilaku Claude Code; ditampilkan di kartu persetujuan (``--restricted`` mengabaikan pengaturannya).
REPO_AGENT_FILES = (".claude/settings.json", ".claude/settings.local.json", ".claude/agents", ".claude/commands", ".mcp.json", "CLAUDE.md")
AUTH_MARKERS = ("oauth", "authentication", "unauthorized", "invalid api key", "please run /login", "not logged in", "token has expired", "token expired", "401")

LIMIT_MARKERS = ("weekly limit", "usage limit", "rate limit", "limit reached", "hit your limit", "hit your weekly")

VersionRunner = Callable[[Sequence[str], float], subprocess.CompletedProcess]


class ExternalAgentError(RuntimeError):
    """Agent tidak bisa dijalankan; pesan aman untuk ditampilkan (tanpa token atau isi prompt)."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


def resolve_token() -> Optional[str]:
    return secret_store.resolve_env(TOKEN_ENV)


def _version_runner(argv: Sequence[str], timeout: float) -> subprocess.CompletedProcess:
    import executor

    return subprocess.run(list(argv), capture_output=True, timeout=timeout, env=executor.minimal_env(), stdin=subprocess.DEVNULL)


def detect(agent: str = AGENT_CLAUDE, *, binary: Optional[str] = None, runner: Optional[VersionRunner] = None, token_provider: Optional[Callable[[], Optional[str]]] = None) -> dict[str, Any]:
    """Status agent: terpasang atau tidak (+ versi) dan apakah token tersimpan. Tidak pernah mengembalikan token."""
    if agent not in AGENTS:
        raise ExternalAgentError("unknown_agent", f"Unknown agent: {agent}")
    path = binary or shutil.which("claude")
    version: Optional[str] = None
    if path:
        try:
            result = (runner or _version_runner)([path, "--version"], VERSION_TIMEOUT_SECONDS)
            match = re.search(r"\d+\.\d+\.\d+", (result.stdout or b"").decode("utf-8", errors="replace")) if result.returncode == 0 else None
            version = match.group(0) if match else None
        except (OSError, subprocess.SubprocessError):
            version = None
    return {"agent": agent, "installed": bool(path) and version is not None, "path": path, "version": version, "token": bool((token_provider or resolve_token)())}


# --- cek versi terbaru + pembaruan (31.3, pola Orca ``agent-cli-update``) --------------------------------------------
# Sumber rilis dan perintah pembaruan di-hardcode per agen: tanpa URL/argumen dari input pengguna.

LATEST_URLS = {AGENT_CLAUDE: "https://registry.npmjs.org/@anthropic-ai/claude-code/latest"}
UPDATE_ARGS = {AGENT_CLAUDE: ("update",)}  # argv = [biner terpin, *UPDATE_ARGS]; tanpa shell
SEMVER = re.compile(r"\d+\.\d+\.\d+\Z")  # ketat: tanpa prarilis/sufiks, sehingga respons ganjil ditolak
LATEST_TIMEOUT_SECONDS = 10
LATEST_MAX_BYTES = 64 * 1024
LATEST_CACHE_OK_SECONDS = 3600
LATEST_CACHE_FAIL_SECONDS = 300
UPDATE_TIMEOUT_SECONDS = 300
UPDATE_MAX_OUTPUT_CHARS = 2000

LatestFetcher = Callable[[str], bytes]
_latest_cache: dict[str, tuple[float, Optional[str], Optional[str]]] = {}
_update_lock = threading.Lock()


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args: Any, **kwargs: Any) -> None:  # redirect = SSRF/pengalihan host; tolak
        return None


def _latest_fetcher(url: str) -> bytes:
    if not url.startswith("https://"):
        raise ExternalAgentError("bad_source", "Release source must use https.")
    opener = urllib.request.build_opener(_NoRedirect, urllib.request.HTTPSHandler(context=ssl.create_default_context()))  # verifikasi TLS penuh
    request = urllib.request.Request(url, headers={"Accept": "application/json", "User-Agent": "works-agent"})
    with opener.open(request, timeout=LATEST_TIMEOUT_SECONDS) as response:
        return response.read(LATEST_MAX_BYTES + 1)


def parse_latest(raw: bytes) -> str:
    """Versi dari respons registry; galat bila bukan JSON objek ber-``version`` semver ketat atau terlalu besar."""
    if len(raw) > LATEST_MAX_BYTES:
        raise ValueError("response too large")
    data = json.loads(raw.decode("utf-8"))
    version = data.get("version") if isinstance(data, dict) else None
    if not isinstance(version, str) or not SEMVER.match(version):
        raise ValueError("unexpected version")
    return version


def fetch_latest(agent: str, *, fetcher: Optional[LatestFetcher] = None, now: Optional[float] = None) -> tuple[Optional[str], Optional[str]]:
    """(versi terbaru, galat). Fetcher asli di-cache (1 jam; galat 5 menit); fetcher injeksi tidak."""
    url = LATEST_URLS[agent]
    clock = time.monotonic() if now is None else now
    if fetcher is None:
        hit = _latest_cache.get(agent)
        if hit and clock < hit[0]:
            return hit[1], hit[2]
    try:
        version, error = parse_latest((fetcher or _latest_fetcher)(url)), None
    except ExternalAgentError:
        version, error = None, "bad_source"
    except Exception:  # noqa: BLE001 - jaringan/TLS/JSON/ukuran: semuanya "tak bisa dicek", tanpa detail mentah
        version, error = None, "check_failed"
    if fetcher is None:
        _latest_cache[agent] = (clock + (LATEST_CACHE_OK_SECONDS if version else LATEST_CACHE_FAIL_SECONDS), version, error)
    return version, error


def _version_key(version: str) -> tuple[int, ...]:
    return tuple(int(part) for part in version.split("."))


def check_version(
    agent: str = AGENT_CLAUDE, *, binary: Optional[str] = None, runner: Optional[VersionRunner] = None, fetcher: Optional[LatestFetcher] = None, now: Optional[float] = None
) -> dict[str, Any]:
    """{agent, installed, latest, needs_update, status, error}. status: up_to_date | update_available | not_installed | check_failed."""
    info = detect(agent, binary=binary, runner=runner, token_provider=lambda: None)
    installed = info["version"]
    latest, error = fetch_latest(agent, fetcher=fetcher, now=now)
    needs = bool(installed and latest and _version_key(latest) > _version_key(installed))
    if not info["installed"]:
        status = "not_installed"
    elif latest is None:
        status = "check_failed"
    else:
        status = "update_available" if needs else "up_to_date"
    return {"agent": agent, "installed": installed, "latest": latest, "needs_update": needs, "status": status, "error": error}


def _pinned_binary(agent: str, binary: Optional[str]) -> str:
    """Biner yang boleh dijalankan updater: path absolut, berkas biasa (bukan link), nama dasar = nama agen."""
    path = binary or shutil.which(agent)
    if not path:
        raise ExternalAgentError("not_installed", "Claude Code was not found.")
    target = Path(path)
    if not target.is_absolute() or not target.is_file() or permissions.is_link_like(target) or target.stem.lower() != agent:
        raise ExternalAgentError("bad_binary", "The Claude Code binary path was not accepted.")
    return str(target)


def _clean_output(data: bytes) -> str:
    text = redact_secrets((data or b"").decode("utf-8", errors="replace"))
    return "".join(ch for ch in text if ch in "\n\t" or ch >= " ")[:UPDATE_MAX_OUTPUT_CHARS].strip()


def run_update(
    agent: str = AGENT_CLAUDE, *, confirmed: bool = False, binary: Optional[str] = None, runner: Optional[VersionRunner] = None
) -> dict[str, Any]:
    """Jalankan pembaruan atas klik pemilik. Setiap percobaan (kecuali ditolak sebelum mulai) masuk ``audit_log``; satu pembaruan sekaligus."""
    from store import audit

    if agent not in AGENTS:
        raise ExternalAgentError("unknown_agent", f"Unknown agent: {agent}")
    if confirmed is not True:
        raise ExternalAgentError("confirmation_required", "The update needs explicit confirmation.")
    if not _update_lock.acquire(blocking=False):
        raise ExternalAgentError("busy", "An update is already running.")
    try:
        result: dict[str, Any] = {"agent": agent, "ok": False, "from_version": None, "to_version": None, "error": None, "output": ""}
        before = None
        try:
            path = _pinned_binary(agent, binary)
            before = result["from_version"] = detect(agent, binary=path, runner=runner, token_provider=lambda: None)["version"]
            done = (runner or _version_runner)([path, *UPDATE_ARGS[agent]], UPDATE_TIMEOUT_SECONDS)
            result["output"] = _clean_output((done.stdout or b"") + b"\n" + (done.stderr or b""))
            after = detect(agent, binary=path, runner=runner, token_provider=lambda: None)["version"]
            result["to_version"] = after
            if done.returncode != 0:
                result["error"] = "update_failed"
            elif after is None:
                result["error"] = "version_unreadable"
            else:
                result["ok"] = True
        except ExternalAgentError as exc:
            result["error"] = exc.code
        except subprocess.TimeoutExpired:
            result["error"] = "timeout"
        except (OSError, subprocess.SubprocessError):
            result["error"] = "start_failed"
        _latest_cache.pop(agent, None)
        audit.record_quietly(
            "external_agents:update", "admin", "approved" if result["ok"] else "failed", summary=f"update {agent}: {before} -> {result['to_version']}",
            detail={"agent": agent, "from": before, "to": result["to_version"], "ok": result["ok"], "error": result["error"]}, actor="user",
        )
        return result
    finally:
        _update_lock.release()


def build_argv(binary: str, max_budget_usd: float = DEFAULT_BUDGET_USD) -> list[str]:
    """Argumen ``claude`` tanpa prompt (prompt lewat stdin) dan tanpa token."""
    budget = min(max(float(max_budget_usd), 0.01), MAX_BUDGET_USD)
    return [
        binary, "-p", "--output-format", "json", "--restricted",
        "--tools", TOOLS, "--allowedTools", TOOLS, "--disallowedTools", DISALLOWED_TOOLS,
        "--permission-mode", "dontAsk", "--strict-mcp-config", "--no-session-persistence", "--max-budget-usd", f"{budget:.2f}",
    ]


def inspect_worktree(worktree: Path | str) -> list[str]:
    """Berkas repo yang memengaruhi perilaku agent (untuk kartu persetujuan). Hanya nama relatif, tidak pernah isinya."""
    root = Path(worktree)
    return [relative for relative in REPO_AGENT_FILES if (root / relative).exists()]


def _check_worktree(path: Path | str) -> Path:
    target = Path(path)
    if not target.is_dir() or permissions.is_link_like(target):
        raise ExternalAgentError("bad_worktree", "The worktree was not found.")
    if not worktrees.ID_PATTERN.match(target.name) or target.parent.name != worktrees.WORKTREES_DIR:
        raise ExternalAgentError("bad_worktree", "The agent can only run inside an agent worktree.")
    return target


def start(
    worktree: Path | str,
    prompt: str,
    *,
    max_budget_usd: float = DEFAULT_BUDGET_USD,
    binary: Optional[str] = None,
    token_provider: Optional[Callable[[], Optional[str]]] = None,
) -> process_manager.ProcInfo:
    """Mulai Claude Code di ``worktree`` sebagai proses latar jenis ``agent`` (maks 1). Kartu persetujuan sudah harus disetujui pemilik (15.12-d)."""
    target = _check_worktree(worktree)
    text = redact_secrets(prompt or "").strip() if isinstance(prompt, str) else ""
    if not text or "\x00" in text:
        raise ExternalAgentError("empty_prompt", "The task for the agent is empty.")
    if len(text) > MAX_PROMPT_CHARS:
        raise ExternalAgentError("prompt_too_long", f"The task can be at most {MAX_PROMPT_CHARS} characters.")
    path = binary or shutil.which("claude")
    if not path:
        raise ExternalAgentError("not_installed", "Claude Code was not found. Install it, then try again.")
    token = (token_provider or resolve_token)()
    if not token:
        raise ExternalAgentError("no_token", "No Claude Code token is saved. Run claude setup-token, then save the token in Settings.")
    try:
        return process_manager.start(
            AGENT_CLAUDE, target, {TOKEN_ENV: token}, argv=build_argv(path, max_budget_usd), stdin_text=text, kind="agent", label=AGENT_CLAUDE,
        )
    except process_manager.TooManyProcesses as exc:
        raise ExternalAgentError("busy", str(exc)) from None
    except OSError:
        raise ExternalAgentError("start_failed", "Claude Code could not be started.") from None


def parse_result(output: str, returncode: Optional[int]) -> dict[str, Any]:
    """Hasil akhir dari keluaran JSON ``claude -p``. ``ok`` hanya bila kode keluar 0, bukan ``is_error``, dan ``terminal_reason`` = ``completed``."""
    out: dict[str, Any] = {"ok": False, "summary": "", "cost_usd": 0.0, "error": None, "error_kind": None}
    data: Any = None
    text_in = (output or "")[:MAX_OUTPUT_CHARS].strip()
    for candidate in (text_in, *(line for line in reversed(text_in.splitlines()) if line.lstrip().startswith("{"))):  # peringatan di stderr bisa mendahului JSON
        try:
            data = json.loads(candidate)
            break
        except ValueError:
            continue
    if data is None:
        out.update(error=f"The agent did not return a result (exit code {returncode}).", error_kind="no_result")
        return out
    if not isinstance(data, dict):
        out.update(error="The agent returned an unexpected result.", error_kind="no_result")
        return out
    try:
        out["cost_usd"] = float(data.get("total_cost_usd") or 0.0)
    except (TypeError, ValueError):
        pass
    text = redact_secrets(" ".join(str(data.get("result") or "").split()))[:MAX_SUMMARY_CHARS]
    out["summary"] = text
    if returncode != 0 or data.get("is_error") or data.get("terminal_reason") != "completed":
        lowered = (text + " " + str(data.get("subtype") or "")).lower()
        if any(marker in lowered for marker in AUTH_MARKERS):
            out.update(error="The Claude Code token was rejected or has expired. Create a new one with claude setup-token and save it in Settings.", error_kind="auth")
        elif any(marker in lowered for marker in LIMIT_MARKERS):
            out.update(error="Your Claude subscription limit was reached. Try again after it resets.", error_kind="limit")
        elif data.get("terminal_reason") == "max_budget" or "budget" in lowered:
            out.update(error="The agent stopped at its budget limit.", error_kind="budget")
        else:
            out.update(error=f"The agent did not finish (exit code {returncode}).", error_kind="failed")
        return out
    out["ok"] = True
    return out


# --- sakelar (mati bawaan; panel pengaturan di 15.12-f) -------------------------------------------------------------

SETTING_KEY = "external_agents"


def enabled() -> bool:
    """Delegasi ke agent eksternal hanya ditawarkan ke model bila pemilik menyalakannya. Mati bawaan."""
    from store import db

    row = db.row("SELECT value FROM app_settings WHERE key = ?", (SETTING_KEY,))
    if not row:
        return False
    try:
        value = json.loads(row["value"]) if isinstance(row["value"], str) else row["value"]
    except ValueError:
        return False
    return isinstance(value, dict) and value.get("enabled") is True


def set_enabled(value: bool) -> bool:
    from store import db

    db.execute(
        "INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
        (SETTING_KEY, json.dumps({"enabled": bool(value)}), db.now_iso()),
    )
    return enabled()
