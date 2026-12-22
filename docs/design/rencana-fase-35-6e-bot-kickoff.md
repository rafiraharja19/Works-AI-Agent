# Rencana 35.6e

Sumber: `rencana-tim-bot.md` (TB-10), `mockup-tim-bot.html` Layar 6, `ARCHITECTURE.md` §18.

## Backend (selesai, `services/agent/bot_kickoff.py`)
- Status sekali per Bot: `app_settings` key `bot_kickoff.<bot_id>`; hanya Bot yang dibuat lewat `POST /api/bots` (bukan Boss, Bot lama, draf, duplikat). Tanpa migrasi.
- Endpoint khusus pemilik desktop (403 `desktop_only`):
  - `POST /api/bots/{id}/kickoff/start` -> `{conversation_id}` (null bila tidak perlu; idempoten)
  - `POST /api/bots/{id}/kickoff/skip`
  - `GET /api/bot-proposals?conversation_id=` -> `{proposals, interview_bot_id}`
  - `POST /api/bot-proposals/{id}/approve|decline` -> `{proposal}`
- `proposal`: `{id, bot_id, bot_name, status, changes, before, reason, created_at}`; status `pending|approved|declined|expired`. Gagal approve: 409 dengan kode, usulan tetap pending kecuali `proposal_stale` (jadi expired).

## UI (sisa)
1. `bot-first-screen.tsx`: saat mount panggil `kickoff/start`; bila ada id, buka sebagai tab `kind: "chat"` + `loadConversation` (pola `team-list.tsx` ~257-275). `updateWorkspaceTabMeta` tidak mengubah `kind`. Aman untuk mount ganda strict mode.
2. Komponen terpisah di `chat-pane-content.tsx`: query `bot-proposals` (ada conversationId, bukan incognito), refetch setelah giliran selesai; kartu muncul setelah pesan assistant pertama dengan `createdAt >= created_at`, selain itu di bawah.
3. Kartu: judul "✦ {bot} suggests its setup", sub "propose_bot_config · nothing changes until you approve"; lama/baru per kolom tanpa dipotong, tambahan/penghapusan tool/folder/izin terlihat jelas, teks polos; Approve (primary) + Reject; keadaan approved/declined/expired/gagal; bisa keyboard.
4. Tombol "Skip setup" bila `interview_bot_id` terisi.

Penyimpangan dari Layar 6 yang akan dilaporkan: tanpa "Edit first", tanpa opsi "Interview me" di modal New bot, tanpa chip "First chat".
