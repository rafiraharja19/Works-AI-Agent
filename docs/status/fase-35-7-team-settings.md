# Fase 35.7 — Settings > Teams & bots (serah terima)

Berhenti karena batas 2 kali compact. Cabang `fase-35-7-team-settings`, sudah di-push. PR belum dibuat.

## Selesai
- `f813d0b1` backend: `GET /api/bot-policy-options`, `ignored` di `GET /api/bot-teams/{id}`, tes dan dokumen.
- `447f2788` UI: pane "Teams & bots" (`team-section.tsx`, `bots-section.tsx`, `team-form.tsx`, `team-controls.tsx`, `team-section.test.tsx`).
- Keputusan pemilik: Full access tidak masuk 35.7 (Manual/Plan/Auto; `full_access` yang sudah ada tetap tampil dan bisa diturunkan). Kontrol menyalakannya masuk Fase 31d. Sudah dicatat di `docs/design/rencana-tim-bot.md` baris 35.7.

## Hasil verifikasi
- Backend (`run_offline_tests.py -k`): logging_privacy 7, bots_teams_api 10, route_inventory 3, docs_sync 4, repo_hygiene 9 — semua lulus.
- UI: typecheck lulus; eslint berkas berubah 0 error, 2 warning `react-refresh/only-export-components`; build lulus (hanya warning ukuran chunk).
- Vitest: run 8 berkas 197/198 (gagal: text-sweep label "MCP servers"); setelah diganti "Connectors", text-sweep + settings-index + settings routes + team-section 41/41 lulus.

## Belum
1. Logo penyedia (ui-design.md §6): switch kanal Telegram/WhatsApp/Email belum berlogo; `PaneSwitch` tidak punya prop ikon. Perbarui `docs/design/cakupan-logo-penyedia.md`.
2. Keputusan UI baru ke `works-design.md` Lampiran A §11.
3. `apps/desktop/test/35-7-team-settings-interaksi.mjs`: `WORKS_DATA_DIR` sementara, ubah/Reset/muat ulang, penolakan server menjaga ketikan, keyboard, 0 console error, tanpa overflow (1280x800, 720x800, 720x600), terang/gelap. Belum ada run Electron. Cek juga tampilan Select bernilai "" (ModelSelect, "Duplicate to…").
4. Screenshot terang/gelap 1280 dan 720 di `docs/design/screenshots/35-7-team-settings/`; lihat tiap gambar; kirim ke pemilik untuk persetujuan sebelum merge.
5. PR ke `main`, kawal `ci-ok`, JANGAN merge. Catat di deskripsi: keputusan Full access/31d; kartu templat/Export tidak dibuat (35.8b); API baru `bot-policy-options` dan `ignored`; "Tools, skills, MCP" dipecah tiga baris dengan label "Connectors"; engine tampil statis "Works"; tanpa teks pintasan Ctrl+Alt; checklist §13 dan perbandingan mockup.
