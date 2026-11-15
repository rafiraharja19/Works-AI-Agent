# Stage-app: salin subagent-icons.json

## Masalah

`apps/desktop/electron-builder.yml` memakai `extraResources` untuk menyalin `apps/ui/src/lib/subagent-icons.json` ke `agent/subagent-icons.json` (ditambahkan L1.1). `apps/desktop/scripts/stage-app.mjs` (dipakai `npm run stage`, smoke test terpaket, dan build `win-unpacked`) tidak menyalinnya. Akibatnya backend hasil stage gagal start: `services/agent/store/subagents.py` tidak menemukan berkas ikon di `resources/agent` dan `next(...)` melempar `StopIteration`.

## Perubahan

- `apps/desktop/scripts/stage-app.mjs`: tambah satu `cpSync` dari `apps/ui/src/lib/subagent-icons.json` ke `resources/agent/subagent-icons.json`, jalur sama dengan `extraResources`.
- Audit `extraResources` lain: `../ui/dist` → `ui`, `../../services/agent` → `agent` (dengan filter), `build/python` → `python` sudah disalin stage. Tidak ada berkas lain yang tertinggal.

## Uji

- Tanpa perbaikan (berkas ikon dihapus dari hasil stage): `test/packaged-smoke.mjs` gagal, backend tidak siap, `/health` tidak terjangkau.
- Dengan perbaikan: `node scripts/stage-app.mjs` berhasil, `node test/packaged-smoke.mjs` hijau 4/4 (backend dari Python terbundel, `/health` publik, rute lain 401/403, data di folder data, backend ikut mati).

## Catatan

- Laporan L7.1 (`docs/status/uji-14b-l/l7-1/`) tidak ada di `origin/main` pada commit ini, jadi temuan dirujuk dari brief saja.
- Jalur skrip sebenarnya `apps/desktop/scripts/stage-app.mjs`, bukan `scripts/stage-app.mjs` di root.
- Untuk uji di worktree, `apps/ui/dist` dibangun ulang (`npm run build`), `apps/desktop/build/python` disalin dari checkout utama (hanya-baca), dan `node_modules` root ditautkan (junction) ke checkout utama. Semuanya tidak di-commit.
