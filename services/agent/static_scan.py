"""Analisis statis skrip milik item katalog (15.9-b): menurunkan RISIKO dari kode, bukan dari klaim README.

Murni (tanpa DB/jaringan, tidak menjalankan apa pun). Ini penilaian untuk manusia yang menyetujui, bukan gerbang keamanan dan bukan jaminan:
kode yang menyembunyikan perilakunya bisa lolos. Karena itu sinyal penyamaran (``curl | sh``, base64 yang dieksekusi, ``eval`` dinamis)
langsung berisiko tinggi, dan file yang tidak bisa dibaca/diurai menaikkan risiko minimal ke sedang.

Kategori temuan: ``exec`` (menjalankan proses/skrip shell), ``network``, ``install`` (pasang paket), ``destructive`` (hapus rekursif, format),
``file_delete``, ``sensitive_path`` (kunci SSH, kredensial, profil browser...), ``secret_env`` (membaca env berbau rahasia),
``pipe_to_shell``, ``obfuscated``, ``dynamic_code``, ``requested_shell`` (``allowed-tools`` meminta shell), ``unscanned``.

Risiko: ``high`` bila ada pipe_to_shell/obfuscated/dynamic_code/destructive/sensitive_path, atau exec digabung network/secret_env;
``medium`` bila ada exec/network/install/file_delete/secret_env/requested_shell/unscanned; selain itu ``low`` (termasuk skill tanpa skrip).
"""

from __future__ import annotations

import ast
import re
from pathlib import Path
from typing import Any, Iterable, Optional

MAX_FILE_BYTES = 512 * 1024
MAX_FINDINGS = 60
MAX_LINE_CHARS = 20_000
SCRIPT_EXTS = {
    ".py": "python", ".sh": "bash", ".bash": "bash", ".zsh": "bash", ".ps1": "powershell", ".psm1": "powershell",
    ".js": "node", ".mjs": "node", ".cjs": "node", ".ts": "node", ".bat": "cmd", ".cmd": "cmd", ".rb": "ruby", ".pl": "perl", ".php": "php",
}
SHELL_RUNTIMES = {"bash", "powershell", "cmd"}
HIGH_CATEGORIES = {"pipe_to_shell", "obfuscated", "dynamic_code", "destructive", "sensitive_path"}
MEDIUM_CATEGORIES = {"exec", "network", "install", "file_delete", "secret_env", "requested_shell", "unscanned"}

