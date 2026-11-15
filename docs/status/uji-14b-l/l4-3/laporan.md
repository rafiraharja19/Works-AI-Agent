# L4.3 Keadaan kosong `#/pair`

Branch `fase-14b-l4-3-pair-kosong`. Acuan: mockup seksi `landing` (keadaan "Halaman #/pair kosong"), `EmptyState` (L2.6).

## Dikerjakan
- `apps/ui/src/routes/pair.tsx`: keadaan `missing` (tanpa `?code=`) kini `EmptyState` (ikon Smartphone, ubin 30 px) berisi "Nothing to pair yet. Open **Settings › Remote** on your computer, then scan the QR code or open the pairing link." + tombol sekunder `← Back` (12 px, `Button size="sm"`) ke `/chat`; judul lewat prop baru `title` (h3 `text-headline`) di antara ikon dan kalimat, sesuai mockup dan keputusan pemilik. Keadaan dengan kode (working/failed) tidak berubah. Teks mengikuti mockup; halaman ini memakai string biasa (tanpa i18n), jadi tidak ada kunci baru.
- `apps/ui/src/routes/pair.test.tsx` (baru, 2 tes): tanpa kode → ubin + teks + Back membuka `/chat`; dengan kode → kode ditukar via `fetch`, tanpa keadaan kosong.
- `apps/desktop/test/l4-3-pair-kosong-interaksi.mjs` (baru): uji Electron CDP, data dir sementara (seed), 1100x760, terang + gelap.

- `components/ui/empty-state.tsx`: prop opsional `title` (h3 15 px); pemanggil lain tak berubah. Tes baru di `states.test.tsx` (h3 di antara ubin dan kalimat; tanpa h3 bila tak diberi).

## Hasil
- vitest `pair.test.tsx` 2/2, `states.test.tsx` + `design-tokens.test.ts`; vitest UI penuh 1532/1532 (196 berkas); `npm run lint` 0 galat (39 peringatan lama, tak terkait).
- Electron nyata (1 slot): 6/6 (ubin 30 px, h3, Back 12 px, teks tebal Settings › Remote, judul toolbar "Pair this device", Back → `#/chat`), terang + gelap. Tangkapan: `pair-light.png`, `pair-dark.png`.

## Selisih kecil dari mockup
- h3 15 px (`text-headline`), mockup 17 px: skala token hanya 15/20 (keputusan pemilik: tetap 15).
- Tidak diuji: layar HP sempit; penukaran kode asli ke backend (hanya vitest, fetch di-mock).
