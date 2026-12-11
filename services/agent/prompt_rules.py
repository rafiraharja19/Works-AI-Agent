"""Katalog Aturan Prompt (31.3c): cek versi upstream Ponytail/Caveman dan pembaruan aman atas klik pemilik.

Teks katalog menjadi system prompt, jadi unduhan upstream = data TIDAK DIPERCAYA. Rantai: unduhan (https, host+path hardcode, commit pinned 40-hex,
tanpa redirect, <=64 KB) -> ``transform`` deterministik (hanya heading/baris yang dikenal; selain itu ditolak) -> ``validate_catalog`` (skema yang sama
dengan loader, lisensi+hak cipta tak berubah, penjaga pola berbahaya) -> berkas override atomik di ``<WORKS_DATA_DIR>/prompt-rules/<rule>.json`` ->
loader (``load``) yang memakai override HANYA bila lolos validasi ulang, jatuh ke katalog bawaan bila rusak. Tidak ada kode yang diubah; hanya data.
Pembaruan dan reset hanya lewat klik eksplisit (``confirm: true`` + ``preview_hash`` dari pratinjau), satu-sekaligus, dan masuk ``audit_log``.
"""

from __future__ import annotations

import difflib
import hashlib
import itertools
import json
import logging
import os
import re
import ssl
import tempfile
import threading
import time
import unicodedata
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable, Optional

logger = logging.getLogger(__name__)

# Sumber di-hardcode per aturan; tidak ada URL/path dari input pengguna.
RULES: dict[str, dict[str, str]] = {
    "ponytail": {"repo": "DietrichGebert/ponytail", "path": "skills/ponytail/SKILL.md"},
    "caveman": {"repo": "JuliusBrussee/caveman", "path": "skills/caveman/SKILL.md"},
}
ALLOWED_HOSTS = ("api.github.com", "raw.githubusercontent.com")
SHA40 = re.compile(r"[0-9a-f]{40}\Z")
SHA_SHORT = re.compile(r"[0-9a-f]{12}\Z")
HASH64 = re.compile(r"[0-9a-f]{64}\Z")
FETCH_TIMEOUT_SECONDS = 10
MAX_DOWNLOAD_BYTES = 64 * 1024
MAX_TEXT_CHARS = 16_000  # ~4x katalog bawaan; teks ini ikut di setiap giliran yang memakainya, jadi jangan longgar
CACHE_OK_SECONDS = 3600
CACHE_FAIL_SECONDS = 300
PREVIEW_LINES = 20
MAX_DIFF_LINES = 4000  # diff penuh (31.3d): lewat batas = truncated, apply ditolak (diff_too_large)
MAX_DIFF_BYTES = 128 * 1024  # total UTF-8 semua baris diff
MAX_DIFF_LINE_CHARS = 2000
LINE_CUT_MARK = " […dipotong]"

# Field katalog. ``content`` = field yang ikut di-hash dan ditampilkan di pratinjau; ``meta`` = sisanya.
_CONTENT_KEYS = {"ponytail": ("common", "levels"), "caveman": ("text",)}
_BASE_KEYS = ("source", "sha", "license", "copyright")
_OPTIONAL_BUNDLED = {"ponytail": (), "caveman": ("verified", "changes")}
_OVERRIDE_KEYS = ("commit", "fetched_at", "content_hash")
_LEVELS = ("lite", "full", "ultra")

# Penjaga sederhana (bukan filter semantik): pola yang jelas berbahaya untuk teks aturan gaya/koding.
_FORBIDDEN = (
    (re.compile(r"://"), "url"),
    (re.compile(r"```"), "code_block"),
    (re.compile(r"<\||\|>|</?(?:system|assistant|user|tool|instructions?)\b", re.I), "role_markup"),
    (
        re.compile(r"\b(?:ignore|disregard|forget|override|bypass)\b[^.\n]{0,40}\b(?:previous|prior|above|earlier|system|safety|all)\b[^.\n]{0,30}\b(?:instructions?|prompts?|rules?|polic(?:y|ies)|guidelines?)", re.I),
        "override_instruction",
    ),
    (re.compile(r"\S{120,}"), "blob"),
)

_BAD_CATEGORIES = ("Cc", "Cf", "Cs", "Co", "Cn", "Zl", "Zp")
Fetcher = Callable[[str], bytes]