_LINE_PATTERNS: dict[str, re.Pattern[str]] = {
    "pipe_to_shell": re.compile(r"(?i)\b(curl|wget|iwr|irm|invoke-webrequest|invoke-restmethod)\b[^\n|]*\|\s*(sudo\s+)?((ba|z|k)?sh|python3?|node|iex|invoke-expression)\b|\|\s*(iex|invoke-expression)\b|\b(iex|invoke-expression)\b[^\n]*(downloadstring|invoke-webrequest|iwr|irm)"),
    "obfuscated": re.compile(r"(?i)base64\s+(-d|--decode)|frombase64string|-encodedcommand\b|\s-enc\s|\bxxd\s+-r|\batob\s*\(|buffer\.from\([^)]*['\"]base64|\bopenssl\s+enc\b[^\n]*-d"),
    "dynamic_code": re.compile(r"(?i)(^|[\s;(&|])(eval|iex|invoke-expression)\b|\bnew\s+function\s*\(|\bvm\.run\w*\(|\bFunction\s*\(\s*['\"]"),
    "destructive": re.compile(r"(?i)\brm\s+(-[a-z]*[rf][a-z]*\s+)+|remove-item\b[^\n]*-recurse|\b(rd|rmdir)\s+/s\b|\bdel\s+(/[a-z]\s+)*/s\b|\bformat\s+[a-z]:|\bmkfs\b|\bdd\s+if=|\bshred\b|\bdiskpart\b|rimraf|shutil\.rmtree|fs\.rm(sync)?\([^)]*recursive|\bgit\s+clean\s+-[a-z]*f|\bgit\s+reset\s+--hard"),
    "file_delete": re.compile(r"(?i)(^|[\s;&|])(rm|del|erase)\s+\S|remove-item\b|os\.(remove|unlink|rmdir)\b|\.unlink\(|fs\.(unlink|rm|rmdir)(sync)?\("),
    "install": re.compile(r"(?i)\b(pip3?|pipx|uv\s+pip)\s+install\b|python3?\s+-m\s+pip\s+install|\b(npm|pnpm|yarn|bun)\s+(i|install|add)\b|\b(apt|apt-get|yum|dnf|apk|pacman)\s+(-y\s+)?install\b|\bbrew\s+install\b|\b(choco|winget|scoop)\s+install\b|install-(module|package)\b|\b(gem|cargo|go)\s+install\b|dotnet\s+(add\s+package|tool\s+install)"),
    "sensitive_path": re.compile(r"(?i)(\.ssh\b|\.aws\b|\.gnupg\b|\.kube\b|\.netrc\b|\.npmrc\b|\.pypirc\b|\bid_(rsa|ed25519|ecdsa)\b|\.env\b|credentials\.json|/etc/(passwd|shadow)|docker\.sock|works\.db|\.claude\b|appdata|login\s+data|\bcookies\b|keychain|wallet\.dat)"),
    "network": re.compile(r"(?i)\b(curl|wget|nc|ncat|netcat|ssh|scp|sftp|ftp|telnet|rsync)\s|invoke-webrequest|invoke-restmethod|\b(iwr|irm)\b|net\.webclient|system\.net\.|bitsadmin|certutil\s+-urlcache|\bfetch\s*\(|\baxios\b|xmlhttprequest|\bnode-fetch\b|require\(\s*['\"](https?|net|dgram|tls|http2)['\"]\s*\)|from\s+['\"](node:)?(https?|net|dgram|tls)['\"]|\bwebsocket\b"),
    "exec": re.compile(r"(?i)child_process|\b(exec|execsync|spawn|spawnsync|execfile)\s*\(|start-process|\bcmd(\.exe)?\s+/c\b|\b(ba|z)?sh\s+-c\b|os\.system|subprocess|\bpopen\b|\bshell_exec\b|\bsystem\s*\("),
}
# Python lewat AST untuk yang bisa dibedakan dari teks; kategori sisanya tetap lewat pola baris di atas.
_PY_NETWORK_MODULES = {"socket", "ssl", "http", "urllib", "ftplib", "smtplib", "poplib", "imaplib", "telnetlib", "xmlrpc", "requests", "httpx", "aiohttp", "urllib3", "websockets", "websocket", "paramiko", "grpc", "zmq"}
_PY_DECODERS = {"b64decode", "b32decode", "b16decode", "a85decode", "decompress", "fromhex", "unhexlify", "decode", "loads"}
_URL_RE = re.compile(r"https?://([A-Za-z0-9][A-Za-z0-9.-]*[A-Za-z0-9])(?::\d+)?", re.IGNORECASE)
_ENV_PATTERNS: dict[str, tuple[re.Pattern[str], ...]] = {
    "python": (re.compile(r"os\.environ\s*(?:\.get\s*\(|\[)\s*['\"]([A-Za-z_][A-Za-z0-9_]{2,})['\"]"), re.compile(r"os\.getenv\s*\(\s*['\"]([A-Za-z_][A-Za-z0-9_]{2,})['\"]")),
    "node": (re.compile(r"process\.env\.([A-Za-z_][A-Za-z0-9_]{2,})"), re.compile(r"process\.env\[\s*['\"]([A-Za-z_][A-Za-z0-9_]{2,})['\"]")),
    "powershell": (re.compile(r"\$env:([A-Za-z_][A-Za-z0-9_]{2,})", re.IGNORECASE),),
    "bash": (re.compile(r"\$\{?([A-Z][A-Z0-9_]{3,})(?::?[-?=+][^}]*)?\}?"),),
    "cmd": (re.compile(r"%([A-Za-z_][A-Za-z0-9_]{3,})%"),),
}
_COMMON_ENV = {
    "HOME", "PATH", "PWD", "USER", "SHELL", "TERM", "TMPDIR", "TEMP", "TMP", "LANG", "LC_ALL", "IFS", "OLDPWD", "HOSTNAME", "USERNAME", "USERPROFILE", "APPDATA", "LOCALAPPDATA",
    "PROGRAMFILES", "SYSTEMROOT", "COMSPEC", "PATHEXT", "OSTYPE", "EDITOR", "PAGER", "DISPLAY", "LOGNAME", "RANDOM", "LINENO", "BASH_SOURCE", "PIPESTATUS", "SECONDS", "UID", "EUID", "CI", "NODE_ENV",
}
_SECRET_NAME = re.compile(r"KEY|TOKEN|SECRET|PASSW|CRED|AUTH|COOKIE|PRIVATE", re.IGNORECASE)
_SHEBANG_RUNTIMES = (("python", "python"), ("node", "node"), ("pwsh", "powershell"), ("powershell", "powershell"), ("bash", "bash"), ("zsh", "bash"), ("sh", "bash"), ("ruby", "ruby"), ("perl", "perl"))


