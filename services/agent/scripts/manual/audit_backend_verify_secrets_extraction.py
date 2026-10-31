"""Verifikasi Fase 4 audit (Fase 21): E-01 (status 'tidak jelas' dianggap confirmed), E-06/E-07 (redaksi rahasia JSON, Basic, gsk_/github_pat_), E-09.

Hanya baca: fungsi murni, DB di memori, tanpa jaringan. Pakai: .venv/Scripts/python.exe -I scripts/manual/audit_backend_verify_secrets_extraction.py
"""

from __future__ import annotations

import os
import sys
import tempfile

_DATA = tempfile.mkdtemp(prefix="works-audit-verify-")
os.environ.update(WORKS_DATA_DIR=_DATA, WORKS_DB_PATH=":memory:", GEMINI_API_KEY="x", PYTHON_DOTENV_DISABLED="1")
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..")))

import file_extraction  # noqa: E402
import secret_patterns  # noqa: E402
import secret_redaction  # noqa: E402

print("## E-01 normalize_status")
for text in ("confirmed", "tidak jelas", "unconfirmed", "tidak valid", "sulit terbaca", "belum terkonfirmasi", "kurang pasti", "uncertain"):
    print(f"- {text!r}: {file_extraction.normalize_status(text)}")

print("## E-06 / E-07 redact_secrets")
samples = [
    '{"password": "Sup3rSecret!x", "api_key": "abcd1234efgh5678"}',
    "password: Sup3rSecret!x",
    "Authorization: Basic dXNlcjpwYXNzd29yZA==",
    "Authorization: Bearer abcdefghijklmnop1234",
    "gsk_" + "a" * 40,
    "github_pat_" + "b" * 40,
    "sk-" + "c" * 40,
]
for sample in samples:
    out = secret_redaction.redact_secrets(sample)
    print(f"- {sample[:48]!r}: disamarkan={out != sample}")

print("## E-09 gerbang SECRET_PATTERNS")
for sample in ('{"password": "Sup3rSecret!xyz123"}', 'password: "Sup3rSecret!xyz123"'):
    hits = [name for name, pattern in secret_patterns.SECRET_PATTERNS if pattern.search(sample)] if hasattr(secret_patterns, "SECRET_PATTERNS") else "SECRET_PATTERNS tidak ada"
    print(f"- {sample!r}: {hits}")
