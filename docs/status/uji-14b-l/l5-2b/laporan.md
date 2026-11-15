# 14b-L L5.2b — Pulihkan subagen, tugas latar, goal

Branch `fase-14b-l5-2b-pulihkan-lanjut`. Keputusan skema: [keputusan-3c/l5-2b.md](../../keputusan-3c/l5-2b.md).

## Diubah
- Backend: migrasi `0074_turn_message_anchor.sql`; `run_context.turn_message_id`; `stream_response.py` mengisi id pesan pengguna ke `outcome` dan memanggil `goal.anchor_turn`; `store/subagents.create_run`, `subagents.prepare_run`, `background._create`; `routers/session_state.py` membawa `message_id`.
- UI: `lib/session-state.ts` (`turnRestoreByUserMessage`), `lib/chat-store.ts` (`restoreSessionState` menempelkan subagen/latar/goal; juga dipanggil dari `initChat`).
- Seed: `services/agent/scripts/manual/seed_l5_2b.py` (DB sementara saja).

## Uji
- Backend: `run_offline_tests.py` penuh sekali: 359 modul, 5113 tes, 0 gagal. Baru: `test_session_state` (kolom message_id, anchor, `turn_message_id`, migrasi 0074 pada DB sementara dengan baris lama tetap utuh); `test_subagent_waiting` disesuaikan (dua kolom terakhir).
- vitest: `chat-store-session-state` 4, store lain 15, design-tokens + motion 123; tsc bersih; lint 0 galat.
- Electron terang + gelap 1280×800: `apps/desktop/test/l5-2b-pulihkan-lanjut-interaksi.mjs` 10/10 (subagen + tugas latar di jawaban giliran 1, goal di giliran 2, run lama tanpa message_id tidak ditempel); `activity-interaksi.mjs` 100/100.

## Catatan
DB nyata tidak disentuh (semua lewat `WORKS_DATA_DIR` sementara). Subagen/tugas latar/goal yang dibuat sebelum 0074 tidak punya penempatan inline (kartu rail tetap).
