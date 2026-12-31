"""Urutan bagian prompt giliran chat (31e.5, 31e.6). Kerangka rancangan §4.3: bagian tetap dulu, bagian berubah sesudahnya.

``CLASSIC`` adalah urutan tempelan lama, dipertahankan byte demi byte. Aturan 15 BELUM dipenuhi olehnya: bagian berubah berada di
depan bagian tetap. Profil ``lean`` (``AI_CONTEXT_PROFILE=lean``) menyusun seluruh prompt menurut ``LEAN``.
"""

from __future__ import annotations

import os
from typing import Callable, Iterable, Mapping, Optional

import run_context
from agent_context.loader import text as rule_text

CORE_MAX_TOKENS = 600  # seluruh core/, termasuk find.md; dinaikkan dari 400 oleh pemilik (2026-12-29)
CORE_SENT = ("entry", "answer", "act")  # find.md ikut bagian "features": hanya bila ``open`` ditawarkan (bukan subagen)

# (nama, tetap). "Tetap" = tidak berubah menurut pesan atau percakapan.
CLASSIC: tuple[tuple[str, bool], ...] = (
    ("interview", False),  # wawancara pertama Bot
    ("goal", False),
    ("plan", False),
    ("environment", True),  # OS dan folder yang diizinkan
    ("git", False),
    ("work_folder", False),
    ("discipline", False),  # ditambah perintah per giliran
    ("learning", True),
    ("skills", False),  # dipilih menurut pesan bila daftarnya melebihi batas
    ("chosen_skills", False),  # isi skill pilihan pemilik untuk pesan ini (38.1b)
    ("chosen_plugins", False),  # skill dan connector plugin pilihan pemilik (38.2o)
    ("side_chat", False),
    ("side_chat_no_calc", False),
    ("repair", False),
)


_LEAN_STABLE = ("core", "role", "style", "language", "features", "soul", "persona", "project", "user", "preferences", "environment", "learning")
_LEAN_CHANGING = (
    "interview", "plan", "side_chat",  # mode
    "prepared",  # panduan fitur yang disiapkan kata kunci (31e.7b)
    "goal", "global_memory", "team_notes", "bot_memory", "skills", "chosen_skills", "chosen_plugins", "coding_rules", "terse", "calc",
    "summary", "stored_files", "file", "current_search", "git", "work_folder", "repair",
    "datetime",  # selalu paling akhir
)
LEAN: tuple[tuple[str, bool], ...] = (*((name, True) for name in _LEAN_STABLE), *((name, False) for name in _LEAN_CHANGING))


def env_profile() -> Optional[str]:
    """Nilai ``AI_CONTEXT_PROFILE`` bila diisi (nilai tak dikenal = ``classic``); ``None`` bila kosong."""
    raw = os.getenv("AI_CONTEXT_PROFILE", "").strip().lower()
    return ("lean" if raw == "lean" else "classic") if raw else None


# Diisi ``routers.agent_instructions``: modul ini tidak boleh mengimpor ``store`` (lingkaran impor, aturan 17).
saved_profile: Callable[[], str] = lambda: "classic"


PROFILE_KEY = "context_profile"


def context_profile() -> str:
    """``lean`` atau ``classic`` (bawaan). Env menang; selain itu pilihan di Settings › Developer (31e.11c2).

    Dalam satu giliran nilainya beku sejak pertama dibaca; di luar giliran dibaca langsung.
    """
    context = run_context.current()
    value = context.outcome.get(PROFILE_KEY) or env_profile() or saved_profile()
    if context.task_id:  # konteks bawaan (tanpa giliran) dipakai bersama: jangan ditulis
        return context.outcome.setdefault(PROFILE_KEY, value)
    return value


def pin_profile(value: object) -> None:
    """Lanjutan kartu memakai profil saat giliran dimulai; kartu tanpa catatan memakai pilihan sekarang."""
    context = run_context.current()
    if context.task_id and value in ("lean", "classic"):
        context.outcome[PROFILE_KEY] = value


def is_lean() -> bool:
    return context_profile() == "lean"


def core_text(tool_names: Iterable[str] = (), web_search_available: bool = True) -> str:
    """``core/`` yang selalu dikirim; kalimat penyebut tool menyusul di bawah Act hanya bila tool-nya ditawarkan."""
    offered = set(tool_names)
    extra = [rule_text("core/search")] if "web_search" in offered and web_search_available else []
    extra += [rule_text("core/calculate")] if "calculate" in offered else []
    return "\n".join(["\n\n".join(rule_text(f"core/{name}") for name in CORE_SENT), *extra])


def assemble_lean(sections: Mapping[str, Optional[str]]) -> tuple[str, str]:
    """``(bagian tetap, bagian berubah)`` menurut ``LEAN``; bagian kosong dilewati. Pemanggil menaruh batas cache di antaranya."""
    unknown = set(sections) - {name for name, _ in LEAN}
    if unknown:
        raise KeyError(f"bagian prompt tidak dikenal: {sorted(unknown)}")
    stable, changing = (
        "\n\n".join(sections[name].strip() for name, fixed in LEAN if fixed is wanted and (sections.get(name) or "").strip())
        for wanted in (True, False)
    )
    return stable, changing


def stable_first(order: tuple[tuple[str, bool], ...]) -> tuple[tuple[str, bool], ...]:
    return tuple(sorted(order, key=lambda section: not section[1]))


def assemble(system_instruction: str, blocks: Mapping[str, Optional[str]], order: tuple[tuple[str, bool], ...] = CLASSIC) -> str:
    """Tempel ``blocks`` menurut ``order``, dipisah satu baris kosong; blok kosong dilewati."""
    unknown = set(blocks) - {name for name, _ in order}
    if unknown:
        raise KeyError(f"bagian prompt tidak dikenal: {sorted(unknown)}")
    return "\n\n".join([system_instruction, *(blocks[name] for name, _ in order if blocks.get(name))])
