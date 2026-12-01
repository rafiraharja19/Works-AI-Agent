# Rencana: pengecekan keamanan di CI (disetujui pemilik)

Konteks: CI (`.github/workflows/ci.yml`) hanya punya job `changes`, `backend` (2 shard), `ui-desktop`, `ci-ok`; tidak ada pengecekan keamanan. Aplikasi memegang API key/token (Telegram, WhatsApp, Gmail, OAuth), jadi kebocoran secret di riwayat git adalah risiko utama. Disetujui: gitleaks (blocking), npm-audit + pip-audit (non-blocking). semgrep ditunda.

1. Berkas BARU `.github/workflows/keamanan.yml`. Jangan ubah `ci.yml`; job baru tidak masuk `needs` `ci-ok`.
2. Pemicu: `pull_request` (paths: `package-lock.json`, `services/agent/requirements.lock`, `.github/workflows/keamanan.yml`), `push` ke `main`, `schedule` mingguan, `workflow_dispatch`. `concurrency` seperti ci.yml (batalkan hanya PR). Tanpa `paths-ignore` docs (secret bisa ada di docs).
3. Runner: ekspresi `vars.CI_RUNNER` yang sama dengan ci.yml. ubuntu-latest tidak tersedia. Tanpa `shell: bash`; langkah PowerShell/node/python.
4. Job `gitleaks` (blocking): `fetch-depth: 0`, gitleaks atas seluruh riwayat, binary rilis resmi versi + checksum dipin, versi action disematkan, `--redact`.
5. Job `audit` (non-blocking, `continue-on-error: true`): `npm audit --package-lock-only --audit-level=high` dan `pip-audit -r services/agent/requirements.lock` (pip-audit di venv sementara). Ringkasan ke `$GITHUB_STEP_SUMMARY`.
6. `permissions: contents: read` di tingkat workflow.

Batas: temuan gitleaks tidak boleh menulis ulang riwayat atau masuk `.gitleaksignore` tanpa persetujuan pemilik (catat di `docs/status/ci-keamanan.md`, lapor). Temuan audit hanya dilaporkan, tanpa menaikkan versi dependency. Tidak mengubah ci.yml.
