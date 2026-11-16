# L8.6a Codemod + kelompok settings (18b-1): laporan

Cabang `fase-14b-l8-6a-codemod-settings`, base `fase-14b-l8-integrasi` (sudah berisi L8.5).

## Isi
- `apps/ui/scripts/flatten-i18n.mjs`: codemod AST (TypeScript compiler API, tanpa dependensi baru). Mengganti `t("kunci")` memakai kamus `lib/i18n.tsx`; `node scripts/flatten-i18n.mjs <path>... [--write]` (tanpa `--write` hanya melapor). Kasus yang dikerjakan: kunci literal (anak JSX, atribut JSX, ekspresi), kunci dengan parameter `{n}` (template literal; `{x}` tanpa pasangan tetap `{x}` persis seperti `interpolate`; parameter tak terpakai dibuang hanya bila ekspresinya sederhana), ternary berkunci literal (diberi kurung bila konteks menuntut), `t` dibuang dari array dependensi hook, destrukturisasi `useI18n` dipangkas, impor `useI18n` dibuang bila tak terpakai. Panggilan non-literal, `t` sebagai nilai, kunci tak dikenal, parameter bukan objek literal sederhana: tidak diubah, dilaporkan (kasus tangan L8.7). Panggilan bersarang diselesaikan dengan putaran berulang.
- `apps/ui/scripts/flatten-i18n.test.mjs`: 16 uji fixture, satu per kasus rencana §3 plus kasus yang harus dibiarkan (hasil template dievaluasi dan dibandingkan dengan `interpolate`).
- Kelompok 1 (`components/settings/*`, `routes/settings*`): hanya `routes/settings.tsx` yang masih memakai i18n (pane settings sudah ditulis langsung). 1 panggilan diganti (`t("common.close")` -> `Close`); `useI18n` dan impornya dibuang.
- `apps/ui/test/potret-teks.mjs`: latar layar Settings (modal di atas layar sebelumnya) kini selalu Tasks > Audit log, supaya potret `--only settings` sama dengan potret penuh.

## Dry-run seluruh `src` (untuk L8.6b-e)
`node scripts/flatten-i18n.mjs src`: 88 berkas berubah, 816 panggilan akan diganti, 56 kasus tersisa untuk tangan (kunci non-literal: ternary yang bercabang ke kunci tak literal, `t(ROLE_LABEL_KEY[x])`, template literal, dan `t` sebagai nilai/argumen).

## Verifikasi
- `npm run typecheck` lulus; `npm run lint` 0 galat (39 peringatan lama).
- vitest per folder `--maxWorkers=2`: `src/components/settings` 34 berkas/266 tes lulus; `routes/settings-panes`, `design-tokens`, `motion`, `scripts/flatten-i18n` (16) lulus.
- Potret teks `--only settings` (34 layar termasuk popup) vs `sebelum.json`: **selisih nol**.
