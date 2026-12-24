# Fase 35.5b — Item board (Needs you) + antrean lanjutan per Bot

Branch `fase-35-5b-bot-items`, PR #1083 ke `main`. Worker tidak me-merge.

## Keadaan (2026-12-24, sesudah sesi 1b)

Sudah jadi:
- Backend: migrasi `0091_bot_items.sql` (0090 dipakai `cli_engine_sessions`), store, tool `bot_item`, router, antrean per Bot, `POST /api/bots/{bot_id}/conversation`. Keputusan K1–K14 di `docs/design/rencana-tim-bot.md`.
- UI: angka di baris Boss, antrean di atas composer, layar awal Boss.
- UI: jendela Activity mengambang (AC-1 sampai AC-7), commit `069aff11`. Isinya di `cross-team-activity-popover.tsx`; detail Item dipindah ke `activity-item-detail.tsx` dan dipakai juga oleh sidebar lama.
- origin/main digabung sampai #1114 (`ef6225a6`). Sesudah itu main bertambah #1116 dan #1117 (dokumen saja); merge-tree bersih.

Verifikasi sesi 1b (lokal): 9 berkas Vitest 239/239 (`activity-window`, `cross-team-signals`, `bot-items`, `team-list`, `tabs-toolbar`, `text-sweep`, `design-tokens`, `arbitrary-sizes`, `primary-buttons`); `tsc --noEmit` exit 0; eslint berkas yang diubah 0 galat, 5 peringatan `react-refresh`; build UI exit 0. Backend tidak berubah, jadi suite backend tidak dijalankan. Electron tidak dijalankan.

`text-sweep` diberi satu pengecualian beralasan: label asal `Agent` (mockup disetujui).

Beda dari mockup / belum dibuktikan:
- Radius memakai `rounded-xl` (12px, mockup 14); bayangan memakai token `shadow-window`, bukan `0 16px 48px .45`; kotak jawaban memakai `bg-surface`, warnanya belum dibandingkan dengan #2a2a2a/#f5f5f5.
- Indikator muted/quiet hours hilang bersama kepala grup Team (mockup tidak menggambarnya).
- Item diambil per Team (3 dtk saat terbuka, 10 dtk tertutup); belum ada endpoint lintas Team.
- Jendela hanya dipasang di route chat (semua jenis tab workspace), bukan di route lain.
- Escape dan klik di luar mengandalkan Radix, tanpa tes. Menu Team tidak digerakkan di tes (hanya labelnya).
- Tampilan browser native Electron mungkin menutupi popover; periksa di Electron.

## Sisa: hapus sidebar Items (belum dimulai)

Keputusan pemilik: sidebar Items di chat Boss DIHAPUS. Panel kanan hanya berisi kartu sesi. Tes ditulis dulu.
- Hapus kode, tes, dan teks yang tidak dipakai: `lib/bot-items-panel.ts`, `BotItemsPanel`, `useBossItems`, `ITEMS_RAIL_WIDTH_PX` (`inspector/session-rail.tsx`), `needYou`/`toggleItemsPanel` di `chat-pane-content.tsx`, prop `needYou` di `chat-toolbar-actions.tsx`, `bot-first-screen.tsx`.
- Di `bot-items.test.tsx`: hapus describe `BotItemsPanel` dan "Items sidebar in the Boss chat"; pertahankan tes `BotQueuePanel`, `drainBotQueue`, dan angka baris Boss.
- Angka di baris Boss tetap: `BossNeedsYou` di `team-list.tsx` memakai `useBotItems` dan `countNeedsYou`.
- Baris Lampiran A `works-design.md` tentang sidebar Items perlu ditandai digantikan AC.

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
