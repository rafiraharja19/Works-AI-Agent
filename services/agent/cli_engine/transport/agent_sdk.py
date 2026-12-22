"""Lingkungan untuk Claude Agent SDK (adapter 37.2; SDK belum dipasang).

SDK menggabungkan ``env`` di atas ``os.environ`` backend, jadi variabel di luar daftar yang diizinkan harus ditimpa kosong.
shortcut: perilaku gabung itu dan nilai kosong = tidak diset BELUM diverifikasi terhadap SDK terpasang; wajib diuji di 37.2.
"""

from __future__ import annotations

import os


def env_overrides(env: dict[str, str]) -> dict[str, str]:
    allowed = {name.upper() for name in env}
    return {**{name: "" for name in os.environ if name.upper() not in allowed}, **env}
