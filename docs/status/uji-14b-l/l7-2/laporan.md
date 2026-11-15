# 14b-L L7.2 — Sapuan motion

Branch `fase-14b-l7-2-sapuan-motion`. Keputusan: [keputusan-3c/l7-2.md](../../keputusan-3c/l7-2.md).

## Diubah
- `apps/ui/src/styles.css`: token bawaan transisi Tailwind, `--animate-pulse`, token durasi animasi sekitar, `ease-out` → token, `animation-iteration-count: 1` di reduced motion.
- `apps/ui/src/motion.test.ts`: dua tes penjaga baru. Tidak ada perubahan pada komponen.

## Uji (bertahap)
- vitest: `motion` + `design-tokens` 125, folder `components/ui` 112, `components/activity` 62; tsc bersih; lint 0 galat; `transition-all` di sumber = 0.
- Electron build produksi, terang + gelap 1280×800: `apps/desktop/test/l7-2-motion-interaksi.mjs` 8/8 (gaya terhitung: transisi 0,15 s + kurva standar; pulse 1,2 s; spin 1 s; lampu 1,1 s; sorot 2 s kurva standar; reduced: 0,01 ms dan iterasi 1). `activity-interaksi.mjs` 100/100.
- PNG: `l7-2-{light,dark}-{1-full,2-reduced}.png`.

## Belum diperiksa
Tidak ada uji visual per komponen untuk selisih kurva kecil (ease-out → standar pada sorot pesan/baris subagen).
