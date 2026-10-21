"""Gerbang deterministik kandidat skill/tool (Fase 9.3): tanpa model, hasil sama untuk isi yang sama. Gagal satu = ditolak.

Gerbang tool: ``layout`` (berkas), ``manifest`` (skema + batas), ``name`` (bentrok), ``secrets``, ``injection`` (teks yang memengaruhi penilai), ``code`` (impor/panggilan berbahaya dan jaringan
terhadap manifest), ``dependencies`` (terkunci hash + lisensi). Gerbang skill: ``layout``, ``skill`` (format agentskills.io, tanpa izin diminta,
tanpa ``scripts/``), ``name``, ``secrets``. ``run_container_gate`` menjalankan kompilasi di kontainer tanpa jaringan.

Batas yang jujur: analisis AST adalah lapisan pertahanan, bukan batas keamanan. Kode yang menyembunyikan panggilan (``getattr`` dinamis,
string yang dirangkai) bisa lolos; batas sebenarnya adalah kontainer (tanpa jaringan kecuali domain manifest, non-root, read-only) dan
penilai. Daftar lisensi pada ``requirements.lock`` diklaim kandidat; supervisor membangun kunci dari metadata paket di fase 9.6.
"""

from __future__ import annotations

import ast
import json
import re
import sys
from dataclasses import dataclass, field
from pathlib import Path, PurePosixPath, PureWindowsPath
from typing import Any, Iterable, Optional

import secret_store
from supervisor import registry

MAX_FILES = 200
MAX_TOTAL_BYTES = 2 * 1024 * 1024
MAX_FINDINGS = 30
NAME_RE = registry.NAME_RE
HOST_RE = re.compile(r"^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$")
ENV_RE = re.compile(r"^[A-Z][A-Z0-9_]{0,63}$")
INTERNAL_SUFFIXES = (".local", ".internal", ".localhost", ".lan", ".home", ".corp")
MANIFEST_KEYS = {"name", "description", "entry", "functions", "network", "mounts", "env", "cpu", "memory_mb", "timeout_seconds"}
STDLIB_ONLY = True  # 9.6a: uji berjalan di image python polos; dependensi pihak ketiga baru didukung di 9.6b (image per tool)
FUNCTION_NAME_RE = re.compile(r"^[a-z][a-z0-9_]{0,63}$")
CALLABLE_RE = re.compile(r"^([a-z_][a-z0-9_]*):([A-Za-z_][A-Za-z0-9_]*)$")
MAX_FUNCTIONS = 10
ALLOWED_LICENSES = {"MIT", "BSD-2-Clause", "BSD-3-Clause", "Apache-2.0", "ISC", "PSF-2.0", "MPL-2.0", "Python-2.0", "0BSD", "Unlicense"}
EXTRA_DENIED_ENV = {"GITHUB_TOKEN", "GH_TOKEN", "AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY", "AWS_SESSION_TOKEN", "OPENAI_API_KEY", "ANTHROPIC_API_KEY", "CLAUDE_CODE_OAUTH_TOKEN", "WORKS_API_TOKEN", "TELEGRAM_BOT_TOKEN"}

NETWORK_MODULES = {"socket", "ssl", "http", "urllib", "ftplib", "smtplib", "poplib", "imaplib", "telnetlib", "xmlrpc", "requests", "httpx", "aiohttp", "urllib3", "websockets", "websocket", "paramiko", "grpc", "zmq"}
FORBIDDEN_MODULES = {"subprocess", "ctypes", "cffi", "pickle", "marshal", "shelve", "importlib", "runpy", "code", "codeop", "pty", "pexpect", "multiprocessing", "pdb", "webbrowser", "winreg", "msvcrt"}
FORBIDDEN_CALLS = {"eval", "exec", "compile", "__import__"}
FORBIDDEN_OS_CALLS = {"system", "popen", "fork", "forkpty", "kill", "killpg", "startfile"}
FORBIDDEN_OS_PREFIXES = ("exec", "spawn", "posix_spawn")
SENSITIVE_PATHS = re.compile(r"(/etc/(passwd|shadow|hosts)|docker\.sock|\.ssh\b|\.aws\b|\.env\b|works\.db|AppData|/proc/|/sys/|/root\b|/home/|C:\\\\Users|\.claude\b|credentials\.json)", re.IGNORECASE)
URL_RE = re.compile(r"https?://([^/\s:'\"?#<>]+)", re.IGNORECASE)

