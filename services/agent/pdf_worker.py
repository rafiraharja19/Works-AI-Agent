"""Proses pekerja render PDF (Phase 269).

Dijalankan oleh `pdf_isolation.render_pdf_isolated` sebagai proses terpisah agar render PDF (CPU-bound, murni Python) tidak berebut GIL dengan
event loop dan dapat dihentikan paksa saat melewati batas waktu. Protokol: stdin = JSON `{"title": str, "content": str}` (UTF-8);
stdout = byte PDF mentah; kode keluar 0 bila sukses. Pada kegagalan, stderr hanya memuat nama tipe exception (tanpa isi dokumen).

Modul ini sengaja hanya mengimpor `document_export` (bukan config/Supabase/Gemini) sehingga proses pekerja tidak membutuhkan rahasia apa pun.
"""

import json
import sys


def main() -> int:
    out = sys.stdout.buffer
    sys.stdout = sys.stderr  # cetakan liar pustaka tidak boleh mengotori aliran PDF di stdout
    try:
        payload = json.loads(sys.stdin.buffer.read().decode("utf-8"))
        from document_export import markdown_to_pdf_bytes

        pdf = markdown_to_pdf_bytes(str(payload["title"]), str(payload["content"]))
    except BaseException as exc:  # noqa: BLE001 - pekerja harus selalu keluar dengan kode jelas
        sys.stderr.write(type(exc).__name__)
        return 2
    out.write(pdf)
    out.flush()
    return 0


if __name__ == "__main__":
    sys.exit(main())
