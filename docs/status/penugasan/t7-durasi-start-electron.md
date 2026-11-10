# 14b T7: durasi activity-interaksi dan Electron gagal mulai

- Nama sesi: `t7-durasi-start-electron`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-t7-durasi-start-electron`
- Batch: 4C (sisa; tes goyah)
- PR: (belum)

## Brief

Kerjakan sub-phase **T7** (permintaan pemilik 2026-11-10). Lingkupnya alat uji `apps/desktop/test/`.

1. **Durasi `activity-interaksi`.** Uji ini sekitar 10,5 menit (sebelumnya 13+ menit dan pernah macet, T5 PR 355). Cari waktu yang terbuang dengan memprofil durasi per langkah, mis. tunggu tetap (`sleep`) yang bisa diganti tunggu kondisi, atau restart Electron/backend yang tidak perlu. Target: di bawah 6 menit **tanpa** mengurangi kasus, asersi, atau screenshot.
2. **Electron sesekali gagal mulai** di `p6-4-files-interaksi.mjs` (dilaporkan sesi 6.4). Reproduksi, cari akarnya (port bentrok, sisa proses, CDP belum siap, `WORKS_DATA_DIR` terkunci, dsb.), dan perbaiki di helper bersama (`cdp.mjs` atau peluncur yang dipakai semua skrip), di satu tempat.

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main`. Baca:
- `CLAUDE.md`;
- `docs/status/penugasan/t4-suite-macet.md`, `t5-vitest-goyah.md`, `t6-screenshot-cdp.md`;
- `apps/desktop/test/cdp.mjs` (`restoreWindow` dari T6, batas 30 detik).

**Aturan tes goyah (pemilik):**
- Jangan menaikkan batas waktu.
- Jangan menambah retry tes.
- Jangan menghapus kasus, asersi, atau screenshot.
- Tunggu tetap boleh diganti tunggu kondisi yang setara.

**Uji:**
- `activity-interaksi` 3× lulus; catat durasi sebelum dan sesudah.
- `p6-4-files-interaksi.mjs` jalan penuh 5× lulus tanpa gagal mulai; catat angka kegagalan sebelum (bila bisa direproduksi).
- `WORKS_DATA_DIR` sementara; venv `D:/VSCode/Works-AI-Agent/services/agent/.venv`.
- Maksimal 2 Electron bersamaan dari sesi ini (sesi 4C-sisa berjalan paralel).
- Saat mematikan proses uji, saring node.exe/electron.exe milik uji. Jangan mematikan runner CI (`Runner.*`).

**Titik berhenti:**
- akar di kode produksi (main process Electron atau backend);
- butuh mengubah lebih dari 5 berkas;
- target durasi hanya tercapai dengan mengurangi cakupan; laporkan angka dan usulan.
- gagal mulai tidak bisa direproduksi setelah upaya wajar; laporkan analisis.

**Aturan:**
- Jangan sentuh DB nyata. Jangan melonggarkan tes.
- Jangan mengubah `p6-2-git-interaksi.mjs` atau `p6-6-subagen-interaksi.mjs` (wilayah sesi 4C-sisa).
- Stage path eksplisit.
- Commit `git -c user.name="RAFI RAHARJA" commit`, pesan diakhiri `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Pemilik mengizinkan commit, push, dan PR untuk branch ini.
- PR ke `main` dengan bagian **Status** (akar, uji + angka sebelum/sesudah, beda tersisa), diakhiri "🤖 Generated with [Claude Code](https://claude.com/claude-code)".
- Jangan merge. Jangan memantau CI dengan loop.
- Jangan ubah `docs/status/perbaikan-pasca-audit-14b.md`.
- Lapor: nomor PR, akar, angka.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b. CI berjalan di 2 runner self-hosted yang berbagi mesin (RAM 11,7 GB) dengan sesi uji. Tes goyah diperbaiki lewat sub-phase T-n (T1 PR 313 sampai T6 PR 368). Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Catatan main chat

### 2026-11-10 — merge
PR 371 merge (3b88a000). CI hijau. Akar durasi: 14 tunggu `[data-composer-controls]` (elemen sudah tidak ada) habis waktu 30 dtk tiap kali; diganti `[data-composer-input]`. activity-interaksi 649 → ±92 dtk, 3× 94/94 (laporan sesi). p6-4 memakai `freePort()`; gagal mulai tidak tereproduksi, 5× 32/32.
