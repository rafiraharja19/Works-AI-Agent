# Rilis 1.13.1 (terbit)

- Status: **terbit ke R2** 2026-12-18; `latest.yml` publik identik dengan build lokal.
- Dasar: merge PR #1027 `63e9d63af5871c2e2aeaf096ff362ea53bc65f1e` di `main`.
- Tag: `v1.13.1` (beranotasi) → `63e9d63af5871c2e2aeaf096ff362ea53bc65f1e`, sudah di-push.
- Worktree build: `D:\Works-AI-Agent\rilis-1-13-1-build` (detached).

## Build
`npm run build -w @works/ui`, `npm run bundle:python -w @works/desktop`, `npm run dist -w @works/desktop`: exit 0 semua; 0 pesan `file source doesn't exist`; `build/python` ada.

## Smoke (`WORKS_APP_EXE` = `win-unpacked\Works.exe`)
* `test:packaged`: exit 0, semua `ok`.
* `test:update-feed`: exit 0, semua `ok`.
* `test:installed`: tidak dijalankan (sesuai kontrak).

## Artefak
| Berkas | Ukuran | SHA-256 |
|---|---:|---|
| `Works-Setup-1.13.1.exe` | 230908809 | `edfec2fa0bc3e0f47c33ebafb9405c3958ebbc4b2088d9feb47acbdbd5259bde` |
| `Works-Setup-1.13.1.exe.blockmap` | 237241 | (tidak dicatat) |
| `latest.yml` | 342 | (tidak dicatat) |

`latest.yml` lokal: `version: 1.13.1`, sha512 `onC2mMeM5re5jDSX629grPOB8uciodEgrCqdUTwvlPxrWE0tPCGzZluz4Tu2H0LZTiL6o460veXQfR1N9ZcGsg==`.

## Terbit
`node scripts/publish-update.mjs --bucket works-updates --url https://updates.test48957390457093.sbs/`: `OK latest.yml` terverifikasi; `diff` `latest.yml` publik vs lokal kosong; installer publik HTTP 200, `Content-Length` 230908809.

## Sisa
Tidak ada. Worktree build dihapus setelah PR ini.
