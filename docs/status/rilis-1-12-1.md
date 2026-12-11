# Rilis 1.12.1 tahap 2 (bangun paket dan uji, tanpa publish)
- Status: selesai (sebelumnya: menunggu pemilik; ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-27 20:23 WIB (worker Antigravity, Gemini 4 Neon High — Works Ops)
- Branch / worktree: `fase-25c-rilis-1-12-1` di `D:\Works-AI-Agent\fase-25c-rilis-1-12-1`
- Langkah terakhir selesai: verifikasi versi `1.12.1`, `build` UI, `bundle:python`, `dist` NSIS x64, `test:packaged` (4/4 ok), dan `test:update-feed` (1/1 ok) semua lulus (exit code 0)
- Langkah berikutnya: merge PR dokumen ini, lalu izin/eksekusi publish ke R2 (`publish-update.mjs`), tag `v1.12.1`, dan konfirmasi auto-update oleh pemilik
- Menunggu: tinjauan & merge PR oleh koordinator/pemilik; keputusan lanjut ke tahap publish R2
- Rencana disetujui: `docs/PLAN.md` §7.2, `docs/updates.md`, `docs/releases/1.12.1.md`
- Bahan: `docs/status/audit-fase-25c.md` (temuan terbuka tidak dikerjakan di sini), artefak lokal di `apps/desktop/dist-installer/` (tidak di-commit)
- Aturan khusus alur: berhenti sebelum publish — tidak menjalankan `publish-update.mjs`, tidak menyentuh bucket `works-updates` / Cloudflare, tidak membuat tag `v1.12.1` maupun GitHub Release, tidak mengubah kode aplikasi

## Ringkasan eksekusi

- **Head basis:** `b193e7bb` (`main` setelah #781 audit/persiapan rilis 1.12.1 dan #782 hardening 25c.7).
- **Verifikasi versi (tidak diubah):**
  - `apps/desktop/package.json` → `version = "1.12.1"`
  - `package-lock.json` (`packages["apps/desktop"].version`) → `"1.12.1"`
- **Lingkungan terisolasi:**
  - `WORKS_DATA_DIR=D:\Works-AI-Agent\fase-25c-rilis-1-12-1\.tmp-works-data`
  - `NO_PROXY=127.0.0.1,localhost`
  - `WORKS_APP_EXE=D:\Works-AI-Agent\fase-25c-rilis-1-12-1\apps\desktop\dist-installer\win-unpacked\Works.exe`
  - Prasyarat dependensi: `node_modules` dan `services/agent/.venv` sudah tertaut via junction ke checkout utama `D:\VSCode\Works-AI-Agent` (`npm ci` tidak diperlukan).
- **Sisa proses Electron/Works setelah pengujian:** `0`.
- **Galat:** tidak ada.

## Hasil langkah berurutan

| # | Perintah | Exit code | Ringkasan log |
|---|---|---:|---|
| 1 | `npm run build -w @works/ui` | `0` | `built in 7.63s`; menghasilkan `apps/ui/dist` |
| 2 | `npm run bundle:python -w @works/desktop` | `0` | Python `3.14` dari `C:\Users\user\AppData\Local\Python\pythoncore-3.14-64` → `apps/desktop/build/python`; `Uji asap: 3.14.6 ok`; `Selesai: 175 MB` |
| 3 | `npm run dist -w @works/desktop` | `0` | `electron-builder 26.18.0`, Electron `44.9.2`, target `nsis` (`x64`, `oneClick=true`, `perMachine=false`, `--publish never`, `signExecutable=false`); 0 pesan `file source doesn't exist`; `win-unpacked\resources\{python\python.exe, ui\index.html, agent\main.py, agent\subagent-icons.json}` terverifikasi ada |
| 4 | `npm run test:packaged -w @works/desktop` (`WORKS_APP_EXE=...\win-unpacked\Works.exe`) | `0` | 4/4 `ok`: backend dinyalakan oleh Python bundel (`resources/python/python.exe` + `resources/agent`), `/health` 200 & rute lain menolak 401/403, `works.db` tersimpan di folder data sementara, mematikan aplikasi ikut mematikan backend |
| 5 | `npm run test:update-feed -w @works/desktop` (`WORKS_APP_EXE=...\win-unpacked\Works.exe`) | `0` | 1/1 `ok`: aplikasi terpaket meminta `/works/latest.yml?noCache=1k8einjcn` dari server lokal `WORKS_UPDATE_FEED` |

## Artefak installer lokal (`apps/desktop/dist-installer/`, tidak di-commit)

| Berkas | Ukuran (bytes) | Ukuran | SHA-256 |
|---|---:|---:|---|
| `Works-Setup-1.12.1.exe` | `233487004` | `222.67 MB` | `9a5bea42f3c419ea8437ea8377c7b4085d24b43c1fd22532e44b493eca83896b` |
| `Works-Setup-1.12.1.exe.blockmap` | `240982` | `0.23 MB` | `1e27f723216613bd425a3f8962534d879bec574e9d9a6fdda41d03bd0f0332de` |
| `latest.yml` | `342` | `342 B` | `34cafe982dd77763d7fb1427a715ce4a0cba734143c1f6a941d39fd3ac9c53d8` |

Verifikasi silang `latest.yml`:
- `version`: `1.12.1`
- `path`: `Works-Setup-1.12.1.exe`
- `size`: `233487004`
- `sha512` (base64): `drq2R3jaTDxAxJj2cHO/kQR27COz3tnbrUVPlUCvjxzIwqBnRl274HB0H5yptEQhPcC580x4T7JcvyyM46QwZg==` (cocok dengan hasil hitung langsung atas `Works-Setup-1.12.1.exe`)
- `releaseDate`: `2026-11-27T13:20:48.933Z`

## Log ringkas kunci

```text
> @works/desktop@1.12.1 bundle:python
Python 3.14 dari C:\Users\user\AppData\Local\Python\pythoncore-3.14-64
-> D:\Works-AI-Agent\fase-25c-rilis-1-12-1\apps\desktop\build\python
Uji asap: 3.14.6 ok
Selesai: 175 MB

> electron-builder --win --publish never
  • electron-builder  version=26.18.0 os=10.0.26300
  • packaging       platform=win32 arch=x64 electron=44.9.2 appOutDir=dist-installer\win-unpacked
  • building        target=nsis file=dist-installer\Works-Setup-1.12.1.exe archs=x64 oneClick=true perMachine=false
  • building block map  blockMapFile=dist-installer\Works-Setup-1.12.1.exe.blockmap

> @works/desktop@1.12.1 test:packaged
  ok   backend dinyalakan oleh Python yang dibundel dan siap dalam 90 detik
  ok   /health publik, semua rute lain menolak tanpa token
  ok   data tersimpan di folder data yang ditentukan, bukan di folder aplikasi
  ok   menghentikan aplikasi ikut mematikan backend

> @works/desktop@1.12.1 test:update-feed
  ok   aplikasi terpaket meminta latest.yml dari sumber yang ditetapkan (/works/latest.yml?noCache=1k8einjcn)
```

## Batasan yang dipatuhi

- Tidak menjalankan `node scripts/publish-update.mjs`, tidak mengunggah ke bucket `works-updates`, tidak memakai Cloudflare, tidak membuat tag `v1.12.1`, dan tidak membuat GitHub Release.
- Tidak menyentuh kode aplikasi, `%APPDATA%\Works\works.db`, `D:\VSCode\TaskuBuddyWebDevelopment`, `D:\actions-runner\...`, maupun `.github/workflows`.
- Artefak build (`apps/ui/dist`, `apps/desktop/build/python`, `apps/desktop/dist-installer`) tidak di-commit.