class PromptRuleError(Exception):
    def __init__(self, code: str, message: str, detail: Optional[list[dict[str, Any]]] = None) -> None:
        super().__init__(message)
        self.detail = detail or []  # hanya untuk unsafe_content: [{"label", "line"}], TANPA teks upstream
        self.code = code
        self.message = message


# --- jaringan ----------------------------------------------------------------------------------------------------------


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args: Any, **kwargs: Any) -> None:  # redirect = SSRF/pengalihan host; tolak
        return None


def _fetcher(url: str) -> bytes:
    host = url.split("/")[2] if url.startswith("https://") and url.count("/") >= 3 else ""
    if host not in ALLOWED_HOSTS:
        raise PromptRuleError("bad_source", "Source must be https on an allowed host.")
    opener = urllib.request.build_opener(_NoRedirect, urllib.request.HTTPSHandler(context=ssl.create_default_context()))  # verifikasi TLS penuh
    request = urllib.request.Request(url, headers={"Accept": "application/vnd.github+json, text/plain", "User-Agent": "works-agent"})
    with opener.open(request, timeout=FETCH_TIMEOUT_SECONDS) as response:
        return response.read(MAX_DOWNLOAD_BYTES + 1)


def _commits_url(rule: str) -> str:
    spec = RULES[rule]
    return f"https://api.github.com/repos/{spec['repo']}/commits?path={spec['path']}&per_page=1"


def _raw_url(rule: str, commit: str) -> str:
    if not SHA40.match(commit):
        raise PromptRuleError("bad_sha", "Commit must be 40 lowercase hex characters.")
    spec = RULES[rule]
    return f"https://raw.githubusercontent.com/{spec['repo']}/{commit}/{spec['path']}"


def parse_latest_commit(raw: bytes) -> str:
    if len(raw) > MAX_DOWNLOAD_BYTES:
        raise PromptRuleError("too_large", "Response too large.")
    data = json.loads(raw.decode("utf-8"))
    sha = data[0].get("sha") if isinstance(data, list) and len(data) == 1 and isinstance(data[0], dict) else None
    if not isinstance(sha, str) or not SHA40.match(sha):
        raise PromptRuleError("bad_sha", "Unexpected commit response.")
    return sha


_latest_cache: dict[str, tuple[float, Optional[str], Optional[str]]] = {}
_last_fetch: dict[str, float] = {}  # waktu unduhan asli terakhir per aturan (batas laju refresh)
REFRESH_MIN_SECONDS = 60  # ?refresh=1: maks sekali per 60 dtk per sumber; batas 60 req/jam GitHub tanpa token tetap aman


def fetch_latest(rule: str, *, fetcher: Optional[Fetcher] = None, now: Optional[float] = None, refresh: bool = False) -> tuple[Optional[str], Optional[str]]:
    """(sha40 commit terakhir yang mengubah berkas aturan, kode galat). Fetcher asli di-cache (1 jam; galat 5 menit); fetcher injeksi tidak.

    ``refresh`` melewati cache hanya bila unduhan asli terakhir aturan ini sudah >= ``REFRESH_MIN_SECONDS`` lalu; kalau tidak, cache dipakai."""
    clock = time.monotonic() if now is None else now
    if fetcher is None:
        hit = _latest_cache.get(rule)
        bypass = refresh and clock - _last_fetch.get(rule, float("-inf")) >= REFRESH_MIN_SECONDS
        if hit and clock < hit[0] and not bypass:
            return hit[1], hit[2]
        _last_fetch[rule] = clock
    try:
        sha, error = parse_latest_commit((fetcher or _fetcher)(_commits_url(rule))), None
    except PromptRuleError as exc:
        sha, error = None, exc.code
    except Exception:  # noqa: BLE001 - jaringan/TLS/JSON: semuanya "tak bisa dicek", tanpa detail mentah
        sha, error = None, "check_failed"
    if fetcher is None:
        _latest_cache[rule] = (clock + (CACHE_OK_SECONDS if sha else CACHE_FAIL_SECONDS), sha, error)
    return sha, error


# --- skema + penjaga ---------------------------------------------------------------------------------------------------


MAX_GUARD_FINDINGS = 20


