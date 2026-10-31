"""Probe audit backend (Fase 21, butir 3.2): matriks kemampuan lain -> apakah pesan memengaruhi tool yang ditawarkan.

Hanya baca; folder data sementara dan DB di memori, tanpa model, tanpa jaringan. Semua import aplikasi SESUDAH env diatur (jangan impor ``main``).
Pakai: ``.venv/Scripts/python.exe -I scripts/manual/audit_backend_probe_capabilities.py`` (dua kali jalan -> keluaran identik).
"""

from __future__ import annotations

import os
import sys
import tempfile

_DATA = tempfile.mkdtemp(prefix="works-audit-cap-")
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

import capabilities  # noqa: E402
import plan_mode  # noqa: E402
import prompt_modules  # noqa: E402
import response_planner  # noqa: E402
from router import classify_message  # noqa: E402

# Kemampuan -> (bendera di Capabilities, frasa natural tanpa menyebut nama tool).
CASES: dict[str, tuple[str, list[str]]] = {
    "baca_url": ("local_tools", ["baca isi link ini https://example.com/a", "what does this page say: https://example.com/a", "tolong rangkum artikel di url ini"]),
    "memori": ("memory_tools", ["ingat bahwa aku alergi kacang", "kamu masih ingat proyekku yang kemarin?", "remember my timezone is WIB"]),
    "skill": ("skill_tools", ["bikin prosedur tetap untuk laporan mingguanku", "can you turn this workflow into a reusable skill"]),
    "subagen": ("delegate_tool", ["cari tiga sumber sekaligus secara paralel", "research these 3 topics in parallel"]),
    "jadwal": ("schedule", ["ingatkan aku besok jam 9 untuk rapat", "kirim ringkasan berita tiap pagi", "remind me in 2 hours"]),
    "kirim": ("send", ["kirim hasil ini ke telegramku", "send this summary to my phone"]),
    "browser": ("browser_manage", ["buka situs tokopedia dan cek harga", "log in to my bank and check the balance"]),
    "kode": ("execute_code", ["hitung statistik dari data ini dengan python", "run a quick script to parse this csv"]),
    "mcp_malas": ("mcp_tool", ["cek kalender saya minggu ini", "buat issue di github untuk bug ini"]),
}
MODE_PHRASES = [
    "rencanakan dulu tanpa mengubah apa pun",
    "let's plan before you touch any file",
    "kerjakan otomatis tanpa tanya",
    "selesaikan sampai tujuan tercapai",
]


def main() -> None:
    print("# Probe kemampuan lain (Fase 21, butir 3.2)\n")
    print("## Bendera kemampuan dan tool render per frasa (instalasi baru)\n")
    print("Bendera dihitung dari `capabilities.gather(pesan)`; tool render dari `prompt_modules.tool_artifact_kinds` (satu-satunya gerbang berbasis pesan untuk tool).\n")
    for capability, (flag, phrases) in CASES.items():
        values = []
        render = []
        for phrase in phrases:
            caps = capabilities.gather(phrase, enabled=True)
            values.append(bool(getattr(caps, flag, None)))
            plan = response_planner.build_response_plan(phrase, classify_message(message=phrase))
            render.append(sorted(prompt_modules.tool_artifact_kinds(plan, phrase)))
        print(f"- {capability}: bendera {flag} nilai_per_frasa={values} konsisten={len(set(values)) == 1} render_tool_dipicu_pesan={render}")
    print()
    print("## Plan/goal/Auto: adakah penyimpulan dari pesan?\n")
    print(f"- API publik plan_mode: {sorted(n for n in dir(plan_mode) if not n.startswith('_') and callable(getattr(plan_mode, n)))}")
    for phrase in MODE_PHRASES:
        route = classify_message(message=phrase)
        print(f"- {phrase!r}: task_kind={route.task_kind} intent={route.intent} (router tidak memiliki pemicu mode)")


if __name__ == "__main__":
    main()
