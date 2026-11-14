# 11.2s Hapus toggle sidebar di toolbar halaman

Keputusan pemilik P16. Berkas kode: `apps/ui/src/components/app-toolbar.tsx` (`bare || docked ? null : <IconButton "Toggle sidebar">`). `docked` = `DOCK_MIN_WIDTH_PX` 900 dari `lib/app-shell.tsx`; tanpa angka baru. Judul `h1` sudah `flex-1` sehingga tetap rata kiri; wilayah drag `.app-toolbar` tidak berubah.

## Hasil
| Cek | Hasil |
|---|---|
| vitest `app-toolbar.test.tsx` | 18/18 hijau. Tes lebar diganti: tanpa tombol saat docked; tombol ada <900 px dan tidak ada di toolbar `bare`; jalur rail/hidden diuji lewat `RailButton` (`toggleRail`) |
| Inbox/Tasks/Knowledge 1280 (muat baru, DOM) | 0 tombol "Toggle sidebar" di toolbar halaman |
| Resize 800 → 1280 hidup | tombol hilang kembali (0) |
| Inbox/Tasks/Knowledge 800 (DOM) | 1 tombol per halaman |
| Klik tombol di 800 | overlay sidebar terbuka (`tasks-800-overlay-gelap.jpg`) |
| lint `@works/ui` | 0 galat (36 peringatan lama) |
| typecheck | galat lama `shiki/*` saja (tidak terkait; `npm install` di worktree menyelesaikan modulnya untuk dev server) |

## Uji Electron
- `p5-6-toolbar-chat-interaksi.mjs`: toolbar chat `bare`, sudah menegaskan tanpa tombol sidebar; tidak berubah.
- `p4-1-token-interaksi.mjs` (halaman `#/settings`) dan `p4-2-icon-button-interaksi.mjs` (halaman chat, toolbar `bare`) masih mencari tombol itu; keduanya skrip fase 4 yang sudah lama tidak sinkron (chat `bare` sejak 5.6, Settings modal sejak 14b.4) dan tidak dijalankan di sini. Perlu pembaruan terpisah bila dipakai lagi. Uji Electron nyata untuk 11.2s tidak dijalankan.

## Gambar
Dari pane browser (Vite + backend dev, data terpisah), JPG skala 800 px. Tidak lengkap: Inbox/Tasks/Knowledge penuh 4 keadaan dibuktikan lewat DOM; gambar tersedia untuk:
- `inbox-1280-terang.jpg`, `tasks-1280-terang.jpg`, `tasks-1280-gelap.jpg` (tanpa tombol)
- `tasks-800-terang.jpg`, `tasks-800-gelap.jpg` (tombol ada), `tasks-800-overlay-gelap.jpg` (overlay terbuka)
- Gambar Knowledge dan Inbox 800 serta Inbox gelap tidak diambil (pane sering timeout render).
