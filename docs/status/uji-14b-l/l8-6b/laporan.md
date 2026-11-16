# L8.6b Codemod: knowledge, tasks, files (18b-2): laporan

Cabang `fase-14b-l8-6b-knowledge-tasks-files`, base `fase-14b-l8-integrasi` (sudah berisi L8.6a).

## Hasil
`node scripts/flatten-i18n.mjs src/components/knowledge src/components/tasks src/components/files --write`: `components/knowledge` dan `components/tasks` sudah tanpa i18n (0 berkas). Dua berkas di `components/files` berubah, 15 panggilan diganti:
- `camera-capture-dialog.tsx`: 14 panggilan, hook dan impor dibuang. Contoh: `t("camera.counter", { n, max })` -> `` `${shots.length}/${maxShots} photos` ``; teks sudah dicocokkan dengan kamus.
- `attach-menu.tsx`: 1 panggilan diganti (`files.error.unavailable`); 3 panggilan `files.error.${code}` / `source.labelKey` tersisa untuk tangan (L8.7); hook dan impor tetap.

## Verifikasi
- `npm run typecheck` lulus; `npm run lint` 0 galat (39 peringatan lama).
- vitest per folder `--maxWorkers=2`: `components/knowledge` 3 berkas/29 tes, `components/tasks` 7/32 lulus; `components/files` tanpa berkas tes.
- Potret teks `--only chat` (78 layar: 13 percakapan + popup, termasuk menu Attach) vs `sebelum.json`: **selisih nol**.
- Dialog kamera tidak terjangkau potret (butuh perangkat kamera); teksnya dibandingkan dengan kamus secara manual dan `scripts/test-camera-capture.mjs` tidak menyentuh teks.
