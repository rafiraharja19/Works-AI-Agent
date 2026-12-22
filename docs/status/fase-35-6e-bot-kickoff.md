# Fase 35.6e: wawancara chat pertama + `propose_bot_config`

Task Orca `task_bcc1693cfb2f`. Rencana: `docs/design/rencana-fase-35-6e-bot-kickoff.md`.

## Keadaan
- [x] Backend selesai dan di-push.
- [ ] UI (kickoff start, kartu diff, Skip setup) + Vitest, gerbang, typecheck, lint, build.
- [ ] Electron `apps/desktop/test/35-6e-bot-kickoff-interaksi.mjs` + screenshot.
- [ ] PR ke `main`, `ci-ok` hijau, JANGAN merge. Screenshot perlu persetujuan pemilik.

## Hasil cek (backend)
- 102 tes OK: docs_sync, route_inventory, repo_hygiene, tool_inventory, bot_kickoff (16), bots_teams_store, bots_teams_api, bot_policy, bot_team_drafter, plan_mode, subagent_profiles_203.
- `test_logging_privacy`: 2 gagal (403 != 200/409/422) di `test_import_keys...` dan `test_quick_add_key...`. Gagal sama persis pada `HEAD` tanpa perubahan ini; tunggu CI.
- Suite penuh, UI, Electron: belum dijalankan.
