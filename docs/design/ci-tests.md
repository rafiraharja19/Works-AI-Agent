# CI dan Pengujian Otomatis (GitHub Cloud Runner)

Acuan konfigurasi workflow CI di `.github/workflows/` setelah migrasi dari runner lokal (`CI_RUNNER=self`) ke GitHub-hosted cloud runner (keputusan pemilik 2026-12-01, item 51).

## Inventaris Workflow & Pemetaan Runner

| Workflow | Job | Runner | Alasan |
|---|---|---|---|
| `.github/workflows/ci.yml` | `changes` | `ubuntu-latest` | Hanya `dorny/paths-filter@v3` (deteksi lapisan berubah), tidak butuh Windows. |
| `.github/workflows/ci.yml` | `backend` (matriks 4 shard: `1/4`–`4/4`) | `ubuntu-latest` | Suite Python offline (`run_offline_tests.py --shard I/4`), lintas platform; tes khusus Windows memakai `@unittest.skipUnless(sys.platform == "win32", ...)`. |
| `.github/workflows/ci.yml` | `ui` | `ubuntu-latest` | Typecheck, lint, dan vitest `@works/ui` (`node scripts/test-all.mjs ui`), tidak butuh Windows atau Electron. |
| `.github/workflows/ci.yml` | `desktop` | `windows-latest` | Unit `@works/desktop` + uji interaksi Electron nyata (`activity-interaksi`, `chat-16-lanjut-interaksi`) yang membutuhkan Windows. |
| `.github/workflows/ci.yml` | `ci-ok` | `ubuntu-latest` | Sinyal tunggal kelulusan PR; memeriksa hasil `changes`, `backend`, `ui`, dan `desktop` (`skipped` = lulus). |
| `.github/workflows/keamanan.yml` | `gitleaks` | `ubuntu-latest` | Pemindaian riwayat git dengan binary `gitleaks_8.30.1_linux_x64.tar.gz` (versi & SHA-256 dipin). |
| `.github/workflows/keamanan.yml` | `audit` | `ubuntu-latest` | `npm audit --package-lock-only` dan `pip-audit` (`--no-deps --disable-pip`), non-blocking. |

## Catatan Lingkungan Cloud
- **Cache:** memakai cache bawaan `actions/setup-python@v5` (`pip`) dan `actions/setup-node@v4` (`npm`), ditambah `actions/cache@v4` untuk `services/agent/.venv` dan `node_modules` berkunci hash lockfile.
- **Dependensi khusus Windows (`pywin32`):** `scripts/ci_prepare.py` otomatis menyaring `pywin32` saat berjalan di non-Windows (`os.name != "nt"`) tanpa mengubah `services/agent/requirements.lock`, sehingga verifikasi hash seluruh paket lain tetap berlaku.
- **Tanpa batasan buatan:** tidak ada `timeout-minutes` sempit atau pembatasan concurrency lintas PR; push baru pada PR yang sama tetap membatalkan run lama (`cancel-in-progress` hanya untuk `pull_request`, tidak untuk `main`).
- **Rilis & publikasi:** tidak ada workflow rilis/publish di `.github/workflows/`; `npm run dist` dan `apps/desktop/scripts/publish-update.mjs` (Cloudflare R2) tetap dijalankan secara lokal.
