# L8.6d Codemod komponen sisa (18b-4): laporan

Cabang `fase-14b-l8-6d-komponen-sisa`, base `fase-14b-l8-integrasi`.

## Hasil
`node scripts/flatten-i18n.mjs <semua src/components/* selain chat-*> --write`: 23 berkas berubah, 204 panggilan diganti (activity 9 berkas, inspector 4, question-card 1, ui 1 (`dialog.tsx`), akar 8). 16 kasus tersisa untuk L8.7.

## Verifikasi
- `npm run typecheck` lulus; `npm run lint` 0 galat (39 peringatan lama).
- vitest per folder `--maxWorkers=2`: `activity` 7 berkas/62 tes, `inspector` 8/64, `question-card` 4/37, `ui` 12/113, serta `code-*`, `model*`, `sidebar*`, `side-chat*`, `shortcut*` 7/56: lulus.
- Potret teks penuh (156 layar) vs `sebelum.json`: **selisih nol** (termasuk `tasks:activity` kali ini).
