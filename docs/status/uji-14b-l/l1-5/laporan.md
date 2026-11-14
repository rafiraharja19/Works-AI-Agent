# 14b-L L1.5 Notifikasi OS satu jalur

**Temuan awal:** Web Notification sudah tidak ada di `apps/ui/src` (tidak ada `new Notification`/`Notification.requestPermission`); `desktop-notify.ts` hanya memanggil IPC `desktop:notify`, dan proses utama memakai `shouldShowNotification(settings, ...)` dengan preferensi pane Notifications (`notifications`, `notifyEvents`, `quietHours`, `notifyOnlyUnfocused`). Bagian itu tidak diubah.

**Yang ditambahkan:** badge taskbar/dok = jumlah item Inbox terbuka (`count` dari `GET /api/inbox`, hanya item `actionable`).
- `apps/desktop/src/waiting-count.mjs`: `inboxCountFrom`.
- `apps/desktop/src/main.mjs`: `refreshInboxBadge` (poll 30 dtk bersama `refreshWaiting`) + `applyInboxBadge`: `app.setBadgeCount` (macOS/Linux) dan titik merah overlay 16px di Windows dengan teks aksesibel "N open in Inbox".
- Tes: `units.test.mjs` (`inboxCountFrom`); vitest `desktop-notify.test.ts` tetap hijau.

**Catatan untuk main chat:**
- Overlay Windows hanya titik merah tanpa angka (keputusan visual kecil di luar mockup; ganti bila pemilik mau angka).
- `main.mjs` disentuh di luar kanal IPC (hanya state + polling badge, tanpa IPC baru); L1.6 paralel di berkas yang sama, kemungkinan konflik merge kecil.
- Tanpa uji Electron (sesuai brief).
