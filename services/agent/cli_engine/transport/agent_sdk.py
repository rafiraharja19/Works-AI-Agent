"""Lingkungan untuk Claude Agent SDK (adapter 37.2).

SDK menggabungkan ``env`` di atas ``os.environ`` backend, jadi variabel di luar daftar yang diizinkan harus ditimpa kosong.
shortcut: nilai kosong = tidak diset terbukti pada SDK 0.2.190 hanya untuk ``ANTHROPIC_API_KEY``; uji ulang saat menaikkan versi.
"""

from __future__ import annotations

import os


def env_overrides(env: dict[str, str]) -> dict[str, str]:
    allowed = {name.upper() for name in env}
    return {**{name: "" for name in os.environ if name.upper() not in allowed}, **env}
