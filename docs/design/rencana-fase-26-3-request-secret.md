# Rencana 26.3: tool `request_secret`

Sumber: baris 26.3 di `rencana-fase-25-34.md`. Backend saja; kartu UI di 26.5.

## Rancangan
- `tools_secret.py` (baru): dispatch menjeda giliran lewat `__approval__` (jalur kartu yang sama dengan `propose_plan`), tanpa migrasi.
- Kartu memakai field yang sudah dipulihkan saat muat ulang: `tool`, `target` (`secret:<name>`), `summary` (layanan), `reason`. Opsi `save_secret`, atau `replace_secret` (tone danger) bila rahasia sudah ada; `cancel`.
- `POST /api/secrets/requests/{pending_id}` `{value, overwrite}`: hanya untuk kartu `request_secret` yang masih menunggu; menimpa butuh `overwrite: true`; simpan lewat `secret_store.put`; penanda `{"saved": name}` di `pending_action_results`.
- Saat dilanjutkan, hasil untuk model dibaca dari penanda itu saja. Isi jawaban kartu (termasuk `other_text`) diabaikan.
- Kanal selain `desktop` dan `web-remote`: galat `secret_needs_desktop` berisi arahan. Subagen: tool tidak ditawarkan dan ditolak di dispatch.
- Kartu tidak kedaluwarsa (tanpa `asked_at`).
- Daftar putih remote ditambah satu rute itu saja (arahan rencana menyebut halaman remote). Perlu tinjauan pemilik.

## Selesai bila
Nilai tidak muncul di `messages`, `audit_log`, log, event; test batal, kanal ditolak, subagen tanpa tool; suite offline 0 gagal.
