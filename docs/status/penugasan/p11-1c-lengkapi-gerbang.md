# p11-1c-lengkapi-gerbang

- **Judul:** 14b 11.1c Lengkapi gerbang 7 seksi + konsol
- **Branch:** `fase-14b-p11-1c-lengkapi-gerbang`
- **Model / effort:** claude-sonnet-5-5 / medium (naik ke high bila perlu, lapor di PR)
- **Batch:** P11 (keputusan pemilik 2026-11-13)

## Brief

Laporan sweep `docs/status/uji-14b/p11-1/laporan.md` (PR 445) punya dua temuan yang ditangani di sini:
- **G1:** 7 dari 11 seksi tidak punya skrip Works di gerbang: sidebar, sources, subagen, side-chat, chat-changes, chat-stream, activity-stream (28 keadaan).
- **G2:** skrip tidak merekam konsol/crash, dan keadaan kartu `answered`, `expired`, `cancelled`, `chatDiff` belum ada seed.

Kerjakan:
1. Tambah entri `SECTIONS` di `apps/desktop/scripts/gerbang-mockup.mjs` untuk 7 seksi itu: judul percakapan seed, klik keadaan, dan selector foto, untuk semua keadaan mockup yang UI-nya ada di Works. Keadaan yang UI-nya belum ada: `works: null` dengan catatan.
2. Tambah data seed yang dibutuhkan di `services/agent/scripts/manual/seed_ui_audit.py` (mode yang dipakai gerbang). Data lama tidak dihapus. Data yang ditambah:
   - kartu answered, expired, dan cancelled;
   - chat diff;
   - sumber web;
   - subagen;
   - side chat;
   - activity stream;
   - satu jawaban dengan catatan Explain.
3. Rekam konsol dan crash. Gerbang menyimpan galat konsol dan `render-process-gone` per seksi/keadaan/lebar ke `console.json` di folder keluaran, dan `index.html` menampilkannya.
4. Tambah keadaan pemeriksa crash #185: percakapan dengan catatan Explain, dipotret di 1488, 1600, dan 1712.
5. Perbarui `docs/design/gerbang-mockup.md`: tabel seksi dan tanda skrip Works ✅.
6. Ulang sweep penuh: 11 seksi, `--state all --widths 1280,1488,1712,1920 --themes light,dark`. Tulis `docs/status/uji-14b/p11-1c/laporan.md` dengan format yang sama dengan laporan 11.1:
   - ringkasan per seksi;
   - beda bernomor (Besar/Sedang/Kecil);
   - galat konsol dan crash.

   Lampirkan PNG berdampingan 1280 + 1712 hanya untuk seksi baru.
7. Uji:
   - `run_offline_tests.py` 0 gagal (seed disentuh);
   - gerbang `--list` dan satu seksi baru berjalan.
8. Buka PR, lalu lapor ke main chat. **Jangan merge.**

Baca:
- `CLAUDE.md`;
- "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`;
- `docs/design/gerbang-mockup.md`;
- `docs/status/uji-14b/p11-1/laporan.md`.

Aturan:
- Jangan mengubah kode UI (`apps/ui/src`). Bila sebuah keadaan tidak bisa difoto tanpa mengubah UI, catat sebagai temuan.
- `WORKS_DATA_DIR` sementara; DB nyata tidak disentuh.
- Prasyarat worktree baru: `node node_modules/electron/install.js`.
- Aturan giliran:
  - jangan akhiri giliran saat tugas latar berjalan (`timeout` maks 10 menit per perintah, atau Monitor);
  - commit + push tiap kemajuan;
  - akhiri dengan laporan akhir atau laporan hambatan.
- Commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit, Python LF.

**Titik berhenti:** PR terbuka, atau perubahan menyentuh lebih dari 2 berkas tambahan di luar brief.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b pasca-audit, gerbang akhir P11. Sweep 11.1 (PR 445) hanya mengukur 4 dari 11 seksi. Pemilik memilih melengkapi gerbang dan memastikan beda Besar dulu (11.1b berjalan paralel, audit saja), baru merencanakan perbaikan. Main chat (Opus) memeriksa dan merge. Balas bahasa Indonesia, ringkas.
