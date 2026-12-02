# Fase 25b.0 Bingkai artefak (K-1) + Card size
- Status: menunggu pemilik
- Diperbarui: 2026-12-02 WIB (main chat, Opus)
- Branch / worktree: fase-25b-0-bingkai-artefak di D:\Works-AI-Agent\fase-25b-0-bingkai-artefak
- Langkah terakhir selesai: implementasi, vitest, uji Electron 41/41 lulus termasuk kecocokan ukuran dengan mockup tab 0 Bingkai (light/dark, 1280/720); PR #825
- Langkah berikutnya: ci-ok hijau → merge (izin tetap) → mulai 25b.1, 25b.2, 25b.3, 25b.5, 25b.6, 25b.7
- Menunggu: CI
- Rencana disetujui: docs/design/rencana-fase-25-34.md (Fase 25b, rilis 1.12.4)
- Bahan: docs/design/mockup-komponen-chat.html; bukti docs/status/komparasi/bukti/fase-25b-0/
- Aturan khusus alur: hanya apps/ui/src/components + styles.css + berkas yang disebut baris 25b.0

## Catatan
- `ChatBlock`: kepala dan isi memakai `--card-pad-y/x`, isi di bawah garis rambut 0,5 px, prop baru `actions`, `footer`, `flush`. `frame()` di chat-artifact-block meneruskan `actions` dan `flush`.
- Kartu aksi (question-card, chat-file-result) `bg-background` → `bg-card`. approval-row.tsx tidak perlu diubah.
- Card size (Settings > Appearance): `default | small | large` di `APPEARANCE_FIELDS` dan `theme-init.js`; padding 10/14, 6/10, 12/18; skala teks hanya di `[data-chat-block]`. Code block tetap mengikuti Code font size.
- `fontSize: 12` di grafik bukan kelas `text-[Npx]`; ditangani di 25b.6. Tidak ada `text-[Npx]` di components.
- Latar ChatBlock `bg-background` (--bg) mengikuti mockup `.ab` dan 25c T11 `.blk`; hanya kartu aksi (T10) yang `bg-card`. Ditemukan lewat perbandingan mockup.
- Perbandingan mockup: `apps/desktop/test/mockup-ukur.mjs` membuka mockup HTML di Edge headless dan membandingkan nilai piksel per properti (padding, gap, ikon, ukuran/warna teks, garis rambut, radius, latar) dengan app; toleransi 0,5 px. Dipakai juga oleh irisan lain.
- Uji: vitest chat-block, card, chat-artifact-block*, question-card lulus; folder settings 399 lulus; `node apps/desktop/test/25b-0-bingkai-artefak-interaksi.mjs` 41/41 lulus (light, dark, tasku-light; 1280 dan 720; Card size small/large; muat ulang; mockup).
- Sesi paralel dari origin/main: 25b.4, 25b.9, 25b.10, 25b.11, 25b.12.
