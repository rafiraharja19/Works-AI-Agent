# 14b 9.5a Mockup dropdown font

- Nama sesi: `p9-5a-mockup-dropdown-font`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p9-5a-mockup-dropdown-font`
- Batch: P9 jalur A (mockup sisipan)
- PR: (belum)

## Brief

Kerjakan sub-phase **9.5a mockup sisipan dropdown font**.

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main` (memuat PR 398). Baca:
- `CLAUDE.md`;
- `docs/design/rencana-14b-21.md`: bagian **9.5a** di §11 (berkas, mockup, logika, uji, selesai bila, titik berhenti), §3–§7 untuk konteks, dan §12 keputusan pemilik 2026-11-11;
- "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`;
- `docs/design/apple-design.md` dan lembar `docs/design/mockup-14b-spec/settings.md` (mockup menang; nilai tanpa token memakai token terdekat).

Hanya mockup dan lembar spesifikasi, tanpa kode aplikasi. Pola 6.1a–6.6a (contoh: `docs/status/penugasan/` untuk p6-*a).
- Tambahkan keadaan baru di `docs/design/mockup-14b.html` seksi `settings` (Appearance): dropdown terbuka **Interface font** (Default / System UI / Serif), **Response font** (Match interface / Sans / System), **Code font size** (11–16 px), mengikuti gaya pop yang sudah ada di mockup (pop Code theme) kecuali ada alasan jelas.
- Perbarui `docs/design/mockup-14b-spec/` lewat skrip yang ada (`node scripts/mockup-spec.mjs`; tes determinisme harus lulus).
- Render terang + gelap, 1280 dan 1712: `cd apps/desktop && node scripts/gerbang-mockup.mjs --section settings --only mockup ...` ke `docs/status/uji-14b/p9-5a/`.
- PR berhenti di **persetujuan pemilik atas tampilan**; main chat menunjukkan render ke pemilik.

**Uji:**
- Tes determinisme lembar spesifikasi lulus; `test_docs_sync` lulus.
- Render keadaan baru terang + gelap, 1280/1712.

**Titik berhenti:** seperti di `docs/design/rencana-14b-21.md` untuk 9.5a, ditambah: butuh migrasi; keputusan visual yang tidak diatur mockup; berkas jauh melebihi daftar. Berhenti dan lapor ke main chat.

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

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b P9 Appearance + Notifications. Rencana: `docs/design/rencana-14b-21.md` (PR 398). 9.5a menggambar dropdown terbuka yang belum ada di mockup 0.4; pemilik menyetujui sebelum 9.5/9.6. Mockup `docs/design/mockup-14b.html` sumber kebenaran. Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Catatan main chat
