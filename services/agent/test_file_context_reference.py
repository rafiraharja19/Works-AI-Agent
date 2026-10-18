"""Tes FileContext.from_gemini_file: jalur file_reference tidak lagi kehilangan konteks file.

Tanpa jaringan/API. Jalankan dari Backend/ai: python test_file_context_reference.py
"""

from types import SimpleNamespace

from prompt_builder import _format_file_context
from schemas import FileContext


def test_nama_dan_mime_diambil_dari_file_gemini() -> None:
    berkas = SimpleNamespace(
        name="files/abc123", display_name="laporan.pdf", mime_type="application/pdf"
    )

    konteks = FileContext.from_gemini_file(berkas, instruction="ringkas")

    assert konteks.available is True
    assert konteks.name == "laporan.pdf"
    assert konteks.mime_type == "application/pdf"
    assert konteks.instruction == "ringkas"


def test_fallback_ke_name_bila_display_name_kosong() -> None:
    berkas = SimpleNamespace(name="files/abc123", display_name=None, mime_type=None)

    konteks = FileContext.from_gemini_file(berkas)

    assert konteks.name == "files/abc123"
    assert konteks.mime_type is None
    assert konteks.instruction is None


def test_prompt_tidak_menyatakan_tanpa_file() -> None:
    berkas = SimpleNamespace(name="files/x", display_name="a.txt", mime_type="text/plain")
    konteks = FileContext.from_gemini_file(berkas)
    konteks.instruction = ""

    teks = _format_file_context(konteks)

    assert "No file was provided" not in teks
    assert "File name: a.txt" in teks
    assert "without any message" in teks


if __name__ == "__main__":
    test_nama_dan_mime_diambil_dari_file_gemini()
    test_fallback_ke_name_bila_display_name_kosong()
    test_prompt_tidak_menyatakan_tanpa_file()
    print("OK")
