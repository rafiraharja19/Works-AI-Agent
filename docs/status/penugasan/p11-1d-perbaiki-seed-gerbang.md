# p11-1d-perbaiki-seed-gerbang

- **Judul:** 14b 11.1d Perbaiki seed gerbang + sweep ulang 5 seksi
- **Branch:** `fase-14b-p11-1d-perbaiki-seed-gerbang`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** P11 (pemilik setuju 2026-11-13)

## Brief

Laporan 11.1b (`docs/status/uji-14b/p11-1b/laporan.md`, PR 447) membuktikan bahwa beda Besar B1, B2, S1, S2, dan I1 adalah artefak seed, bukan bug UI. Laporan 11.1c (`docs/status/uji-14b/p11-1c/laporan.md`, PR 448) dibuat paralel dan belum memakai temuan itu: B1/AS2 masih tercatat. Sub-phase ini memperbaiki bentuk data seed gerbang, lalu mengukur ulang.

Kerjakan:
1. `services/agent/scripts/manual/seed_ui_audit.py` (mode yang dipakai gerbang):
   - **Varian approval** `ASK_VARIANTS` ("persetujuan kode", "shell panjang", "persetujuan diff"; lihat `seed_ui_audit.py:103-111`) diubah ke bentuk nyata:
     - field `kind: "approval"`, `tool`, `target`, `expires_at`, `detail` (`{type:"diff"}` untuk diff);
     - id opsi `approve` / `approve_session` / `deny`;
     - label Inggris ringkas tanpa deskripsi;
     - deskripsi `summary` bila mockup menampilkannya (AS2).

     Acuan bentuk: `docs/status/uji-14b/p11-1b/seed_extra.py`, `card-utils.ts`, `approval-blocks.tsx`.
   - **Sidebar:** percakapan dari 4 kanal (desktop, whatsapp, telegram, email; isi `origin_channel`) dan 1 percakapan `pinned` (Starred), langsung di seed, bukan lewat HTTP.
   - **Inbox:** id opsi `approve_chat` di `seed_p8_5.py` diganti `approve_session` bila berkas itu dipakai gerbang. Tambah satu job beramplop (`write_folders` + shell) agar "Add to job permissions" tampil (`job_envelope.py:258-261`).
   - Data lama tidak dihapus kecuali bentuk yang salah di atas. Tes `test_seed_ui_audit.py` diperbarui.
2. Bila selector `SECTIONS` perlu menyesuaikan seed baru, ubah `apps/desktop/scripts/gerbang-mockup.mjs` seperlunya.
3. Sweep ulang seksi `kartu-inline`, `sidebar-kanal`, `inbox`, `activity-stream`, `sidebar`:
   - `--state all --widths 1280,1488,1712,1920 --themes light,dark`;
   - folder mentah di luar repo.
4. Tulis `docs/status/uji-14b/p11-1d/laporan.md`:
   - untuk tiap B1–B4, S1–S4, I1–I4, AS2, SB1: status baru (gugur / tetap / berubah tingkat), dengan bukti;
   - beda baru bila ada, bernomor Besar/Sedang/Kecil;
   - galat konsol;
   - PNG berdampingan 1280 + 1712 terang+gelap hanya untuk keadaan yang berubah.
5. Uji:
   - `run_offline_tests.py` 0 gagal;
   - gerbang `--list` berjalan.
6. Buka PR, lalu lapor ke main chat. **Jangan merge.**

Baca:
- `CLAUDE.md`;
- "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`;
- `docs/design/gerbang-mockup.md`;
- laporan 11.1, 11.1b, 11.1c.

Aturan:
- Jangan mengubah kode UI (`apps/ui/src`). Bila sebuah beda ternyata bug UI nyata, catat saja beserta berkas penyebabnya.
- `WORKS_DATA_DIR` sementara; DB nyata tidak disentuh.
- Prasyarat worktree baru: `node node_modules/electron/install.js`, `npm ci`, `npm run build` di `apps/ui`.
- Aturan giliran:
  - jangan akhiri giliran saat tugas latar berjalan (`timeout` maks 10 menit per perintah, atau Monitor);
  - commit + push tiap kemajuan;
  - akhiri dengan laporan akhir atau laporan hambatan.
- Commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit, Python LF.

**Titik berhenti:** PR terbuka, atau perubahan menyentuh lebih dari 2 berkas tambahan di luar brief.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b pasca-audit, gerbang akhir P11. Sesudah 11.1d, main chat menyusun rencana perbaikan dari beda yang tersisa dan pemilik memilih. Main chat (Opus) memeriksa dan merge. Balas bahasa Indonesia, ringkas.