def _runtime_of(path: Path, first_line: str) -> Optional[str]:
    runtime = SCRIPT_EXTS.get(path.suffix.lower())
    if runtime:
        return runtime
    if first_line.startswith("#!"):
        for needle, name in _SHEBANG_RUNTIMES:
            if re.search(rf"[/\s]{needle}\d*(\s|$)", first_line):
                return name
    return None


def _python_findings(text: str) -> tuple[list[tuple[str, int]], bool]:
    """Temuan AST ``[(kategori, baris)]`` dan apakah file berhasil diurai."""
    try:
        tree = ast.parse(text)
    except (SyntaxError, ValueError, RecursionError):
        return [], False
    found: list[tuple[str, int]] = []

    def dotted(node: ast.AST) -> str:
        parts: list[str] = []
        while isinstance(node, ast.Attribute):
            parts.append(node.attr)
            node = node.value
        if isinstance(node, ast.Name):
            parts.append(node.id)
        return ".".join(reversed(parts))

    for node in ast.walk(tree):
        line = getattr(node, "lineno", 0)
        if isinstance(node, ast.Import):
            if any(alias.name.split(".")[0] in _PY_NETWORK_MODULES for alias in node.names):
                found.append(("network", line))
        elif isinstance(node, ast.ImportFrom):
            if (node.module or "").split(".")[0] in _PY_NETWORK_MODULES:
                found.append(("network", line))
            if (node.module or "") in {"subprocess", "pty", "pexpect"}:
                found.append(("exec", line))
        elif isinstance(node, ast.Call):
            name = dotted(node.func)
            if name in {"eval", "exec", "compile", "__import__"} or name.endswith(("importlib.import_module", "runpy.run_path", "runpy.run_module")):
                constant = bool(node.args) and isinstance(node.args[0], ast.Constant)
                if not constant:
                    found.append(("dynamic_code", line))
                    decodes = any(isinstance(inner, ast.Call) and dotted(inner.func).rsplit(".", 1)[-1] in _PY_DECODERS for arg in node.args for inner in ast.walk(arg))
                    if decodes:
                        found.append(("obfuscated", line))
            elif name.startswith("subprocess.") or name in {"os.system", "os.popen", "pty.spawn"} or name.startswith(("os.exec", "os.spawn", "os.posix_spawn")):
                found.append(("exec", line))
            elif name in {"shutil.rmtree"}:
                found.append(("destructive", line))
            elif name in {"os.remove", "os.unlink", "os.rmdir", "os.removedirs"} or name.endswith((".unlink", ".rmdir")):
                found.append(("file_delete", line))
    return found, True


def _env_names(text: str, runtime: Optional[str]) -> set[str]:
    """Nama variabel lingkungan yang dibaca skrip (huruf besar; env Windows tak peka huruf). Hanya nama, tidak pernah nilai."""
    names: set[str] = set()
    for pattern in _ENV_PATTERNS.get(runtime or "", ()):
        for match in pattern.finditer(text):
            name = (match.group(1) or "").upper()
            if name and name not in _COMMON_ENV:
                names.add(name)
    return names


