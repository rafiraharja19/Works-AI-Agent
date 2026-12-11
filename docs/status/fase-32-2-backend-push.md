# Fase 32.2 — Backend Web Push

Cabang: `fase-32-2-backend-push`. Status: PR dibuka, menunggu tinjauan keamanan pemilik. Tanpa UI (UI = 32.3), jadi tanpa screenshot.

## Isi
- `push_web.py` (baru): validasi endpoint (https, host layanan push dikenal, port 443, tanpa redirect), kunci VAPID di `secret_store` (`webpush_vapid_private`), payload Declarative Web Push berisi judul "Works" dan jumlah saja, pengirim pywebpush dengan timeout 10 dtk.
- Kait: `store.jobs.add_notification` memanggil `push_web.notify_event` hanya bila baris BARU tertulis (kanal `desktop`, `dedupe_key` ada, event `needs_approval` -> waiting; `completed`/`failed` -> done). Pengiriman di thread pool; kegagalan tidak menggagalkan pekerjaan asal.
- Rute (`routers/remote.py`, `remote_access.ALLOWED`): `POST` dan `DELETE /api/remote/push-subscription`, `GET /api/remote/push-public-key`. ID perangkat dari `scope["works_device"]`; listener desktop dijawab 403.
- Migrasi `0082_push_subscriptions.sql`; `store/remote.py`: `revoke_device`/`revoke_all` menghapus langganan; 404/410 menghapus langganan.
- Dependensi: `pywebpush` 2.5.0, `py-vapid` 1.9.6, `http-ece` 1.2.2 (lock ber-hash, `THIRD_PARTY_NOTICES.md`).

## Catatan keputusan
- Allowlist: tugas menyebut dua rute, ADR §11.2 menyebut tiga (termasuk `GET /api/remote/push-public-key`). Dua rute saja tidak cukup karena HP butuh kunci publik sebelum `subscribe()`; dipilih tiga sesuai ADR. Pemilik menilai di tinjauan keamanan.
- D-3 (ketukan membuka percakapan bila satu item) belum: payload selalu `navigate` ke `https://<hostname>/#/inbox`; rute dalam aplikasi menunggu 32.3.
- D-5: `sub` = `mailto:works@example.com` (konstanta `VAPID_SUB`); apakah Apple menerimanya belum diuji.

## Masih terbuka
- Uji perangkat nyata: spike HP (ADR §11.10) DILEWATI atas keputusan pemilik 2026-12-11 dan dicatat terbuka di item terpisah; 32.3 juga belum. Pengiriman nyata ke FCM/APNs/Mozilla belum pernah dicoba; tes memakai layanan push palsu.
- Tinjauan keamanan pemilik sebelum merge.

## Catatan
- `test_migration_upgrade.DatabaseNewerThanAppTests` gagal sebelum perubahan ini (token tidak diset di lingkungan ini; dikonfirmasi tanpa perubahan).