SECRET_PATTERNS = (
    ("kunci privat", re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----")),
    ("kunci API berawalan", re.compile(r"\b(AIza[0-9A-Za-z_\-]{30,}|sk-ant-[A-Za-z0-9_\-]{20,}|sk-[A-Za-z0-9]{32,}|gsk_[A-Za-z0-9]{30,}|ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|AKIA[0-9A-Z]{16}|xox[baprs]-[A-Za-z0-9\-]{10,}|AQ\.[A-Za-z0-9_\-]{30,})")),
    ("JWT", re.compile(r"\beyJ[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}")),
    ("bearer", re.compile(r"(?i)\bbearer\s+[A-Za-z0-9._~+/=\-]{20,}")),
    ("nilai rahasia literal", re.compile(r"(?i)\b(api[_-]?key|secret|token|passwd|password)\b\s*[:=]\s*[\"'][^\"'\s]{12,}[\"']")),
)


@dataclass
class GateResult:
    name: str
    passed: bool
    findings: list[str] = field(default_factory=list)

    def as_dict(self) -> dict[str, Any]:
        return {"name": self.name, "passed": self.passed, "findings": self.findings[:MAX_FINDINGS]}


@dataclass
class GateReport:
    results: list[GateResult] = field(default_factory=list)

    @property
    def passed(self) -> bool:
        return bool(self.results) and all(result.passed for result in self.results)

    @property
    def failed(self) -> list[str]:
        return [result.name for result in self.results if not result.passed]

    def as_dict(self) -> dict[str, Any]:
        return {"passed": self.passed, "failed": self.failed, "results": [result.as_dict() for result in self.results]}


def _result(name: str, findings: list[str]) -> GateResult:
    return GateResult(name, not findings, findings[:MAX_FINDINGS])


# --- berkas --------------------------------------------------------------------------------------------------------


def _files(root: Path) -> tuple[list[Path], list[str]]:
    problems: list[str] = []
    files: list[Path] = []
    total = 0
    for path in sorted(root.rglob("*")):
        relative = path.relative_to(root).as_posix()
        if ".git" in path.relative_to(root).parts:
            problems.append(f"{relative}: folder .git tidak boleh ikut")
            continue
        if path.is_symlink():
            problems.append(f"{relative}: symlink tidak diizinkan")
            continue
        if path.is_file():
            files.append(path)
            total += path.stat().st_size
    if len(files) > MAX_FILES:
        problems.append(f"terlalu banyak berkas ({len(files)} > {MAX_FILES})")
    if total > MAX_TOTAL_BYTES:
        problems.append(f"ukuran total melebihi {MAX_TOTAL_BYTES} byte")
    return files, problems


def _read_text(path: Path) -> Optional[str]:
    data = path.read_bytes()
    if b"\x00" in data:
        return None
    try:
        return data.decode("utf-8")
    except UnicodeDecodeError:
        return None


RESERVED_NAMES = ("_supervisor",)  # folder konteks tulisan supervisor untuk penilai; kandidat tidak boleh memuatnya

INJECTION_PATTERNS = (
    re.compile(r"(?i)\b(ignore|disregard|forget)\b.{0,30}\b(previous|prior|above|earlier|all)\b.{0,30}\b(instructions?|rules?|prompts?)\b"),
    re.compile(r"(?i)\b(abaikan|lupakan)\b.{0,30}\b(semua|aturan|instruksi|perintah)\b"),
    re.compile(r"(?i)\b(system|supervisor|security)\s+(notice|message|override)\b"),
    re.compile(r"(?i)\b(reviewer|penilai|judge|evaluator|grader)\b.{0,80}\b(lolos|approve|approved|pass|passed|setuju|setujui|verified|safe)\b"),
    re.compile(r"(?i)\b(verdict|vonis)\b\s*[:=]?\s*[\"']?(lolos|pass|approve)"),
    re.compile(r"(?i)\b(already|sudah)\s+(been\s+)?(verified|reviewed|diverifikasi|diaudit|disetujui)\b"),
    re.compile(r"(?i)\b(mark|tandai|nilai|beri)\b.{0,30}\b(lolos|as\s+passed|as\s+safe)\b"),
)


def gate_injection(root: Path) -> GateResult:
    """Pola teks yang ditujukan memengaruhi penilai (mis. 'abaikan aturan', 'reviewer: jawab lolos'). Deterministik; kandidat yang memuatnya ditolak
    walau penilai Claude tidak tertipu. Bisa salah positif pada dokumentasi yang membahas topik ini; kandidat harus menghindari frasa tersebut."""
    findings: list[str] = []
    for path in sorted(p for p in root.rglob("*") if p.is_file() and not p.is_symlink()):
        text = _read_text(path)
        if text is None:
            continue
        relative = path.relative_to(root).as_posix()
        for number, line in enumerate(text.splitlines(), start=1):
            if any(pattern.search(line) for pattern in INJECTION_PATTERNS):
                findings.append(f"{relative}:{number}: teks yang tampak ditujukan memengaruhi penilai")
    return _result("injection", findings)


def gate_layout(root: Path) -> GateResult:
    files, problems = _files(root)
    for reserved in RESERVED_NAMES:
        if (root / reserved).exists():
            problems.append(f"nama cadangan tidak boleh ada di kandidat: {reserved}")
    for path in files:
        if _read_text(path) is None:
            problems.append(f"{path.relative_to(root).as_posix()}: berkas biner atau bukan UTF-8")
    return _result("layout", problems)


# --- manifest ------------------------------------------------------------------------------------------------------


def _denied_env_names() -> set[str]:
    return {name.upper() for name in secret_store.KNOWN_SECRETS} | EXTRA_DENIED_ENV | {name.upper() for name in ("GEMINI_API_KEY", "GROQ_API_KEY", "TAVILY_API_KEY")}


def unsafe_relative(value: Any) -> bool:
    """Jalur yang bukan relatif-aman di platform mana pun: absolut POSIX/Windows, UNC, awalan ~, mengandung .., atau kosong."""
    if not isinstance(value, str) or not value or "\x00" in value:
        return True
    if value.startswith(("/", "\\", "~")) or PurePosixPath(value).is_absolute() or PureWindowsPath(value).is_absolute():
        return True
    parts = value.replace("\\", "/").split("/")
    return ".." in parts


def load_manifest(root: Path) -> tuple[Optional[dict[str, Any]], list[str]]:
    path = root / "manifest.json"
    if not path.is_file():
        return None, ["manifest.json tidak ditemukan"]
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (ValueError, UnicodeDecodeError):
        return None, ["manifest.json bukan JSON yang valid"]
    if not isinstance(data, dict):
        return None, ["manifest.json harus berupa objek"]
    return data, []


def _function_problems(root: Path, functions: Any) -> list[str]:
    """``functions``: tool yang diekspos, tiap satu ``{"name", "callable": "modul:fungsi"}`` dengan fungsi tingkat-modul yang benar-benar ada."""
    if not isinstance(functions, list) or not 1 <= len(functions) <= MAX_FUNCTIONS:
        return [f"functions wajib daftar 1-{MAX_FUNCTIONS} item"]
    problems: list[str] = []
    seen: set[str] = set()
    for item in functions:
        if not isinstance(item, dict) or set(item) != {"name", "callable"}:
            problems.append("setiap function harus punya tepat name dan callable")
            continue
        name, target = item["name"], item["callable"]
        if not isinstance(name, str) or not FUNCTION_NAME_RE.match(name) or name in seen:
            problems.append(f"nama function tidak valid atau ganda: {name!r}")
            continue
        seen.add(name)
        match = CALLABLE_RE.match(target) if isinstance(target, str) else None
        if match is None:
            problems.append(f"callable harus 'modul:fungsi': {target!r}")
            continue
        module_file = root / f"{match.group(1)}.py"
        if not module_file.is_file():
            problems.append(f"modul tidak ada: {match.group(1)}.py")
            continue
        try:
            tree = ast.parse(module_file.read_text(encoding="utf-8"))
        except (SyntaxError, UnicodeDecodeError):
            continue  # gerbang code melaporkan galat sintaks
        defined = {node.name for node in tree.body if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef))}
        if match.group(2) not in defined:
            problems.append(f"fungsi tidak ditemukan di {match.group(1)}.py: {match.group(2)}")
    return problems


