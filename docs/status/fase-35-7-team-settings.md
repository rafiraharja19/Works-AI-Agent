# Fase 35.7 — Settings > Teams & bots

Cabang `fase-35-7-team-settings`. Implementasi dan verifikasi lokal selesai; PR ke `main` menunggu `ci-ok` dan persetujuan screenshot oleh pemilik. Worker tidak me-merge.

## Selesai
- Backend `GET /api/bot-policy-options` dan `ignored` di `GET /api/bot-teams/{id}`; UI pane "Teams & bots"; logo kanal dan Connectors; works-design A11.
- Keputusan pemilik: Settings hanya Manual/Plan/Auto; `full_access` yang sudah ada tetap tampil dan bisa diturunkan; kontrol menyalakannya masuk Fase 31d.
- Bug diperbaiki: sesudah penolakan server, klik Reset hilang karena input blur mengirim ulang nilai yang ditolak.

## Hasil verifikasi
- Backend (`run_offline_tests.py -k`): logging_privacy 7, bots_teams_api 10, route_inventory 3, docs_sync 4, repo_hygiene 9 lulus.
- Vitest terfokus + gerbang UI: 58 berkas, 675/675. Typecheck, lint (0 error), build lulus.
- Electron (`apps/desktop/test/35-7-team-settings-interaksi.mjs`): 19/19, dua run berturut-turut. Satu run sebelumnya gagal karena skrip tidak menunggu pilihan Tim sesudah muat ulang; skrip sudah diperbaiki.
- Screenshot: `docs/design/screenshots/35-7-team-settings/`.

## Sisa
- Persetujuan screenshot oleh pemilik, lalu merge oleh koordinator.
