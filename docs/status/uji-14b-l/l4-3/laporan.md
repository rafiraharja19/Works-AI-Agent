# L4.3 Keadaan kosong `#/pair`

Branch `fase-14b-l4-3-pair-kosong`. Acuan: mockup seksi `landing` (keadaan "Halaman #/pair kosong"), `EmptyState` (L2.6).

## Dikerjakan
- `apps/ui/src/routes/pair.tsx`: keadaan `missing` (tanpa `?code=`) kini `EmptyState` (ikon Smartphone, ubin 30 px) berisi "Nothing to pair yet. Open **Settings › Remote** on your computer, then scan the QR code or open the pairing link." + tombol sekunder `← Back` ke `/chat`. Keadaan dengan kode (working/failed) tidak berubah. Teks mengikuti mockup; halaman ini memakai string biasa (tanpa i18n), jadi tidak ada kunci baru.
- `apps/ui/src/routes/pair.test.tsx` (baru, 2 tes): tanpa kode → ubin + teks + Back membuka `/chat`; dengan kode → kode ditukar via `fetch`, tanpa keadaan kosong.
- `apps/desktop/test/l4-3-pair-kosong-interaksi.mjs` (baru): uji Electron CDP, data dir sementara (seed), 1100x760, terang + gelap.

## Hasil
- vitest `pair.test.tsx` 2/2, `design-tokens.test.ts` 117/117; `npm run lint` 0 galat (39 peringatan lama, tak terkait).
- Electron nyata (1 slot): 6/6 (ubin 30 px, tombol Back, teks tebal Settings › Remote, judul toolbar "Pair this device", Back → `#/chat`), terang + gelap. Tangkapan: `pair-light.png`, `pair-dark.png`.

## Di luar mockup / untuk keputusan pemilik
- Mockup menggambar judul `h3` "Pair this device" di badan halaman; di sini judul hanya di toolbar (`EmptyState` L0.4 tidak punya judul). Tombol: `Button` sekunder kecil (mockup: tombol 12 px dengan ikon panah), bukan kustom.
- Tidak diuji: layar HP sempit; alur dengan kode asli ke backend (hanya vitest dengan fetch di-mock).