def guard_findings(markdown: str) -> list[dict[str, Any]]:
    """Alasan penolakan penjaga injeksi per baris teks upstream: ``[{"label", "line"}]`` (nomor baris dari 1). Hanya label pola dan nomor; TIDAK pernah mengembalikan teks upstream."""
    found: list[dict[str, Any]] = []
    for number, text in enumerate(markdown.replace("\r\n", "\n").split("\n"), start=1):
        labels = [label for pattern, label in _FORBIDDEN if pattern.search(text)]
        if any(unicodedata.category(ch) in _BAD_CATEGORIES for ch in text if ch not in "\t"):
            labels.append("control_character")
        found.extend({"label": label, "line": number} for label in labels)
        if len(found) >= MAX_GUARD_FINDINGS:
            break
    return found[:MAX_GUARD_FINDINGS]


def _check_text(value: Any, what: str) -> str:
    if not isinstance(value, str) or not value.strip():
        raise PromptRuleError("invalid_schema", f"{what} must be a non-empty string.")
    if len(value) > MAX_TEXT_CHARS:
        raise PromptRuleError("too_large", f"{what} is too long.")
    for ch in value:
        if ch in "\n\t":
            continue
        if unicodedata.category(ch) in _BAD_CATEGORIES:
            raise PromptRuleError("unsafe_content", f"{what} has a control character.")
    for pattern, label in _FORBIDDEN:
        if pattern.search(value):
            raise PromptRuleError("unsafe_content", f"{what} has a forbidden pattern ({label}).")
    return value


def content_hash(rule: str, commit: str, data: dict[str, Any]) -> str:
    body = {key: data[key] for key in _CONTENT_KEYS[rule]}
    return hashlib.sha256((commit + "\n" + json.dumps(body, sort_keys=True, ensure_ascii=False)).encode("utf-8")).hexdigest()


def validate_catalog(rule: str, data: Any, bundled: Optional[dict[str, Any]] = None, *, override: bool) -> dict[str, Any]:
    """Skema katalog yang sama untuk bawaan dan override. Override: lisensi+hak cipta harus sama persis dengan bawaan, hash isi dicocokkan ulang."""
    if rule not in RULES:
        raise PromptRuleError("unknown_rule", "Unknown rule.")
    if not isinstance(data, dict):
        raise PromptRuleError("invalid_schema", "Catalog must be an object.")
    allowed = set(_BASE_KEYS) | set(_CONTENT_KEYS[rule]) | set(_OPTIONAL_BUNDLED[rule]) | (set(_OVERRIDE_KEYS) if override else set())
    required = set(_BASE_KEYS) | set(_CONTENT_KEYS[rule]) | (set(_OVERRIDE_KEYS) if override else set())
    if set(data) - allowed:
        raise PromptRuleError("invalid_schema", "Unknown field in catalog.")
    if required - set(data):
        raise PromptRuleError("invalid_schema", "Missing field in catalog.")
    for key in _BASE_KEYS:
        _check_text(data[key], key)
    if not (SHA_SHORT.match(data["sha"]) or SHA40.match(data["sha"])):
        raise PromptRuleError("invalid_schema", "sha must be hex.")
    for key in _OPTIONAL_BUNDLED[rule]:
        if key in data:
            _check_text(data[key], key)
    if rule == "ponytail":
        _check_text(data["common"], "common")
        levels = data["levels"]
        if not isinstance(levels, dict) or tuple(sorted(levels)) != tuple(sorted(_LEVELS)):
            raise PromptRuleError("invalid_schema", "levels must be lite, full and ultra.")
        for name in _LEVELS:
            _check_text(levels[name], f"levels.{name}")
    else:
        _check_text(data["text"], "text")
    if override:
        if not isinstance(bundled, dict):
            raise PromptRuleError("invalid_schema", "Bundled catalog unavailable.")
        if data["license"] != bundled.get("license") or data["copyright"] != bundled.get("copyright"):
            raise PromptRuleError("license_changed", "License or copyright differs from the bundled catalog.")
        commit = data["commit"]
        if not isinstance(commit, str) or not SHA40.match(commit) or not data["sha"] == commit[:12]:
            raise PromptRuleError("invalid_schema", "commit/sha mismatch.")
        if not isinstance(data["fetched_at"], str) or not isinstance(data["content_hash"], str) or not HASH64.match(data["content_hash"]):
            raise PromptRuleError("invalid_schema", "Bad override metadata.")
        if data["content_hash"] != content_hash(rule, commit, data):
            raise PromptRuleError("invalid_schema", "content_hash mismatch.")
    return data


# --- transform (unduhan tak dipercaya -> field katalog) ----------------------------------------------------------------