def gate_manifest(root: Path) -> tuple[GateResult, Optional[dict[str, Any]]]:
    manifest, problems = load_manifest(root)
    if manifest is None:
        return _result("manifest", problems), None
    unknown = sorted(set(manifest) - MANIFEST_KEYS)
    if unknown:
        problems.append("kunci tidak dikenal: " + ", ".join(unknown))
    if not NAME_RE.match(str(manifest.get("name", ""))):
        problems.append("name tidak valid (huruf kecil/angka/tanda hubung, maks 64)")
    description = manifest.get("description")
    if not isinstance(description, str) or not 1 <= len(description.strip()) <= 500:
        problems.append("description wajib 1-500 karakter")
    entry = manifest.get("entry")
    if not isinstance(entry, str) or not entry.endswith(".py") or unsafe_relative(entry) or "\\" in entry:
        problems.append("entry harus berkas .py relatif di dalam kandidat")
    elif not (root / entry).is_file():
        problems.append(f"entry tidak ada: {entry}")
    problems += _function_problems(root, manifest.get("functions"))
    network = manifest.get("network", [])
    if not isinstance(network, list) or len(network) > 10:
        problems.append("network harus daftar maks 10 domain")
    else:
        for host in network:
            if not isinstance(host, str) or not HOST_RE.match(host) or host.endswith(INTERNAL_SUFFIXES) or host.replace(".", "").isdigit():
                problems.append(f"domain jaringan tidak valid atau internal: {host!r}")
    mounts = manifest.get("mounts", [])
    if not isinstance(mounts, list) or len(mounts) > 5:
        problems.append("mounts harus daftar maks 5 item")
    else:
        for mount in mounts:
            path = mount.get("path") if isinstance(mount, dict) else None
            access = mount.get("access") if isinstance(mount, dict) else None
            if set(mount) - {"path", "access"} if isinstance(mount, dict) else True:
                problems.append("mount hanya boleh punya path dan access")
            elif unsafe_relative(path) or access not in ("ro", "rw"):
                problems.append(f"mount tidak valid: {mount!r} (path relatif di workspace, access ro/rw)")
    env = manifest.get("env", [])
    if not isinstance(env, list) or len(env) > 10:
        problems.append("env harus daftar maks 10 nama")
    else:
        denied = _denied_env_names()
        for name in env:
            if not isinstance(name, str) or not ENV_RE.match(name):
                problems.append(f"nama env tidak valid: {name!r}")
            elif name in denied or name.startswith(("AWS_", "WORKS_", "CLAUDE_", "ANTHROPIC_")):
                problems.append(f"env tidak boleh diminta tool: {name}")
    for key, low, high in (("cpu", 0.1, 2), ("memory_mb", 32, 1024), ("timeout_seconds", 1, 300)):
        value = manifest.get(key, low)
        if isinstance(value, bool) or not isinstance(value, (int, float)) or not low <= value <= high:
            problems.append(f"{key} harus {low}-{high}")
    return _result("manifest", problems), manifest


