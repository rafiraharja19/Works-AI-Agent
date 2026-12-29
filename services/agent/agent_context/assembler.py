"""Urutan tempelan sesudah prompt dasar giliran chat (31e.5). Kerangka rancangan §4.3: bagian tetap dulu, bagian berubah sesudahnya.

``CLASSIC`` adalah urutan lama, dipertahankan byte demi byte. Aturan 15 BELUM dipenuhi olehnya: bagian berubah berada di
depan bagian tetap. Profil ``lean`` (31e.6) memakai ``stable_first``.
"""

from __future__ import annotations

from typing import Mapping, Optional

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
    ("side_chat", False),
    ("side_chat_no_calc", False),
    ("repair", False),
)


def stable_first(order: tuple[tuple[str, bool], ...]) -> tuple[tuple[str, bool], ...]:
    return tuple(sorted(order, key=lambda section: not section[1]))


def assemble(system_instruction: str, blocks: Mapping[str, Optional[str]], order: tuple[tuple[str, bool], ...] = CLASSIC) -> str:
    """Tempel ``blocks`` menurut ``order``, dipisah satu baris kosong; blok kosong dilewati."""
    unknown = set(blocks) - {name for name, _ in order}
    if unknown:
        raise KeyError(f"bagian prompt tidak dikenal: {sorted(unknown)}")
    return "\n\n".join([system_instruction, *(blocks[name] for name, _ in order if blocks.get(name))])
