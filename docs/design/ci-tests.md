# CI dan Pengujian Otomatis (GitHub Cloud Runner)

Acuan konfigurasi workflow CI di `.github/workflows/` setelah migrasi dari runner lokal (`CI_RUNNER=self`) ke GitHub-hosted cloud runner (keputusan pemilik 2026-12-01, item 51).

## Inventaris Workflow & Pemetaan Runner

| Workflow | Job | Runner | Alasan |
|---|---|---|---|
| `.github/workflows/ci.yml` | `changes` | `ubuntu-latest` | Hanya `dorny/paths-filter@v3` (deteksi lapisan berubah), tidak butuh Windows. |
| `.github/workflows/ci.yml` | `backend` (matriks 4 shard: `1/4`–`4/4`) | `windows-latest` | Suite Python offline (`run_offline_tests.py --shard I/4`) menguji perilaku khusus Windows (jalur Windows `C:/...` & `\\`, Windows Registry/Ollama/LM Studio, pohon proses Windows, Credential Manager). |
| `.github/workflows/ci.yml` | `ui` | `ubuntu-latest` | Typecheck, lint, dan vitest `@works/ui` (`node scripts/test-all.mjs ui`), tidak butuh Windows atau Electron (1x menit). |
| `.github/workflows/ci.yml` | `desktop` | `windows-latest` | Unit `@works/desktop` + uji interaksi Electron nyata (`activity-interaksi`, `chat-16-lanjut-interaksi`, `terminal-pty-interaksi`) yang membutuhkan Windows. |
| `.github/workflows/ci.yml` | `ci-ok` | `ubuntu-latest` | Sinyal tunggal kelulusan PR; memeriksa hasil `changes`, `backend`, `ui`, dan `desktop` (`skipped` = lulus). |
| `.github/workflows/keamanan.yml` | `gitleaks` | `ubuntu-latest` | Pemindaian riwayat git dengan binary `gitleaks_8.30.1_linux_x64.tar.gz` (versi & SHA-256 dipin). |
| `.github/workflows/keamanan.yml` | `audit` | `ubuntu-latest` | `npm audit --package-lock-only` dan `pip-audit` (`--no-deps --disable-pip`), non-blocking. |

## Catatan Lingkungan Cloud
- **Cache:** memakai cache bawaan `actions/setup-python@v5` (`pip`) dan `actions/setup-node@v4` (`npm`), ditambah `actions/cache@v4` untuk `services/agent/.venv` dan `node_modules` berkunci hash lockfile.
- **TEMP/TMP di `windows-latest`:** diarahkan ke `${{ runner.temp }}` (`D:\a\_temp`) di level step tes agar tidak memakai path pendek 8.3 bawaan (`C:\Users\RUNNER~1\...` vs `C:\Users\runneradmin\...`) yang memecah perbandingan path PowerShell di `desktop unit`.
- **Animasi Windows di `windows-latest`:** Windows Server di runner cloud mematikan `SPI_SETCLIENTAREAANIMATION` bawaan sehingga Chromium mulai dengan `prefers-reduced-motion: reduce`; langkah prates menyalakannya agar sesuai desktop Windows nyata (uji `activity-interaksi` kursor streaming).
- **Tanpa batasan buatan:** tidak ada `timeout-minutes` sempit atau pembatasan concurrency lintas PR; push baru pada PR yang sama tetap membatalkan run lama (`cancel-in-progress` hanya untuk `pull_request`, tidak untuk `main`).
- **Rilis & publikasi:** tidak ada workflow rilis/publish di `.github/workflows/`; `npm run dist` dan `apps/desktop/scripts/publish-update.mjs` (Cloudflare R2) tetap dijalankan secara lokal.
