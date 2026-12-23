# Fase 35.5b — Item board (Needs you) + antrean lanjutan per Bot

Branch `fase-35-5b-bot-items`. PR ke `main`, tidak di-merge worker.

## UI versi 3 (handoff koordinator, mockup disetujui 2026-12-22)
Mockup: docs/design/mockup-tim-bot-suplemen.html (= v3). Satu PR; JANGAN merge; kawal ci-ok; `worker_done` sekali.
- [x] merge origin/main (b3a06f52); fix tool declaration + option index; mockup + rencana/ARCHITECTURE.
- [x] 3 klik Team = Settings > Teams & bots (Team terpilih); panah terpisah buka/tutup (keyboard + nama aksesibel; juga rail). `dbe427b8`
- [x] 4 hapus jalur chat ke Team (kode, bukan data); percakapan lama Team tanpa Bot tetap terbuka dari Recents. `dbe427b8`
- [x] 5 ruang kerja pindah saat klik Bot (layout per Team pulih); "New chat" tidak mewarisi team_id/bot_id. `f69dafc0`
- [x] 6+7 hapus pemilih Chat/Items; sidebar kanan di chat Boss saja (pakai panel kanan yang ada, jangan tumpuk); ringkas, bisa dibuka; Needs you, Working, Stale terlipat, Done; filter bot; tutup -> tombol + jumlah; angka sama di baris Boss; 720 px menutupi chat.
- [x] 8 layar awal chat Boss (tanpa janji Boss membagi tugas; Fase 39). `9340968b`
- [x] tes 3-8 dan tes lama klik Team (lihat "Tahap 4").
- [x] skrip 35-5b ditulis ulang untuk sidebar; screenshot Boss terang/gelap 1280 + 720, sidebar tertutup, bot anggota, pengaturan Team, kosong, gagal.
- Menunggu jawaban koordinator (msg_d716a67335d6): hanya kickoff membuat percakapan ber-bot_id; Boss tidak punya. Usul POST /api/bots/{id}/conversation.
- Catatan: skrip Electron 35-5b flaky pada klik (modal Create bot masih terbuka/menghalangi); Stop menahan antrean gagal 2 dari ~5 run, belum didiagnosis: cek ulang.

## Worker ketiga (2026-12-23)
- [x] Tahap 1, opsi A: `POST /api/bots/{bot_id}/conversation` (`bot_kickoff.conversation_for_first_message`), `ensureConversation` di `sendChatMessage`, tab `bot-chat` pindah ke tab `chat` ber-botId saat pesan pertama. Tes: `FirstMessageConversationTests`, `create-team-bot.test.tsx`.
  - Untuk PR: cacat kedua, tab `bot-chat` selalu merender layar pertama sehingga percakapan tak tampil setelah kirim.
  - Jalur lain yang diperiksa: tab `bot-chat` yang dipulihkan kembali ke layar pertama (jalur yang sama, aman); percakapan lama tanpa `bot_id` tidak diubah.
- [x] Tahap 2: diagnosis Stop. Stop lolos 6/6 run Electron; kegagalan lama TIDAK tereproduksi, sebab pastinya tidak terbukti. Dua lubang nyata ditutup dengan tes `lib/chat-store-bot-queue.test.ts`: `holdBotQueue` dilewati bila metadata `bot_id` belum termuat; jalur resume yang putus tanpa final tidak menahan antrean. Cek `pull request link` di skrip flaky (tanpa waitFor).
- [x] Tahap 3: UI v3 butir 3-8.
- [ ] Tahap 4: Electron dan screenshot selesai (di bawah); sisa PR dan ci-ok.

## Selesai
- Backend (`c1f8f665`): migrasi 0090, store, tool `bot_item`, router, pemulihan antrean saat start, tes (131 fokus lulus), dokumen backend.
- Keputusan K1–K14 dan tool `bot_item` dicatat di rencana-tim-bot.md.
- UI: tab Items, antrean di atas composer, penguras antrean (`bot-queue-bridge.tsx`), Vitest `bot-items.test.tsx`.
- Gerbang UI: Vitest `src/components src/lib src/routes` + design-tokens + motion 325 file / 2557 lulus; `tsc` bersih; lint 0 error, 88 warning.

## Sisa (worker berhenti: batas 2 compact)
- `npm run build -w @works/ui` (belum dijalankan).
- `docs/design/works-design.md` Lampiran A §11: catat keputusan UI baru.
- `apps/desktop/test/35-5b-bot-items-interaksi.mjs` (acuan: `35-6e-bot-kickoff-interaksi.mjs`): papan, jawab pilihan dan teks bebas, Resume, Mark done, antrean, edit, hapus, Stop menahan antrean, keadaan kosong, 0 console error.
- Screenshot ke `docs/design/screenshots/35-5b-bot-items/`: papan terang+gelap 1280, papan terang 720, antrean terang 1280, kosong terang 1280.
- PR (checklist works-design §13, keputusan tool, audit keamanan, beda dari mockup), kawal `ci-ok`. Jangan merge.
- Cek migrasi 0090 tidak bentrok dengan worker 35.7.

