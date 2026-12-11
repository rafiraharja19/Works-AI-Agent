# Fase 32.1 — Izin per perangkat

Cabang: `fase-32-1-izin-perangkat`. Status: PR dibuka, menunggu persetujuan screenshot pemilik dan tinjauan keamanan.

## Selesai
- Migrasi 0081: kolom `remote_devices.can_approve` (perangkat lama = 1).
- Setelan `new_devices_can_approve` (bawaan nyala) menentukan nilai perangkat baru.
- Gerbang `RemoteGateway`: POST `ask-user-response`, `action-response`, dan `tasks/{id}/stop` dari perangkat tanpa izin ditolak 403 `device_read_only` (diaudit).
- `PATCH /api/remote/devices/{id}` hanya dari desktop; tidak ada di allowlist remote.
- UI: baris perangkat (View only, Switch Can approve, menu ⋯ Revoke + ConfirmDialog), lencana status kanal, Advanced, Copied, label kata benda.
- Tes: matriks rute×izin, migrasi, Vitest, Electron 68/68 (terang+gelap, 720/1280/1920).

## Catatan
- `test_migration_upgrade.DatabaseNewerThanAppTests` gagal sebelum perubahan ini (dikonfirmasi lewat stash).

## Sisa
- Pemilik menyetujui screenshot di `docs/design/screenshots/fase-32-1-izin-perangkat/`.
- Tinjauan keamanan.
