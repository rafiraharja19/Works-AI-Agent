"""Lingkungan proses anak mesin: daftar yang diizinkan (``executor.minimal_env``), tanpa kunci atau token apa pun (K-4)."""

from __future__ import annotations

import os
import re
from typing import Optional

import executor

_SECRET_NAME = re.compile(r"KEY|TOKEN|SECRET|PASSWORD|PASSWD|CREDENTIAL|COOKIE", re.IGNORECASE)
_BLOCKED_PREFIX = re.compile(r"^(ANTHROPIC|OPENAI|CODEX_API|CLAUDE_CODE|GEMINI|GOOGLE|WORKS)_", re.IGNORECASE)
MIN_SECRET_CHARS = 8


def child_env(extra: Optional[dict[str, str]] = None) -> dict[str, str]:
    """``extra`` untuk setelan adapter yang bukan rahasia; nama rahasia atau milik penyedia ditolak."""
    for name in extra or {}:
        if _SECRET_NAME.search(name) or _BLOCKED_PREFIX.match(name):
            raise ValueError(f"environment variable not allowed for an engine: {name}")
    return executor.minimal_env(extra)


def secret_values() -> list[str]:
    """Nilai rahasia milik backend, untuk disensor dari event mesin."""
    return [value for name, value in os.environ.items() if _SECRET_NAME.search(name) and len(value) >= MIN_SECRET_CHARS]
