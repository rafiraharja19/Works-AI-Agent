# 14b 7.6 Composer (5A, lajur E2)
- Status: selesai (sebelumnya: menunggu pemilik (PR dibuka; kartu Plan menunggu lajur C); ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-10 (sesi p7-6-composer, Sonnet 5.5)
- Branch / worktree: fase-14b-p7-6-composer di .claude/worktrees/fase-14b-p7-6-composer-d4597a
- Langkah terakhir selesai: composer sesuai mockup `.cmp`; `composer-interaksi` 150/150 (1280 dan 1712, terang dan gelap)
- Langkah berikutnya: kartu Plan `.plan` (lihat Catatan); lalu 7.6b bilah goal
- Menunggu: main chat (keputusan kartu Plan) dan merge
- Rencana disetujui: docs/design/rencana-perbaikan-pasca-audit-14b.md §7.6
- Bahan: docs/status/uji-14b/p7-6/ (screenshot Works `composer-<lebar>-<tema>-<awal|chat>-N-*.png`, mockup di `mockup/`)

## Catatan
- Berubah: radius 20 (token baru `--radius-3xl`, dicatat di apple-design §11), hairline-strong, padding 10/12/8, urutan bar + · Mode · spacer · Model · Mic · Send, pill 28px bulat, Send bulat, Plan `accent-link`, Auto `status-warning-text`, ikon mode (Hand/ListOrdered/Zap), placeholder "Reply to Works…".
- Halaman awal tetap memakai placeholder contohnya sendiri.
- **Kartu Plan tidak dikerjakan:** komponennya (`PlanBody`, tombol Approve/Run in Auto/Revise/Cancel) ada di `components/question-card/question-card.tsx`, yang dilarang disentuh sesi ini (lajur C, 7.2). Perlu diserahkan ke lajur C atau diizinkan.
- `scripts/gerbang-mockup.mjs`: ditambah seksi `chat-changes` (mockup saja) untuk foto acuan.
- Tes lama yang diubah: urutan kontrol di `chat-composer-layout.test.tsx`, Send bulat di `chat-bubble.test.tsx`.
- `legacy-scripts.test.ts > test-prism-language-map.mjs` gagal di worktree (modul Prism hilang di node_modules worktree); tidak terkait.
