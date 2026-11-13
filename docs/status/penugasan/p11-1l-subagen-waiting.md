# p11-1l-subagen-waiting

- **Judul:** 14b 11.1l Status Waiting subagen (backend + UI)
- **Branch:** `fase-14b-p11-1l-subagen-waiting`
- **Model / effort:** claude-sonnet-5-5 / high (backend + migrasi)
- **Batch:** P11 ([rencana-p11-perbaikan-gerbang.md](../../design/rencana-p11-perbaikan-gerbang.md)); keputusan pemilik 2026-11-13: dikerjakan sekarang, sebelum 11.2

## Brief

Mockup seksi `subagen` ("Kartu subagen di Session rail") menampilkan status **"Waiting for researcher"**: subagen writer menunggu hasil subagen researcher. Laporan 11.1i (`docs/status/uji-14b/p11-1i/laporan.md`, bagian SG1) mencatat keadaan sekarang:
- backend tidak punya status `waiting`;
- backend tidak punya relasi ketergantungan antar run;
- status yang ada: running, completed, cancelled, budget_exceeded, needs_approval, failed.

Kerjakan **dalam dua tahap**.

**Tahap 1. Usulan desain (berhenti di sini):**
1. Pelajari:
   - cara subagen paralel dijalankan dan bagaimana satu subagen bisa memakai hasil subagen lain (`subagents.py`, `run_manager.py`, `run_status.py`, `store/` terkait, tool delegasi);
   - apakah "menunggu" sudah terjadi di runtime walau statusnya tidak tercatat.
2. Tulis `docs/status/uji-14b/p11-1l/usulan.md`, berisi:
   - (a) model status: nilai `waiting` beserta transisi masuk dan keluarnya;
   - (b) relasi ketergantungan, misalnya kolom `waiting_for_run_id`, beserta siapa yang mengisinya dan kapan;
   - (c) migrasi DB: nomor, SQL, kompatibilitas mundur, tes naik dari skema terakhir;
   - (d) frame SSE/API yang berubah;
   - (e) dampak ke Remote, Telegram/WhatsApp, Tasks/Activity, dan pembersihan run;
   - (f) alternatif tanpa migrasi bila ada, misalnya status turunan dari data yang sudah ada.
3. Commit, push, buka PR draf, lapor ke main chat. **Berhenti.** Pemilik memutuskan skema sebelum tahap 2.

**Tahap 2. Implementasi (hanya setelah main chat meneruskan persetujuan pemilik):**
- backend + migrasi + tes (`run_offline_tests.py` 0 gagal, tes migrasi, tes transisi status);
- UI `apps/ui/src/components/inspector/subagents-card.tsx`:
  - status "Waiting for <profil>" mengikuti mockup;
  - tombol Stop tetap berfungsi pada run yang menunggu;
- vitest;
- Electron `npm run gerbang:mockup -- --section subagen --state all`, 1280/1712 terang+gelap; tambah seed bila perlu;
- laporan `docs/status/uji-14b/p11-1l/laporan.md`, PR siap, lapor. **Jangan merge.**

Baca:
- `CLAUDE.md`;
- "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`;
- laporan 11.1i;
- `docs/ARCHITECTURE.md` bagian subagen/run.

Aturan:
- Migrasi, skema, dan keamanan diputuskan pemilik; sesi berhenti dan bertanya.
- `WORKS_DATA_DIR` sementara; DB nyata tidak disentuh. Jangan import `main` tanpa `WORKS_DATA_DIR` sementara.
- Aturan giliran:
  - jangan akhiri giliran saat tugas latar berjalan (`timeout` maks 10 menit per perintah, atau Monitor);
  - commit + push tiap kemajuan, lalu periksa bahwa commit ada di remote;
  - akhiri dengan laporan akhir atau laporan hambatan.
- Commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit, Python LF.

**Titik berhenti:** akhir tahap 1 (usulan), lalu PR siap di akhir tahap 2.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b pasca-audit, gerbang akhir P11. Pemilik memilih semua beda UI nyata diperbaiki mengikuti mockup. Kartu subagen di rail (11.1i, PR 457) sudah sama dengan mockup kecuali status Waiting, yang butuh backend. Pemilik (2026-11-13) memilih mengerjakannya sekarang. Main chat (Opus) memeriksa dan merge. Balas bahasa Indonesia, ringkas.
