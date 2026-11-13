# p11-1i-rail-side-chat

- **Judul:** 14b 11.1i Rail dan side chat ikut mockup
- **Branch:** `fase-14b-p11-1i-rail-side-chat`
- **Model / effort:** claude-sonnet-5-5 / medium (naik ke high bila perlu, lapor di PR)
- **Batch:** P11 gelombang 2 ([rencana-p11-perbaikan-gerbang.md](../../design/rencana-p11-perbaikan-gerbang.md))

## Brief

Perbaiki beda berikut mengikuti mockup:
- **SR1** (`sources`): kartu rail ringkas satu baris (Environment, Context, Changes, Background tasks), dan hanya kartu relevan yang terbuka, seperti mockup. Works sekarang membuka semua kartu.
- **SR2**: meta baris sumber memakai waktu relatif ("4 days ago"), bukan tanggal ISO.
- **SR3**: baris "Worked for 14s · 3 steps / Searched the web · 5 sources" pada jawaban terpilih. Bila ini milik activity chat (11.1h) atau hanya data seed, catat saja.
- **SC1** (`side-chat` `1280-expand`):
  - Pil "Chapters · N" di baris sendiri di atas, tidak menimpa teks saat digulir.
  - Lencana mode di judul mengikuti mockup ("Ask" vs "Manual"). Bila keduanya nama mode berbeda, tanya main chat.
- **SC2** (`side-chat` overlay 1024): ukuran panel overlay dan tombol aksi di atas kolom mengikuti mockup.

Berkas utama: `apps/ui/src/components/inspector/*` (`session-rail.tsx` dkk.), `components/chat-chapters.tsx`, `components/chat-side-chat.tsx`, `components/side-chat-layout-menu.tsx`, beserta tesnya.

Uji:
- vitest lulus;
- Electron 1280/1712 terang+gelap lewat `npm run gerbang:mockup -- --section sources,side-chat --state all`, lalu bandingkan berdampingan dengan mockup;
- tidak ada regresi aksesibilitas/keyboard.

Hasil:
- laporan singkat di `docs/status/uji-14b/p11-1i/laporan.md`: beda → perubahan → bukti PNG 1280+1712 terang+gelap;
- PR, lalu lapor ke main chat. **Jangan merge.**

Batas: hanya rail, Chapters, dan side chat. Activity chat milik 11.1h. Inbox milik 11.1j. Perilaku menu tata letak side chat tidak diubah (keputusan L2).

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
