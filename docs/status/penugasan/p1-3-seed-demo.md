# P1.3 Seed demo

- Nama sesi: `p1-3-seed-demo`
- Id sesi: `local_8231464f-57a8-4752-bcce-cca910c75fd4`
- Dimulai: 2026-11-07T06:36:33.073Z
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `claude/fase-14b-p1-3-seed-demo-1eba0a`
- PR: [#310](https://github.com/rafiraharja19/Works-AI-Agent/pull/310) (MERGED)
- Aktivitas terakhir: 2026-11-07T07:10:24.388Z
- Diarsipkan: tidak

## Brief

Sub-phase **1.3 — Seed demo** (spesifikasi: `docs/design/rencana-perbaikan-pasca-audit-14b.md` §1.3).

**Berkas:** `services/agent/scripts/.../seed_ui_audit.py` mode `--demo` (cari dengan `git grep seed_ui_audit`), `seedDemo` di skrip demo desktop (cari `git grep seedDemo`), tes terkait.

**Isi seed yang ditambahkan:**
- percakapan Starred;
- jawaban dengan 5 sumber web (untuk Sources/sitasi);
- folder demo berisi repo git sementara dengan 2 branch dan 1 worktree (untuk baris Git, dibuat di folder sementara demo, bukan di repo Works);
- percakapan dengan subagen selesai dan berjalan;
- satu pertanyaan, satu izin, satu jawaban Answered (plus Expired/Cancelled bila skema sudah mendukung);
- percakapan dari kanal lain (mis. Telegram/WhatsApp) bila skema mendukung, untuk grup/filter kanal sidebar.
Bila data/backend yang dibutuhkan belum ada di skema: **berhenti** untuk butir itu, catat di PR, jangan membuat migrasi.

**Selesai bila:** `npm run demo:semua -- --reset` menampilkan semua data itu (verifikasi di Electron nyata, terang + gelap, screenshot ke `docs/status/uji-14b/p1-3/`). Data demo lama tetap ada. DB nyata tidak pernah disentuh (`WORKS_DATA_DIR` sementara).

**Aturan:**
- `git fetch origin`; branch worktree ini dari `origin/main`. Python LF.
- Tes backend `cd services/agent && .venv/Scripts/python.exe run_offline_tests.py` = 0 gagal bila backend disentuh (buat venv worktree bila belum ada).
- Commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit.
- PR ke `main`; badan PR bagian **Status**: hasil uji (perintah + angka), path screenshot, butir yang belum bisa di-seed, berkas di luar brief.
- **Jangan** ubah `docs/status/perbaikan-pasca-audit-14b.md`.
- Jangan merge sendiri, jangan pantau CI dengan loop. Konflik: merge `origin/main` biasa.
- Jangan push ke main; jangan sentuh `D:\VSCode\TaskuBuddyWebDevelopment`; jangan pakai Supabase MCP.

## Latar (background)

Proyek Works (Electron + React + FastAPI + SQLite) di D:\VSCode\Works-AI-Agent. Fase 14b, rencana perbaikan pasca-audit (docs/design/rencana-perbaikan-pasca-audit-14b.md), gelombang 3 batch 3A. Demo `npm run demo:semua` (D1, PR 286/288/290) menyalakan Works dengan data contoh di WORKS_DATA_DIR sementara; keputusan D1: data demo lama tidak dihapus. Gerbang 1.2 (PR 302) mencatat seed belum punya multi-kanal dan keadaan Answered/Expired/Cancelled. Main chat (Opus) mengorkestrasi dan merge. Jawab dalam Bahasa Indonesia.
