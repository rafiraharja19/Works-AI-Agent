import re
from typing import Iterator
from artifacts import ARTIFACT_TAG_PATTERN


class ArtifactStreamFilter:
    """Menahan teks yang merupakan bagian dari tag <artifact>...</artifact>
    supaya tidak bocor sebagai frame SSE 'token' saat streaming berlangsung.

    Tidak mengubah/menghapus apa pun dari teks penuh yang dikirim ke
    parse_artifacts() di akhir -- caller tetap harus mengakumulasi teks
    MENTAH (item asli dari generator) secara terpisah. Class ini HANYA
    menentukan potongan mana yang aman ditampilkan live ke user sebelum
    parsing akhir terjadi.

    `terminal_types` (opsional): set nama tipe artifact yang bersifat
    terminal (mis. {"clarify", "action"}). Begitu tag dengan tipe ini
    DITUTUP, `halted` jadi True dan SEMUA input berikutnya -- termasuk sisa
    teks pada chunk YANG SAMA setelah tag ditutup -- diabaikan sepenuhnya,
    tidak pernah ditampilkan. Caller (main.py) wajib berhenti memanggil
    generator Gemini begitu `halted` True (lihat Tugas rinci #4).
    """

    OPEN_MARKER = "<artifact"
    CLOSE_MARKER = "</artifact>"
    _TYPE_RE = re.compile(r'<artifact type="([a-z-]+)"')

    def __init__(self, terminal_types=None) -> None:
        self._pending = ""
        self.in_tag = False  # public read-only
        self._terminal_types = terminal_types or set()
        self.halted = False  # public read-only
        self.last_closed_type = None  # public read-only: tipe tag TERAKHIR yang ditutup
        self._diagram_open = False
        self.truncated_chars = 0  # count only; caller can exclude the unfinished suffix from persistence

    def feed(self, chunk: str) -> str:
        return "".join(value for kind, value in self.iter_feed(chunk) if kind == "text")

    def iter_feed(self, chunk: str) -> Iterator[tuple[str, str | bool]]:
        """Terima potongan teks baru, kembalikan bagian yang AMAN
        ditampilkan sebagai token visible SEKARANG (bisa string kosong).
        Kalau `halted` sudah True, selalu kembalikan string kosong."""
        if self.halted:
            return

        self._pending += chunk

        while True:
            if not self.in_tag:
                idx = self._pending.find(self.OPEN_MARKER)
                if idx == -1:
                    safe_len = len(self._pending)
                    max_check = min(len(self.OPEN_MARKER) - 1, len(self._pending))
                    for k in range(max_check, 0, -1):
                        if self._pending.endswith(self.OPEN_MARKER[:k]):
                            safe_len = len(self._pending) - k
                            break
                    if self._pending[:safe_len]:
                        yield ("text", self._pending[:safe_len])
                    self._pending = self._pending[safe_len:]
                    break
                if self._pending[:idx]:
                    yield ("text", self._pending[:idx])
                self._pending = self._pending[idx:]
                close_open = self._pending.find(">")
                if close_open == -1:
                    break
                self.in_tag = True
                header = ARTIFACT_TAG_PATTERN.fullmatch(self._pending[:close_open + 1] + self.CLOSE_MARKER)
                if header is not None and header.group("type") == "diagram":
                    self._diagram_open = True
                    yield ("diagram", True)
                continue
            else:
                idx = self._pending.find(self.CLOSE_MARKER)
                if idx == -1:
                    break
                end = idx + len(self.CLOSE_MARKER)
                closed_tag = self._pending[:end]
                type_match = self._TYPE_RE.match(closed_tag)
                self.last_closed_type = type_match.group(1) if type_match else None
                self._pending = self._pending[end:]
                self.in_tag = False
                if self._diagram_open:
                    self._diagram_open = False
                    yield ("diagram", False)

                if self.last_closed_type in self._terminal_types:
                    self.halted = True
                    self._pending = ""
                    break

                continue

    def flush(self) -> str:
        return "".join(value for kind, value in self.iter_flush() if kind == "text")

    def iter_flush(self) -> Iterator[tuple[str, str | bool]]:
        """Panggil setelah stream selesai. Kembalikan sisa teks yang aman
        ditampilkan. Kalau `halted` True (berhenti karena tag terminal) ATAU
        stream berakhir DI TENGAH tag terbuka (tag tidak pernah ditutup --
        generation terpotong/error), kembalikan string kosong -- tidak
        pernah bocor JSON/HTML mentah yang rusak atau teks setelah tag
        terminal ke user."""
        if self._diagram_open:
            self._diagram_open = False
            yield ("diagram", False)
        self.truncated_chars = 0
        if self.in_tag or self._pending.startswith(self.OPEN_MARKER):
            self.truncated_chars = len(self._pending)
            self._pending = ""
            return
        if self.halted:
            self._pending = ""
            return
        remainder = self._pending
        self._pending = ""
        if remainder:
            yield ("text", remainder)
