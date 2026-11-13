# p11-1h-activity-chat

- **Judul:** 14b 11.1h Activity chat ikut mockup
- **Branch:** `fase-14b-p11-1h-activity-chat`
- **Model / effort:** claude-sonnet-5-5 / medium (naik ke high bila perlu, lapor di PR)
- **Batch:** P11 gelombang 2 ([rencana-p11-perbaikan-gerbang.md](../../design/rencana-p11-perbaikan-gerbang.md))

## Brief

Perbaiki beda berikut mengikuti mockup:
- **CS1** (`chat-stream` `awal`):
  - Mockup: saat stream berjalan, activity tampil sebagai baris ringkas ("Working… 2s", "Listed D:\Docs · 14 items", "Loading skill pdf…") tanpa kartu per tool.
  - Works: grup "Reading files…" dengan kartu per tool.
- **CC1 sisa** (dari 11.1g): baris activity "Listed D:\Backup · 214 items" di atas kartu Rencana.
- **SG1** (`subagen`):
  - Mockup: kartu subagen paralel (Running/Waiting/Done) dengan log langkah dan tombol Stop.
  - Works: satu kartu, plus grup "Subagents · N finished" yang tertutup.
- **K3** (`kartu-inline` `chatDiff`): bila mockup begitu, diff di chat memakai tajuk berkas + "Copy" ringkas, tanpa pembungkus kartu "Edited 1 file" dan tanpa baris "edited 1 file +3 −1" di bawah jawaban.
- **G5** (`activity-stream`/`chat-changes` `done`): footer "Changed N files · View changes · Roll back" tidak muncul. Pastikan dulu apakah penyebabnya data (checkpoint demo) atau UI. Bila data, catat; jangan ubah seed.

Berkas utama: `apps/ui/src/components/activity/*`, `components/chat-file-changes.tsx`, dan komponen subagen di kolom chat (bukan rail), beserta tesnya.

Uji:
- vitest lulus;
- Electron 1280/1712 terang+gelap lewat `npm run gerbang:mockup -- --section chat-stream,activity-stream,subagen,chat-changes,kartu-inline --state all`, lalu bandingkan berdampingan dengan mockup;
- tidak ada regresi aksesibilitas/keyboard.

Hasil:
- laporan singkat di `docs/status/uji-14b/p11-1h/laporan.md`: beda → perubahan → bukti PNG 1280+1712 terang+gelap;
- PR, lalu lapor ke main chat. **Jangan merge.**

Batas: hanya activity, diff, dan subagen di kolom chat. Rail (`inspector/*`) dan side chat milik 11.1i. `inbox-page.tsx` milik 11.1j. `question-card/*` hanya dibaca. Bila CS1 atau SG1 ternyata bertentangan dengan keputusan pemilik lama (mis. 7.1 accordion activity), berhenti dan tanya.

Baca:
- `CLAUDE.md`;
- "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`;
- `docs/design/rencana-p11-perbaikan-gerbang.md` (keputusan G-1..G-3);
- `docs/design/gerbang-mockup.md` (sejak 11.1e gerbang memotret elemen yang sama di kedua sisi);
- laporan `docs/status/uji-14b/p11-1c/laporan.md`, `p11-1d/laporan.md`, `p11-1e/laporan.md`, `p11-1g/laporan.md` (definisi tiap beda).

Aturan:
- Mockup `docs/design/mockup-14b.html` adalah sumber kebenaran. Berhenti dan tanya main chat bila mockup diam, bertentangan antarseksi, atau bertentangan dengan keputusan pemilik di `docs/status/perbaikan-pasca-audit-14b.md` atau `docs/design/apple-design.md` §11. Jangan menebak. Pemilik memutuskan semua pilihan visual.
- Sidebar sekarang 280 px. Breakpoint chat: wide 1560, medium 1048 (11.1f).
- Pakai `WORKS_DATA_DIR` sementara. DB nyata tidak disentuh.
- Prasyarat worktree baru: `npm ci`, `node node_modules/electron/install.js`, dan `npm run build` di `apps/ui`.
- Aturan giliran:
  - jangan akhiri giliran saat tugas latar berjalan (`timeout` maks 10 menit per perintah, atau Monitor);
  - commit + push tiap kemajuan, lalu periksa bahwa commit ada di remote (`git log origin/<branch>`);
  - akhiri dengan laporan akhir atau laporan hambatan.
- Bila ada tes gagal, jalankan baseline di `origin/main` dulu sebelum menyebutnya bawaan.
- Commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit, Python LF.

**Titik berhenti:** PR terbuka, atau perubahan menyentuh lebih dari 2 berkas tambahan di luar brief.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b pasca-audit, gerbang akhir P11. Gelombang 1 sudah merge: 11.1e gerbang+seed (PR 455), 11.1f sidebar (PR 453), 11.1g kartu (PR 454). Pemilik (2026-11-13) memilih semua beda UI nyata diperbaiki mengikuti mockup. Gelombang 2 = 11.1h, 11.1i, 11.1j, berjalan paralel dengan berkas terpisah. T10 menyusul. Main chat (Opus) memeriksa dan merge. Balas bahasa Indonesia, ringkas.
