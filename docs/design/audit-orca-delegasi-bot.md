# Audit Orca: tugas dari satu bot ke bot lain

**Status:** audit baca-saja, 2026-12-31. Bahan untuk [rencana-tab-per-bot.md](rencana-tab-per-bot.md) bagian "Tugas dari Bot lain" dan baris 39.5b/39.5c di [rencana-fase-25-34.md](rencana-fase-25-34.md).

**Sumber:** repositori publik `stablyai/orca`, commit `7429b0721a7b5ed37fe21dc33d2e0bd4da2a2dc5` (2026-12-31 05:01 -08:00). Kode dibaca, tidak dijalankan. Jadi semua perilaku di sini berasal dari kode, bukan dari percobaan. Yang tidak pasti ditandai **(tidak pasti)**.

Singkatan berkas:

- `orch/` = `src/main/runtime/rpc/methods/orchestration/`
- `bots/` = `src/main/bots/`
- `ui/` = `src/renderer/src/`

## 1. Bot ke bot (pesan atau tugas)

Perintahnya `orca orchestration send --to bot:<nama>`, dengan pilihan `--chat <id|new>`.

| Pertanyaan | Perilaku | Sumber |
|---|---|---|
| Chat mana yang menerima | Tanpa `--chat`: **Home Chat** penerima. `--chat <id>`: chat itu. `--chat new`: chat baru, hanya untuk `handoff` atau `question`. Petunjuk untuk bot memakai `--chat new` bagi "pekerjaan terpisah" | `orch/messaging/bot-request-send.ts:334-359`; `orch/messaging/bot-chat-address.ts:29-41`; `src/cli/specs/bot.ts:87`; `src/cli/skills/guides/orca-cli/references/takeover.md:84` |
| Tab apa, di workspace mana | Chat baru dibuat di latar (`background: true`), diberi judul dari subjek, lalu tabnya diterbitkan di workspace Home milik **penerima** tanpa fokus. Bila tab gagal dibuat, chat tetap ada di daftar chat bot itu. Bila permintaan ditolak, chat ditutup lagi | `orch/messaging/bot-request-conversation.ts:25-104`; `bots/chats/bot-session-tab-show.ts:11-33` |
| Fokus berpindah | Tidak | `bots/chats/bot-session-tab-show.ts:18,33,77` |
| Mode izin chat penerima | Mode milik **bot penerima**, bukan mode pengirim | `bots/chats/bot-chat-session.ts:264` |
| Tanda di sidebar | Status Working baris bot dihitung dari workspace Home bot (semua chatnya). Giliran yang selesai menandai belum dibaca, kecuali hasil "diam", thread yang ditunda, atau bot yang dibungkam. Urutan tanda: Needs you, belum dibaca, bekerja | `ui/components/bots/home-chat/use-bot-home-status.ts:19,29`; `ui/components/native-chat/session/attention/structured-attention-dispatch.ts:181,239`; `src/shared/bots/sidebar/bot-collapsed-preview.ts:22-24`; `ui/components/bots/sidebar/rows/BotRow.tsx:115` |
| Tautan balik | Chat pengirim mendapat kartu "Handed to <Bot>: <subjek>", "Asked <Bot>: <subjek>", atau "Not sent to <Bot>: <subjek>". Klik membuka chat tugas (pindah ke bot penerima); bila chatnya Home, membuka Home. Tidak ada kartu untuk `status`, permintaan dari worker, atau percakapan kanal | `orch/messaging/bot-request-owner-card.ts:15`; `src/shared/bots/requests/bot-request-card.ts:68-72`; `ui/components/native-chat/NativeChatBotRequestCard.tsx:148-149`; `ui/components/bots/chats/bot-session-open.ts:248-272` |
| Hasil kembali ke pengirim | Jawaban dikirim sebagai pesan ke chat pengirim dan membangunkannya. Giliran yang selesai tanpa jawaban, atau gagal, juga diberitahukan ke pengirim. `status` tidak meminta balasan | `bots/requests/bot-request-view.ts:254-277,343`; `orch/messaging/bot-request-outcome.ts:1,57,71` |
| Tugas lanjutan | Tidak ada pencocokan otomatis "pekerjaan yang sama". Pengirim menyebut `--chat <id>` sendiri, atau membalas thread. Tanpa `--chat`, masuk Home **(tidak pasti: tidak ditemukan pencocokan otomatis, bukan dibuktikan tidak ada)** | `orch/messaging/bot-chat-address.ts:96-99`; `bots/chats/bot-recent-chats.ts:97` |
| Penerima sedang sibuk | Pesan antre sebagai giliran berikutnya, tidak menyela. Bila chat berhenti karena batas pemakaian, permintaan antre di sana dan pengirim diberi tahu | `bots/chats/bot-chat-delivery.ts:65`; `bots/chats/bot-held-chat-request.ts:1-43` |
| Chat tujuan sudah tidak menerima pesan | Dialihkan ke Home | `bots/chats/bot-mail-chat.ts:23`; `orch/messaging/bot-request-send.ts:338-347` |
| Kiriman ganda | Kiriman yang sama ke chat yang sama dalam satu giliran tidak dikirim dua kali | `orch/messaging/bot-request-send.ts:222` |
| Pembersihan tab | Tidak ditemukan penutupan otomatis untuk chat permintaan antar bot. Bot atau pemilik menutupnya sendiri (`orca bot chats close`) **(tidak pasti)** | `src/cli/skills/guides/orca-cli/references/takeover.md` bagian "Other chats" |

