"""Rahasia per skill (Fase 19.4): nilai variabel lingkungan yang dibutuhkan skrip sebuah skill, diisi pemilik di UI dan disuntikkan HANYA ke sandbox ``run_skill_script``.

Pola yang sama dengan ``mcp_secrets.py``: nilai dienkripsi di brankas (``secret_store``) dengan nama ``skill_env_<hash(skill:variabel)>`` dan tidak pernah dikembalikan oleh API, ditulis ke audit, atau
sampai ke model. Aturan:

* **Hanya nama yang dideklarasikan.** Variabel harus ada di prasyarat skill (``requires.env`` dan sejenisnya, 19.3) atau di ``env_names`` item katalog yang disetujui. Nama lain ditolak.
* **Kunci Works ditolak.** Nama yang menunjuk rahasia aplikasi (``GEMINI_API_KEY``, awalan ``WORKS_`` dsb.) dan variabel dasar proses/proxy (``PATH``, ``HTTP_PROXY``, ...) tidak bisa diisi.
* **Hanya untuk isi yang disetujui.** ``injectable`` memberi nilai hanya bila ada item katalog ``approved`` untuk hash isi skill yang sama persis (aturan yang sama dengan jaringan sandbox); isi yang
  berubah menahan semua rahasia sampai disetujui lagi.
* **Disamarkan.** Keluaran skrip melewati ``secret_redaction.redact_values`` (mentah, URL-encoded, JSON-escaped, base64).
"""

from __future__ import annotations

import hashlib
import re
from typing import Any, Optional

import secret_patterns
import secret_store
import skill_requirements

PREFIX = "skill_env_"
VAR_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]{0,63}$")
RESERVED = frozenset({"PATH", "PATHEXT", "HOME", "USERPROFILE", "TEMP", "TMP", "PYTHONPATH", "PYTHONHOME", "NODE_OPTIONS", "LD_PRELOAD", "LD_LIBRARY_PATH", "HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "NO_PROXY", "SSL_CERT_FILE", "SSL_CERT_DIR", "REQUESTS_CA_BUNDLE", "NODE_EXTRA_CA_CERTS"})


class SkillSecretError(ValueError):
    """Variabel atau nilai ditolak. Pesannya aman ditampilkan (tidak memuat nilai)."""


def secret_name(skill: str, variable: str) -> str:
    """Nama rahasia deterministik di brankas."""
    return PREFIX + hashlib.sha256(f"{skill}:{variable}".encode("utf-8")).hexdigest()[:16]


def declared(row: dict[str, Any], item: Optional[dict[str, Any]] = None) -> list[str]:
    """Variabel yang boleh diisi untuk skill ini: prasyarat ``env`` dari SKILL.md ditambah ``env_names`` item katalog (bila ada)."""
    spec = row.get("requirements")
    if not isinstance(spec, dict):
        import skills_store

        folder = skills_store.skills_dir() / row["name"]
        spec = skill_requirements.parse_folder(folder) if folder.is_dir() else skill_requirements.empty_spec()
    names = list(spec.get("env") or []) + list((item or {}).get("env_names") or [])
    return list(dict.fromkeys(name for name in names if isinstance(name, str) and VAR_RE.match(name)))


def check_variable(variable: str) -> str:
    if not VAR_RE.match(variable or ""):
        raise SkillSecretError("A variable name uses letters, digits and underscores, and starts with a letter or underscore (at most 64).")
    if variable.upper() in RESERVED:
        raise SkillSecretError(f"{variable} is a process or proxy setting and cannot be set for a skill.")
    reason = secret_patterns.denied_ref_reason(f"env:{variable}")
    if reason:
        raise SkillSecretError(f"{variable} is an application secret and cannot be given to a skill.")
    return variable


def _catalog_item(row: dict[str, Any]) -> Optional[dict[str, Any]]:
    from store import catalog

    item = catalog.latest("skill", row["name"])
    return item if item and item["review_status"] == "approved" and item["tree_hash"] == row.get("content_hash") else None


def is_set(skill: str, variable: str) -> bool:
    return secret_store.get(secret_name(skill, variable)) is not None


def status(row: dict[str, Any]) -> list[dict[str, Any]]:
    """``[{name, set}]`` untuk setiap variabel yang dideklarasikan; nilainya sendiri tidak pernah keluar."""
    return [{"name": name, "set": is_set(row["name"], name)} for name in declared(row, _catalog_item(row))]


def set_value(row: dict[str, Any], variable: str, value: str) -> list[dict[str, Any]]:
    """Simpan nilai satu variabel untuk skill ini. Mengembalikan status (tanpa nilai)."""
    variable = check_variable(variable)
    if variable not in declared(row, _catalog_item(row)):
        raise SkillSecretError(f"The skill does not declare {variable}; only variables it names can be set.")
    if not isinstance(value, str) or not value.strip():
        raise SkillSecretError("The value cannot be empty.")
    if any(char in value for char in ("\n", "\r", "\x00")):
        raise SkillSecretError("The value cannot contain line breaks or NUL characters.")
    secret_store.put(secret_name(row["name"], variable), value)
    skill_requirements.recheck()  # env yang baru terisi mengubah apakah skill ditawarkan
    return status(row)


def clear_value(row: dict[str, Any], variable: str) -> bool:
    removed = secret_store.delete(secret_name(row["name"], check_variable(variable)))
    skill_requirements.recheck()
    return removed


def clear_all(row: dict[str, Any]) -> int:
    """Cabut semua rahasia skill (saat skill dihapus). Nama yang pernah dideklarasikan item katalog ikut dicoba."""
    names = set(declared(row, _catalog_item(row)))
    removed = 0
    for variable in names:
        try:
            removed += 1 if secret_store.delete(secret_name(row["name"], variable)) else 0
        except secret_store.SecretError:
            continue
    skill_requirements.recheck()
    return removed


def injectable(row: dict[str, Any]) -> tuple[dict[str, str], list[str]]:
    """``(nilai yang boleh disuntik, nama yang ditahan)``. Nilai hanya bila item katalog ``approved`` untuk hash isi yang sama; selain itu semua yang terisi ditahan."""
    item = _catalog_item(row)
    names = declared(row, item)
    filled = {name: value for name in names if (value := secret_store.get(secret_name(row["name"], name))) is not None}
    if item is None:
        return {}, sorted(filled)
    return filled, []
