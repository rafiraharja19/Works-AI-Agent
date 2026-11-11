import sys
root = sys.argv[1]
ns = {}
exec(open(sys.argv[2], encoding="utf-8").read().split("b90 = ")[0].replace("root = sys.argv[1]", ""), ns)
doc = ns["doc"]
b = r"""Kerjakan sub-phase **3.6b Penjaga ganti branch: folder kerja bersama dan run yang sedang berhenti** (temuan audit main chat 2026-11-11, disetujui pemilik).

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main`. Baca:
- `CLAUDE.md`;
- §3.6 di `docs/design/rencana-perbaikan-pasca-audit-14b.md`;
- `services/agent/routers/conversations.py` (`_git_target`, rute `git/switch` dan `git/worktree`);
- `services/agent/run_manager.py` (`active_for`);
- `services/agent/store/chat_data.py` (`get_work_folder`);
- `services/agent/test_git_switch_3_6.py`.

**Masalah (kasus konkret):**
1. `_git_target` hanya menolak (409 `conversation_busy`) bila percakapan ITU yang sedang bekerja. Kolom `work_folder` tidak unik, jadi chat A bisa menjalankan `npm test` di `D:\proj` sementara chat B dengan folder yang sama mengganti branch. Berkas di bawah run A berubah di tengah jalan.
2. `active_for` tidak menghitung run dengan `stop_requested` yang belum `finished`. Stop belum membunuh proses shell (AS-40), jadi branch bisa diganti saat proses lama masih berjalan.

**Logika perbaikan (sekecil mungkin):**
- Tambah satu fungsi di `run_manager.py`. Fungsi ini mengembalikan True bila ada run yang belum `finished` (termasuk yang `stop_requested`) dan percakapannya memiliki folder kerja yang sama dengan folder ini.
- "Sama" berarti sama setelah `store.audit.normalize`, atau berada di repo git yang sama bila mudah didapat dari `worktrees`. Bila repo sulit didapat, cukup folder yang sama dan catat batasnya di PR.
- `_git_target` memakai fungsi baru ini untuk `git/switch` dan `git/worktree`. Pesan galat tetap 409 `conversation_busy`, dengan teks yang menyebut percakapan lain.
- `active_for` yang dipakai tempat lain TIDAK diubah perilakunya.

**Uji:**
- `test_git_switch_3_6.py`: tambah kasus (a) run aktif di percakapan lain dengan folder sama → 409; (b) folder berbeda → tetap boleh; (c) run `stop_requested` yang belum selesai → 409; (d) run selesai → boleh.
- `cd services/agent && .venv/Scripts/python.exe run_offline_tests.py` 0 gagal (sekali saja), dengan angka.

**Selesai bila:** tes baru dan suite hijau.

**Titik berhenti (berhenti dan lapor ke main chat):** butuh migrasi; perubahan `active_for` ternyata diperlukan oleh pemanggil lain; lebih dari 4 berkas.
"""
n, t = "p3-6b-penjaga-branch", "14b 3.6b Penjaga ganti branch folder bersama"
open(f"{root}/docs/status/penugasan/{n}.md", "w", encoding="utf-8", newline="").write(doc(n, t, "fase-14b-p3-6b-penjaga-branch", "Sonnet 5.5", "medium", "P3 (temuan audit)", b,
 "Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b. 3.6 (PR 317) menambah ganti branch/worktree untuk folder kerja percakapan. Audit main chat 2026-11-11 menemukan penjaganya hanya memeriksa percakapan itu sendiri; pemilik minta diperbaiki sebelum 6.2 memasang UI ganti branch. Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas."))
p = f"{root}/docs/status/penugasan/README.md"
s = open(p, encoding="utf-8").read()
a = "| 2026-11-11 | [p10-7-tes-20-3](p10-7-tes-20-3.md)"
i = s.index(a); j = s.index("\n", i) + 1
s = s[:j] + f"| 2026-11-11 | [{n}]({n}.md) | {t} | claude-sonnet-5-5 | medium | — | — |\n" + s[j:]
assert "## Penugasan (155)" in s
s = s.replace("## Penugasan (155)", "## Penugasan (156)")
open(p, "w", encoding="utf-8", newline="").write(s)
print("ok")
