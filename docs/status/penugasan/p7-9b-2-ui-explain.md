# p7-9b-2-ui-explain

- **Judul:** 14b 7.9b-2 UI Explain dari seleksi + versi
- **Branch:** `fase-14b-p7-9b-2-ui-explain`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** 7.9b / 10.8

## Brief

**PENTING, sesi ini dimulai lebih awal dan MENUNGGU.** Jangan mengubah apa pun sampai main chat mengirim pesan berisi **"MULAI 7.9b-2"** (setelah mockup 7.9b-m disetujui pemilik dan 7.9b-1 merge). Saat pesan itu datang: `git fetch origin`, reset ke `origin/main`, baca ulang brief ini, baru kerjakan.

Kerjakan **7.9b-2** sesuai rencana (bagian 7.9b-2). Berkas: `apps/ui/src/components/chat-explain-markers.tsx` dan turunannya, `lib/explain-notes.ts`, API klien, tes. Acuan visual: keadaan 7.9b-m di mockup seksi `explain`. Uji: `cd apps/ui && npm run typecheck && npm run lint && npx vitest run` dengan angka; Electron 1280/1488/1712 terang + gelap tanpa crash; gerbang 1.2 berdampingan mockup di `docs/status/uji-14b/p7-9b-2/`.

Baca: `CLAUDE.md`; `docs/design/rencana-7-9b-explain.md` (rencana disetujui pemilik, keputusan E1–E5); "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`; `docs/design/apple-design.md`.

Aturan:
- `WORKS_DATA_DIR` sementara; DB nyata tidak disentuh.
- Aturan giliran: jangan akhiri giliran saat tugas latar berjalan (`timeout` maks 10 menit per perintah, atau Monitor); commit + push tiap kemajuan; akhiri dengan laporan akhir atau laporan hambatan.
- Commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit, Python LF.

**Titik berhenti:** keputusan visual/arsitektur yang tidak diatur rencana; lebih dari 10 berkas di luar tes. Buka PR, lapor ke main chat. Jangan merge.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b pasca-audit. P9 dan batch 5D selesai. Pemilik meminta 7.9b lalu 10.8. Main chat (Opus) memeriksa PR, memantau CI, dan merge. Balas bahasa Indonesia, ringkas.

## Catatan main chat