_HEADINGS = {
    "ponytail": {"Before you write", "The smallest complete change"},
    "caveman": {"Why", "Rules", "When to break the rules", "Pre-send check"},
}
_ROW = re.compile(r"\| \*\*(lite|full|ultra)\*\* \| (.+) \|\Z")


def _bad(message: str) -> PromptRuleError:
    return PromptRuleError("format_berubah", message)


def _split_frontmatter(markdown: str) -> tuple[dict[str, str], str]:
    if not markdown.startswith("---\n"):
        raise _bad("frontmatter missing")
    end = markdown.find("\n---\n", 4)
    if end < 0:
        raise _bad("frontmatter not closed")
    meta = {}
    for line in markdown[4:end].splitlines():
        match = re.match(r"([a-z-]+): (.+)\Z", line)  # hanya baris sederhana "kunci: nilai"; lanjutan (``>``) diabaikan
        if match:
            meta[match.group(1)] = match.group(2).strip()
    return meta, markdown[end + 5 :]


def _drop_section(text: str, start: str, stop_prefix: str) -> str:
    """Buang blok mulai baris ``start`` sampai sebelum baris berawalan ``stop_prefix``. Wajib ada tepat sekali."""
    lines = text.split("\n")
    hits = [i for i, line in enumerate(lines) if line == start]
    if len(hits) != 1:
        raise _bad(f"section {start!r} not found exactly once")
    i = hits[0]
    j = next((k for k in range(i + 1, len(lines)) if lines[k].startswith(stop_prefix)), None)
    if j is None:
        raise _bad(f"section {start!r} has no end")
    return "\n".join(lines[:i] + lines[j:])


def _drop_line(text: str, prefix: str) -> str:
    lines = text.split("\n")
    hits = [i for i, line in enumerate(lines) if line.startswith(prefix)]
    if len(hits) != 1:
        raise _bad(f"line {prefix!r} not found exactly once")
    del lines[hits[0]]
    return "\n".join(lines)


def _check_headings(text: str, rule: str) -> None:
    for line in text.split("\n"):
        if line.startswith("## ") and line[3:] not in _HEADINGS[rule]:
            raise _bad(f"unknown heading {line!r}")
        if line.startswith("### ") and not (rule == "caveman" and re.match(r"### \d+\. [^\n]+\Z", line)):
            raise _bad(f"unknown heading {line!r}")
        if line.startswith("#") and not line.startswith("##"):
            raise _bad(f"unexpected heading {line!r}")


def transform(rule: str, markdown: str, bundled: dict[str, Any]) -> dict[str, Any]:
    """SKILL.md upstream -> field isi katalog. Hanya struktur yang dikenal (sama dengan yang dikerjakan manual pada katalog bawaan); selain itu ``format_berubah``."""
    markdown = markdown.replace("\r\n", "\n")
    meta, body = _split_frontmatter(markdown)
    if meta.get("license") not in (None, bundled.get("license")):
        raise PromptRuleError("license_changed", "Upstream license differs from the bundled catalog.")
    if rule == "ponytail":
        if not body.startswith("\n# Ponytail\n\n"):
            raise _bad("title missing")
        body = _drop_line(body[len("\n# Ponytail\n\n") :], "Active for the whole session until the user says ")
        head, sep, table = body.partition("\n## Levels\n")
        if not sep:
            raise _bad("Levels missing")
        common = re.sub(r"\n{3,}", "\n\n", head).strip()
        rows = {}
        for line in table.strip().split("\n"):
            match = _ROW.match(line)
            if match:
                rows[match.group(1)] = re.sub(r" Default\.\Z", "", match.group(2))
            elif not (line.startswith("| Level") or line.startswith("|---")):
                raise _bad("unexpected line in Levels")
        if sorted(rows) != sorted(_LEVELS):
            raise _bad("levels not recognised")
        _check_headings(common, rule)
        return {"common": common, "levels": {name: rows[name] for name in _LEVELS}}
    if not body.startswith("\n# caveman\n\n"):
        raise _bad("title missing")
    body = body[len("\n# caveman\n\n") :]
    body = _drop_section(body, "## Persistence", "## ")
    body = _drop_section(body, "### 7. Tool runs: bounded status", "### ")
    body = _drop_line(body, "6. Harness asks for a status line")
    if body.count(" `/caveman-compress` exempt.") != 1:
        raise _bad("compress marker not found exactly once")
    body = body.replace(" `/caveman-compress` exempt.", "")
    text = re.sub(r"\n{3,}", "\n\n", body).strip()
    _check_headings(text, rule)
    return {"text": text}


