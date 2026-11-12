# p7-9b-m-mockup-explain

- **Judul:** 14b 7.9b-m Mockup Explain versi
- **Branch:** `fase-14b-p7-9b-m-mockup-explain`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** 7.9b / 10.8

## Brief

Kerjakan **7.9b-m** sesuai rencana (bagian 7.9b-m). Berkas: `docs/design/mockup-14b.html` seksi `explain`, `docs/design/mockup-14b-spec/` (bangun ulang dengan `scripts/mockup-spec.mjs`). Render PNG terang + gelap tiap keadaan baru ke `docs/status/uji-14b/p7-9b-m/`. Ikuti gaya `.tb`/`.pop` yang ada. Titik berhenti tambahan: pemilik menyetujui screenshot (main chat yang bertanya).

Baca: `CLAUDE.md`; `docs/design/rencana-7-9b-explain.md` (rencana disetujui pemilik, keputusan E1–E5); "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`; `docs/design/apple-design.md`.

Aturan:
- `WORKS_DATA_DIR` sementara; DB nyata tidak disentuh.
- Aturan giliran: jangan akhiri giliran saat tugas latar berjalan (`timeout` maks 10 menit per perintah, atau Monitor); commit + push tiap kemajuan; akhiri dengan laporan akhir atau laporan hambatan.
- Commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit, Python LF.

**Titik berhenti:** keputusan visual/arsitektur yang tidak diatur rencana; lebih dari 10 berkas di luar tes. Buka PR, lapor ke main chat. Jangan merge.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b pasca-audit. P9 dan batch 5D selesai. Pemilik meminta 7.9b lalu 10.8. Main chat (Opus) memeriksa PR, memantau CI, dan merge. Balas bahasa Indonesia, ringkas.

## Catatan main chat

**2026-11-12, persetujuan pemilik.** Mockup 7.9b-m (6 keadaan: seleksi, memuat, versi 2 dari 3, galat, batas penuh, catatan otomatis) disetujui sebagai acuan 7.9b-2. PR 439 merge (ca24a0a0).
