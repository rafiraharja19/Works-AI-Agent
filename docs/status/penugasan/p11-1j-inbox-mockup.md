# p11-1j-inbox-mockup

- **Judul:** 14b 11.1j Inbox ikut mockup
- **Branch:** `fase-14b-p11-1j-inbox-mockup`
- **Model / effort:** claude-sonnet-5-5 / medium (naik ke high bila perlu, lapor di PR)
- **Batch:** P11 gelombang 2 ([rencana-p11-perbaikan-gerbang.md](../../design/rencana-p11-perbaikan-gerbang.md))

## Brief

Perbaiki beda berikut mengikuti mockup:
- **I4** (Inbox): bila memang begitu di mockup seksi `inbox`, tombol "Allow once" netral, bukan biru solid.
- **N2**:
  - kartu skill memiliki "Not now" di samping "Review and install";
  - kartu pertanyaan chat ("Chat is waiting") memiliki "Open chat" seperti mockup.
- **I2 (UI)**: judul bagian "Updates" dan tombol "Details" mengikuti mockup.
- Seed Inbox ringkas 4 kartu sudah ada (11.1e). Item tool diganti MCP karena tool tidak bisa di-seed; catat bedanya.

Berkas utama: `apps/ui/src/components/inbox-page.tsx` dan komponen kartu Inbox, beserta tesnya.

Uji:
- vitest lulus;
- Electron 1280/1712 terang+gelap lewat `npm run gerbang:mockup -- --section inbox --state all`, lalu bandingkan berdampingan dengan mockup;
- tidak ada regresi aksesibilitas/keyboard.

Hasil:
- laporan singkat di `docs/status/uji-14b/p11-1j/laporan.md`: beda → perubahan → bukti PNG 1280+1712 terang+gelap;
- PR, lalu lapor ke main chat. **Jangan merge.**

Batas: hanya Inbox. Bila sebuah tombol butuh endpoint backend baru (mis. "Not now" menyimpan penolakan), berhenti dan tanya main chat sebelum menyentuh backend. Kartu chat (`question-card/*`, sudah merge di 11.1g) tidak diubah.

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
