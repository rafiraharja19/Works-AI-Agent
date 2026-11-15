# L4.3 Keadaan kosong `#/pair`

Branch `fase-14b-l4-3-pair-kosong`. Acuan: mockup seksi `landing` (keadaan "Halaman #/pair kosong"), `EmptyState` (L2.6).

## Dikerjakan
- `apps/ui/src/routes/pair.tsx`: keadaan `missing` (tanpa `?code=`) kini `EmptyState` (ikon Smartphone, ubin 30 px) berisi "Nothing to pair yet. Open **Settings › Remote** on your computer, then scan the QR code or open the pairing link." + tombol sekunder `← Back` (12 px, `Button size="sm"`) ke `/chat`; di atasnya `<h3>` "Pair this device" (`text-headline`), sesuai keputusan pemilik (ikuti mockup). Keadaan dengan kode (working/failed) tidak berubah. Teks mengikuti mockup; halaman ini memakai string biasa (tanpa i18n), jadi tidak ada kunci baru.
- `apps/ui/src/routes/pair.test.tsx` (baru, 2 tes): tanpa kode → ubin + teks + Back membuka `/chat`; dengan kode → kode ditukar via `fetch`, tanpa keadaan kosong.
- `apps/desktop/test/l4-3-pair-kosong-interaksi.mjs` (baru): uji Electron CDP, data dir sementara (seed), 1100x760, terang + gelap.

## Hasil
- vitest `pair.test.tsx` 2/2 (termasuk h3), `design-tokens.test.ts` + pair 119/119; `npm run lint` 0 galat (39 peringatan lama, tak terkait).
- Electron nyata (1 slot): 6/6 (ubin 30 px, h3, Back 12 px, teks tebal Settings › Remote, judul toolbar "Pair this device", Back → `#/chat`), terang + gelap. Tangkapan: `pair-light.png`, `pair-dark.png`.

## Selisih kecil dari mockup (tak bisa dihindari tanpa mengubah `EmptyState`/token)
- h3 di atas ubin ikon (mockup: ikon, h3, teks), karena `EmptyState` tak punya slot judul dan tak boleh diubah.
- h3 15 px (`text-headline`), mockup 17 px: skala token hanya 15/20.
- Tidak diuji: layar HP sempit; penukaran kode asli ke backend (hanya vitest, fetch di-mock).
