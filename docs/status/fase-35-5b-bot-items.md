# Fase 35.5b — Item board (Needs you) + antrean lanjutan per Bot

Branch `fase-35-5b-bot-items`, PR #1083 ke `main`. Worker tidak me-merge.

## Keadaan (2026-12-24, sesudah sesi 1c)

Sudah jadi:
- Backend: migrasi `0091_bot_items.sql` (0090 dipakai `cli_engine_sessions`), store, tool `bot_item`, router, antrean per Bot, `POST /api/bots/{bot_id}/conversation`. Keputusan K1–K14 di `docs/design/rencana-tim-bot.md`.
- UI: jendela Activity mengambang (AC-1 sampai AC-7) di `cross-team-activity-popover.tsx`, radius 14 px, tanda Team muted tampil lagi.
- UI: sidebar Items dihapus beserta kode, tes, dan teksnya; panel kanan hanya berisi kartu sesi. Angka di baris Boss tetap. Antrean di atas composer dan layar awal Boss tetap.
- Perbaikan yang ditemukan dari screenshot: judul "Activity" terhimpit sampai tak terlihat oleh `w-full` menu Team, dan jendela menempel ke tepi bawah (`15c3f3cc`).
- Skrip Electron `35-5b-bot-items-interaksi.mjs` ditulis ulang untuk jendela Activity.

Bukti "semua jenis tab": `routes/chat.tsx` (`renderPaneActions`, `showActivity = isTopRow && isRightEdge`) tidak bergantung pada jenis tab, dan `workspace-split-view.tsx` meneruskan `actions` ke `WorkspaceTabBar` setiap pane. Berkasnya tidak diubah. Terminal diuji di Electron; browser tidak (menurut kode, `OVERLAY_SELECTOR` di `browser-tab-pane.tsx` mencakup `role=dialog`, jadi tampilan native disembunyikan saat jendela terbuka).

Verifikasi sesi 1c (lokal):
- 11 berkas Vitest 248/248 (`--maxWorkers=2`), termasuk `text-sweep`, `design-tokens`, `arbitrary-sizes`, `primary-buttons`.
- `npm run typecheck -w @works/ui` exit 0; eslint berkas yang diubah 0 galat, 7 peringatan `react-refresh`; build UI exit 0.
- Electron: run pertama 94/94, sesudah perbaikan judul 95/95; Stop menahan antrean 10/10; 0 galat konsol.
- Backend tidak berubah di sesi ini, jadi suite backend diserahkan ke CI.

Screenshot untuk persetujuan pemilik (tidak di-commit): `C:/Users/user/AppData/Roaming/orca/chat-scratch/6adf9154cf29f5f6aac5c6881b928ada/activity-gelap.png` dan `activity-terang.png`. PNG dan `hasil.json` di `docs/design/screenshots/35-5b-bot-items/` BASI (masih menampilkan sidebar Items); hapus atau ambil ulang sebelum merge.

Beda dari mockup:
- Bayangan memakai token `shadow-window` (`0 20px 48px .28` + garis 1px), bukan `0 16px 48px .45`.
- Warna jendela dan kotak jawaban memakai token `popover`/`surface`; nilai hex tidak dibandingkan dengan #171717/#2a2a2a/#fff/#f5f5f5.
- Jendela berlabuh di bawah tombolnya, bukan tepat 12 px dari tepi kanan (ruang kontrol judul Windows).
- Item diambil per Team (3 dtk saat terbuka, 10 dtk tertutup); belum ada endpoint lintas Team.
- Jendela dipasang di route chat (semua jenis tab workspace), bukan di route lain.
- Bagian Done menumpuk banyak baris "Chat task" (perilaku sinyal lintas Team yang sudah ada).

## Dua koreksi koordinator (selesai)

- Judul baris Chat: judul percakapan, lalu pesan pengguna pertama, lalu "Chat task" (`store/activity.py` `_TASK_COLUMNS`, `run_status.from_task`). Konsep percakapan terkunci tidak ada; side chat dan incognito tidak pernah masuk `agent_tasks`.
- Done: 5 baris terbaru; run selesai (termasuk gagal) dari satu percakapan jadi satu baris terbaru. Item dan kartu izin tidak digabung.
- Gerbang lokal: Vitest 14 berkas 269/269; backend `activity`, `run_status`, `agent_runs`, `conversation_origin`, `subagent_waiting`, `docs_sync`, `route_inventory`, `repo_hygiene` lulus; typecheck, eslint, build UI exit 0; Electron 95/95.
- Lembar `activity-gelap.png` dan `activity-terang.png` diperbarui. Batas 5 baris tidak terlihat di gambar (data skrip hanya 3 baris Done); dibuktikan tes Vitest.

## Sisa
- Persetujuan screenshot oleh pemilik, lalu merge oleh pemilik.
- `MINIMIZE_SECONDS` (antrean saat jendela diminimalkan) tidak dijalankan.

## Catatan untuk PR
- Teks antrean tertahan: "The queue is paused; nothing was lost." (Stop dan restart juga menahan).
- Lampiran di composer menjeda pengurasan antrean.
- Item Bot tidak masuk Inbox (di luar cakupan).
- Cacat yang diperbaiki: pesan pertama ke Bot tanpa wawancara membuat chat tanpa `bot_id`; tab `bot-chat` selalu merender layar pertama.

## Risiko terbuka
- Stop menahan antrean: kegagalan di Electron terjadi saat jendela `hidden` (React Query berhenti polling, panel basi; server benar). Dengan `Emulation.setFocusEmulationEnabled` 10/10.
- `lib/chat-store-context-note.test.tsx`: 2 gagal dalam satu run Vitest 120 berkas, lulus 2/2 sendirian dan dalam run 36 berkas. Diduga flaky karena beban; tidak terbukti.