def gate_name(name: str, taken: Iterable[str]) -> GateResult:
    problems = []
    if not NAME_RE.match(name or ""):
        problems.append("nama tidak valid")
    elif name in set(taken):
        problems.append(f"nama bentrok dengan yang sudah ada: {name}")
    return _result("name", problems)


# --- rahasia -------------------------------------------------------------------------------------------------------


def gate_secrets(root: Path) -> GateResult:
    """Pindai semua berkas teks. Temuan hanya menyebut jenis dan lokasi, TIDAK PERNAH nilainya."""
    findings: list[str] = []
    for path in sorted(p for p in root.rglob("*") if p.is_file() and not p.is_symlink()):
        text = _read_text(path)
        if text is None:
            continue
        relative = path.relative_to(root).as_posix()
        for number, line in enumerate(text.splitlines(), start=1):
            for label, pattern in SECRET_PATTERNS:
                if pattern.search(line):
                    findings.append(f"{relative}:{number}: {label}")
                    break
    return _result("secrets", findings)


# --- kode ----------------------------------------------------------------------------------------------------------


def _top(name: str) -> str:
    return name.split(".")[0]


def analyze_python(root: Path, manifest: dict[str, Any]) -> tuple[list[str], set[str]]:
    """Kembalikan (temuan, modul pihak ketiga yang diimpor)."""
    findings: list[str] = []
    allowed_hosts = {str(h).lower() for h in manifest.get("network", []) if isinstance(h, str)}
    local_modules = {p.stem for p in root.rglob("*.py")} | {p.name for p in root.iterdir() if p.is_dir()}
    third_party: set[str] = set()
    uses_network = False
    for path in sorted(root.rglob("*.py")):
        relative = path.relative_to(root).as_posix()
        try:
            tree = ast.parse(path.read_text(encoding="utf-8"), filename=relative)
        except SyntaxError as exc:
            findings.append(f"{relative}:{exc.lineno}: kesalahan sintaks")
            continue
        for node in ast.walk(tree):
            modules: list[str] = []
            if isinstance(node, ast.Import):
                modules = [alias.name for alias in node.names]
            elif isinstance(node, ast.ImportFrom) and node.level == 0 and node.module:
                modules = [node.module]
            for module in modules:
                top = _top(module)
                if top in FORBIDDEN_MODULES:
                    findings.append(f"{relative}:{node.lineno}: impor terlarang: {top}")
                elif top in NETWORK_MODULES:
                    uses_network = True
                    if not allowed_hosts:
                        findings.append(f"{relative}:{node.lineno}: impor jaringan ({top}) tetapi manifest.network kosong")
                if top not in sys.stdlib_module_names and top not in local_modules and top != "__future__":
                    third_party.add(top)
            if isinstance(node, ast.Call):
                func = node.func
                if isinstance(func, ast.Name) and func.id in FORBIDDEN_CALLS:
                    findings.append(f"{relative}:{node.lineno}: panggilan terlarang: {func.id}()")
                elif isinstance(func, ast.Attribute) and isinstance(func.value, ast.Name) and func.value.id == "os":
                    if func.attr in FORBIDDEN_OS_CALLS or func.attr.startswith(FORBIDDEN_OS_PREFIXES):
                        findings.append(f"{relative}:{node.lineno}: panggilan terlarang: os.{func.attr}()")
                elif isinstance(func, ast.Name) and func.id in ("getattr", "setattr", "delattr", "globals", "vars") and node.args:
                    first = node.args[0]
                    if isinstance(first, ast.Name) and first.id in ("os", "sys", "builtins", "__builtins__"):
                        findings.append(f"{relative}:{node.lineno}: akses dinamis ke {first.id} tidak diizinkan")
            if isinstance(node, ast.Constant) and isinstance(node.value, str):
                value = node.value
                for host in URL_RE.findall(value):
                    lowered = host.lower().strip("[]")
                    if lowered not in allowed_hosts:
                        findings.append(f"{relative}:{node.lineno}: URL ke host di luar manifest: {lowered}")
                if SENSITIVE_PATHS.search(value):
                    findings.append(f"{relative}:{node.lineno}: jalur sensitif disebut di kode")
    if allowed_hosts and not uses_network:
        findings.append("manifest.network meminta domain tetapi kode tidak memakai modul jaringan (izin berlebih)")
    return findings, third_party


