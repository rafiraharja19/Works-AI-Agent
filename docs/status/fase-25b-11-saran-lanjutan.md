# Fase 25b.11 Saran lanjutan
- Status: menunggu pemilik
- Diperbarui: 2026-12-02 (sesi worktree 25b.11, Sonnet)
- Branch / worktree: fase-25b-11-saran-lanjutan di D:/Works-AI-Agent/fase-25b-11-saran-lanjutan
- Langkah terakhir selesai: `chat-suggestions.tsx` diselaraskan ke mockup tab 24; tes baru `chat-suggestions.test.tsx` (7 kasus); typecheck, lint, vitest hijau
- Langkah berikutnya: CI `ci-ok` hijau, putusan selisih komponen bersama, lalu merge oleh main chat setelah 25b.0
- Menunggu: keputusan desain pemilik atas selisih `Button`/`IconButton` bersama (lihat Komparasi); merge oleh main chat
- Rencana disetujui: [rencana-fase-25-34.md](../design/rencana-fase-25-34.md) baris 25b.11
- Aturan khusus alur: hanya `chat-suggestions.tsx` dan tesnya; tanpa `styles.css`

## Catatan
- Popover: radius 12, `border-border-strong bg-background shadow-popover`; kepala `text-callout` 600 + `IconButton` tutup; baris bernomor kotak 20 px `bg-surface-2` bergaris `border-t`; baris pertama tersorot (`data-active`); "Something else" = baris pensil, membuka input + `Button` primary sm "Send"; kaki: petunjuk 12 abu + `Button` plain "Skip".
- Interaksi: klik, angka 1-4, ↑↓ (memutar) + Enter. Sebelum ini angka dan panah belum ada di komponen; ditambahkan sesuai baris rencana.
- `ask-surface` dilepas (membuat baris nonaktif berlatar abu); `outline-none` dihapus karena tes `a11y-14-5-a` melarangnya.
- Tidak ada tes lama untuk komponen ini, jadi tidak ada yang disesuaikan.

## Komparasi mockup (Electron nyata, terang+gelap, 1280 dan 720, toleransi 0,5 px)
- Skrip: `apps/desktop/test/25b-11-saran-lanjutan-interaksi.mjs` (+ `mockup-ukur.mjs`). Saran disuntik lewat SSE palsu (saran hanya live, tidak dipulihkan dari DB). Bukti: `docs/status/komparasi/bukti/fase-25b-11/` (app + `mockup-*.png`, `hasil-25b-11.json`).
- Diperbaiki di irisan: padding baris (`py-2.25`, tanpa `min-h-10`), radius kotak nomor (`rounded-item`), tinggi input + padding keadaan "Something else" (`h-8.5`).
- Interaksi lolos: klik, angka 1-4, panah + Enter, hanya baris aktif tersorot, tanpa error konsol.
- Selisih tersisa, berasal dari komponen bersama di luar irisan (keputusan desain):
  - 1280: `Button` sm "Skip"/"Send" tinggi 28 px dan font 12 px; mockup `.btn` 26,8 px dan 13 px.
  - 720: `IconButton` tutup 40 px (mockup 28) dan `Button` 40 px (mockup 26,8) karena target sentuh 40 px di layar sempit; akibatnya tinggi baris kaki/Send ikut 40 vs 39,3 dan 58,8 vs 53,3.
