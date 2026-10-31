"""Redaksi credential deterministik di sisi input sebelum teks dikirim ke model.

Tujuan: model tidak pernah melihat nilai secret yang tertempel pengguna (token Bearer,
API key, password, private key), sehingga tidak mungkin menyalinnya ke jawaban.
Fungsi ini hanya mengganti NILAI; nama field/jenis credential dipertahankan supaya
model masih bisa menyebut jenis dan lokasinya ("token Bearer di header Authorization").

Sengaja konservatif: pola generik `nama: nilai` hanya dianggap secret bila nilai
berbentuk secret (>= 8 karakter dan mengandung digit/simbol, atau >= 20 karakter),
supaya kalimat biasa seperti "password: harus kuat" tidak disensor.
Rollback: AI_SECRET_REDACTION_ENABLED=false.
"""

from __future__ import annotations

import os
import re

REDACTED = "[REDACTED]"

_BEARER_RE = re.compile(r"(?i)\b(bearer)(\s+)([A-Za-z0-9._~+/=\-]{8,})")
_PRIVATE_KEY_BEGIN_RE = re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----")
_PRIVATE_KEY_END_RE = re.compile(r"-----END [A-Z ]*PRIVATE KEY-----")


def _redact_private_keys(text: str) -> str:
    """AB-12-02/E-08: sensor dari BEGIN sampai END; bila END hilang, sampai akhir teks (jangan bocorkan isi kunci terpotong).
    Pencarian maju satu kali per blok (tanpa `[\\s\\S]*?` yang kuadratik pada ribuan BEGIN tanpa END)."""
    out: list[str] = []
    pos = 0
    while True:
        begin = _PRIVATE_KEY_BEGIN_RE.search(text, pos)
        if begin is None:
            out.append(text[pos:])
            return "".join(out)
        out.append(text[pos:begin.start()])
        end = _PRIVATE_KEY_END_RE.search(text, begin.end())
        out.append(REDACTED)
        if end is None:
            return "".join(out)
        pos = end.end()
_JWT_RE = re.compile(r"\beyJ[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}")
_PREFIXED_KEY_RE = re.compile(
    r"\b(?:sk-[A-Za-z0-9_\-]{16,}|AIza[0-9A-Za-z_\-]{30,}|gh[pousr]_[A-Za-z0-9]{30,}|gsk_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}"
    r"|xox[baprs]-[A-Za-z0-9\-]{10,}|AKIA[0-9A-Z]{16}"
    # Format kunci layanan yang dipakai proyek (Phase 265): Google `AQ.`, Tavily, penyedia `sb_*`, Resend.
    r"|AQ\.[A-Za-z0-9_\-]{20,}|tvly-[A-Za-z0-9_\-]{16,}|sb_(?:secret|publishable)_[A-Za-z0-9_\-]{16,}"
    r"|re_[A-Za-z0-9]{8,}_[A-Za-z0-9]{8,})"
)
_FIELD_NAMES = (
    r"password|passwd|pwd|kata[ _]?sandi|secret|client[_-]?secret|token|access[_-]?token|"
    r"refresh[_-]?token|api[_-]?key|apikey|access[_-]?key|private[_-]?key|authorization"
)
# AB-12-01: nama field boleh berkutip (JSON `"password": "..."`); skema `Authorization: Basic <kredensial>` ikut disamarkan.
_FIELD_VALUE_RE = re.compile(
    rf"(?i)(?<![A-Za-z0-9])({_FIELD_NAMES})([\"']?)(\s*[:=]\s*)([\"']?)([^\s\"',;]{{8,}})(\4)"
)
_AUTH_SCHEME_RE = re.compile(r"(?i)(authorization[\"']?\s*[:=]\s*[\"']?)(basic|digest|negotiate)(\s+)([A-Za-z0-9+/=._\-]{8,})")


def secret_redaction_enabled() -> bool:
    value = os.getenv("AI_SECRET_REDACTION_ENABLED", "true").strip().lower()
    return value not in {"0", "false", "no", "off"}


def _looks_like_secret(value: str) -> bool:
    if value.startswith("[REDACTED"):
        return False
    if len(value) >= 20:
        return True
    return len(value) >= 8 and bool(re.search(r"[\d_\-./+=!@#$%^&*]", value))


_SECRET_REF_RE = re.compile(r"^[a-z][a-z0-9_]{0,63}$")


def _is_secret_reference(name: str, sep: str, value: str) -> bool:
    """``secret:<nama>`` adalah ACUAN ke rahasia tersimpan (argumen ``secrets`` pada run_shell, Key reference), bukan nilainya.

    Hanya dikecualikan bila ``<nama>`` memang rahasia yang dikenal/tersimpan: tanpa itu model menerima ``secret:[REDACTED]`` dan tidak
    bisa memakai rahasia. Nama yang tidak dikenal tetap disamarkan (bisa saja nilai yang tertempel)."""
    if name.lower() != "secret" or sep != ":" or not _SECRET_REF_RE.match(value):
        return False
    try:
        import secret_store
        from store import db

        return value in secret_store.KNOWN_SECRETS or db.scalar("SELECT count(*) FROM secrets WHERE name = ?", (value,)) > 0
    except Exception:  # noqa: BLE001 - redaksi tidak boleh gagal; bila ragu, samarkan
        return False


def _field_sub(match: re.Match) -> str:
    name, name_quote, sep, quote, value, _ = match.groups()
    if not _looks_like_secret(value) or _is_secret_reference(name, sep, value):
        return match.group(0)
    return f"{name}{name_quote}{sep}{quote}{REDACTED}{quote}"


def redact_values(text: str, values: list[str]) -> str:
    """Ganti NILAI yang diketahui (rahasia yang disuntikkan ke proses) dan bentuk umum hasil olahannya: mentah, URL-encoded, base64, JSON-escaped.
    Tidak bergantung pada ``AI_SECRET_REDACTION_ENABLED``: ini jaminan, bukan heuristik."""
    if not text or not values:
        return text
    import base64
    import json
    import urllib.parse

    forms: set[str] = set()
    for value in values:
        if not value:
            continue
        raw = value.encode("utf-8")
        forms.update({
            value,
            urllib.parse.quote(value, safe=""),
            urllib.parse.quote(value),
            urllib.parse.quote_plus(value),
            json.dumps(value, ensure_ascii=False)[1:-1],
            base64.b64encode(raw).decode("ascii"),
            base64.urlsafe_b64encode(raw).decode("ascii"),
            base64.b64encode(raw).decode("ascii").rstrip("="),
            base64.urlsafe_b64encode(raw).decode("ascii").rstrip("="),
        })
    for form in sorted((f for f in forms if f), key=len, reverse=True):
        text = text.replace(form, REDACTED)
    return text


def redact_secrets(text: str) -> str:
    """Ganti nilai credential yang jelas dengan [REDACTED]; teks lain tidak diubah."""

    if not text or not secret_redaction_enabled():
        return text
    result = _redact_private_keys(text)
    result = _AUTH_SCHEME_RE.sub(lambda m: f"{m.group(1)}{m.group(2)}{m.group(3)}{REDACTED}", result)
    result = _BEARER_RE.sub(
        lambda m: f"{m.group(1)}{m.group(2)}{REDACTED}" if _looks_like_secret(m.group(3)) else m.group(0),
        result,
    )
    result = _JWT_RE.sub(REDACTED, result)
    result = _PREFIXED_KEY_RE.sub(REDACTED, result)
    result = _FIELD_VALUE_RE.sub(_field_sub, result)
    return result
