# Rilis 1.12.4 (build, merge, tag, terbit R2)

- Status: terbit 2026-12-03; menunggu konfirmasi auto-update 1.12.3 → 1.12.4 dari pemilik
- Diperbarui: 2026-12-03 WIB (sesi rilis 1.12.4, Sonnet)
- Branch / worktree: `rilis-1-12-4` di `D:\Works-AI-Agent\rilis-1-12-4`
- Dasar: `main` @ `d8284dd8` (#848)
- PR: https://github.com/rafiraharja19/Works-AI-Agent/pull/849
- Izin: perintah pemilik 2026-12-03 "Ya, siapkan rilis" (cabang, build, uji, PR; tanpa publish)
- Langkah terakhir selesai: PR #849 di-merge (`fe713abd`), tag `v1.12.4` di `fe713abd`, `publish-update.mjs` mengunggah installer, blockmap, dan `latest.yml` ke `works-updates`; `latest.yml` publik identik dengan build lokal (sha512 `CcHgp60A…`, size `233627257`)
- Langkah berikutnya: pemilik memastikan auto-update dari 1.12.3 berhasil (PLAN §7.2 langkah 4)
- Menunggu: pemilik
- Tidak dilakukan: GitHub Release, Cloudflare selain unggah R2, perubahan kode aplikasi

## Catatan
- Tidak ada migrasi database: `git diff --name-only v1.12.3..HEAD` tanpa berkas migrasi.
- Laporan audit 25b.13 (`docs/status/fase-25b-13-audit.md`) belum ada di `main`: PR #838 (dokumen saja) masih terbuka.

## Build 2026-12-03

- `node_modules`, `apps/ui/node_modules`, `services/agent/.venv`: junction ke checkout utama (tanpa `npm ci`).
- Env: `WORKS_DATA_DIR=<worktree>\.tmp-works-data`, `NO_PROXY=127.0.0.1,localhost`; langkah 4 dan 5 dengan `WORKS_APP_EXE=<worktree>\apps\desktop\dist-installer\win-unpacked\Works.exe`.
- Sisa proses Works/Electron/Python dari worktree ini sesudah uji: 0.

| # | Perintah | Exit | Hasil |
|---|---|---:|---|
| 1 | `npm run build -w @works/ui` | 0 | ok |
| 2 | `npm run bundle:python -w @works/desktop` | 0 | Python 3.14.6, uji asap ok, 175 MB; bundel berisi pillow 13.0.0 dan soupsieve 4.0 (impor ok) |
| 3 | `npm run dist -w @works/desktop` | 0 | electron-builder 26.18.0, Electron 44.9.2, NSIS x64, tanpa tanda tangan; 0 pesan `file source doesn't exist`; `python\python.exe`, `ui\index.html`, `agent\main.py`, `agent\subagent-icons.json` ada di `resources` |
| 4 | `npm run test:packaged -w @works/desktop` | 0 | 4/4 ok |
| 5 | `npm run test:update-feed -w @works/desktop` | 0 | 1/1 ok (`/works/latest.yml`) |

## Artefak (`apps/desktop/dist-installer/`, tidak di-commit)

| Berkas | Ukuran (byte) | SHA-256 | SHA-512 (base64) |
|---|---:|---|---|
| `Works-Setup-1.12.4.exe` | 233627257 | `8e46cdcaf2eccdb5c1e128777182fed9051ceb9e5f073cc3c638602cef7a4be2` | `CcHgp60A6xvbjHf0fG/g41FpyqNg0TzR6gcO6MXdW7jb9DcYoOmZwdQYzadhkXeiYjiQe3JsdRM/bO6i4D6d4Q==` |
| `Works-Setup-1.12.4.exe.blockmap` | 240764 | `017a8349b53096cbc8a284f00cb6baeb232eb2760515a27d1bb12e650f22a8e9` | `aav+C9zpEgVAODbL4/0mXDmmUW42qBHo6kns4VhaOHyV5244ROV45hg5PM0pcKiS2jjk2UB1pfxi9/LzXbnKBg==` |
| `latest.yml` | 342 | `62c2a35ade9b8e05e40d533655b67b4adbe338c6ff7fe1ee3ebb090e0b387afb` | `/3pPK+n/v5bMNybMbP+RWnYPb6p2jiGnvO7laIHA+NWgZ2RhWzfNpBADxZsux2tucsqIh3tDT/TuDkJVvJRAcA==` |

`latest.yml`: `version: 1.12.4`, `path: Works-Setup-1.12.4.exe`; `size` dan `sha512` cocok dengan installer.
