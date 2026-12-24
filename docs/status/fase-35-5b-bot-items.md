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

## Serah terima: dua koreksi koordinator (BELUM dikerjakan)

Sesi berhenti karena sudah 2 kali compact. Belum ada kode yang diubah untuk dua koreksi ini. Sumber: pesan `msg_aa821145586c` dari koordinator, sesudah memeriksa kedua lembar gambar ("Sesuai mockup. Dua koreksi sebelum merge"):

1. "Baris asal Chat semuanya berjudul "Chat task" (dari run_status.py:81), sehingga tidak bisa dibedakan. Tampilkan judul percakapannya; bila percakapan belum berjudul, pakai potongan awal pesan pengguna; "Chat task" hanya bila keduanya tidak ada. Halaman Tasks memakai data yang sama, jadi perubahan di sumber bersama boleh asal tesnya ikut disesuaikan. Judul tidak boleh membocorkan percakapan side chat atau yang terkunci bila hari ini disembunyikan."
2. "Bagian Done menampilkan paling banyak 5 baris terbaru; sisanya lewat "Open full activity". Beberapa run selesai dari percakapan yang sama digabung menjadi satu baris (yang terbaru)."

Lalu: "Tes dulu, ambil ulang gambar yang berubah, perbarui kedua lembar, push, dan kawal ci-ok sampai hijau."

Temuan untuk koreksi 1:
- `run_status.from_task` (modul murni, tanpa I/O) memberi judul "Chat task" atau "Resumed chat task". Percakapan dibaca di `store/activity.py` `_entries` (kueri `agent_tasks`), jadi di sana judul diambil lalu diteruskan ke `from_task`. `_entry` sudah meringkas, menyensor rahasia, dan memotong 160 karakter.
- `agent_tasks.conversation_id` tanpa FK; percakapan yang sudah dihapus jatuh ke "Chat task".
- Side chat dan incognito memakai `persistent=False` (`run_manager.py`, `channels.py:82` dan `:155`), jadi tidak pernah masuk `agent_tasks`. Pesan side chat ada di `side_chats.messages`, bukan `messages`.
- Konsep percakapan "terkunci" tidak ditemukan. Yang ada hanya `archived`; baris `pending` hari ini menampilkan judul tanpa melihat `archived`.
- Tes: `test_run_status.py`, `test_activity_store.py` (helper `task()` belum mengisi `conversation_id`). Karena backend berubah, jalankan juga `test_docs_sync`, `test_route_inventory`, `test_repo_hygiene`.

Temuan untuk koreksi 2:
- Semua di `cross-team-activity-popover.tsx`: baris disusun `buildRows`, bagian dirender di `SECTIONS.map` (`const list = shown.filter(...)`). Tombol "Open full activity" sudah ada.
- Baris gagal juga masuk bagian Done (penanda `failed`). Pesan koordinator hanya menyebut "run selesai" untuk penggabungan; tentukan apakah baris gagal ikut digabung.
- Tes: `components/bots/activity-window.test.tsx`.

Sesudah kedua koreksi:
- Build UI, lalu `node apps/desktop/test/35-5b-bot-items-interaksi.mjs <folder-keluaran>` (tanpa argumen, hasil ditulis ke `docs/design/screenshots/35-5b-bot-items/`).
- Kedua lembar dirakit oleh `lembar-355b.py` di folder chat-scratch yang sama dengan lembar gambar (dijalankan dengan `python -I` dari venv agen, dari folder itu).
- Perbarui isi PR #1083 (bagian penyimpangan masih menyebut baris "Chat task"), balas `msg_aa821145586c`, kirim `worker_done` (belum pernah dikirim).

## Sisa
- Dua koreksi di atas.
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
