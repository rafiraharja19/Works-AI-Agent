# Rilis 1.12.3 tahap build (bangun paket dan uji; tanpa publish)

- Status: selesai (sebelumnya: menunggu merge PR build ulang (`fase-25d-rilis-1-12-3-build2`), lalu tahap publish; ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-12-01 (build ulang 2026-12-01; build awal 2026-11-28 usang)
- Branch / worktree: `fase-25d-rilis-1-12-3-build2` di `D:\Works-AI-Agent\fase-25d-rilis-1-12-3-build2`
- Dasar: `main` @ `cfff2bb0` (#805 sampai #817: Picker browser sistem, perbaikan galat Gemini, audit pasca-25d bersih, REC-1 sampai REC-4)
- Izin: perintah pemilik 2026-12-01 (item 48) "Semua berfungsi, lanjut audit dan build ulang 1.12.3" (hanya BUILD)
- Langkah berikutnya: merge PR setelah `ci-ok` hijau; tahap publish R2 (`publish-update.mjs`), tag `v1.12.3`, dan konfirmasi auto-update dikerjakan terpisah. Worktree dan `apps/desktop/dist-installer/` dibiarkan utuh.
- Tidak dilakukan: `publish-update.mjs`, unggah `works-updates`, Cloudflare, tag `v1.12.3`, GitHub Release, perubahan kode aplikasi.

## Build ulang 2026-12-01

- Pelaksana: worker Orca Works Ops (Antigravity), branch `fase-25d-rilis-1-12-3-build2` dari `main` @ `cfff2bb0`
- Versi `apps/desktop/package.json` dan `package-lock.json` (`apps/desktop`) = `1.12.3` (tidak diubah; tanpa perubahan kode aplikasi).
- Prasyarat dependensi: `node_modules` dan `services/agent/.venv` tertaut via junction ke checkout utama `D:\VSCode\Works-AI-Agent` (`npm ci` tidak diperlukan).
- Env: `WORKS_DATA_DIR=D:\Works-AI-Agent\fase-25d-rilis-1-12-3-build2\.tmp-works-data`, `NO_PROXY=127.0.0.1,localhost`, `WORKS_APP_EXE=D:\Works-AI-Agent\fase-25d-rilis-1-12-3-build2\apps\desktop\dist-installer\win-unpacked\Works.exe`.
- Sisa proses Electron/Works/Python dari worktree ini setelah pengujian: `0` (aplikasi uji live pemilik PID 25452 dan runner CI tidak disentuh).
- Galat: tidak ada.

### Hasil langkah berurutan (Build ulang 2026-12-01)

| # | Perintah | Exit | Hasil |
|---|---|---:|---|
| 1 | `npm run build -w @works/ui` | 0 | `built in 3.30s`; menghasilkan `apps/ui/dist` |
| 2 | `npm run bundle:python -w @works/desktop` | 0 | Python `3.14` → `apps/desktop/build/python`; `Uji asap: 3.14.6 ok`; `Selesai: 175 MB` |
| 3 | `npm run dist -w @works/desktop` | 0 | `electron-builder 26.18.0`, Electron `44.9.2`, NSIS `x64` (`oneClick=true`, `perMachine=false`, `--publish never`, penandatanganan dilewati via `signExecutable`); 0 pesan `file source doesn't exist`; `win-unpacked\resources\{python\python.exe, ui\index.html, agent\main.py, agent\subagent-icons.json}` terverifikasi ada |
| 4 | `npm run test:packaged -w @works/desktop` (`WORKS_APP_EXE=...\win-unpacked\Works.exe`) | 0 | 4/4 `ok` |
| 5 | `npm run test:update-feed -w @works/desktop` (`WORKS_APP_EXE=...\win-unpacked\Works.exe`) | 0 | 1/1 `ok` (`/works/latest.yml?noCache=1k8p3393j`) |

Log ringkas kunci:
```text
> @works/ui build
✓ built in 3.30s

> node scripts/bundle-python.mjs
Python 3.14 dari C:\Users\user\AppData\Local\Python\pythoncore-3.14-64
-> D:\Works-AI-Agent\fase-25d-rilis-1-12-3-build2\apps\desktop\build\python
Uji asap: 3.14.6 ok
Selesai: 175 MB

> electron-builder --win --publish never
  • electron-builder  version=26.18.0 os=10.0.26300
  • packaging       platform=win32 arch=x64 electron=44.9.2 appOutDir=dist-installer\win-unpacked
  • building        target=nsis file=dist-installer\Works-Setup-1.12.3.exe archs=x64 oneClick=true perMachine=false
  • building block map  blockMapFile=dist-installer\Works-Setup-1.12.3.exe.blockmap

> node test/packaged-smoke.mjs
  ok   backend dinyalakan oleh Python yang dibundel dan siap dalam 90 detik
  ok   /health publik, semua rute lain menolak tanpa token
  ok   data tersimpan di folder data yang ditentukan, bukan di folder aplikasi
  ok   menghentikan aplikasi ikut mematikan backend

> node test/update-feed-smoke.mjs
  ok   aplikasi terpaket meminta latest.yml dari sumber yang ditetapkan (/works/latest.yml?noCache=1k8p3393j)
```

### Artefak (`apps/desktop/dist-installer/`, tidak di-commit)

| Berkas | Ukuran (byte) | SHA-256 | SHA-512 (base64) |
|---|---:|---|---|
| `Works-Setup-1.12.3.exe` | `233528601` | `34bcf1e510ab636392263dc4610d2bf5b82dd2fe2197f13f66337376b4a7eb0f` | `VbaWALv56Tfi/5mLZ4TPU+HuxpQ+uXCC4xMIKysfWbeD88TWFXy5n+q7NS+xHyuXl3nqMrVypjhVhG3wiqr4oQ==` |
| `Works-Setup-1.12.3.exe.blockmap` | `240693` | `927a146b2c18718e91f8b34a4b6501ab2bd5eb4a4d3128b875cb8798415d9a21` | `F0NUz7GiBr5Cg+19FFc8l/qWGrd3I78euBZNb7tZkGlN96O1myNulCUAw97PHaKqO4BPaAh14Ngrjy7k81wgpQ==` |
| `latest.yml` | `342` | `f2e8bdf74daea327a40055379350ea69c8a4bc38d9c61401200087ed61e9caa3` | `Z7yHo9muC0rSSjIeNQAxWBXNpqKuRr6jG8aK5llSy2Z+1VZY1sPq4EypNvRrFsvRNShXI/HoDGi7g1M/YIkluw==` |

SHA-512 (hex):
- `Works-Setup-1.12.3.exe`: `55b69600bbf9e937e2ff998b6784cf53e1eec6943eb97082e313082b2b1f59b783f3c4d6157cb99feabb352fb11f2b979779ea32b572a63855846df08aaaf8a1`
- `Works-Setup-1.12.3.exe.blockmap`: `174354cfb1a206be4283ed7d14573c97fa961ab77723bf1eb8164d6fbb5990694df7a3b59b236e942500c3decf1da2aa3b804f680875e0d82b8f2ee4f35c20a5`
- `latest.yml`: `67bc87a3d9ae0b4ad24a321e3500315815cda6a2ae46bea31bc68ae65952cb667ed55658d6c3eae04ca936f46b16cbd135285723f1e80c68bb83533f608925bb`

Verifikasi silang `latest.yml`:
- `version: 1.12.3`, `path: Works-Setup-1.12.3.exe`, `size: 233528601`, `releaseDate: 2026-12-01T15:19:26.484Z`
- `sha512`: `VbaWALv56Tfi/5mLZ4TPU+HuxpQ+uXCC4xMIKysfWbeD88TWFXy5n+q7NS+xHyuXl3nqMrVypjhVhG3wiqr4oQ==` (cocok dengan hasil hitung langsung atas `Works-Setup-1.12.3.exe`)

---

## Build awal 2026-11-28 (usang — digantikan build ulang 2026-12-01)

- Diperbarui: 2026-11-28
- Branch / worktree: `fase-25d-rilis-1-12-3-build` di `D:\Works-AI-Agent\rilis-1-12-3-build`
- Dasar: `main` @ `e4854ff4` (#804: versi 1.12.3, `docs/releases/1.12.3.md`, audit 25d)
- Izin: perintah pemilik 2026-11-28 "Setelah hijau build dan merge, build versi baru" (hanya BUILD)
- Langkah berikutnya: merge PR setelah `ci-ok` hijau; tahap publish R2 (`publish-update.mjs`), tag `v1.12.3`, dan konfirmasi auto-update dikerjakan terpisah. Worktree dan `apps/desktop/dist-installer/` dibiarkan utuh.
- Tidak dilakukan: `publish-update.mjs`, unggah `works-updates`, Cloudflare, tag `v1.12.3`, GitHub Release, perubahan kode aplikasi.

### Hasil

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
