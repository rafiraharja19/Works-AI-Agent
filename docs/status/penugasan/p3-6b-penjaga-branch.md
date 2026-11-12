# 14b 3.6b Penjaga ganti branch folder bersama

- Nama sesi: `p3-6b-penjaga-branch`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p3-6b-penjaga-branch`
- Batch: P3 (temuan audit)
- PR: (belum)

## Brief

Kerjakan sub-phase **3.6b Penjaga ganti branch: folder kerja bersama dan run yang sedang berhenti** (temuan audit main chat 2026-11-11, disetujui pemilik).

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

**Aturan:**
- DB nyata tidak disentuh. Pakai `WORKS_DATA_DIR` sementara (venv `D:/VSCode/Works-AI-Agent/services/agent/.venv`).
- Maksimal 1 Electron dari sesi ini (batas total 3).
- Jangan melonggarkan tes. Stage path eksplisit. File Python memakai LF.
- Commit `git -c user.name="RAFI RAHARJA" commit`, pesan diakhiri `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Pemilik mengizinkan commit, push, dan PR untuk branch ini.
- PR ke `main` dengan bagian **Status** (uji + angka, beda tersisa, berkas di luar brief), diakhiri "🤖 Generated with [Claude Code](https://claude.com/claude-code)".
- Jangan merge. Jangan memantau CI dengan loop. Bila konflik, merge biasa `origin/main`.
- Jangan ubah `docs/status/perbaikan-pasca-audit-14b.md`.
- Lapor: nomor PR, ringkasan, beda tersisa, atau titik berhenti.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b. 3.6 (PR 317) menambah ganti branch/worktree untuk folder kerja percakapan. Audit main chat 2026-11-11 menemukan penjaganya hanya memeriksa percakapan itu sendiri; pemilik minta diperbaiki sebelum 6.2 memasang UI ganti branch. Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Catatan main chat
