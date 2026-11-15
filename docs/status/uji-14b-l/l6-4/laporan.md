# L6.4 Peringatan Auto ke `app_settings`

Branch `fase-14b-l6-4-auto-warning`. Tanpa uji Electron (vitest saja), tanpa perubahan backend.

## Perubahan
- `apps/ui/src/lib/work-mode.ts`: `autoWarningSeen()` dan `markAutoWarningSeen()` kini async dan memakai `auto_mode_warning_ack` di `/api/ui-settings` (B3d).
  - Server `true`: peringatan tidak tampil; kunci lokal `works.auto-mode-warned` dihapus.
  - Server `false` dan kunci lokal `"1"`: `true` ditulis ke server, kunci lokal dihapus, peringatan tidak tampil (migrasi sekali).
  - Server `false` tanpa kunci lokal: peringatan tampil; setelah dikonfirmasi, ack ditulis ke server.
  - Server tak terjangkau (GET atau PUT gagal): peringatan tetap tampil, tidak crash; kunci lokal dibiarkan.
- `apps/ui/src/components/chat-mode-picker.tsx`: `choose` menjadi async (`await autoWarningSeen()`), `await markAutoWarningSeen()`. Alur dan teks peringatan sama.
- `apps/ui/src/components/chat-mode-picker.test.tsx`: 4 tes baru menggantikan 2 tes localStorage lama (server false, ack ditulis, migrasi, server tak terjangkau).

## Berkas: 3 (batas 6). `api.ts` tidak disentuh.