## Beda dari mockup (untuk PR)
- Teks antrean tertahan: "The queue is paused; nothing was lost." (Stop dan restart juga menahan).
- Header Chat/Items hanya muncul untuk Team yang punya tampilan Team; nama Team `h2` (penjaga tes melarang `h1`).
- Lampiran di composer menjeda pengurasan antrean.
- Item Bot tidak masuk Inbox (di luar cakupan).

## Serah terima (batas 2 kali compact, 2026-12-22)

Koordinator menjawab msg_d716a67335d6 dengan **A (disetujui)**: chat pertama ke Bot tanpa wawancara harus membuat percakapan ber-`bot_id` (cacat diperbaiki dalam 35.5b). Menggantikan catatan "menunggu jawaban" di atas. Belum ada kode untuk ini.

Syarat koordinator:
- Berlaku untuk semua Bot tanpa wawancara: Boss, templat, impor, draf AI. Wawancara yang masih menunggu tetap lewat `bot_kickoff`.
- `team_id`/`bot_id` diambil server dari baris Bot. Tolak Bot atau Team diarsipkan/tidak ada. Autentikasi dan gerbang desktop sama dengan rute Bot lain; kanal jarak jauh tidak bisa memanggil.
- Tidak boleh ada percakapan kosong bila pemilik hanya membuka layar: buat saat pesan pertama dikirim; klik ganda/kirim ulang tidak membuat dua.
- Bila pembuatan gagal, pesan TIDAK dikirim sebagai chat biasa; tampilkan galat, simpan teks.
- Tes: pesan pertama ke Boss memakai SOUL, catatan Team, `bot_policy` sejak giliran pertama; tool di luar izin ditolak; New chat tetap tanpa `bot_id`.
- Percakapan lama tanpa `bot_id` tidak diubah. Periksa cara lain chat Bot jatuh jadi chat biasa (mis. tab dipulihkan) dan laporkan.
- Perbarui `docs/api-endpoints.md`, inventaris rute, catat cacat ini di PR.

Temuan untuk penerus:
- Rute baru `POST /api/bots/{bot_id}/conversation` di `services/agent/routers/bots.py` (dekat rute kickoff ~baris 480, gerbang `_owner_desktop`); buat lewat `get_or_create_conversation(None, team_id=..., bot_id=...)` seperti `bot_kickoff.start`, dalam `db.transaction()`.
- UI: `components/bots/bot-first-screen.tsx` mengirim pesan pertama via `useWorksChat(skipInit)` sehingga percakapan tanpa `bot_id` (lihat juga `lib/conversations.ts` `createConversation`). Server membaca `bot_id` dari baris percakapan.
- v3 butir 3: `team-list.tsx` `handleSelectTeam` + rail; `team-section.tsx` + `routes/settings.tsx` `validateSearch` perlu param `team`. Butir 5: `lib/workspace/store.ts` New chat memakai `getActiveTeamId()`, harus selalu Works biasa. Butir 6/7: hapus SegmentedControl di `routes/chat.tsx`, pakai ulang `inspector/session-rail.tsx` di `chat-pane-content.tsx`, ubah `bot-items-board.tsx` jadi daftar ringkas.
- Skrip Electron pemakai klik Team: 35-6, 35-6e, 35-6f, 35-8b (periksa juga 35.5, 35.5d, 35.6d). Skrip 35-5b bagian papan sudah usang, tulis ulang.

Risiko terbuka:
- "Stop holds the queue"/"Send again" gagal di 2 dari ~5 run Electron: pesan antrean tidak terkirim tetapi status "paused" tidak muncul. Belum didiagnosis (dugaan: `cancelStream` tidak memanggil `holdBotQueue`, atau modal menutupi tombol Stop). Perilaku Stop JANGAN dianggap terverifikasi.
- Modal "Create bot" kadang tetap terbuka >8 dtk di skrip.
- Belum dijalankan setelah merge v3: build UI, typecheck, lint, Vitest penuh. PR belum dibuka.

## Serah terima worker ketiga (batas 2 kali compact, 2026-12-23)

Selesai: opsi A (`9c5ad4ed`, `FirstMessageConversationTests` + berkas `test_bot_kickoff` 20 tes OK), diagnosis Stop (`9b391f8b`), butir 5 (`f69dafc0`), butir 3+4 (`dbe427b8`). Menggantikan daftar "Sisa" dan "Risiko terbuka" lama untuk butir tersebut.