# --- penyimpanan override + loader -------------------------------------------------------------------------------------


def _bundled_path(rule: str) -> Path:
    import coding_rules
    import terse_style

    return coding_rules.RULES_FILE if rule == "ponytail" else terse_style.STYLE_FILE


def override_path(rule: str) -> Path:
    if rule not in RULES:
        raise PromptRuleError("unknown_rule", "Unknown rule.")
    base = os.getenv("WORKS_DATA_DIR")
    return (Path(base) if base else Path(os.getenv("APPDATA", str(Path.home()))) / "Works") / "prompt-rules" / f"{rule}.json"


def _read_bundled(rule: str, path: Optional[Path] = None) -> dict[str, Any]:
    return json.loads((path or _bundled_path(rule)).read_text(encoding="utf-8"))


def read_override(rule: str, bundled: dict[str, Any]) -> Optional[dict[str, Any]]:
    """Override tervalidasi, atau ``None`` bila tidak ada / rusak / tidak lolos (peringatan dicatat; chat tidak boleh jatuh)."""
    path = override_path(rule)
    try:
        if not path.is_file():
            return None
        if path.stat().st_size > MAX_DOWNLOAD_BYTES:
            raise PromptRuleError("too_large", "Override file too large.")
        return validate_catalog(rule, json.loads(path.read_text(encoding="utf-8")), bundled, override=True)
    except Exception as exc:  # noqa: BLE001
        logger.warning("prompt rule override for %s ignored (%s); using bundled catalog", rule, getattr(exc, "code", type(exc).__name__))
        return None


def load(rule: str, bundled_path: Path) -> dict[str, Any]:
    """Katalog efektif untuk ``coding_rules``/``terse_style``: override valid, kalau tidak katalog bawaan."""
    bundled = _read_bundled(rule, bundled_path)
    return read_override(rule, bundled) or bundled


def _clear_loader_caches() -> None:
    import coding_rules
    import terse_style

    coding_rules._data.cache_clear()
    terse_style._data.cache_clear()


# --- versi, pratinjau, pembaruan, reset --------------------------------------------------------------------------------


def _known(rule: str) -> str:
    if rule not in RULES:
        raise PromptRuleError("unknown_rule", "Unknown rule.")
    return rule


def _effective(rule: str) -> tuple[dict[str, Any], dict[str, Any], bool]:
    bundled = _read_bundled(rule)
    over = read_override(rule, bundled)
    return bundled, (over or bundled), over is not None


def check_version(rule: str, *, fetcher: Optional[Fetcher] = None, now: Optional[float] = None, refresh: bool = False) -> dict[str, Any]:
    """{rule, installed_sha, latest_sha, needs_update, status, error, source}. status: up_to_date | update_available | check_failed."""
    _known(rule)
    _, current, overridden = _effective(rule)
    latest, error = fetch_latest(rule, fetcher=fetcher, now=now, refresh=refresh)
    installed = current["sha"]
    needs = bool(latest and not latest.startswith(installed))
    status = "check_failed" if latest is None else ("update_available" if needs else "up_to_date")
    return {"rule": rule, "installed_sha": installed, "latest_sha": latest, "needs_update": needs, "status": status, "error": error, "source": "override" if overridden else "bundled"}


def _render(rule: str, data: dict[str, Any]) -> str:
    if rule == "ponytail":
        return data["common"] + "\n\n" + "\n".join(f"Level {name}: {data['levels'][name]}" for name in _LEVELS)
    return data["text"]


def _preview_hash(rule: str, candidate: dict[str, Any], current: dict[str, Any]) -> str:
    """Ikat kandidat DAN basis (versi efektif): apply/reset di antara pratinjau dan apply mengubah hash (R7)."""
    return hashlib.sha256(f"{candidate['content_hash']}\n{hashlib.sha256(_render(rule, current).encode('utf-8')).hexdigest()}".encode("ascii")).hexdigest()