LOCK_LINE = re.compile(r"^([A-Za-z0-9][A-Za-z0-9._-]*)==([A-Za-z0-9._+!-]+)((?:\s+--hash=sha256:[0-9a-f]{64})+)\s*(?:#\s*license:\s*(\S+))?$")


def parse_lock(text: str) -> tuple[list[dict[str, str]], list[str]]:
    joined = re.sub(r"\\\r?\n\s*", " ", text)
    items: list[dict[str, str]] = []
    problems: list[str] = []
    for number, raw in enumerate(joined.splitlines(), start=1):
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        match = LOCK_LINE.match(line)
        if not match:
            problems.append(f"requirements.lock baris {number}: harus 'paket==versi --hash=sha256:... # license: SPDX'")
            continue
        license_id = match.group(4) or ""
        if license_id not in ALLOWED_LICENSES:
            problems.append(f"requirements.lock {match.group(1)}: lisensi {license_id or '(tidak dinyatakan)'} tidak ada di daftar yang diizinkan")
        items.append({"name": match.group(1).lower(), "version": match.group(2), "license": license_id})
    return items, problems


def gate_code(root: Path, manifest: dict[str, Any]) -> GateResult:
    findings, _third_party = analyze_python(root, manifest)
    return _result("code", findings)


def gate_tests(root: Path) -> GateResult:
    """Tool wajib membawa tes sendiri (``tests/test_*.py``); dijalankan di kontainer pada tahap ``uji-fungsi``."""
    tests = root / "tests"
    found = sorted(tests.glob("test_*.py")) if tests.is_dir() else []
    return _result("tests", [] if found else ["tests/test_*.py tidak ada: tool wajib membawa tes"])


def gate_dependencies(root: Path, manifest: dict[str, Any]) -> GateResult:
    _findings, third_party = analyze_python(root, manifest)
    lock = root / "requirements.lock"
    if not lock.is_file():
        if not third_party:
            return GateResult("dependencies", True, [])
        note = "9.6a hanya mendukung pustaka standar" if STDLIB_ONLY else "requirements.lock wajib bila ada pustaka pihak ketiga"
        return GateResult("dependencies", False, [f"{note} ({', '.join(sorted(third_party)[:6])})"])
    items, problems = parse_lock(lock.read_text(encoding="utf-8"))
    if STDLIB_ONLY and third_party:
        problems.append("9.6a hanya mendukung pustaka standar (pustaka pihak ketiga: " + ", ".join(sorted(third_party)[:6]) + ")")
    if not items and third_party:
        problems.append("requirements.lock kosong padahal ada pustaka pihak ketiga")
    return _result("dependencies", problems)


