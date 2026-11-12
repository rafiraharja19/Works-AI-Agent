# p11-1g-kartu-izin-rencana

- **Judul:** 14b 11.1g Kartu izin dan Rencana ikut mockup
- **Branch:** `fase-14b-p11-1g-kartu-izin-rencana`
- **Model / effort:** claude-sonnet-5-5 / medium (naik ke high bila perlu, lapor di PR)
- **Batch:** P11 gelombang 1 ([rencana-p11-perbaikan-gerbang.md](../../design/rencana-p11-perbaikan-gerbang.md))

## Brief

Perbaiki beda kartu mengikuti mockup (seksi `kartu-inline`, `chat-changes` keadaan `plan`):
- **I4 (kartu chat):** gaya tombol "Allow once" di kartu izin mengikuti mockup (netral, bukan biru solid), bila memang demikian di mockup seksi kartu. Tombol Inbox ditangani terpisah di 11.1j.
- **CC1:** kartu Rencana:
  - tag "Revision N" di pojok kanan;
  - tombol tanpa gaya primer hitam bila mockup begitu;
  - baris ringkas tool sebelumnya di atas kartu bila itu bagian kartu (bila itu activity chat, catat untuk 11.1h).

Berkas utama: `apps/ui/src/components/question-card/*` (`question-card.tsx`, `approval-blocks.tsx`, `plan-structured*`), beserta tesnya.

Uji:
- vitest lulus;
- Electron 1280/1712 terang+gelap lewat `npm run gerbang:mockup -- --section kartu-inline,chat-changes`, lalu bandingkan berdampingan dengan mockup.

Hasil:
- `docs/status/uji-14b/p11-1g/` berisi laporan singkat (beda → perubahan → bukti PNG);
- PR, lalu lapor ke main chat. **Jangan merge.**

Batas: hanya berkas kartu. Sidebar milik 11.1f. Gerbang dan seed milik 11.1e. `inbox-page.tsx` milik 11.1j.

Baca:
- `CLAUDE.md`;
- "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`;
- `docs/design/rencana-p11-perbaikan-gerbang.md` (keputusan G-1..G-3);
- `docs/design/gerbang-mockup.md`;
- laporan `docs/status/uji-14b/p11-1c/laporan.md` dan `docs/status/uji-14b/p11-1d/laporan.md` (definisi tiap beda).

Aturan:
- Mockup `docs/design/mockup-14b.html` adalah sumber kebenaran. Bila mockup diam atau bertentangan dengan keputusan pemilik di `docs/status/perbaikan-pasca-audit-14b.md`, berhenti dan tanya main chat; jangan menebak.
- `WORKS_DATA_DIR` sementara; DB nyata tidak disentuh.
- Prasyarat worktree baru: `npm ci`, `node node_modules/electron/install.js`, `npm run build` di `apps/ui`.
- Aturan giliran:
  - jangan akhiri giliran saat tugas latar berjalan (`timeout` maks 10 menit per perintah, atau Monitor);
  - commit + push tiap kemajuan, lalu periksa bahwa commit ada di remote (`git log origin/<branch>`);
  - akhiri dengan laporan akhir atau laporan hambatan.
- Commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit, Python LF.

**Titik berhenti:** PR terbuka, atau perubahan menyentuh lebih dari 2 berkas tambahan di luar brief.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b pasca-audit, gerbang akhir P11. Sweep 11.1–11.1d: beda Besar sudah gugur semua; pemilik (2026-11-13) memilih memperbaiki semua beda UI nyata mengikuti mockup, menyamakan elemen foto gerbang, dan menambah seed sisa. Gelombang 1 = 11.1e, 11.1f, 11.1g paralel (berkas terpisah). Main chat (Opus) memeriksa dan merge. Balas bahasa Indonesia, ringkas.
