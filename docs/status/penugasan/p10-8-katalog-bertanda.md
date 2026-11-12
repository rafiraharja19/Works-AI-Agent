# p10-8-katalog-bertanda

- **Judul:** 14b 10.8 Katalog bertanda (PR 127) sampai kunci
- **Branch:** `fase-14b-p10-8-katalog-bertanda`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** 7.9b / 10.8

## Brief

**PENTING, sesi ini dimulai lebih awal dan MENUNGGU.** Jangan mengubah apa pun sampai main chat mengirim pesan berisi **"MULAI 10.8"** (setelah 7.9b selesai). Saat pesan itu datang: `git fetch origin`, reset ke `origin/main`, baca ulang brief ini, baru kerjakan.

Kerjakan **10.8 Katalog bertanda** (rencana induk P10 §10.8): bawa PR 127 (branch `katalog-manifes-bertanda`) ke keadaan `main` terbaru. Gabungkan `origin/main` ke branch itu (merge biasa, tanpa force push), selesaikan konflik (perhatikan `knowledge/catalog-tab.tsx` yang kini memakai `CodeView`, dan perubahan katalog 3.7b), jalankan ulang `test_catalog_manifest.py`, suite offline (0 gagal), dan vitest. Perbarui deskripsi PR 127 (Status, angka uji terbaru). **Berhenti di titik kunci:** `PUBLIC_KEYS_B64` tetap kosong (fitur mati); tulis langkah untuk pemilik (`sign_manifest.py keygen` di luar repo, kirim kunci PUBLIK). Kunci pribadi tidak pernah disentuh agent.

Baca: `CLAUDE.md`; `docs/design/rencana-7-9b-explain.md` (rencana disetujui pemilik, keputusan E1–E5); "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`; `docs/design/apple-design.md`.

Aturan:
- `WORKS_DATA_DIR` sementara; DB nyata tidak disentuh.
- Aturan giliran: jangan akhiri giliran saat tugas latar berjalan (`timeout` maks 10 menit per perintah, atau Monitor); commit + push tiap kemajuan; akhiri dengan laporan akhir atau laporan hambatan.
- Commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit, Python LF.

**Titik berhenti:** keputusan visual/arsitektur yang tidak diatur rencana; lebih dari 10 berkas di luar tes. Buka PR, lapor ke main chat. Jangan merge.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b pasca-audit. P9 dan batch 5D selesai. Pemilik meminta 7.9b lalu 10.8. Main chat (Opus) memeriksa PR, memantau CI, dan merge. Balas bahasa Indonesia, ringkas.

## Catatan main chat
