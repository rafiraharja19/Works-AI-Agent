# Rilis 1.12.3 tahap build (bangun paket dan uji; tanpa publish)

- Status: menunggu merge PR, lalu tahap publish
- Diperbarui: 2026-11-28
- Branch / worktree: `fase-25d-rilis-1-12-3-build` di `D:\Works-AI-Agent\rilis-1-12-3-build`
- Dasar: `main` @ `e4854ff4` (#804: versi 1.12.3, `docs/releases/1.12.3.md`, audit 25d)
- Izin: perintah pemilik 2026-11-28 "Setelah hijau build dan merge, build versi baru" (hanya BUILD)
- Langkah berikutnya: merge PR setelah `ci-ok` hijau; tahap publish R2 (`publish-update.mjs`), tag `v1.12.3`, dan konfirmasi auto-update dikerjakan terpisah. Worktree dan `apps/desktop/dist-installer/` dibiarkan utuh.
- Tidak dilakukan: `publish-update.mjs`, unggah `works-updates`, Cloudflare, tag `v1.12.3`, GitHub Release, perubahan kode aplikasi.

## Hasil

Versi `apps/desktop/package.json` dan `package-lock.json` (`apps/desktop`) = `1.12.3` (sudah dari #804, tidak diubah).
Env: `WORKS_DATA_DIR=<worktree>\.tmp-works-data`, `NO_PROXY=127.0.0.1,localhost`.

| # | Perintah | Exit | Hasil |
|---|---|---|---|
| 1 | `npm run build -w @works/ui` | 0 | ok |
| 2 | `npm run bundle:python -w @works/desktop` | 0 | ok |
| 3 | `npm run dist -w @works/desktop` | 0 | NSIS x64, `oneClick=true`, `perMachine=false`, `--publish never`, penandatanganan dilewati (`signExecutable`) |
| 4a | `npm run test:packaged -w @works/desktop` (tanpa `WORKS_APP_EXE`) | 2 | `Belum disusun: jalankan node scripts/stage-app.mjs.` Bukan galat build: uji memakai `dist-app/Works/Works.exe` secara bawaan. |
| 4b | `WORKS_APP_EXE=<worktree>\apps\desktop\dist-installer\win-unpacked\Works.exe npm run test:packaged -w @works/desktop` | 0 | 4/4 `ok` (pola sama dengan 1.12.2) |
| 5 | `npm run test:update-feed -w @works/desktop` | 0 | `ok` aplikasi terpaket meminta `latest.yml` dari sumber yang ditetapkan |

Log ringkas `test:packaged` (4b):
```
ok   backend dinyalakan oleh Python yang dibundel dan siap dalam 90 detik
ok   /health publik, semua rute lain menolak tanpa token
ok   data tersimpan di folder data yang ditentukan, bukan di folder aplikasi
ok   menghentikan aplikasi ikut mematikan backend
```

## Artefak (`apps/desktop/dist-installer/`, tidak di-commit)

| Berkas | Ukuran (byte) |
|---|---|
| `Works-Setup-1.12.3.exe` | 233518784 |
| `Works-Setup-1.12.3.exe.blockmap` | 240709 |
| `latest.yml` | 342 |

- SHA-256 `Works-Setup-1.12.3.exe`: `ad0c013149e28e0bfe5b65d654c449db0f8b50cffdf75c941e26205fd1e55891`
- SHA-512 (hex): `6f992913674d0b9d21030ebae74bb179c79a031b40c5f7ea112e0789097aa2bac8ef35a2f7205e40c4c5852c10425756454fdf7969488bbb902220ff4c9ad773`
- SHA-512 (base64, di `latest.yml`): `b5kpE2dNC50hAw6650uxeceaAxtAxffqES4HiQl6orrI7zWi9yBeQMTFhSwQQldWRU/feWlIi7uQIiD/TJrXcw==`
- `latest.yml`: `version: 1.12.3`, `path: Works-Setup-1.12.3.exe`, `size: 233518784`

Catatan: sisa proses `electron.exe` pada mesin bukan dari uji ini (uji menutup aplikasinya sendiri; yang tersisa milik sesi/IDE lain).
