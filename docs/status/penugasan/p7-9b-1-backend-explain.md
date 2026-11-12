# p7-9b-1-backend-explain

- **Judul:** 14b 7.9b-1 Backend Explain dari seleksi + versi
- **Branch:** `fase-14b-p7-9b-1-backend-explain`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** 7.9b / 10.8

## Brief

Kerjakan **7.9b-1** sesuai rencana (bagian 7.9b-1): migrasi CHECK 256 KB, bentuk catatan dengan `versions`/`current`/`origin`, `POST .../explain-notes` dan `POST .../explain-notes/{note_id}/again` dengan model aktif percakapan, batas 20 catatan dan 5 versi, Remote diizinkan, incognito/side chat ditolak. Berkas utama: `services/agent/explain_notes.py`, `store/chat_data.py`, `routers/conversations.py`, `store/schema.sql` + migrasi baru, `remote_access.py`, tes. Uji: `cd services/agent && .venv/Scripts/python.exe run_offline_tests.py` 0 gagal. Perbarui `services/agent/docs/api-endpoints.md` dan `database.md`.

Baca: `CLAUDE.md`; `docs/design/rencana-7-9b-explain.md` (rencana disetujui pemilik, keputusan E1–E5); "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`; `docs/design/apple-design.md`.

Aturan:
- `WORKS_DATA_DIR` sementara; DB nyata tidak disentuh.
- Aturan giliran: jangan akhiri giliran saat tugas latar berjalan (`timeout` maks 10 menit per perintah, atau Monitor); commit + push tiap kemajuan; akhiri dengan laporan akhir atau laporan hambatan.
- Commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit, Python LF.

**Titik berhenti:** keputusan visual/arsitektur yang tidak diatur rencana; lebih dari 10 berkas di luar tes. Buka PR, lapor ke main chat. Jangan merge.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b pasca-audit. P9 dan batch 5D selesai. Pemilik meminta 7.9b lalu 10.8. Main chat (Opus) memeriksa PR, memantau CI, dan merge. Balas bahasa Indonesia, ringkas.

## Catatan main chat

**2026-11-12, keputusan pemilik (PR 440).** Tambah cek anggaran (helper yang sama dengan chat) sebelum memanggil model di kedua endpoint; habis = galat `budget_exceeded`, catatan tak berubah, model tak dipanggil.
