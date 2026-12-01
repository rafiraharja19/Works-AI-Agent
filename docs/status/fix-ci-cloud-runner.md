# Status: Migrasi CI ke GitHub Cloud Runner (`fix-ci-cloud-runner`)

- Status: memantau run CI kedua di PR #815 setelah penyesuaian lingkungan cloud
- Diperbarui: 2026-12-01 (worker Orca Works Ops, Antigravity)
- Branch / worktree: `fix-ci-cloud-runner` di `D:\Works-AI-Agent\fix-ci-cloud-runner`
- Dasar: perintah pemilik 2026-12-01 (item 51 — kuota bulanan GitHub Actions reset; pindah CI dari runner lokal ke GitHub cloud runner tanpa batasan buatan).

## 1. Inventaris `.github/workflows/`

Hanya ada 2 workflow di `.github/workflows/`:

1. `.github/workflows/ci.yml` (`CI`)
   - `changes`: sebelumnya `CI_RUNNER=self` (Windows lokal) → **`ubuntu-latest`** (hanya `dorny/paths-filter@v3`).
   - `backend`: sebelumnya `CI_RUNNER=self` (Windows lokal, 2 shard, timeout 40m) → **`windows-latest`**, dipecah jadi **4 shard** (`1/4`–`4/4`), tanpa batas timeout buatan. (Uji coba awal di `ubuntu-latest` membuktikan 9 tes backend menguji perilaku khusus Windows: `test_paths_21_6_2`, `test_permissions_executor`, `test_approval_policy`, `test_browser_personal`, `test_chat_files`, `test_local_runtime`; karena aplikasi khusus Windows dan kode aplikasi tidak diubah, `backend` tetap di `windows-latest`.)
   - `ui-desktop`: sebelumnya 1 job gabungan di `CI_RUNNER=self` (Windows lokal, timeout 45m) → dipecah jadi:
     - `ui` di **`ubuntu-latest`**: `node scripts/test-all.mjs ui` (typecheck, lint, vitest; 1x menit, tanpa venv/Electron).
     - `desktop` di **`windows-latest`**: `node scripts/test-all.mjs desktop` (unit desktop + uji interaksi Electron nyata `activity-interaksi` dan `chat-16-lanjut-interaksi`).
   - `ci-ok`: sebelumnya `CI_RUNNER=self` (Windows lokal) → **`ubuntu-latest`**, tetap satu-satunya sinyal kelulusan (`needs: [changes, backend, ui, desktop]`).
2. `.github/workflows/keamanan.yml` (`Keamanan`)
   - `gitleaks`: sebelumnya `CI_RUNNER=self` (Windows lokal, `gitleaks_8.30.1_windows_x64.zip`) → **`ubuntu-latest`** (`gitleaks_8.30.1_linux_x64.tar.gz`, SHA-256 `551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb` dipin).
   - `audit`: sebelumnya `CI_RUNNER=self` (Windows lokal) → **`ubuntu-latest`** (`npm audit --package-lock-only` + `pip-audit==2.10.1 --no-deps --disable-pip`).

## 2. Workflow Rilis / Publish (Butir 4)
- **Tidak ada** workflow rilis/publish di `.github/workflows/`. Proses rilis (`npm run dist`, `apps/desktop/scripts/publish-update.mjs` ke Cloudflare R2) dijalankan secara lokal dan tidak diubah.

## 3. Penyesuaian Lingkungan Cloud
- Hapus langkah khusus runner lokal (`clean: false`, `git clean -ffdx -e node_modules -e services/agent/.venv`, bypass cache npm).
- Aktifkan cache bawaan `actions/setup-python@v5` (`cache: "pip"`) dan `actions/setup-node@v4` (`cache: "npm"`), bersama `actions/cache@v4` untuk `services/agent/.venv` dan `node_modules`.
- `TEMP` dan `TMP` di step tes `windows-latest` (`backend`, `desktop`) diarahkan ke `${{ runner.temp }}` (`D:\a\_temp`) untuk menghindari path pendek 8.3 `C:\Users\RUNNER~1\...` vs `C:\Users\runneradmin\...` yang menggagalkan `desktop unit` (`units.test.mjs:840`).
- `SPI_SETCLIENTAREAANIMATION` dinyalakan sebelum `desktop` di `windows-latest` karena Windows Server cloud mematikan animasi bawaan (`prefers-reduced-motion: reduce`), yang menyebabkan 1/100 cek `activity-interaksi` (kursor streaming tema pertama) gagal sebelum emulasi media dipanggil.
- Runner lokal di `D:\actions-runner\...` tidak disentuh. Variabel repo `CI_RUNNER` tidak dihapus agar cabang/PR lain yang belum rebase tidak terganggu.

## 4. Waktu Run Sebelum vs Sesudah

### Sebelum (runner lokal self-hosted, run selesai terakhir di `main` @ `1b4dbb4b`)
- **CI (run `46656152509`)**: total **27m 21s**
  - `changes`: 17s
  - `ui-desktop`: 7m 09s
  - `backend (shard 1/2)`: 15m 12s
  - `backend (shard 2/2)`: 24m 40s
  - `ci-ok`: 25s
- **Keamanan (run `46656152372`)**: total **2m 39s**
  - `audit`: 1m 28s
  - `gitleaks`: 58s

### Sesudah (GitHub cloud runner, PR #815)
- *(Akan diisi setelah run CI & Keamanan di PR #815 selesai dan `ci-ok` hijau.)*
