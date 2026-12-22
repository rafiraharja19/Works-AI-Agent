# Status: Fase 35.6d, isi Team dari deskripsi (TB-10)

Per 2026-12-22. Cabang `fase-35-6d-team-draft`. **Backend selesai, UI belum dimulai, belum ada PR.**
Berhenti karena sesi sudah 2 kali compact (`CLAUDE.md`, Session Split). Sisa pekerjaan untuk sesi baru.

## Selesai (backend)

- `services/agent/bot_team_drafter.py`: draf lewat model murah, validasi ketat, `save_draft` atomik.
- `routers/bot_teams.py`: `POST /api/bot-teams/draft` dan `POST /api/bot-teams/from-draft` (201).
- `test_bot_team_drafter.py` (9 tes), `test_route_inventory.py`, `docs/api-endpoints.md`, `docs/code-map.md`.
- Hasil `run_offline_tests.py -k`, semua OK dengan 0 koneksi keluar: bot_team_drafter 9, logging_privacy 7,
  docs_sync 4, route_inventory 3, repo_hygiene 9, bots_teams_api 9, bots_teams_store 10.
- Belum ditinjau ulang: apakah 9 tes itu mencakup setiap kasus di daftar verifikasi tugas.
- `test_logging_privacy` gagal 403 bila dijalankan lewat `python -m unittest`. Pakai `run_offline_tests.py`.

## Kontrak untuk UI

- `POST /api/bot-teams/draft` `{description}` (maks 2000 karakter) mengembalikan `{draft: {team, bots}, warnings}`.
  `warnings[]` = `{bot: index, code, message}`.
- `POST /api/bot-teams/from-draft` `{draft: {team, bots}}` mengembalikan `{team, boss}`.
  Kirim hanya field `DraftTeam`/`DraftBot`; field asing (termasuk `warnings`) ditolak.
- Simpan menolak apa pun yang akan dibuang (`draft_rejected`), jadi UI hanya boleh menawarkan pilihan yang sah.
- Klik Simpan kedua menghasilkan `team_slug_exists`.

## Sisa (UI dan seterusnya)

1. `assets/bot-avatars/manifest.json`: semua `tags` masih kosong. Usulan: mochi assistant/general,
   blue coder/developer, cloud planner, bunny writer/narrator, bear reviewer/auditor, clover researcher,
   jelly designer, sprout analyst, drop editor/video, cat marketer/social.
2. Foto dan warna dipilih di UI (backend tidak memilih): cocokkan tag dengan `role_tag` + nama,
   selain itu foto berikutnya yang belum dipakai; warna dari `BOT_AVATAR_COLORS`. Catatan: tugas menaruh
   pemilihan foto di cakupan backend, jadi ini penyimpangan yang perlu disebut di PR atau dipindah ke backend.
3. `lib/bot-teams-api.ts`: tambah panggilan draft dan from-draft di `botTeamsApi` (`apiJson`; cek dukungan
   `signal` untuk Batal).
4. `components/bots/team-draft-review.tsx` baru, jalur "From a description" di `create-team-modal.tsx`
   (mockup Layar 4). Deskripsi tetap ada saat error/batal. Setelah Simpan: invalidasi
   `BOT_TEAMS_QUERY_KEY`, `switchTeam`, `onCreated`.
5. Nyatakan di layar tinjau: Boss ditambahkan otomatis, mewarisi gabungan tool/skill/MCP/folder dan mode
   tertinggi para Bot.
6. Penyimpangan dari mockup untuk dilaporkan: mesin hanya Works; "From a template" di luar cakupan;
   catatan Team tidak ikut didraf.
7. Vitest (komponen baru, `create-team-bot`, `avatar-picker`, design-tokens, motion, text-sweep,
   no-indonesian-strings), typecheck, lint, build.
8. `apps/desktop/test/35-6d-team-draft-interaksi.mjs`, screenshot di `docs/design/screenshots/35-6d-team-draft/`.
9. PR ke `main` (jangan merge), kawal `ci-ok`.