Gerbang pada `dbe427b8`: `tsc` bersih; lint hanya warning; Vitest `src/lib/workspace` 40 lulus; `src/components/bots src/components/settings/team-section src/routes src/components/sidebar` 138 lulus. BELUM: Vitest penuh wilayah terdampak (pola tadi mungkin tidak mencakup `sidebar-recents`/`app-sidebar`). Build UI terakhir sebelum tahap 3: bangun ulang sebelum Electron.

### Butir 6-8: selesai (`9340968b`, worker keempat, 2026-12-23)
- Satu commit: berkas dan tesnya saling terkait.
- Gerbang pada `9340968b`: `tsc` bersih; lint 0 error (92 warning); build UI OK; Vitest terdampak (`components/bots`, `app-sidebar`, `chat*`, `design-tokens`, `motion`, `text-sweep`, `no-indonesian-strings`, gating inspector) 521/521 lulus. Vitest penuh: serahkan ke CI. Electron belum dijalankan.
- Status buka panel: `lib/bot-items-panel.ts` (localStorage `works.botItemsPanel`, default buka bila >= 1280).
- Perubahan yang dilihat skrip Electron: tidak ada lagi tombol "Chat"/"Items" ("Team view") dan header Team di atas chat; panel = `section[data-bot-items]`; tombol berlabel "Items" / "Items, N need you" (`data-rail-toggle`); di layar awal Boss `data-bot-first-name` adalah judul "What should the team work on?", bukan nama Boss.

### Sesudahnya (tahap 4)
- works-design Lampiran A §11.
- Skrip Electron pemakai klik Team: 35.5, 35.5d, 35.6, 35.6d, 35.6e, 35.6f, 35.8b. Skrip 35-5b tulis ulang bagian papan; cek "pull request link" (~baris 300) wajib `waitFor` (flaky: gagal di 7 dari 11 run).
- Screenshot (Boss terang/gelap 1280 + 720, sidebar tertutup, bot anggota, pengaturan Team, kosong, gagal), lihat sendiri.
- Gerbang lokal, merge origin/main bila bergerak, cek migrasi 0090 vs 35.7, PR, `ci-ok`. JANGAN merge.
- Catatan PR: beda mockup (rail 258px, tanpa "Chat with Boss" di Settings karena wilayah 36.0a, kartu sesi di bawah Items); cacat kedua tab `bot-chat`; kegagalan Stop tidak tereproduksi; modal "Create bot" kadang terbuka >8 dtk di skrip.

## Tahap 4 (2026-12-23)
- `35-5b-bot-items-interaksi.mjs`: 56/56, Stop menahan antrean 10/10 (jendela `visible`). Screenshot di `docs/design/screenshots/35-5b-bot-items/`.
- Riwayat Stop: run penuh 10/10, 0/10, 10/10, 10/10, 6/10, 10/10 = 46 lulus, 14 gagal. Pada 6/10 jendela `hidden` (tertutup jendela lain): jejak menunjukkan server menahan antrean dengan benar, panel basi karena React Query berhenti polling. Dengan `Emulation.setFocusEmulationEnabled` 10/10. Run 0/10 kemungkinan sebab sama, tidak terbukti.
- Belum terbukti: dugaan antrean terkuras lambat bila jendela diminimalkan lama (throttling timer Chromium).
- Skrip sempat gagal 3 kali berturut-turut dengan `timeout CDP Runtime.evaluate` pada evaluate pertama, lalu hilang sendiri; sebab tidak diketahui.
- Cacat yang ditemukan uji: judul dan pilihan terpotong pada rail 258 px; sidebar Items kini 320 px (`ITEMS_RAIL_WIDTH_PX`).
- Skrip lama: 35.5 14/14, 35.5d 13/13, 35.6d 24/24, 35.6e 26/26, 35.8b 20/20. 35.6 15/19: langkah layar awal Bot usang sejak 35.6e di `main` (kickoff otomatis mulai); tidak diubah. 35.6f tidak memakai klik Team, tidak dijalankan.
- Gerbang: `tsc` bersih; lint 0 error, 94 warning; Vitest terdampak 684/684.

## Merge #1080/#1082 (2026-12-23, task_29d9079ea29a)
- origin/main digabung; satu konflik di `docs/design/works-design.md` (kedua baris A11 dipertahankan).
- Klik profil Team sudah membuka `/settings?section=teams&team=<id>` di Settings layar penuh; tidak perlu ubah kode.
- typecheck bersih, vitest terdampak 870/870.
- Serah terima (batas 2 compact): belum dikerjakan: build UI, `35-5b-bot-items-interaksi.mjs` dua kali berturut-turut (Stop 10x), lihat ulang `team-settings-light-1280.png`, ci-ok PR #1083. JANGAN merge.