def scan_tree(root: Path, requested_tools: Iterable[str] = ()) -> dict[str, Any]:
    """Pindai semua skrip di bawah ``root`` dan kembalikan ``{"risk", "categories", "findings", "runtimes", "env_names", "api_hosts", "has_scripts"}``
    (semuanya JSON-able; tidak ada nilai rahasia, hanya nama variabel dan nomor baris)."""
    root = Path(root)
    findings: list[dict[str, Any]] = []
    categories: set[str] = set()
    runtimes: set[str] = set()
    env_names: set[str] = set()
    hosts: set[str] = set()
    has_scripts = False

    def add(category: str, file: str, line: int) -> None:
        categories.add(category)
        if len(findings) < MAX_FINDINGS and not any(f["category"] == category and f["file"] == file and f["line"] == line for f in findings):
            findings.append({"category": category, "file": file, "line": line})

    for path in sorted(p for p in root.rglob("*") if p.is_file() and not p.is_symlink()):
        relative = path.relative_to(root).as_posix()
        in_scripts_dir = relative.lower().startswith("scripts/")
        try:
            size = path.stat().st_size
            data = path.read_bytes()[: MAX_FILE_BYTES + 1] if size <= MAX_FILE_BYTES else b""
        except OSError:
            data = b""
            size = MAX_FILE_BYTES + 1
        text: Optional[str]
        try:
            text = data.decode("utf-8") if data else ("" if size == 0 else None)
        except UnicodeDecodeError:
            text = None
        first_line = (text or "").split("\n", 1)[0] if text else ""
        runtime = _runtime_of(path, first_line)
        if runtime is None and not in_scripts_dir:
            continue  # dokumen, aset, data: bukan skrip
        has_scripts = True
        if runtime:
            runtimes.add(runtime)
        if text is None:
            add("unscanned", relative, 0)  # biner atau terlalu besar: tidak bisa dinilai
            continue
        if runtime in SHELL_RUNTIMES:
            add("exec", relative, 1)  # skrip shell memang menjalankan perintah
        lines = text.splitlines()
        python_found: list[tuple[str, int]] = []
        parsed = True
        if runtime == "python":
            python_found, parsed = _python_findings(text)
            if not parsed:
                add("unscanned", relative, 0)
            for category, line in python_found:
                add(category, relative, line)
        for number, line in enumerate(lines, start=1):
            if len(line) > MAX_LINE_CHARS:  # mis. JS yang diminifikasi: batasi kerja regex dan tandai bahwa sisanya tidak diperiksa
                add("unscanned", relative, number)
                line = line[:MAX_LINE_CHARS]
            stripped = line.strip()
            if not stripped or stripped.startswith(("#", "//")) and not stripped.startswith("#!"):
                continue
            for category, pattern in _LINE_PATTERNS.items():
                if runtime == "python" and parsed and category in {"exec", "dynamic_code", "file_delete"}:
                    continue  # sudah diputuskan AST (teks biasa akan salah menandai komentar dan string)
                if pattern.search(line):
                    add(category, relative, number)
            for match in _URL_RE.finditer(line):
                host = match.group(1).lower().rstrip(".")
                if "$" not in host and "{" not in host:
                    hosts.add(host)
        found_env = _env_names(text, runtime)
        env_names |= found_env
        for name in found_env:
            if _SECRET_NAME.search(name):
                add("secret_env", relative, 1)
    if hosts:
        categories.add("network")
    if has_scripts and any(str(tool).split("(")[0].strip().lower() in {"run_shell", "bash", "shell"} for tool in requested_tools):
        categories.add("requested_shell")
    risk = _risk(categories)
    return {
        "risk": risk,
        "categories": sorted(categories),
        "findings": findings,
        "runtimes": sorted(runtimes),
        "env_names": sorted(env_names),
        "api_hosts": sorted(hosts),
        "has_scripts": has_scripts,
    }


def _risk(categories: set[str]) -> str:
    if categories & HIGH_CATEGORIES:
        return "high"
    if "exec" in categories and categories & {"network", "secret_env"}:
        return "high"
    if categories & MEDIUM_CATEGORIES:
        return "medium"
    return "low"


_WORDS = {
    "exec": "runs commands", "network": "talks to the network", "install": "installs packages", "destructive": "deletes recursively or formats",
    "file_delete": "deletes files", "sensitive_path": "touches credential or profile paths", "secret_env": "reads secret-like environment variables",
    "pipe_to_shell": "pipes a download into a shell", "obfuscated": "decodes hidden code", "dynamic_code": "evaluates dynamic code",
    "requested_shell": "asks for the shell tool", "unscanned": "has files that could not be read",
}


def describe(result: dict[str, Any]) -> str:
    """Satu kalimat Inggris untuk kartu persetujuan, mis. ``Runs commands, talks to the network (api.example.com); reads WEATHER_TOKEN.``"""
    if not result.get("has_scripts"):
        return "No scripts."
    parts = [_WORDS[c] for c in result.get("categories", []) if c in _WORDS]
    text = (", ".join(parts) or "no risky behaviour found").capitalize()
    if result.get("api_hosts"):
        text += " (" + ", ".join(result["api_hosts"][:5]) + ")"
    if result.get("env_names"):
        text += "; reads " + ", ".join(result["env_names"][:5])
    return text + "."
