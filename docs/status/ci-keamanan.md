# CI keamanan (gitleaks + audit dependency)
- Status: berjalan
- Diperbarui: 2026-11-30 (sesi worktree fix-ci-keamanan, Sonnet 5.5)
- Branch / worktree: fix-ci-keamanan di D:\VSCode\Works-AI-Agent\.claude\worktrees\fix-ci-keamanan-269e02
- Langkah terakhir selesai: keamanan.yml ditulis, YAML valid
- Langkah berikutnya: buka PR, picu workflow_dispatch di cabang, laporkan hasil kedua job
- Menunggu: tidak ada
- Rencana disetujui: docs/design/rencana-ci-keamanan.md
- Aturan khusus alur: temuan gitleaks jangan masuk .gitleaksignore / tulis ulang riwayat tanpa persetujuan pemilik; temuan audit hanya dilaporkan

## Catatan
- gitleaks v8.30.1, zip windows_x64, SHA-256 dipin di workflow (diambil dari gitleaks_8.30.1_checksums.txt rilis resmi).
- pip-audit 2.10.1 dipin; dijalankan `--no-deps --disable-pip` (lock sudah ber-hash).
- Belum diuji lokal: gitleaks, actionlint, pip-audit tidak terpasang. Hanya parse YAML.
