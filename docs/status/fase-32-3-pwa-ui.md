# Fase 32.3 — PWA + kartu notifikasi

Cabang: `fase-32-3-pwa-ui`. Status: PR dibuka, menunggu persetujuan screenshot dan tinjauan keamanan pemilik. **Uji perangkat nyata (spike HP + 32.3) masih TERBUKA** (keputusan pemilik 2026-12-11: spike dilewati dulu; 32.3 dikerjakan sesuai ADR §11, keputusan §11.9).

## Selesai
- `apps/ui/public/manifest.webmanifest` (standalone, ikon 192/512 dirender dari `apps/desktop/assets/icon.svg`) dan `apps/ui/public/sw.js`: hanya handler `push` dan `notificationclick`; tanpa `fetch`, Cache API, IndexedDB. Payload Declarative Web Push (judul "Works" + jumlah); ketukan membuka/memfokuskan `navigate` se-origin, jika tidak `#/inbox`.
- `setupPwa()` (main.tsx) menambah `<link rel="manifest">` hanya di peramban remote; service worker hanya didaftarkan dari kartu (peramban remote), tidak di jendela desktop. Izin hanya diminta dari ketukan tombol.
- Kartu "Notifications" (`push-card.tsx`) di halaman Settings versi remote: Off / On / Blocked / Needs install (iPhone belum di Layar Utama) + Not available. Alur: izin → `GET /api/remote/push-public-key` → `pushManager.subscribe` → `POST /api/remote/push-subscription`; matikan = `DELETE` + `unsubscribe`. Langganan lokal yang ada dikirim ulang saat kartu dibuka (pulih setelah pairing ulang).
- Lencana "Notifications" di baris perangkat `remote-section.tsx`; backend: `list_devices` mengembalikan `notifications` (boolean, EXISTS pada `push_subscriptions`; endpoint tidak pernah dikembalikan). Ini satu-satunya perubahan di luar kontrak 32.2 (diperlukan lencana).
- `remote_access.py`: CSP `manifest-src 'self'` (tanpa `'unsafe-inline'` baru), `manifest.webmanifest` berjenis `application/manifest+json`, `sw.js` dengan CSP `default-src 'none'`. Tanpa rute API baru di allowlist.
- Perbaikan terkait: sidebar menampilkan Settings juga di peramban remote (agar kartu terjangkau) dan `SettingsBackdrop` tidak dirender di remote (menutupi catatan remote).
- Tes: Vitest `push-card.test.tsx`, `web-push.test.ts`, `sw.test.ts` (tanpa handler `fetch`); `test_remote_access.py` (CSP, manifest/sw dilayani, rute lain tetap ditolak); `test_push_web.py` (lencana). Electron: `32-3-pwa-card-interaksi.mjs` 49/49, `32-3-lencana-perangkat-interaksi.mjs` 12/12, screenshot terang+gelap 720/1280/1920 di `docs/design/screenshots/fase-32-3-pwa-ui/`.

## Belum / ditunda
- D-3 (ketukan membuka percakapan bila satu item) dan D-4 (kode pairing pendek untuk aplikasi terpasang iPhone) adalah perubahan backend/pairing di luar irisan; tetap dengan `navigate` = `#/inbox` dari 32.2. Di iPhone, token tidak ikut ke aplikasi terpasang; kartu menjelaskan "pair again".
- `VAPID_SUB` `mailto:works@example.com` belum teruji dengan Apple (tidak diubah di sini).
- Ikon 192/512 dirender ulang dengan Pillow dari geometri SVG (bukan dari berkas desain asli per ukuran).

## Uji perangkat nyata oleh pemilik (TERBUKA)
Android Chrome dan iPhone Safari 16.4+, tailnet aktif:
1. Aktifkan remote, pairing HP dari Settings > Remote (QR).
2. iPhone: Share › Add to Home Screen, buka dari ikon baru, pairing ulang di aplikasi terpasang. Android: tidak perlu dipasang.
3. Buka Settings di HP › kartu Notifications › Turn on › izinkan. Lencana "Notifications" muncul di baris perangkat di komputer.
4. Dari komputer, buat item yang menunggu (kartu persetujuan). HP (layar terkunci / halaman tertutup) menerima "Works — N items waiting for you".
5. Ketuk notifikasi: halaman terbuka di `#/inbox`. Matikan di kartu: lencana hilang.
6. Catat: apakah Apple menerima `sub` generik (D-5).
