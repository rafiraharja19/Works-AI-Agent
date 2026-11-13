# p11-1m-beda-kecil

- **Judul:** 14b 11.1m Beda Kecil sisa ikut mockup
- **Branch:** `fase-14b-p11-1m-beda-kecil`
- **Model / effort:** claude-sonnet-5-5 / medium (naik ke high bila perlu, lapor di PR)
- **Batch:** P11 tahap 3 ([rencana-p11-perbaikan-gerbang.md](../../design/rencana-p11-perbaikan-gerbang.md)), keputusan pemilik 2026-11-13

## Brief

Perbaiki beda Kecil yang masih **tetap** atau **baru** di laporan 11.1k (`docs/status/uji-14b/p11-1k/laporan.md`, tabel status dan bagian "Beda baru"), mengikuti mockup:
- **T1** Settings: toast "Saved" mengikuti mockup (pil di tengah modal, bukan toast hijau kiri bawah), bila mockup seksi `settings` keadaan `notif-tersimpan` memang begitu.
- **T5** Settings: padding vertikal kartu mengikuti mockup.
- **SB5** Sidebar: warna label nav (New chat/Search/Inbox/Knowledge/Tasks) dan glyph ikon mengikuti mockup. Bilah filter kanal tidak menyentuh tepi kanan.
- **SR4** Rail: kartu Environment menampilkan ringkasan model ("Gemini 2.5 Pro") seperti mockup. Kartu Changes/Background tasks: pastikan UI-nya ada. Bila hanya data seed yang kurang, catat saja.
- **N3** Inbox: judul kartu pertanyaan/skill ("Chat is waiting for you: …", "Supervisor suggests…") mengikuti mockup. Bila judul dibuat backend, ubah hanya teks judulnya di backend beserta tesnya. Bila itu mengubah API, berhenti dan tanya.
- **ST6**: periksa langsung di Electron 1280 terang+gelap apakah modal Settings memang berlatar abu di bagian atas. Bila nyata, ikuti mockup (putih). Bila artefak foto, catat.
- **SB3**: periksa langsung baris folder/Git di kartu Environment setelah kartu dibuka. Bandingkan dengan mockup.
- **G6** gerbang: `cropW` 800 memotong `#main`, sehingga judul toolbar terpotong. Perbaiki di `apps/desktop/scripts/gerbang-mockup.mjs`.
- **G7** gerbang: sisi mockup `inbox` `done`/`updates` dan semua keadaan `activity-stream` identik dengan keadaan awal karena tombol keadaan tidak mengubah tampilan terpotret. Perbaiki klik/tunggu di skrip.

Uji:
- vitest lulus;
- `run_offline_tests.py` 0 gagal bila backend disentuh;
- Electron lewat `npm run gerbang:mockup` untuk seksi `settings`, `sidebar`, `sidebar-kanal`, `sources`, `inbox`, `kartu-inline`, `activity-stream`; 1280/1712 terang+gelap; bandingkan berdampingan.

Hasil:
- laporan `docs/status/uji-14b/p11-1m/laporan.md` (beda → perubahan → bukti PNG);
- PR, lalu lapor ke main chat. **Jangan merge.**

Batas: tidak mengubah `docs/design/mockup-14b.html` (milik 11.1n). Bila perubahan menyentuh lebih dari 12 berkas, berhenti dan minta main chat memecahnya.

Baca:
- `CLAUDE.md`;
- "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`;
- `docs/design/gerbang-mockup.md`;
- laporan `docs/status/uji-14b/p11-1k/laporan.md`.

Aturan:
- Mockup `docs/design/mockup-14b.html` adalah sumber kebenaran. Bila mockup diam, bertentangan, atau bertentangan dengan keputusan pemilik di `docs/status/perbaikan-pasca-audit-14b.md` / `docs/design/apple-design.md` §11, berhenti dan tanya main chat. Jangan menebak.
- Keputusan sengaja yang tidak boleh diubah (laporan 11.1k bagian "Untuk 11.2"):
  - sidebar 280 px;
  - lencana "Manual";
  - "Approve and run" primer hitam;
  - K3;
  - baris ringkas saat stream;
  - tombol tutup sidebar + "Ctrl K";
  - kartu rail ikut `sources`;
  - "Not now" lokal.
- `WORKS_DATA_DIR` sementara; DB nyata tidak disentuh.
- Prasyarat worktree baru: `npm ci`, `node node_modules/electron/install.js`, `npm run build` di `apps/ui`.
- Aturan giliran:
  - jangan akhiri giliran saat tugas latar berjalan (`timeout` maks 10 menit per perintah, atau Monitor);
  - commit + push tiap kemajuan, lalu periksa bahwa commit ada di remote (`git log origin/<branch>`);
  - akhiri dengan laporan akhir atau laporan hambatan.
- Tes yang gagal: jalankan baseline di `origin/main` dulu sebelum menyebutnya bawaan. Assert tidak dilonggarkan.
- Commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit, Python LF.

**Titik berhenti:** PR terbuka (11.1n: persetujuan screenshot pemilik).

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b pasca-audit, gerbang akhir P11. Sweep ulang 11.1k (PR 464, `docs/status/uji-14b/p11-1k/laporan.md`) tidak menemukan beda Besar, 0 galat konsol, dan crash #185 tidak muncul. Keputusan pemilik 2026-11-13:
- semua beda Kecil yang tersisa diperbaiki dalam satu sub-phase (11.1m) sebelum demo 11.2;
- kartu tambahan Settings Diagnostics/Developer (T2/T3) dipertahankan, dan mockup yang ditambah (11.1n).

11.1m dan 11.1n berjalan paralel (berkas terpisah). Main chat (Opus) memeriksa dan merge. Balas bahasa Indonesia, ringkas.