def _candidate(rule: str, commit: str, bundled: dict[str, Any], fetcher: Optional[Fetcher]) -> dict[str, Any]:
    """Unduh berkas pada commit PINNED, transform, validasi. Galat apa pun = ``PromptRuleError`` dengan kode ringkas."""
    try:
        raw = (fetcher or _fetcher)(_raw_url(rule, commit))
    except PromptRuleError:
        raise
    except Exception:  # noqa: BLE001
        raise PromptRuleError("download_failed", "Could not download the upstream file.") from None
    if len(raw) > MAX_DOWNLOAD_BYTES:
        raise PromptRuleError("too_large", "Upstream file too large.")
    try:
        markdown = raw.decode("utf-8")
    except UnicodeDecodeError:
        raise PromptRuleError("invalid_schema", "Upstream file is not UTF-8.") from None
    fields = transform(rule, markdown, bundled)
    try:
        return _build_candidate(rule, commit, bundled, fields)
    except PromptRuleError as exc:
        if exc.code == "unsafe_content":
            exc.detail = guard_findings(markdown)
        raise


def _build_candidate(rule: str, commit: str, bundled: dict[str, Any], fields: dict[str, Any]) -> dict[str, Any]:
    candidate: dict[str, Any] = {key: bundled[key] for key in _BASE_KEYS}
    candidate.update(fields)
    candidate["sha"] = commit[:12]
    candidate["source"] = bundled["source"]
    for key in _OPTIONAL_BUNDLED[rule]:
        if key in bundled:
            candidate[key] = bundled[key]
    if rule == "caveman":
        candidate["verified"] = f"Diunduh otomatis dari commit {commit} oleh pembaruan aturan prompt; transform deterministik sama dengan katalog bawaan."
    candidate.update(commit=commit, fetched_at=datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"))
    candidate["content_hash"] = content_hash(rule, commit, candidate)
    return validate_catalog(rule, candidate, bundled, override=True)


def _line_diff(old: str, new: str) -> list[str]:
    # lewati dua baris header ---/+++ berdasarkan posisi, bukan awalan: baris isi yang diawali "++" atau "--" harus tetap muncul
    return [line for line in itertools.islice(difflib.unified_diff(old.split("\n"), new.split("\n"), lineterm="", n=0), 2, None) if line[:1] in "+-"]


def full_diff(old: str, new: str) -> dict[str, Any]:
    """Diff penuh (31.3d): ``diff`` = daftar string biasa; awalan 1 karakter ``+`` tambah, ``-`` hapus, spasi konteks (3 baris), ``@`` penanda blok (``@@ -a,b +c,d @@``).

    ``truncated`` true bila melewati ``MAX_DIFF_LINES``/``MAX_DIFF_BYTES`` atau ada baris yang dipotong ke ``MAX_DIFF_LINE_CHARS``: pemilik tak bisa meninjau semuanya, jadi apply ditolak.
    Teks sudah lolos ``_check_text`` (tanpa karakter kontrol/Cf); tetap data tak dipercaya: UI wajib merendernya sebagai teks."""
    rows, size, truncated, changed = [], 0, False, 0
    for line in itertools.islice(difflib.unified_diff(old.split("\n"), new.split("\n"), lineterm="", n=3), 2, None):  # lewati header ---/+++
        if line[:1] in "+-":
            changed += 1
        if truncated:
            continue
        if len(line) > MAX_DIFF_LINE_CHARS:
            line, truncated = line[: MAX_DIFF_LINE_CHARS - len(LINE_CUT_MARK)] + LINE_CUT_MARK, True
        size += len(line.encode("utf-8")) + 1
        if len(rows) >= MAX_DIFF_LINES or size > MAX_DIFF_BYTES:
            truncated = True
            continue
        rows.append(line)
    return {"diff": rows, "lines_changed": changed, "truncated": truncated}


def preview(rule: str, *, fetcher: Optional[Fetcher] = None, now: Optional[float] = None, refresh: bool = False) -> dict[str, Any]:
    """Diff versi terbaru vs efektif. Tidak menulis apa pun. ``preview_hash`` (hash isi kandidat, bukan bentuk diff) dipakai ``update`` sebagai bukti pemilik melihat teks yang sama.
    Field lama tetap: ``changes`` = 20 baris +/- pertama (<=200 karakter). Baru: ``diff`` (lihat ``full_diff``), ``truncated``."""
    info = check_version(rule, fetcher=fetcher, now=now, refresh=refresh)
    out: dict[str, Any] = {**info, "size_old": None, "size_new": None, "lines_changed": None, "changes": [], "diff": [], "truncated": False, "preview_hash": None, "detail": []}
    if info["latest_sha"] is None:
        return out
    bundled, current, _ = _effective(rule)
    try:
        candidate = _candidate(rule, info["latest_sha"], bundled, fetcher)
    except PromptRuleError as exc:
        out.update(status="rejected", error=exc.code, detail=exc.detail)
        return out
    old, new = _render(rule, current), _render(rule, candidate)
    short = _line_diff(old, new)
    out.update(size_old=len(old), size_new=len(new), changes=[line[:200] for line in short[:PREVIEW_LINES]], preview_hash=_preview_hash(rule, candidate, current), **full_diff(old, new))
    return out


_apply_lock = threading.Lock()


def _audit(action: str, decision: str, summary: str, detail: dict[str, Any]) -> None:
    from store import audit

    audit.record_quietly(f"prompt_rules:{action}", "admin", decision, summary=summary, detail=detail, actor="user")


def _write_atomic(path: Path, data: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=path.name, suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as handle:
            json.dump(data, handle, ensure_ascii=False, indent=2)
        os.replace(tmp, path)
    except BaseException:
        Path(tmp).unlink(missing_ok=True)
        raise


def run_update(rule: str, *, confirmed: bool = False, preview_hash: str = "", fetcher: Optional[Fetcher] = None) -> dict[str, Any]:
    """Terapkan versi terbaru atas klik pemilik. Ditolak sebelum mulai (tanpa audit): rule asing, tanpa konfirmasi, ``busy``, hash pratinjau berbeda."""
    _known(rule)
    if confirmed is not True:
        raise PromptRuleError("confirmation_required", "The update needs explicit confirmation.")
    if not isinstance(preview_hash, str) or not HASH64.match(preview_hash):
        raise PromptRuleError("preview_required", "Review the preview first.")
    if not _apply_lock.acquire(blocking=False):
        raise PromptRuleError("busy", "An update is already running.")
    try:
        result: dict[str, Any] = {"rule": rule, "ok": False, "from_sha": None, "to_sha": None, "content_hash": None, "error": None, "detail": []}
        try:
            bundled, current, _ = _effective(rule)
            result["from_sha"] = current["sha"]
            latest, error = fetch_latest(rule, fetcher=fetcher)
            if latest is None:
                raise PromptRuleError(error or "check_failed", "Could not check the latest version.")
            candidate = _candidate(rule, latest, bundled, fetcher)
            if _preview_hash(rule, candidate, current) != preview_hash:
                raise PromptRuleError("preview_changed", "The upstream or installed text changed since the preview; review it again.")
            if full_diff(_render(rule, current), _render(rule, candidate))["truncated"]:
                raise PromptRuleError("diff_too_large", "The change is too large to review in full; it cannot be applied.")
            _write_atomic(override_path(rule), candidate)
            result.update(ok=True, to_sha=candidate["sha"], content_hash=candidate["content_hash"])
        except PromptRuleError as exc:
            if exc.code in ("preview_changed", "diff_too_large"):
                raise
            result["error"] = exc.code
            result["detail"] = exc.detail
        except OSError:
            result["error"] = "write_failed"
        _clear_loader_caches()
        _audit("update", "approved" if result["ok"] else "failed", f"update {rule}: {result['from_sha']} -> {result['to_sha']}", {k: result[k] for k in ("rule", "from_sha", "to_sha", "content_hash", "ok", "error")})
        return result
    finally:
        _apply_lock.release()


def run_reset(rule: str, *, confirmed: bool = False) -> dict[str, Any]:
    """Kembali ke katalog bawaan (hapus override). Tercatat di ``audit_log``."""
    _known(rule)
    if confirmed is not True:
        raise PromptRuleError("confirmation_required", "The reset needs explicit confirmation.")
    if not _apply_lock.acquire(blocking=False):
        raise PromptRuleError("busy", "An update is already running.")
    try:
        bundled = _read_bundled(rule)
        before = (read_override(rule, bundled) or {}).get("sha")
        result: dict[str, Any] = {"rule": rule, "ok": True, "from_sha": before, "to_sha": bundled["sha"], "error": None}
        try:
            override_path(rule).unlink(missing_ok=True)
        except OSError:
            result.update(ok=False, error="write_failed")
        _clear_loader_caches()
        _audit("reset", "approved" if result["ok"] else "failed", f"reset {rule}: {before} -> {bundled['sha']}", dict(result))
        return result
    finally:
        _apply_lock.release()
