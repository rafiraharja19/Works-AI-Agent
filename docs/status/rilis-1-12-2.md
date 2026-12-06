# Rilis 1.12.2 tahap 1–2 (persiapan versi, bangun paket, dan uji; tanpa publish)

- Status: selesai (sebelumnya: menunggu pemilik; ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-28 00:06 WIB (worker Antigravity `orca_session_id:60ee6fd1`, Gemini 4 Neon High — Works Ops)
- Branch / worktree: `fase-25c-rilis-1-12-2` di `D:\Works-AI-Agent\fase-25c-rilis-1-12-2`
- Langkah terakhir selesai: naikkan versi `1.12.1` → `1.12.2`, tulis catatan rilis `docs/releases/1.12.2.md`, perbarui `docs/PLAN.md`, `build` UI, `bundle:python`, `dist` NSIS x64, `test:packaged` (4/4 ok), dan `test:update-feed` (1/1 ok) semua lulus (exit code 0)
- Langkah berikutnya: merge PR setelah `ci-ok` hijau, lalu tahap publish R2 (`publish-update.mjs`), tag `v1.12.2`, dan konfirmasi auto-update oleh pemilik (worktree beserta `apps/desktop/dist-installer/` dibiarkan utuh untuk tahap publish)
- Menunggu: tinjauan & merge PR oleh koordinator/pemilik; lanjut ke tahap publish R2
- Rencana disetujui: perintah pemilik 2026-11-27 ("Rilis versi baru dengan perbaikan preview", versi `1.12.2`), `docs/PLAN.md` §7.2, `docs/updates.md`, `docs/releases/1.12.2.md`
- Bahan: `docs/status/investigasi-preview-berkas.md`, `docs/status/fix-preview-kedip.md`, `docs/status/fix-preview-biner.md`, `docs/status/fix-preview-checkpoint.md`, `docs/status/fix-ci-chat16.md`; artefak lokal di `apps/desktop/dist-installer/` (tidak di-commit)
- Aturan khusus alur: berhenti sebelum publish — tidak menjalankan `publish-update.mjs`, tidak menyentuh bucket `works-updates` / Cloudflare, tidak membuat tag `v1.12.2` maupun GitHub Release, tidak mengubah kode aplikasi

## Ringkasan eksekusi

- **Head basis:** `edf389e0` (`main` setelah #784, #785, #786, #787, #788, #789, #790, #791).
- **Perubahan versi & dokumen (tanpa perubahan kode aplikasi):**
  - `apps/desktop/package.json` → `version = "1.12.2"`
  - `package-lock.json` (`packages["apps/desktop"].version`) → `"1.12.2"`
  - `docs/PLAN.md` → baris Fase 25c mencatat `v1.12.1` dan persiapan rilis perbaikan pratinjau `1.12.2`
  - `docs/releases/1.12.2.md` → catatan rilis 1.12.2 (pola `1.12.1.md`)
- **Lingkungan terisolasi:**
  - `WORKS_DATA_DIR=D:\Works-AI-Agent\fase-25c-rilis-1-12-2\.tmp-works-data`
  - `NO_PROXY=127.0.0.1,localhost`
  - `WORKS_APP_EXE=D:\Works-AI-Agent\fase-25c-rilis-1-12-2\apps\desktop\dist-installer\win-unpacked\Works.exe`
  - Prasyarat dependensi: `node_modules` dan `services/agent/.venv` sudah tertaut via junction ke checkout utama `D:\VSCode\Works-AI-Agent` (`npm ci` tidak diperlukan).
- **Sisa proses Electron/Works setelah pengujian:** `0`.
- **Galat:** tidak ada.

## Hasil langkah berurutan

| # | Perintah | Exit code | Ringkasan log |
|---|---|---:|---|
| 1 | `npm run build -w @works/ui` | `0` | `built in 2.03s`; menghasilkan `apps/ui/dist` |
| 2 | `npm run bundle:python -w @works/desktop` | `0` | Python `3.14` dari `C:\Users\user\AppData\Local\Python\pythoncore-3.14-64` → `apps/desktop/build/python`; `Uji asap: 3.14.6 ok`; `Selesai: 175 MB` |
| 3 | `npm run dist -w @works/desktop` | `0` | `electron-builder 26.18.0`, Electron `44.9.2`, target `nsis` (`x64`, `oneClick=true`, `perMachine=false`, `--publish never`, `signExecutable=false`); 0 pesan `file source doesn't exist`; `win-unpacked\resources\{python\python.exe, ui\index.html, agent\main.py, agent\subagent-icons.json}` terverifikasi ada |
| 4 | `npm run test:packaged -w @works/desktop` (`WORKS_APP_EXE=...\win-unpacked\Works.exe`) | `0` | 4/4 `ok`: backend dinyalakan oleh Python bundel (`resources/python/python.exe` + `resources/agent`), `/health` 200 & rute lain menolak 401/403, `works.db` tersimpan di folder data sementara, mematikan aplikasi ikut mematikan backend |
| 5 | `npm run test:update-feed -w @works/desktop` (`WORKS_APP_EXE=...\win-unpacked\Works.exe`) | `0` | 1/1 `ok`: aplikasi terpaket meminta `/works/latest.yml?noCache=1k8evf28q` dari server lokal `WORKS_UPDATE_FEED` |

## Artefak installer lokal (`apps/desktop/dist-installer/`, tidak di-commit)

| Berkas | Ukuran (bytes) | Ukuran | SHA-256 | SHA-512 (base64) |
|---|---:|---:|---|---|
| `Works-Setup-1.12.2.exe` | `233492500` | `222.68 MB` | `4d4d1afe3d786439252855122f771ef35c36427c18b78bf313affd0f2381ec41` | `DloBFsdbJrGUqAXQQKUvwsjfklY2pxoJEVmvpyqNkOfiN32OdI/9H8CdBG/qKm5ODPkERqC5wpZqM/mNnuJUBg==` |
| `Works-Setup-1.12.2.exe.blockmap` | `240728` | `0.23 MB` | `f25dd927b9c056ea685f752430bf4eef62ff8dbf65a1bad4b94cb51dacc06a54` | `ZbPPKcRP2eU7QRYUWnpaolbk1h0IRyU/OZvkrtHPzvk8xX/4XGW10PD1T9BuSEKGHU0kPba5qXD019qRl9+YHQ==` |
| `latest.yml` | `342` | `342 B` | `219c5d8a5f58cd1072f77e8c602ccf9c8cb99df2da4e2d3176d6c875e2a16d13` | `XdYf32ceEmlPu71NuIKARO0T02BIzcHkMkyVr8u1L0BYHjeBWq9qsk6gLYa2sy8aRounE69HocBMAAA+MOAsJQ==` |

SHA-512 (hex):
- `Works-Setup-1.12.2.exe`: `0e5a0116c75b26b194a805d040a52fc2c8df925636a71a091159afa72a8d90e7e2377d8e748ffd1fc09d046fea2a6e4e0cf90446a0b9c2966a33f98d9ee25406`
- `Works-Setup-1.12.2.exe.blockmap`: `65b3cf29c44fd9e53b4116145a7a5aa256e4d61d0847253f399be4aed1cfcef93cc57ff85c65b5d0f0f54fd06e4842861d4d243db6b9a970f4d7da9197df981d`
- `latest.yml`: `5dd61fdf671e12694fbbbd4db8828044ed13d36048cdc1e4324c95afcbb52f40581e37815aaf6ab24ea02d86b6b32f1a468ba713af47a1c04c00003e30e02c25`

Verifikasi silang `latest.yml`:
- `version`: `1.12.2`
- `path`: `Works-Setup-1.12.2.exe`
- `size`: `233492500`
- `sha512` (base64): `DloBFsdbJrGUqAXQQKUvwsjfklY2pxoJEVmvpyqNkOfiN32OdI/9H8CdBG/qKm5ODPkERqC5wpZqM/mNnuJUBg==` (cocok dengan hasil hitung langsung atas `Works-Setup-1.12.2.exe`)
- `releaseDate`: `2026-11-27T17:04:09.440Z`

## Log ringkas kunci

```text
> @works/ui build
✓ built in 2.03s

> @works/desktop@1.12.2 bundle:python
Python 3.14 dari C:\Users\user\AppData\Local\Python\pythoncore-3.14-64
-> D:\Works-AI-Agent\fase-25c-rilis-1-12-2\apps\desktop\build\python
Uji asap: 3.14.6 ok
Selesai: 175 MB

> electron-builder --win --publish never
  • electron-builder  version=26.18.0 os=10.0.26300
  • packaging       platform=win32 arch=x64 electron=44.9.2 appOutDir=dist-installer\win-unpacked
  • building        target=nsis file=dist-installer\Works-Setup-1.12.2.exe archs=x64 oneClick=true perMachine=false
  • building block map  blockMapFile=dist-installer\Works-Setup-1.12.2.exe.blockmap

> @works/desktop@1.12.2 test:packaged
  ok   backend dinyalakan oleh Python yang dibundel dan siap dalam 90 detik
  ok   /health publik, semua rute lain menolak tanpa token
  ok   data tersimpan di folder data yang ditentukan, bukan di folder aplikasi
  ok   menghentikan aplikasi ikut mematikan backend

> @works/desktop@1.12.2 test:update-feed
  ok   aplikasi terpaket meminta latest.yml dari sumber yang ditetapkan (/works/latest.yml?noCache=1k8evf28q)
```

## Batasan yang dipatuhi

- Tidak menjalankan `node scripts/publish-update.mjs`, tidak mengunggah ke bucket `works-updates`, tidak memakai Cloudflare, tidak membuat tag `v1.12.2`, dan tidak membuat GitHub Release.
- Tidak menyentuh kode aplikasi, `%APPDATA%\Works\works.db`, `D:\VSCode\TaskuBuddyWebDevelopment`, `D:\actions-runner\...`, maupun `.github/workflows`.
- Artefak build (`apps/ui/dist`, `apps/desktop/build/python`, `apps/desktop/dist-installer`) tidak di-commit dan dibiarkan utuh di worktree untuk tahap publish.
