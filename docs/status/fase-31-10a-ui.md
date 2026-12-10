# Fase 31.10a PR-2 (UI/desktop)

Lanjutan [fase-31-10a.md](fase-31-10a.md) (PR-1 backend/infra).

- **R17**: tooltip tray lewat `updateTrayTooltip()` (`apps/desktop/src/main.mjs`) memakai `state.remoteOn === true`, sumber yang sama dengan baris menu Remote; keep-awake (`awakeId`) tidak lagi memengaruhi tooltip. Tes: `apps/desktop/test/tray-tooltip.test.mjs` (masuk `npm test`). Batas verifikasi: tooltip tray OS tidak bisa dibaca dari luar proses, jadi di Electron nyata hanya menu tray (31-5) yang terverifikasi; tooltip dijamin oleh tes sumber + satu pemanggil `trayTooltip`.
- **R13**: `min-h-[26px]` menjadi `min-h-6.5` (skala standar, 26 px). Gradien garis diagonal Attachments/Buffer dipindah ke utilitas `stripe-attachments` / `stripe-buffer` di `styles.css` (nilai identik, hanya token `--muted`, `--bg-elev-2`, `--border-emphasis`; tanpa hex baru).
- **R14**: baris rincian ContextCard `tabIndex=0` dan dibungkus `Tooltip` (teks sama dengan segmen bar). Fokus menyalakan baris + segmen bar (`hot`); cincin fokus global tetap nonaktif (KC-1/14). Segmen bar tetap `aria-hidden`. Tes: Vitest `session-cards.test.tsx`, Electron `apps/desktop/test/31-10a-context-fokus-interaksi.mjs` (49/49: terang/gelap, 720/1280/1920, Tab nyata, tooltip muncul, 0 galat konsol). Screenshot: `docs/design/screenshots/fase-31-10a/`. Menunggu persetujuan pemilik sebelum merge.
- **R18**: `mockup-acuan.md:19` sudah menyebut Margin Explain acuan resmi; konsisten, tidak ada perubahan.
- **R19** (catatan saja, tanpa kode): `ponytail.svg` 47 KB + `caveman.svg` 17 KB diimpor `?raw` dan di-inline; monokrom `currentColor` butuh inline, jadi `?url` + `<img>` bukan opsi. Ukur ulang bila bundle jadi masalah.
- Catatan: `31-2b-context-card-interaksi.mjs` lama punya 4 pemeriksaan teks (`peringatan sisa kecil`, `Past auto-compact point`) yang belum diverifikasi sebagai usang atau regresi; lihat PR.
