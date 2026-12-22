# Fase 35.6e: wawancara chat pertama + `propose_bot_config`

Task Orca `task_0fd0c954c260`. Rencana: `docs/design/rencana-fase-35-6e-bot-kickoff.md`.

## Keadaan
- [x] Backend selesai. Perbaikan: `import bot_kickoff` yang hilang di `chat_pipeline/stream_response.py` (setiap giliran chat bot gagal `NameError`); tes giliran chat ditambahkan.
- [x] UI (kickoff start, kartu diff, Skip setup) + Vitest.
- [x] Electron `apps/desktop/test/35-6e-bot-kickoff-interaksi.mjs` + screenshot.
- [ ] PR ke `main`, `ci-ok` hijau, JANGAN merge. Screenshot perlu persetujuan pemilik.

## Hasil cek
- Backend (`WORKS_DISABLE_LOCAL_ACCESS=1`): bot_kickoff, bot_memory_isolation (29 OK), docs_sync, route_inventory, repo_hygiene, bots_teams_store/api, bot_policy, bot_team_drafter, tool_inventory, logging_privacy OK. Dua kegagalan logging_privacy lama hilang dengan variabel itu (lingkungan lokal).
- UI: Vitest 550/550 (bots, chat-, gerbang), typecheck OK, lint 0 error, build OK.
- Electron: 26/26, 0 console error (tidak menghitung log 409 yang diharapkan saat usulan basi).

## Beda dari Layar 6
- Tidak ada "Edit first", opsi "Interview me" di modal New bot, atau chip "First chat".
- Tombol berlabel "Reject" (spec), urutan Reject lalu Approve (primer di kanan).
- Kartu menampilkan Now/Suggested per field, bukan satu blok diff.
- Folder pada kolom "Now" tampil huruf kecil (bentuk kanonik backend). Subfolder dari folder lama tidak diberi "More access".