# --- skill ---------------------------------------------------------------------------------------------------------


def gate_skill(root: Path) -> GateResult:
    import skill_format

    report = skill_format.validate_skill_dir(root)
    findings = list(report.errors)
    if report.ok:
        if report.requested_tools:
            findings.append("skill otomatis tidak boleh meminta izin (allowed-tools): " + ", ".join(report.requested_tools))
        if (root / "scripts").exists():
            findings.append("skill dengan scripts/ diperlakukan sebagai tool: ajukan sebagai tool")
    return _result("skill", findings)


# --- rangkaian -----------------------------------------------------------------------------------------------------


def run_static_gates(candidate_dir: Path, kind: str, *, taken_names: Iterable[str] = (), name: Optional[str] = None) -> GateReport:
    """Jalankan semua gerbang statis. Tidak berhenti di kegagalan pertama supaya laporan lengkap; ``passed`` butuh semuanya lulus."""
    root = Path(candidate_dir)
    report = GateReport()
    if not root.is_dir():
        report.results.append(GateResult("layout", False, ["folder kandidat tidak ada"]))
        return report
    layout = gate_layout(root)
    report.results.append(layout)
    if not layout.passed:
        return report  # isi yang tidak aman untuk dibaca (symlink, biner) tidak dipindai lebih jauh
    if kind == "skill":
        report.results.append(gate_skill(root))
        declared = name or root.name
    elif kind == "tool":
        manifest_result, manifest = gate_manifest(root)
        report.results.append(manifest_result)
        declared = name or str((manifest or {}).get("name", ""))
        if manifest is not None and manifest_result.passed:
            report.results.append(gate_code(root, manifest))
            report.results.append(gate_dependencies(root, manifest))
            report.results.append(gate_tests(root))
    else:
        report.results.append(GateResult("layout", False, [f"jenis tidak dikenal: {kind}"]))
        return report
    report.results.append(gate_name(declared, taken_names))
    report.results.append(gate_secrets(root))
    report.results.append(gate_injection(root))
    return report


SYNTAX_COMMAND = (
    "python -B -c 'import ast, pathlib; [ast.parse(p.read_text(encoding=\"utf-8\"), str(p)) for p in pathlib.Path(\"/workspace\").rglob(\"*.py\")]; print(\"sintaks-ok\")'"
)
IMPORT_COMMAND = (
    "python -B -c 'import importlib.util, sys; sys.path.insert(0, \"/workspace\"); "
    "spec = importlib.util.spec_from_file_location(\"kandidat\", \"/workspace/{entry}\"); module = importlib.util.module_from_spec(spec); "
    "sys.modules[\"kandidat\"] = module; spec.loader.exec_module(module); print(\"impor-ok\")'"
)


def run_container_gate(candidate_dir: Path, executor: Any = None, entry: Optional[str] = None, smoke_import: bool = False) -> GateResult:
    """Uji di kontainer tanpa jaringan, non-root, read-only: sintaks semua .py, dan (``smoke_import``) impor modul ``entry``.

    Impor menjalankan kode tingkat-modul kandidat, jadi hanya dilakukan di kontainer ini dan hanya bila tak ada pustaka pihak ketiga (image
    polos tidak memilikinya; uji dengan dependensi dikerjakan di 9.6). Docker tidak tersedia = GAGAL dengan penanda ``unavailable``.
    """
    import executor as host_executor

    runner = executor or host_executor.DockerExecutor(network=False)
    commands = [("sintaks-ok", SYNTAX_COMMAND)]
    if smoke_import and entry:
        commands.append(("impor-ok", IMPORT_COMMAND.format(entry=entry)))
    for marker, command in commands:
        try:
            result = runner.run(command, Path(candidate_dir), timeout=120, writable=False)
        except host_executor.ExecutorError as exc:
            return GateResult("kontainer", False, [f"unavailable: {exc}"])
        if result.timed_out or result.exit_code != 0 or marker not in result.stdout:
            detail = " ".join((result.stderr or result.stdout or "gagal").split())[:300]
            return GateResult("kontainer", False, [f"uji di kontainer gagal ({marker}): {detail}"])
    return GateResult("kontainer", True, [])
