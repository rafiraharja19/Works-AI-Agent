# p8-5-visual-inbox

- **Judul:** 14b 8.5 Visual Inbox sesuai mockup
- **Branch:** `fase-14b-p8-5-visual-inbox`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** 5D

## Brief

Kerjakan sub-phase **8.5 Visual Inbox**.

**PENTING, sesi ini dimulai lebih awal dan MENUNGGU.** Jangan mengubah apa pun sampai main chat mengirim pesan berisi **"MULAI 8.5"**. Saat pesan itu datang: `git fetch origin`, reset branch ke `origin/main` (8.4 sudah merge), baca ulang brief ini, baru kerjakan.

Baca:
- `CLAUDE.md`, `docs/design/apple-design.md`;
- `docs/design/rencana-perbaikan-pasca-audit-14b.md`: bagian sub-phase ini (P8), "Aturan kerja tiap sub-phase", "Peta warna mockup → Works", K14;
- `docs/design/rencana-gelombang-5-pasca-audit.md`: batch 5D;
- lembar spesifikasi `docs/design/mockup-14b-spec/inbox.md` (mockup menang); mockup `docs/design/mockup-14b.html` seksi `inbox`.

Keadaan sekarang: P9 selesai (PR 417–434). Pane Settings › Notifications ada (9.14); kategori `needs_approval` dipakai izin chat dan izin task (satu kunci). Komponen: `components/inbox-page.tsx`, `routes/inbox.tsx`.

Aturan:
- `WORKS_DATA_DIR` sementara + seed; DB nyata tidak disentuh.
- Gerbang 1.2: Electron nyata, jendela 1280 dan 1712 asli, terang + gelap, berdampingan dengan PNG mockup (`apps/desktop/scripts/gerbang-mockup.mjs`), di `docs/status/uji-14b/<id>/`.
- Aturan giliran: jangan akhiri giliran saat tugas latar berjalan (`timeout` maks 10 menit per perintah, atau Monitor); commit + push tiap kemajuan; akhiri dengan laporan akhir (PR siap) atau laporan hambatan.
- Commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit, Python LF.

**Titik berhenti (berhenti dan lapor):** keputusan visual yang tidak diatur mockup; butuh migrasi atau endpoint backend baru; lebih dari 10 berkas di luar tes. Buka PR, lapor ke main chat. Jangan merge.

**Berkas:** komponen item Inbox (`components/inbox-page.tsx` dan turunannya), tes.

**Acuan `.item` (mockup `inbox`):**
- hairline, radius 12, padding 12px 14px, gap 12;
- ikon 30px radius 8 `--surface-1`;
- judul 13/500, deskripsi 12px, sumber "From …" 11px muted;
- tombol 12px; judul seksi `.sec` 12px muted;
- segmented varian inbox (4.5; `SegmentedControl` sudah punya varian `pane` dari 9.11, pakai yang cocok);
- "Updates" berasal dari Notifications (K14, pane 9.14).

**Uji:**
- typecheck, lint, vitest dengan angka.
- Gerbang 1.2 semua keadaan seksi mockup `inbox`.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b batch 5D (Inbox, P8). Rencana: `docs/design/rencana-perbaikan-pasca-audit-14b.md` dan `docs/design/rencana-gelombang-5-pasca-audit.md`. Main chat (Opus) memeriksa PR, memantau CI, dan merge. Balas bahasa Indonesia, ringkas.

## Catatan main chat

**2026-11-12, keputusan pemilik (PR 436).** Deskripsi item Inbox dipotong 2 baris (elipsis, teks lengkap di tooltip); perintah/path dalam font mono seperti mockup. Gerbang diulang dengan seed yang memuat tombol keputusan 8.4a, item skill, tool/MCP, Done, dan Updates.
