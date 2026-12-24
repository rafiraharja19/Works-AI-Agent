# Fase 35.5b — Item board (Needs you) + antrean lanjutan per Bot

Branch `fase-35-5b-bot-items`, PR #1083 ke `main`. Worker tidak me-merge.

## Keadaan (2026-12-24, sesi 1 dari 3)

Sudah jadi:
- Backend: migrasi `0091_bot_items.sql` (0090 dipakai `cli_engine_sessions`), store, tool `bot_item`, router, antrean per Bot, `POST /api/bots/{bot_id}/conversation`. Keputusan K1–K14 di `docs/design/rencana-tim-bot.md`.
- UI: sidebar Items di chat Boss (akan dihapus, butir 4), angka di baris Boss, antrean di atas composer, layar awal Boss.
- origin/main digabung sampai #1114 (`ef6225a6`). Tampilan memakai versi main; hanya perilaku 35.5b yang dibawa.

## Sisa sesi 1 (belum dimulai: compact pertama terjadi sebelum butir 3)

Keputusan pemilik: sidebar Items di chat Boss DIHAPUS. Items digabung ke satu jendela Activity mengambang. Panel kanan hanya berisi kartu sesi.

Tes ditulis dulu, satu commit dan push per butir.

### Butir 3: jendela Activity (AC-1 sampai AC-7)
Acuan: `docs/design/works-design.md` ("Jendela Activity") dan `docs/design/mockup-activity-mengambang.html`.
Kembangkan `components/bots/cross-team-activity-popover.tsx`; jangan buat jendela kedua.
- Bagian Needs you, Working, Stale (terlipat), Done; yang kosong disembunyikan.
- Label asal: Item, Permission, Chat, Agent, Schedule. Baris yang sama tidak boleh muncul dua kali.
- Jawab pertanyaan Item di tempat (pilihan dan teks bebas).
- Dibuka dari chat Bot: tersaring ke Team Bot itu. Tab lain: semua Team. Saringan memakai menu, bukan tab atau segmen.
- Tombol: ikon + angka yang menunggu dari semua Team.

Temuan:
- Popover hanya dipasang di `routes/chat.tsx` (dan `cross-team-signals.test.tsx`). AC-1 meminta jendela di semua tab, jadi letak pasangnya perlu diperiksa.
- Sumber baris selain Item: `lib/cross-team-signals.ts` (`useCrossTeamSignals`).
- Logika jawab, Resume, Mark done, Open chat, tautan https, dan galat `already_answered`/`queue_full` ada di `Detail` pada `bot-items-board.tsx`; pindahkan.
- Belum ada endpoint Item untuk semua Team; yang ada `botItemsApi.list(teamId)`.

### Butir 4: hapus sidebar Items
- Hapus kode, tes, dan teks yang tidak dipakai: `lib/bot-items-panel.ts`, `BotItemsPanel`, `useBossItems`, `ITEMS_RAIL_WIDTH_PX`, `needYou`/`toggleItemsPanel` di `chat-pane-content.tsx`, `chat-toolbar-actions.tsx`, `inspector/session-rail.tsx`, `bot-first-screen.tsx`.
- Angka di baris Boss tetap: `BossNeedsYou` di `team-list.tsx` memakai `useBotItems` dan `countNeedsYou`.
- Baris Lampiran A tentang sidebar Items perlu ditandai digantikan AC.

## Sesi 2 dan 3
- Skrip Electron: `35-5b-bot-items-interaksi.mjs` masih menguji sidebar Items; tulis ulang untuk jendela Activity. Belum dijalankan sesudah merge. `MINIMIZE_SECONDS` mengukur antrean saat jendela diminimalkan; hasilnya belum dicatat.
- Screenshot diambil ulang ke `docs/design/screenshots/35-5b-bot-items/` (yang lama sebelum gaya baru).
- Badan PR (checklist works-design §13, keputusan tool, audit keamanan, beda dari mockup), kawal `ci-ok`.

## Catatan untuk PR
- Teks antrean tertahan: "The queue is paused; nothing was lost." (Stop dan restart juga menahan).
- Lampiran di composer menjeda pengurasan antrean.
- Item Bot tidak masuk Inbox (di luar cakupan).
- Cacat yang diperbaiki: pesan pertama ke Bot tanpa wawancara membuat chat tanpa `bot_id`; tab `bot-chat` selalu merender layar pertama.

## Risiko terbuka
- Stop menahan antrean: kegagalan di Electron terjadi saat jendela `hidden` (React Query berhenti polling, panel basi; server benar). Dengan `Emulation.setFocusEmulationEnabled` 10/10.
- `lib/chat-store-context-note.test.tsx`: 2 gagal dalam satu run Vitest 120 berkas, lulus 2/2 sendirian dan dalam run 36 berkas. Diduga flaky karena beban; tidak terbukti.
