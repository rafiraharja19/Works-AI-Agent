"""Brankas kredensial untuk browser (15.7-b).

Agent hanya menyebut NAMA entri; Works yang mengisi kolom di halaman, dan hanya bila halaman yang sedang terbuka berada di domain yang terikat pada entri.
Nilai dienkripsi dengan master key rahasia aplikasi (Windows Credential Manager), tidak pernah dikembalikan lewat API, dan tidak masuk prompt, log, atau audit.
Tabel ``vault_entries`` terpisah dari ``secrets``: entri brankas tidak bisa dirujuk sebagai ``secret:`` oleh server MCP atau plugin.
"""

from __future__ import annotations

import re
from typing import Any, Optional
from urllib.parse import urlsplit

import secret_store
from store import db

NAME_RE = re.compile(r"^[a-z][a-z0-9_-]{0,63}$")
DOMAIN_RE = re.compile(r"^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$")
MAX_VALUE_CHARS = 1024
MAX_ENTRIES = 50
LOCAL_HOSTS = frozenset({"localhost", "127.0.0.1"})  # satu-satunya host yang boleh memakai http (halaman login uji lokal)


class VaultError(Exception):
    """Kesalahan yang aman ditampilkan (tanpa nilai)."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code


def normalize_domain(text: str) -> str:
    raw = str(text or "").strip().lower()
    host = (urlsplit(raw if "://" in raw else f"//{raw}").hostname or "") if raw else ""
    if not host or not DOMAIN_RE.match(host) or "*" in raw or ("." not in host and host not in LOCAL_HOSTS):  # 21.6-3 (B-F14): host satu label (intranet) ditolak
        raise VaultError("bad_domain", "Enter one site, for example example.com. Wildcards are not allowed.")
    return host


def _check_name(name: str) -> str:
    if not isinstance(name, str) or not NAME_RE.match(name):
        raise VaultError("bad_name", "A vault name uses lowercase letters, digits, hyphens, or underscores (at most 64) and starts with a letter.")
    return name


def host_matches(host: str, domain: str) -> bool:
    return host == domain or host.endswith("." + domain)


def put(name: str, domain: str, value: str) -> dict[str, Any]:
    name = _check_name(name)
    domain = normalize_domain(domain)
    if not isinstance(value, str) or not value:
        raise VaultError("empty_value", "The value cannot be empty.")
    if len(value) > MAX_VALUE_CHARS:
        raise VaultError("value_too_long", f"The value is too long (at most {MAX_VALUE_CHARS} characters).")
    exists = bool(db.rows("SELECT 1 FROM vault_entries WHERE name = ?", (name,)))
    if not exists and db.scalar("SELECT count(*) FROM vault_entries") >= MAX_ENTRIES:
        raise VaultError("too_many", f"The vault holds at most {MAX_ENTRIES} entries.")
    try:
        token = secret_store.encrypt_text(value)
    except secret_store.SecretError as exc:
        raise VaultError("storage_unavailable", str(exc)) from None
    now = db.now_iso()
    db.execute(
        "INSERT INTO vault_entries (name, domain, ciphertext, created_at, updated_at) VALUES (?, ?, ?, ?, ?) "
        "ON CONFLICT (name) DO UPDATE SET domain = excluded.domain, ciphertext = excluded.ciphertext, updated_at = excluded.updated_at",
        (name, domain, token, now, now),
    )
    return public(name)


def public(name: str) -> dict[str, Any]:
    rows = db.rows("SELECT name, domain, created_at, updated_at, last_used_at FROM vault_entries WHERE name = ?", (name,))
    if not rows:
        raise VaultError("not_found", "No vault entry has that name.")
    return dict(rows[0])


def entries() -> list[dict[str, Any]]:
    """Nama dan domain saja; tidak pernah nilai."""
    return [dict(row) for row in db.rows("SELECT name, domain, created_at, updated_at, last_used_at FROM vault_entries ORDER BY name")]


def delete(name: str) -> bool:
    return db.execute("DELETE FROM vault_entries WHERE name = ?", (_check_name(name),)).rowcount > 0


def resolve_for(name: str, page_url: str) -> str:
    """Nilai entri ``name`` hanya bila ``page_url`` berada di domain yang terikat (https, atau http untuk host lokal). Selain itu VaultError."""
    rows = db.rows("SELECT domain, ciphertext FROM vault_entries WHERE name = ?", (_check_name(name),))
    if not rows:
        raise VaultError("not_found", "No vault entry has that name.")
    parts = urlsplit(str(page_url or ""))
    host = (parts.hostname or "").lower()
    secure = parts.scheme == "https" or (parts.scheme == "http" and host in LOCAL_HOSTS)
    if not host or not secure or not host_matches(host, rows[0]["domain"]):
        raise VaultError("domain_mismatch", f"This entry is only for {rows[0]['domain']}. The open page is not on that site, so nothing was filled.")
    value = secret_store.decrypt_text(rows[0]["ciphertext"])
    if value is None:
        raise VaultError("undecryptable", "This entry cannot be decrypted (the Windows key storage changed). Save it again.")
    db.execute("UPDATE vault_entries SET last_used_at = ? WHERE name = ?", (db.now_iso(), name))
    return value


def _variants(value: str) -> list[str]:
    """Nilai dan bentuk yang sering muncul di keluaran browser (isi permintaan form/JSON/HTML): URL-encoded, JSON-escaped, HTML-escaped."""
    import html
    import json
    from urllib.parse import quote, quote_plus

    forms = [value, quote(value, safe=""), quote_plus(value), json.dumps(value)[1:-1], html.escape(value, quote=True)]
    return list(dict.fromkeys(form for form in forms if form))


def secret_values() -> list[str]:
    """Semua nilai brankas (dan bentuk ter-encode-nya) untuk disamarkan dari keluaran tool; tidak pernah melempar."""
    values: list[str] = []
    try:
        for row in db.rows("SELECT ciphertext FROM vault_entries"):
            value = secret_store.decrypt_text(row["ciphertext"])
            if value:
                values.extend(_variants(value))
    except Exception:  # noqa: BLE001 - samaran gagal tidak boleh memutus panggilan; nilai tak terbaca tidak bisa bocor
        pass
    return values
