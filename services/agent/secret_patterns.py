"""Pola rahasia dan nama rahasia milik Works (15.13-b): modul netral yang boleh diimpor siapa pun.

``supervisor/`` tidak boleh diimpor modul di luarnya (``test_supervisor_registry``), jadi pola yang dipakai gerbang kandidat, impor skill, dan
pendaftaran server MCP tinggal di sini; ``supervisor.gates`` mengimpornya kembali dengan nama lama.
"""

from __future__ import annotations

import re
from typing import Iterable, Optional

import secret_store

# Kunci milik Works yang tidak boleh dipetakan ke proses pihak ketiga. GITHUB_TOKEN dan sejenisnya sengaja TIDAK di sini
# (server MCP yang sah memerlukannya); itu hanya dilarang untuk tool buatan agent (``EXTRA_DENIED_ENV``).
WORKS_SECRET_ENV = frozenset({"GEMINI_API_KEY", "GROQ_API_KEY", "TAVILY_API_KEY", "BRAVE_API_KEY", "ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "CLAUDE_CODE_OAUTH_TOKEN", "TELEGRAM_BOT_TOKEN", "WORKS_API_TOKEN", "GMAIL_OAUTH_CLIENT_ID", "GMAIL_OAUTH_CLIENT_SECRET", "GMAIL_REFRESH_TOKEN", "DRIVE_REFRESH_TOKEN", "GOOGLE_PICKER_API_KEY", "FILE_URI_SIGNING_SECRET", "API_TOKEN", "WEBPUSH_VAPID_PRIVATE"})  # AB-12-03 + 25d.5a: rahasia Gmail/Drive milik Works tidak boleh dipetakan ke proses pihak ketiga (GOOGLE_OAUTH_CLIENT_* dipakai workspace-mcp terpisah)
WORKS_ENV_PREFIXES = ("WORKS_", "DRIVE_", "GOOGLE_DRIVE_", "GOOGLE_PICKER_")
EXTRA_DENIED_ENV = {"GITHUB_TOKEN", "GH_TOKEN", "AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY", "AWS_SESSION_TOKEN", "OPENAI_API_KEY", "ANTHROPIC_API_KEY", "CLAUDE_CODE_OAUTH_TOKEN", "WORKS_API_TOKEN", "TELEGRAM_BOT_TOKEN"}

# 35.9 B5: redact_secrets (penyensor prompt) tidak mengenal dua bentuk ini; ``mask_credentials`` memakainya untuk berkas yang dibagikan.
# Sandi yang diawali $ < { * [ adalah variabel atau contoh, bukan rahasia.
_CREDENTIAL_PATTERNS = (
    ("token bot Telegram", re.compile(r"(?<!\d)\d{8,10}:[A-Za-z0-9_\-]{35}(?![A-Za-z0-9_\-])")),
    ("sandi di alamat", re.compile(r"""\b[A-Za-z][A-Za-z0-9+.\-]*://[^\s/?#:@'"]*:(?P<value>(?![$<{*\[])[^\s/?#'"]+)@""")),
)

SECRET_PATTERNS = _CREDENTIAL_PATTERNS + (
    ("kunci privat", re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----")),
    ("kunci API berawalan", re.compile(r"\b(AIza[0-9A-Za-z_\-]{30,}|sk-ant-[A-Za-z0-9_\-]{20,}|sk-[A-Za-z0-9]{32,}|gsk_[A-Za-z0-9]{30,}|ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|AKIA[0-9A-Z]{16}|xox[baprs]-[A-Za-z0-9\-]{10,}|AQ\.[A-Za-z0-9_\-]{30,})")),
    ("JWT", re.compile(r"\beyJ[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}")),
    ("bearer", re.compile(r"(?i)\bbearer\s+[A-Za-z0-9._~+/=\-]{20,}")),
    ("nilai rahasia literal", re.compile(r"(?i)\b(api[_-]?key|secret|token|passwd|password)\b[\"']?\s*[:=]\s*[\"'](?P<value>[^\"'\s]{12,})[\"']")),
)

# Hanya untuk impor skill (``allow_placeholders=True``): bentuk YAML/env tanpa kutip yang dulu ditangkap penyensor prompt. Nilai harus
# memuat huruf DAN angka agar kalimat biasa ("token: required_for_authentication") tidak terkena. Gerbang supervisor tidak memakainya.
LOOSE_PATTERNS = (
    ("nilai rahasia tanpa kutip", re.compile(r"(?i)\b(api[_-]?key|secret|token|passwd|password)\b\s*[:=]\s*(?P<value>[A-Za-z0-9_\-./+=]{16,})\s*$")),
    # Awalan kunci yang dikenali penyensor prompt tetapi tidak oleh pola ketat gerbang (sk-proj-…, gho_…, tvly-…, sb_secret_…, re_…).
    ("kunci API berawalan (longgar)", re.compile(r"\b(?P<value>sk-[A-Za-z0-9_\-]{16,}|gh[pousr]_[A-Za-z0-9]{30,}|tvly-[A-Za-z0-9_\-]{16,}|sb_(?:secret|publishable)_[A-Za-z0-9_\-]{16,}|re_[A-Za-z0-9]{8,}_[A-Za-z0-9]{8,})")),
)

_PLACEHOLDER_MARKERS = ("your", "example", "changeme", "placeholder", "dummy", "redacted", "insert", "replace", "sample", "<", ">", "${", "{{", "xxxx", "****", "....")


def is_placeholder(value: str) -> bool:
    """Nilai contoh di dokumentasi (``your-api-key-here``, ``<token>``, ``${TOKEN}``, ``xxxxxxxx``), bukan rahasia."""
    lowered = value.lower()
    if any(marker in lowered for marker in _PLACEHOLDER_MARKERS):
        return True
    return len(set(lowered)) <= 2


def _mixed(value: str) -> bool:
    return any(char.isdigit() for char in value) and any(char.isalpha() for char in value)


def find_secrets(text: str, *, allow_placeholders: bool = False) -> list[tuple[int, str]]:
    """``[(nomor baris, label)]`` untuk nilai berbentuk rahasia. Tidak pernah mengembalikan nilainya. Tidak bergantung pada
    ``AI_SECRET_REDACTION_ENABLED`` (itu penyensor prompt, bukan detektor)."""
    patterns = SECRET_PATTERNS + (LOOSE_PATTERNS if allow_placeholders else ())
    findings: list[tuple[int, str]] = []
    for number, line in enumerate(text.splitlines(), start=1):
        for label, pattern in patterns:
            match = pattern.search(line)
            if match is None:
                continue
            if allow_placeholders and "value" in pattern.groupindex:
                value = match.group("value")
                if is_placeholder(value) or (label == LOOSE_PATTERNS[0][0] and not _mixed(value)):
                    continue
            findings.append((number, label))
            break
    return findings


def mask_credentials(text: str) -> str:
    """Ganti token bot Telegram dan sandi di alamat dengan ``[REDACTED]``; sisa teks utuh."""
    for _label, pattern in _CREDENTIAL_PATTERNS:

        def mask(match: re.Match) -> str:
            if "value" not in match.re.groupindex:
                return "[REDACTED]"
            whole, offset = match.group(0), match.start()
            return whole[: match.start("value") - offset] + "[REDACTED]" + whole[match.end("value") - offset :]

        text = pattern.sub(mask, text)
    return text


def works_secret_names() -> set[str]:
    """Nama variabel (huruf besar) yang menunjuk rahasia aplikasi."""
    return {name.upper() for name in secret_store.KNOWN_SECRETS} | set(WORKS_SECRET_ENV)


def denied_ref_reason(ref: object) -> Optional[str]:
    """Alasan penolakan bila ``ref`` (``env:NAMA`` / ``secret:nama``) menunjuk rahasia Works; None bila boleh."""
    text = str(ref or "")
    if text.startswith("env:"):
        name = text[4:].strip()  # ``secret_store.resolve_env`` memangkas spasi lalu mencari rahasia GUI; tanpa ini ``env: GEMINI_API_KEY`` lolos
    elif text.startswith("secret:"):
        name = text[7:].strip()
    else:
        return None
    upper = name.upper()
    if upper in works_secret_names() or upper.startswith(WORKS_ENV_PREFIXES):
        return f"{name} is an application secret and cannot be mapped to a third-party server"
    return None


def denied_env_refs(env_refs: Optional[dict]) -> dict[str, str]:
    """``{NAMA: alasan}`` untuk setiap pemetaan terlarang."""
    return {str(name): reason for name, ref in (env_refs or {}).items() if (reason := denied_ref_reason(ref))}


def secret_values_in(values: Iterable[Optional[str]], minimum: int = 6) -> list[str]:
    """Nilai yang cukup panjang untuk disamarkan tanpa merusak teks biasa."""
    return [value for value in values if isinstance(value, str) and len(value) >= minimum]
