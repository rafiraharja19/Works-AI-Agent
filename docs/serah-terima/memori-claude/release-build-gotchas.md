---
name: release-build-gotchas
description: "Jebakan saat membangun dan menerbitkan rilis Works dari worktree (bundle:python, venv, uji asap, penerbitan oleh pemilik)"
metadata:
  node_type: memory
  type: project
  originSessionId: b68186ee-17d0-4a7c-9f44-4c704fbdb3d5
  modified: 2026-10-28T09:59:36.688Z
---

Rilis 1.6.1 diterbitkan 2026-10-28 (pemilik menjalankan `publish-update.mjs`; latest.yml publik cocok dengan build lokal).

**Why:** Build pertama dari worktree menghasilkan installer TANPA Python karena `npm run bundle:python` gagal (worktree tidak punya `services/agent/.venv`) tetapi `npm run dist` tetap jalan karena langkah dipipa ke `tail`. Hampir terbit.

**How to apply:**
- Di worktree: tautkan (junction) `services/agent/.venv` dan `node_modules` dari checkout utama sebelum build; jalankan tiap langkah tanpa pipa yang menelan kode keluar (`set -o pipefail`); cek `apps/desktop/build/python` ada dan log dist tidak berisi "file source doesn't exist".
- Uji asap: `WORKS_APP_EXE=<...>\dist-installer\win-unpacked\Works.exe` untuk `test:packaged` dan `test:update-feed` (keduanya memakai folder data sementara). Jangan `test:installed`.
- Penerbitan ke R2 (`node scripts/publish-update.mjs --bucket works-updates --url https://updates.test48957390457093.sbs/`) ditolak pengaman otomatis sebagai production deploy; pemilik menjalankannya sendiri (terminal mereka Windows PowerShell 5.1: tanpa `&&`, beri dua perintah terpisah). Verifikasi sesudahnya dengan curl `latest.yml` publik.
- CI PR rilis bisa terpotong batas 25 menit bila komputer sibuk (uji live bersamaan); rerun saat idle.