## 2. Bot ke worker di worktree

Ini jalur lain (`orchestration worker start`), bukan kiriman ke bot.

| Pertanyaan | Perilaku | Sumber |
|---|---|---|
| Di mana berjalan | Workspace atau worktree sendiri, bukan susunan tab bot mana pun sebagai chat bot | `orch/worker/start/placement/worker-worktree-creation.ts` |
| Fokus | Tidak berpindah (`activate: false`) | `orch/worker/start/placement/worker-worktree-creation.ts:226` |
| Penutupan | Worker di workspace barunya sendiri dibiarkan terbuka, **kecuali** yang dimulai oleh chat bot (langsung atau lewat workernya): ditutup 2 menit sesudah melapor | `orch/worker/start/worker-keep-open-default.ts:10-20`; `src/shared/orchestration/workers/worker-auto-close.ts:56` |
| Tanda | Selesainya agen yang dimulai bot bisa dibungkam: tidak menandai belum dibaca | `structured-attention-dispatch.ts:189-198` |
| Hasil | `worker_done` ke yang memulai; tidak ada kartu di chat | `orch/messaging/bot-request-owner-card.ts:15` |

## 3. Bedanya dengan usul yang disetujui

| # | Usul | Orca | Yang dipakai Works |
|---|---|---|---|
| 1 | Setiap tugas menjadi tab baru di Bot penerima | Tab baru hanya dengan `--chat new`; tanpa itu masuk Home Chat | Lihat keputusan di rencana: Works tidak punya Home Chat |
| 2 | Tugas lanjutan memakai tab yang sama | Sama, tetapi pengirim yang menyebut chatnya; tidak otomatis | Ikuti Orca: lanjutan menyebut id chat tugas |
| 3 | Working lalu belum dibaca | Sama; ditambah Needs you yang lebih diutamakan | Ikuti Orca |
| 4 | Chat tugas di daftar chat Bot, bisa dibuka setelah tab ditutup | Sama | Sama |
| 5 | Chat Boss memuat tautan | Sama; kartu juga untuk penolakan ("Not sent to") | Ikuti Orca |
| 6 | Tidak disebut: hasil kembali | Pesan balik ke chat pengirim yang membangunkannya, termasuk saat gagal atau tanpa jawaban | Ikuti Orca |
| 7 | Tidak disebut: penerima sibuk | Antre sebagai giliran berikutnya | Ikuti Orca |
| 8 | Tidak disebut: izin | Mode milik bot penerima | **Tidak diikuti** (keamanan): mode chat tugas tidak boleh lebih longgar dari mode chat pengirim |
| 9 | Tidak disebut: siapa boleh dikirimi | Bot lain mana pun yang terjangkau | **Tidak diikuti** (keamanan): hanya anggota Team sendiri, tanpa Boss ke Boss |
| 10 | Tidak disebut: tab ditutup otomatis | Chat antar bot tidak; worker yang dimulai bot ditutup 2 menit sesudah lapor | Ikuti Orca |
