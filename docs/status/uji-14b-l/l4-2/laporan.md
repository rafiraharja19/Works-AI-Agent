# Laporan 14b-L L4.2 — Hapus wizard setup

Branch `fase-14b-l4-2-hapus-setup`. Tanpa teks atau visual baru: teks banner ("Works is not connected to an AI provider yet, so it cannot answer.") dan label tombol ("Finish setup") tidak berubah; kartu = `WarningCard` L2.5 (nada warning, penempatan banner).

## Perubahan
- Dihapus: `routes/setup.tsx`, `components/setup-page.tsx`, `lib/setup-flag.ts` (+ entri `/setup` di `routeTree.gen.ts`, hasil regenerasi vite).
- `routes/index.tsx`: selalu `<Navigate to="/chat">`. Catatan: cabang lama "backend tak terjangkau → Settings › Diagnostics" ikut hilang sesuai brief ("selalu ke /chat").
- `setup-banner.tsx`: `WarningCard`; tombol membuka `/settings?section=models` (Models & keys).
- Daftar tautan/pemakai `/setup` yang dialihkan atau dibersihkan:
  - `lib/desktop-commands.ts`: `/setup` dikeluarkan dari `ENTRY_ROUTES` (tinggal `/pair`).
  - `test/render.tsx`: rute `/setup` dihapus dari router uji.
  - Tidak ada tautan `/setup` di sidebar, Inbox, notifikasi, atau `apps/desktop/src` (grep).
- Uji Electron lama diperbarui: `chat-16-lanjut-interaksi`, `p11-2x-buram-kode-interaksi`, `p7-10-sitasi-interaksi` (tanda `works.setup.skipped` dihapus), `g2-menu-interaksi` (blok "Skip for now" dihapus), `side-chat-interaksi` (tunggu `#/chat`, bukan `#/setup`).
- Baru: `apps/desktop/test/l4-2-setup-banner-interaksi.mjs`.

## Hasil
- vitest penuh: 196 berkas, 1533 tes lulus (termasuk `design-tokens`, `motion`). Tes baru: banner tampil tanpa kunci dan tombol membuka `/settings?section=models`; banner hilang dengan kunci; `/` → `/chat`.
- `tsc --noEmit` bersih; `npm run lint`: 0 galat (39 peringatan lama).
- Electron nyata (data sementara kosong), terang + gelap 1280: 10/10 lulus. PNG: `l4-2-{light,dark}-landing-banner.png`, `l4-2-{light,dark}-models-keys.png`.
- Uji Electron lain yang diubah (5 berkas di atas) hanya diedit, belum dijalankan ulang.

## Catatan
- Banner dirender di `routes/chat.tsx` (tidak diubah), sebagai strip di atas area chat; kolom tengah (`--chat-column-width`).
- Teks komentar lama di `docs/` yang menyebut `/setup` (riwayat/rencana) dibiarkan.
