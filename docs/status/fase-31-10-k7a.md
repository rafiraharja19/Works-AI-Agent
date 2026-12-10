# Fase 31.10 K7a: rute rahasia remote dan regex approval-rule

- Status: PR dibuka. Cabang `fase-31-10-k7a`.
- 26 S3: `POST /api/secrets/requests/{id}` dicabut dari `remote_access.ALLOWED`; handler juga menolak `overwrite` dari principal `web-remote` (403 `not_available_remotely`). Tes kontrak: `test_tools_secret.py`, `test_remote_access.py`.
- 26 `approval-rule.ts`: `SHELL_TAIL` kini menolak `( ) { }`. Tes: `approval-rule.test.ts`.
- Catatan: kartu `request_secret` tetap bisa muncul di web-remote, tetapi mengisinya hanya dari desktop.
