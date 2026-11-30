# CI keamanan (gitleaks + audit dependency)
- Status: menunggu pemilik
- Diperbarui: 2026-11-30 (sesi worktree fix-ci-keamanan, Sonnet 5.5)
- Branch / worktree: fix-ci-keamanan di D:\VSCode\Works-AI-Agent\.claude\worktrees\fix-ci-keamanan-269e02
- Langkah terakhir selesai: PR #806 dibuka; run Keamanan 46374412540 (pull_request) antre
- Langkah berikutnya: begitu runner menyala, lihat hasil gitleaks dan audit di checks PR #806 (workflow_dispatch baru bisa dipicu setelah berkas ada di main)
- Menunggu: pemilik menyalakan 4 runner lokal (semua offline, CI_RUNNER=self)
- Rencana disetujui: docs/design/rencana-ci-keamanan.md
- Aturan khusus alur: temuan gitleaks jangan masuk .gitleaksignore / tulis ulang riwayat tanpa persetujuan pemilik; temuan audit hanya dilaporkan

## Catatan
- gitleaks v8.30.1, zip windows_x64, SHA-256 dipin di workflow (diambil dari gitleaks_8.30.1_checksums.txt rilis resmi).
- pip-audit 2.10.1 dipin; dijalankan `--no-deps --disable-pip` (lock sudah ber-hash).
- Belum diuji lokal: gitleaks, actionlint, pip-audit tidak terpasang. Hanya parse YAML.
