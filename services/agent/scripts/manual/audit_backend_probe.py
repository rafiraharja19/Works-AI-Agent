"""Probe audit backend (Fase 21): frasa natural -> apa yang diputuskan router, planner, dan gerbang tool, tanpa memanggil model.

Hanya baca; memakai folder data sementara dan DB di memori (DB nyata pemilik tidak pernah dibuka). Keluaran deterministik:
dua kali jalan menghasilkan teks yang sama. Pakai: ``.venv/Scripts/python.exe -I scripts/manual/audit_backend_probe.py``.
"""

from __future__ import annotations

import os
import sys
import tempfile

_DATA = tempfile.mkdtemp(prefix="works-audit-probe-")
os.environ.update(
    {
        "WORKS_DATA_DIR": _DATA,
        "WORKS_CATALOG_FEED_DIR": os.path.join(_DATA, "catalog-feed"),
        "WORKS_DB_PATH": ":memory:",
        "GEMINI_API_KEY": "probe-dummy",
        "TAVILY_API_KEY": "",
        "PYTHON_DOTENV_DISABLED": "1",
        "HTTP_PROXY": "http://127.0.0.1:9",
        "HTTPS_PROXY": "http://127.0.0.1:9",
    }
)
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..")))
for _stream in (sys.stdout, sys.stderr):
    if hasattr(_stream, "reconfigure"):
        _stream.reconfigure(encoding="utf-8", errors="backslashreplace")

import logging  # noqa: E402

logging.disable(logging.CRITICAL)

import calc_model  # noqa: E402
import calc_tool  # noqa: E402
import image_edit  # noqa: E402
import learning  # noqa: E402
import account_memory  # noqa: E402
import prompt_modules  # noqa: E402
import response_planner  # noqa: E402
from router import classify_message  # noqa: E402

# Kemampuan -> frasa natural (tanpa menyebut nama tool), ID dan EN.
INTENT_CASES: dict[str, list[str]] = {
    "gambar": [
        "buatkan gambar kucing oranye di atas sofa",
        "gambarkan kucing lucu sedang tidur",
        "aku mau ilustrasi pemandangan gunung untuk wallpaper",
        "bikin logo sederhana untuk toko kopi saya",
        "draw me a cute cat sleeping",
        "a picture of a red bicycle by the sea, please",
    ],
    "tts": [
        "bacakan paragraf ini",
        "tolong ubah teks ini jadi audio ya",
        "aku mau dengar ringkasan ini sambil nyetir",
        "read this aloud",
        "can you turn this into speech for me",
    ],
    "tabel": [
        "buat tabel perbandingan iPhone 16 dan Pixel 9",
        "bandingkan iPhone 16 dan Pixel 9 secara berdampingan",
        "jabarkan kelebihan dan kekurangan tiga laptop ini per kolom",
        "compare these three laptops side by side",
    ],
    "diagram": [
        "buat diagram alur proses login",
        "jelaskan alur proses login dalam bentuk flowchart",
        "gambarkan alur kerja deployment kami",
        "show me the login flow as a chart",
    ],
    "kuis": [
        "buat kuis 5 soal tentang fotosintesis",
        "uji pemahamanku soal fotosintesis",
        "test me on photosynthesis",
    ],
    "hitung": [
        "berapa 15% dari 2.400.000",
        "jelaskan rumus luas lingkaran",
        "saya lahir tahun 1998, jelaskan sejarah Windows 98",
        "rangkum bab 3 dan 4 dari buku ini",
    ],
    "edit_gambar": [
        "ubah latar gambar ini jadi putih",
        "bikin fotonya lebih terang",
        "make the background of this photo blue",
    ],
    # Dikirim BERSAMA lampiran gambar (struk, tangkapan layar): bukan permintaan edit.
    "lampiran_bukan_edit": [
        "ubah jadi tabel",
        "jadikan teks biasa",
        "tambahkan totalnya",
        "convert this receipt into a table",
        "add these numbers up",
    ],
}

LEARNING_CASES: list[tuple[str, list[tuple[str, bool]], bool]] = [
    ("aku kerja sebagai guru SD di Bandung", [], True),
    ("panggil aku Rafi saja ya", [], True),
    ("aku lebih suka jawaban singkat tanpa basa-basi", [], True),
    ("bukan, maksudku yang versi 2", [], True),
    ("oke makasih, lanjut ke langkah berikutnya", [("web_search", True)], True),
    ("cari harga tiket lalu bandingkan", [("web_search", True), ("calculate", True)], True),
    ("cari tiket", [("web_search", False)], True),
    ("ingat bahwa proyek utamaku namanya Works", [], True),
]

PREFERENCE_CASES = [
    "mulai sekarang jawab dalam bahasa Inggris",
    "selalu pakai bahasa Inggris ya",
    "aku lebih suka jawaban singkat",
    "tolong jawab pakai bahasa Inggris",
    "ingat bahwa aku suka jawaban singkat",
    "from now on reply in English",
]


def _route_line(message: str) -> str:
    route = classify_message(message=message)
    try:
        plan = response_planner.build_response_plan(message, route)
    except Exception as exc:  # noqa: BLE001 - probe mencatat, tidak gagal
        plan = None
        plan_note = f"plan_error={type(exc).__name__}"
    else:
        plan_note = f"artifact_hint={list(getattr(plan, 'artifact_hint', None) or [])}"
    kinds = prompt_modules.tool_artifact_kinds(plan, message) if plan is not None else []
    calc_prompt = calc_model.wants_calc(message, route)
    # Paksaan define_calculation hanya berlaku bila modul calc ikut (stream_response.py:296, :461).
    force_calc = calc_prompt and calc_tool.should_force(message, route)
    return (
        f"task_kind={route.task_kind} intent={route.intent} {plan_note} render_tools={kinds} "
        f"calc_prompt={calc_prompt} force_calc={force_calc} image_edit={image_edit.wants_edit(message)}"
    )


def main() -> None:
    print("# Probe audit backend (frasa natural, tanpa model)\n")
    print("## Intensi -> keputusan router/planner/gerbang tool\n")
    for capability, phrases in INTENT_CASES.items():
        print(f"### {capability}")
        for phrase in phrases:
            print(f"- {phrase!r}: {_route_line(phrase)}")
        print()

    print("## Gerbang tool berkas (instalasi baru, tanpa folder diizinkan)\n")
    import tools_local

    print(f"- main_local_tools_available={tools_local.main_local_tools_available()} "
          f"(membawa web_extract, text_to_speech, view_image: {sorted({'web_extract', 'text_to_speech', 'view_image'} & tools_local.LOCAL_TOOL_NAMES)})\n")

    print("## Pemicu review belajar setelah giliran (learning.detect_trigger)\n")
    for message, trace, has_prev in LEARNING_CASES:
        print(f"- {message!r} trace={trace}: trigger={learning.detect_trigger(message, trace, has_prev)}")
    print()

    print("## Simpan preferensi akun otomatis (account_memory.detect_preferences, regex)\n")
    for message in PREFERENCE_CASES:
        found = [(c.key, c.value) for c in account_memory.detect_preferences(message)]
        print(f"- {message!r}: {found}")


if __name__ == "__main__":
    main()
