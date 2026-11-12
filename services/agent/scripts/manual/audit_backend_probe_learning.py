"""Probe audit backend (Fase 21, Fase 2): perilaku belajar latar dengan model PALSU, tanpa jaringan dan tanpa DB nyata.

Hanya baca/deterministik: folder data sementara dan DB di memori; semua import aplikasi SESUDAH env diatur (jangan impor ``main``).
Pakai: ``.venv/Scripts/python.exe -I scripts/manual/audit_backend_probe_learning.py`` (dua kali jalan -> keluaran identik).
"""

from __future__ import annotations

import os
import sys
import tempfile

_DATA = tempfile.mkdtemp(prefix="works-audit-learn-")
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
from types import SimpleNamespace  # noqa: E402
from unittest import mock  # noqa: E402

logging.disable(logging.CRITICAL)

import agent_memory  # noqa: E402
import learning  # noqa: E402
import learning_habits  # noqa: E402
import learning_quota  # noqa: E402
from store import db  # noqa: E402

OK = ("lookup", True)


class FakeModel:
    """Model palsu: mencatat panggilan dan mengembalikan jawaban tetap (atau melempar / parsed=None)."""

    def __init__(self, answer):
        self.answer = answer
        self.calls = 0

    def __call__(self, **kwargs):
        self.calls += 1
        if isinstance(self.answer, Exception):
            raise self.answer
        return SimpleNamespace(parsed=self.answer)


def fresh() -> None:
    db.reset(":memory:")
    learning.set_enabled(True)


def memories(*contents: str) -> dict:
    return {"memories": [{"content": c, "kind": "preference", "importance": 3} for c in contents], "skill": None}


def user_messages(count: int, start: int = 0) -> None:
    db.execute("INSERT OR IGNORE INTO conversations (id, title, created_at, updated_at) VALUES ('c1', 't', ?, ?)", ("2026-10-30T09:00:00", "2026-10-30T09:00:00"))
    for i in range(start, start + count):
        db.execute(
            "INSERT INTO messages (id, conversation_id, role, content, created_at) VALUES (?, 'c1', 'user', ?, ?)",
            (f"m{i:03d}", f"pesan pengguna nomor {i}", f"2026-10-30T10:{i // 60:02d}:{i % 60:02d}"),
        )


def main() -> None:
    print("# Probe belajar latar dengan model palsu (Fase 21, Fase 2)\n")
    embed = mock.patch.object(agent_memory, "_embed_and_store")
    embed.start()

    print("## 1. Review setelah giliran: apa yang memanggil model\n")
    cases = [
        ("obrolan biasa tanpa tool", "aku kerja sebagai guru SD dan lebih suka jawaban singkat", [], True),
        ("preferensi tersirat tanpa tool", "tolong jelaskan dengan poin-poin lagi seperti biasanya", [], True),
        ("koreksi", "bukan, maksudku versi 2", [], True),
        ("1 tool sukses", "cari harga tiket", [OK], True),
        ("2 tool sukses", "cari harga tiket lalu hitung", [OK, OK], True),
        ("tool gagal", "cari tiket", [("web_search", False)], True),
    ]
    for label, message, trace, has_prev in cases:
        fresh()
        model = FakeModel(memories("Pengguna guru SD yang suka jawaban singkat."))
        history = [{"role": "user", "content": "x"}] if has_prev else []
        saved = learning.review_after_turn(message, "ok", trace, history, "c1", generate=model)
        print(f"- {label}: model_calls={model.calls} tersimpan={len(saved)} kuota_terpakai={learning_quota.used_today()}")
    print()

    print("## 2. Kuota dihabiskan sebelum panggilan model (model gagal)\n")
    fresh()
    model = FakeModel(RuntimeError("model down"))
    learning.review_after_turn("cari tiket", "ok", [("web_search", False)], [{"role": "user", "content": "x"}], "c1", generate=model)
    print(f"- model_gagal: model_calls={model.calls} kuota_terpakai={learning_quota.used_today()}\n")

    print("## 3. Dedup: hash persis vs parafrase\n")
    fresh()
    first = memories("Pengguna lebih suka jawaban singkat.")
    paraphrase = memories("Pengguna menyukai jawaban yang ringkas.")
    exact = memories("Pengguna lebih suka jawaban singkat.")
    trace = [OK] * 5
    for label, payload in (("asli", first), ("parafrase", paraphrase), ("persis", exact)):
        saved = learning.review_after_turn("tolong rapikan laporan", "ok", trace, [], "c1", generate=FakeModel(payload))
        print(f"- {label}: tersimpan_baru={len(saved)} total_memori={agent_memory.count()}")
    print()

    print("## 4. Habit review: >40 pesan antre dan model gagal\n")
    fresh()
    user_messages(55)
    model = FakeModel(memories("Pengguna sering bekerja pada malam hari."))
    saved = learning_habits.run(generate=model)
    state = learning_habits._state()
    print(f"- 55 pesan antre: dikirim_ke_model<=40 tersimpan={len(saved)} last_at={state.get('last_at')} sisa_baru={learning_habits.count_new()} (15 pesan tertua tak pernah ditinjau)")
    fresh()
    user_messages(12)
    model = FakeModel(None)
    saved = learning_habits.run(generate=model)
    print(f"- model mengembalikan parsed=None: tersimpan={len(saved)} sisa_baru={learning_habits.count_new()} last_at={learning_habits._state().get('last_at')}")
    fresh()
    user_messages(12)
    model = FakeModel(RuntimeError("model down"))
    saved = learning_habits.run(generate=model)
    print(f"- model melempar: tersimpan={len(saved)} sisa_baru={learning_habits.count_new()} kuota_terpakai={learning_quota.used_today()}")
    print()

    print("## 5. Recall memori ke prompt (query = pesan sekarang saja)\n")
    fresh()
    agent_memory.add("Proyek utama pengguna bernama Works, aplikasi desktop agent.", "fact", importance=5, source="agent")
    agent_memory.add("Pengguna memakai Windows untuk pengembangan harian.", "fact", importance=1, source="agent")
    agent_memory.add("Proyek lama pengguna adalah toko kopi di Bandung.", "fact", importance=1, source="agent")
    for query in (
        "lanjutkan pekerjaan yang tadi",
        "apa kabar proyek utama saya",
        "bantu saya dengan aplikasi desktop agent proyek",
        "which project am I building",
    ):
        block = agent_memory.recall_block(query, embedder=lambda texts: (_ for _ in ()).throw(RuntimeError("tanpa embedding")))
        hits = [line for line in block.splitlines() if line.startswith("- ")]
        print(f"- {query!r}: memori_masuk={len(hits)}")
    db.execute("UPDATE agent_memories SET state = 'stale' WHERE content LIKE 'Proyek lama%'")
    block = agent_memory.recall_block("ceritakan proyek lama pengguna toko kopi", embedder=lambda texts: (_ for _ in ()).throw(RuntimeError("x")))
    print(f"- memori stale tetap ikut ke prompt: {'toko kopi' in block}")
    embed.stop()


if __name__ == "__main__":
    main()
