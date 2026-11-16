# 14b-L L8.8: hapus lapisan i18n + gerbang lint

Tanggal: 2026-11-16. Cabang: `fase-14b-l8-8-hapus-lapisan` (ditumpuk di atas L8.7, PR 640).

## Hasil
- `apps/ui/src/lib/i18n.tsx` dihapus. `apps/ui/src` tidak lagi punya impor `lib/i18n`, `useI18n`, `t(` kamus, `TranslationKey`.
- Skrip sekali pakai dihapus: `scripts/flatten-i18n.mjs`, `flatten-i18n.test.mjs`, `inventaris-i18n.mjs`.
- Gerbang lint: aturan `works/no-i18n-layer` (error) di `apps/ui/eslint.config.js`. Menolak impor `.../i18n` dan panggilan `useI18n()`.
- Uji mutasi tangan: berkas dengan `import { useI18n } from "@/lib/i18n"` + `useI18n()` menghasilkan 2 error lint; berkas dihapus lagi. Uji otomatis di `src/eslint-rules.test.ts` (blok "i18n layer is gone").

## Potret teks
`docs/design/potret-teks/sesudah.json` (156 layar) dibanding `sebelum.json` (L8.5):
`node apps/ui/test/potret-teks.mjs --diff ...sebelum.json ...sesudah.json` -> **selisih nol**.

## Cek
- `npm run typecheck`: bersih. `npm run lint`: 0 error (39 peringatan lama). Vitest eslint-rules + no-indonesian-strings: 18 lulus.

## Dokumen
6f ditandai selesai, N14b-22 ditutup: `rencana-14b.md`, `fase-14b.md`, `komparasi/14b-6.md`, `PLAN.md`, `apple-design.md` §11, papan `14b-l8-jalur.md`.
