# Fase 31.5 — Menu tray (C7), Usulan A

Cabang: `fase-31-5-tray`. Daftar menu disetujui pemilik (Usulan A).

## Selesai
- `apps/desktop/src/tray-menu.mjs`: fungsi murni `trayMenuTemplate` + `trayStatusLabel`. Urutan: baris status (tak bisa diklik) → Open Works → Waiting for You (M) → pemisah → Pause Automations (centang) + "Automations: active/paused" → "Remote access: on/off" → pemisah → Close Window, Check for Updates… → pemisah → Quit. Label hanya teks tetap + angka (tanpa teks data pengguna).
- Sumber data (semua nyata, tanpa rute baru): M = `waiting_count` dari `GET /api/activity?status=waiting&limit=1`; N = `total` dari `GET /api/activity?status=running&limit=1` (`runningCountFrom` di `waiting-count.mjs`); paused = `automation_paused` dari `/api/ui-settings`; remote on = `/api/remote` `enabled && listener.running` (dibaca di `refreshKeepAwake`, sudah ada).
- `main.mjs`: `state.runningCount`, `state.remoteOn` (null = belum diketahui, baris Remote disembunyikan); menu dibangun ulang hanya saat nilai berubah, memakai siklus 30 dtk yang sudah ada (tanpa polling baru). Klik "Remote access" membuka `#/settings?section=remote`; tanpa handler = tak bisa diklik.
- Uji: `node --test` desktop 97/97 (semua kombinasi idle/running/waiting/keduanya/paused/remote on-off-tak diketahui/tanpa handler), Electron `apps/desktop/test/31-5-tray-menu-interaksi.mjs` (app nyata hidup, konsol 0 galat). Typecheck UI lulus; desktop tidak punya config ESLint.
- Screenshot: `docs/design/screenshots/fase-31-5-tray/` — RENDER HTML dari hasil `trayMenuTemplate`, bukan tangkapan menu native (menu tray native tidak bisa ditangkap lewat CDP).

## Tersisa
- Persetujuan screenshot pemilik sebelum merge (kontrak ui-design).
