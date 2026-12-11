# Fase 31.3 — Cek versi + updater (C4) backend

Cabang `fase-31-3-versi-updater`. Status: kode + test selesai, PR terbuka.

- `external_agents.py`: `check_version` (sumber hardcode `registry.npmjs.org/@anthropic-ai/claude-code/latest`, HTTPS + verifikasi TLS, tanpa redirect, timeout 10 dtk, maks 64 KB, versi semver ketat `\d+.\d+.\d+`, cache 1 jam / galat 5 mnt) dan `run_update` (argv `[biner terpin, "update"]`, tanpa shell, timeout 300 dtk, keluaran 2000 karakter disamarkan, satu kunci `threading.Lock` non-blocking, audit tiap percobaan).
- Router: `GET /api/external-agents/{agent}/version`, `POST /api/external-agents/{agent}/update` (`{"confirm": true}`).
- Keputusan remote: kedua rute TIDAK masuk daftar putih `remote_access.ALLOWED` (updater menjalankan program di PC pemilik; hanya dari desktop). Dijaga `test_update_not_reachable_from_remote`.
- Pola Orca (`agent-cli-update/`, MIT) hanya ditiru sebagai pola (cek hourly, regex versi, update self-command); tidak ada kode disalin, jadi `THIRD_PARTY_NOTICES.md` tidak berubah.
- Hash kontrak route inventory diperbarui. Skema DB tidak berubah (`audit_log` dipakai ulang).
