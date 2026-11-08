# Rencana 5.7b: pindahkan giliran chat yang sedang berjalan ke latar

Status: **keputusan pemilik sudah masuk (lihat bagian Keputusan pemilik)**; hanya audit + desain, tanpa kode produksi atau tes.

## Keputusan pemilik

1. **Opsi A** (adopsi Run hidup). `MAX_ACTIVE` tetap 3 dan dibagi dengan `/bg` dan delegasi.
2. Pakai ulang kind `bg`, **tanpa migrasi**. Giliran terpindah dikenali dari `conversation_id === source_conversation_id`.
3. Membuka ulang percakapan yang gilirannya masih di latar: **menyambung otomatis seperti sekarang** (`findLiveChatTask`/`reattachLiveTask` tidak diubah). Ini berbeda dari rekomendasi awal dokumen; irisan S3 dan S4 disesuaikan.
4. Mengirim pesan baru selagi giliran berjalan di latar: **ditolak** dengan 409 `conversation_busy` (irisan S2).
Konteks: varian B "Run in background" dipilih pemilik pada mockup 5.7a (PR 345; seksi `side-chat`, keadaan `bg-b1-menu`, `bg-b2-sesudah`, `bg-b3-tanpa-giliran`). Item menu ⋯ memindahkan giliran yang sedang berjalan ke latar tanpa dialog; hasilnya tetap masuk percakapan yang sama; item nonaktif bila tidak ada giliran berjalan. UI-nya adalah PR 344 (5.7), ditahan sampai alur ini siap.

## 1. Temuan utama

**Giliran chat sudah berjalan lepas dari koneksi stream.** `POST /api/chat/stream` tidak menjalankan generator di dalam respons; ia memulai `Run` di `RunManager` lalu hanya berlangganan log event-nya. Memutus koneksi (abort `fetch`) tidak menghentikan giliran di backend, dan jawaban akhir tetap disimpan oleh pipeline. Jadi "pindah ke latar" tidak butuh memindahkan eksekusi, hanya (a) melepas UI dari stream dan (b) mendaftarkan giliran yang sama sebagai tugas latar supaya ada kartu, notifikasi, dan Inbox. Varian B **layak** tanpa keputusan arsitektur besar.

## 2. Peta alur sekarang

### 2.1 Giliran chat (stream)

| Langkah | Lokasi |
|---|---|
| Rute SSE; persiapan di thread, lalu `layer.start_chat`, respons = `layer.subscribe(run.id)` dengan header `X-Task-Id` | `services/agent/routers/chat_stream.py:46-93` |
| `start_chat` membuat `Run` kind `chat` (`persistent` kecuali incognito/side chat) | `services/agent/channels.py:63-78` |
| `RunManager.start` membuat `asyncio.Task` milik manager + baris `agent_tasks` | `services/agent/run_manager.py:119-150` |
| `_drive`: mengiterasi generator, mencatat frame ke `run.events`, anggaran waktu `max_seconds` (default 900 s), stop/cancel, status akhir | `run_manager.py:184-251` |
| `subscribe`: replay `Last-Event-ID` lalu ikuti; putus langganan hanya menghapus antrean | `run_manager.py:286-314` |
| `stop(run_id)` membatalkan tugas; `active_for(conversation_id)` = ada Run hidup | `run_manager.py:253-265` |
| Pipeline: simpan pesan pengguna, stream, simpan jawaban (`persist_response`); `CancelledError` menyimpan parsial (`final_status="stopped"`) | `chat_pipeline/stream_response.py:422`, `:788`, `:909-915` |
| Kartu persetujuan/pertanyaan (`ask_user_question`) **mengakhiri** giliran; Run selesai, state menunggu di `pending_tool_calls`. Jawaban memulai Run baru kind `resume` | `stream_response.py:674`, `channels.py:118-131` |
| Klien: baca `X-Task-Id` → `run.taskId`; sambung ulang ke `/api/tasks/{id}/events?after=` bila putus | `apps/ui/src/lib/chat-sse.ts:356-430`; `chat-store.ts:1443` |
| Stop sungguhan: `stopTask(taskId)` + abort fetch | `chat-store.ts:1753-1759` (`cancelStream`) |
| Muat ulang halaman: `findLiveChatTask` (`GET /api/tasks?conversation_id=`) lalu `reattachLiveTask` memutar ulang log bila pesan terakhir = pesan pengguna | `chat-sse.ts:556-569`; `chat-store.ts:970-995` |
| Sumber kebenaran "giliran berjalan" di UI: `state.pending` + `ChatRun` (`runs`, `taskId`, `attached`) | `chat-store.ts:351-371`, `:453` |
| Sumber kebenaran di backend: `manager.runs` (memori) + `agent_tasks.status='running'` | `run_manager.py:107`; `routers/tasks.py:34-55` |

### 2.2 Tugas latar

| Langkah | Lokasi |
|---|---|
| `POST /api/background` {instruction, conversation_id?} → `start_bg`; juga `GET`, `/{id}/cancel`, `/{id}/seen` | `services/agent/routers/background.py:31-60` |
| `_create`: baris `background_runs`, batas `MAX_ACTIVE=3` (409 `too_many_active`), instruksi disamarkan | `services/agent/background.py:65-77` |
| `start_bg`: `layer.receive_message` = **percakapan baru** (`BG_SECONDS=900`, `BG_STEPS=10`), simpan `task_id` + `conversation_id`, pasang `_watch` | `background.py:100-127` |
| `_watch`: tunggu `run.task`, `scheduler.summarize(run)` memetakan status (ada kartu `ask_user_question` ⇒ `needs_approval`), lalu `_finish` | `background.py:130-142`; `services/agent/scheduler.py:57-70` |
| `_finish`: tulis status, notifikasi `history` + `desktop` (idempoten lewat `dedupe_key`) | `background.py:79-97` |
| `cancel`: `_cancel_events` (delegate) atau `manager.stop(task_id)` (bg) | `background.py:230-245` |
| `mark_interrupted` saat backend mulai: `running` → `failed` (`backend_restarted`) | `background.py:254-257` |
| Skema: `kind CHECK IN ('bg','delegate')`, kolom `source_conversation_id`, `conversation_id`, `task_id` | `store/migrations/0035_background_runs.sql` |
| Inbox + feed aktivitas membaca `background_runs`; `task_id` tertaut disembunyikan dari baris `agent_tasks` agar tidak ganda | `routers/inbox.py:75-86`; `store/activity.py:35`, `:44` |
| UI: `/bg` → `runBackground` → `backgroundApi.start`; kartu Background tasks memfilter `source_conversation_id === conversationId`, polling 4 s selama ada `running`, tombol Stop | `apps/ui/src/routes/chat.tsx:221-230`; `lib/bg-command.ts`; `components/inspector/background-tasks-card.tsx` |

### 2.3 Celah yang ditemukan

1. Tidak ada jalur yang mendaftarkan `Run` yang **sudah hidup** sebagai tugas latar; `start_bg` selalu membuat percakapan dan Run baru.
2. Tidak ada sinyal publik "giliran berjalan" selain `GET /api/tasks` (kind `chat`/`resume`, status `running`) dan state UI.
3. `findLiveChatTask`/`reattachLiveTask` otomatis menyambung ulang stream saat percakapan dibuka kembali dan pesan terakhir = pesan pengguna. Keputusan pemilik: perilaku ini **dipertahankan**; giliran terpindah yang masih berjalan akan tampil lagi sebagai berjalan saat percakapan dibuka. Akibatnya item menu bisa diklik lagi pada giliran yang sama (ditangani di S3/S4: 409 `already_background` dianggap sukses).
4. Tidak ditemukan penjaga backend yang menolak giliran kedua di percakapan yang sama (hanya rute hapus/ubah pesan yang memakai `active_for`, `routers/conversations.py:189`, `:354`). UI mencegahnya lewat `state.pending`; begitu giliran dilepas ke latar, `pending` menjadi false dan composer terbuka.
5. `cancelStream` selalu memanggil `stopTask`; jalur "lepas tanpa stop" belum ada (hanya `detachAttachedRun`, yang melepas karena pindah tampilan, bukan untuk menyerahkan ke latar).

## 3. Opsi

### Opsi A: adopsi Run yang sudah hidup (direkomendasikan)

Endpoint baru `POST /api/background/adopt` {`task_id`, `conversation_id`}. Backend memvalidasi `manager.get(task_id)`: kind `chat`/`resume`, `persistent`, belum `finished`, `conversation_id` cocok, belum diadopsi, dan `active_count() < MAX_ACTIVE`. Lalu membuat baris `background_runs` (kind `bg`, `source_conversation_id` = `conversation_id` = percakapan yang sama, `task_id` = id Run, judul = pesan pengguna terakhir) dan memasang `_watch(row.id, run)` yang sudah ada. UI melepas stream tanpa `stopTask`.

- Berkas berubah:
  - Backend: `background.py` (fungsi `adopt`, reuse `_create`/`_watch`/`_finish`), `routers/background.py` (rute + model `AdoptBody`), `services/agent/docs/api-endpoints.md`, `test_route_inventory.py` (daftar rute), `test_background.py`.
  - UI: `lib/bg-command.ts` (`backgroundApi.adopt`), `lib/chat-store.ts` (`moveTurnToBackground`, pengecualian reattach), `routes/chat.tsx` + menu ⋯ (PR 344), `background-tasks-card.tsx` (label "Moved turn" bila `source_conversation_id === conversation_id`).
- Migrasi: **tidak** (kind `bg` dipakai ulang; giliran terpindah dikenali dari `conversation_id === source_conversation_id`, sedangkan `/bg` biasa selalu beda). Bila pemilik ingin kind eksplisit `turn`: migrasi 0071 membangun ulang `background_runs` (SQLite tidak bisa mengubah CHECK), ditambah uji migrasi; tidak disarankan.
- Perilaku yang tetap: anggaran waktu dan `max_steps` giliran asal ikut (bukan `BG_STEPS=10`); `cancel` memakai `manager.stop(task_id)` sehingga jawaban parsial tersimpan `stopped`; restart backend menandai `failed` (sama dengan `/bg`).
- Risiko dan mitigasi:
  - *Kehilangan output*: tidak ada. Frame ada di `run.events` dan pipeline menyimpan jawaban terlepas dari pelanggan. UI memuat ulang pesan saat tugas selesai (invalidasi kueri).
  - *Giliran ganda*: lihat §2.3-4; butuh penjaga UI + backend (irisan S2).
  - *Persetujuan menunggu*: giliran yang menampilkan kartu sudah selesai (tidak "berjalan"), jadi item menu nonaktif. Bila kartu muncul sesudah dipindah, `summarize` memberi `needs_approval`, notifikasi dan Inbox sudah ada. Jawaban lewat Inbox/percakapan memulai Run `resume` biasa (bukan latar); tidak berubah.
  - *Balapan klik vs selesai*: adopsi pada Run yang baru selesai → 409 `not_running`; UI menampilkan toast netral dan memuat ulang percakapan.
  - *Adopsi ganda*: baris `running` dengan `task_id` sama → 409 `already_background`.
  - *Slot*: `MAX_ACTIVE=3` dipakai bersama `/bg` dan delegasi; penuh → 409 `too_many_active` (pesan sudah ada).
  - *Sambung ulang otomatis* (§2.3-3): dipertahankan sesuai keputusan pemilik. Klik ulang "Run in background" pada giliran yang sudah dilatarkan menghasilkan 409 `already_background`; UI memperlakukannya sebagai sukses (lepas lagi tanpa toast galat).
- Uji:
  - Backend (`test_background.py`): adopsi Run hidup → baris + notifikasi saat selesai; Run selesai/tidak ada → 409/404; adopsi ganda → 409; Run incognito/side chat ditolak; `MAX_ACTIVE`; cancel menghentikan Run dan menyimpan parsial; `needs_approval` bila kartu muncul; restart → `failed`.
  - UI: `chat-store` (lepas tanpa `stopTask`, `pending` false, tanpa reattach), menu ⋯ (nonaktif tanpa giliran, tooltip), kartu (label "Moved turn").
  - Electron nyata, terang + gelap: klik item, toast, kartu, notifikasi selesai, buka ulang percakapan.

### Opsi B: UI saja, tanpa baris `background_runs`

UI melepas stream (tanpa `stopTask`) dan kartu rail membaca `GET /api/tasks?conversation_id=` untuk Run `running`. Backend tidak berubah.

- Berkas: hanya UI (`chat-store.ts`, menu ⋯, kartu, `chat-sse.ts`).
- Migrasi: tidak.
- Risiko: tidak ada notifikasi selesai, tidak masuk Inbox/aktivitas, tidak dihitung `MAX_ACTIVE`, Stop lewat `/api/tasks/{id}/stop`. Dua sumber status berbeda di kartu. Tidak memenuhi `bg-b2-sesudah` (toast + kartu Background tasks setara tugas latar) secara penuh.
- Uji: hanya UI.
- Dinilai kurang karena menduplikasi logika tugas latar tanpa notifikasi.

### Opsi C: batalkan giliran lalu ulang sebagai `/bg` di percakapan yang sama

Backend menghentikan giliran aktif dan menjalankan ulang instruksinya lewat `start_bg` dengan `conversation_id` sama.

- Berkas: `background.py` (parameter percakapan tujuan), `channels.py` (`receive_message` sudah menerima `conversation_id`), UI sama dengan A.
- Migrasi: tidak.
- Risiko: pekerjaan yang sudah berjalan hilang dan diulang (efek samping tool bisa ganda); pesan pengguna ditulis dua kali atau perlu logika dedup; batas `BG_STEPS=10`. Bertentangan dengan keinginan "giliran tetap berjalan".
- Tidak direkomendasikan.

## 4. Rekomendasi

**Opsi A**, tanpa migrasi, dengan penjaga giliran ganda (disetujui pemilik). Alasan: eksekusi sudah lepas dari koneksi (§1), sehingga A hanya menambah satu fungsi backend kecil yang memakai ulang `_create`/`_watch`/`_finish`, notifikasi, Inbox, aktivitas, kartu, dan cancel yang sudah teruji. Giliran tetap berjalan dan hasilnya masuk percakapan yang sama tanpa menyalin atau mengulang apa pun. B kehilangan notifikasi dan Inbox; C membuang pekerjaan.

## 5. Pecahan irisan implementasi (sesuai keputusan pemilik)

Irisan berurutan; tiap irisan satu cabang dan satu PR. S1 lebih dulu. S2 menyentuh jalur chat dan bisa paralel dengan S1 (berkas berbeda). S3 butuh S1 dan S2. S4 (PR 344) butuh S3. S5 terakhir. Beban: Sonnet kecuali dinyatakan lain; Opus hanya bila pemilik meminta.

| Irisan | Isi | Berkas | Selesai bila | Model / effort |
|---|---|---|---|---|
| S1 backend adopsi | `background.adopt(task_id, conversation_id)` + `POST /api/background/adopt`. Validasi: Run hidup kind `chat`/`resume`, persisten, percakapan cocok, belum diadopsi (409 `already_background`), tidak selesai (409 `not_running`), slot (409 `too_many_active`). Baris kind `bg`, `source_conversation_id` = `conversation_id`, `task_id` = id Run, judul dari pesan pengguna terakhir (disamarkan); `_watch` dipasang | `background.py`, `routers/background.py`, `docs/api-endpoints.md`, `test_route_inventory.py`, `test_background.py` | uji backend §3A hijau (adopsi, 404/409, incognito/side chat ditolak, `MAX_ACTIVE`, cancel menyimpan parsial, `needs_approval`, restart → `failed`); `test_docs_sync` OK; `run_offline_tests.py` 0 gagal | Sonnet, medium |
| S2 penjaga giliran ganda | `POST /api/chat/stream` (dan jalur resume bila relevan) menolak 409 `conversation_busy` bila `manager.active_for(conversation_id)` untuk percakapan tersimpan (bukan incognito/side chat). Pesan galat jelas di UI | `chat_pipeline/stream_response.py` (`_prepare_chat_stream`) atau `routers/chat_stream.py`, `services/agent/docs/api-endpoints.md`, tes baru | giliran kedua ditolak saat Run hidup dan diterima sesudah selesai; Telegram/WhatsApp/jadwal tidak rusak (tes kanal hijau); `run_offline_tests.py` 0 gagal | Sonnet, **high** (menyentuh jalur chat semua kanal) |
| S3 UI store | `moveTurnToBackground()` di `chat-store.ts`: `backgroundApi.adopt`, lalu lepas stream tanpa `stopTask`, `pending=false`, bubble parsial diganti catatan "Moved to background". 409 `already_background` = sukses. `findLiveChatTask`/`reattachLiveTask` **tidak diubah** (sambung otomatis dipertahankan). Penanganan 409 `conversation_busy` pada kirim pesan (toast jelas). Invalidasi pesan dan kueri `["background"]` saat tugas selesai | `lib/bg-command.ts`, `lib/chat-store.ts`, tes vitest | tes store hijau: lepas tanpa `stopTask`; reload menyambung ulang giliran yang masih berjalan; `conversation_busy` ditampilkan; hasil akhir muncul tanpa muat ulang manual | Sonnet, medium |
| S4 menu ⋯ + kartu (PR 344) | Item "Run in background": aktif hanya bila `pending` dan `taskId` ada; nonaktif + tooltip bila tidak (`bg-b3`); toast "Moved to background" (`bg-b2`); kartu Background tasks berlabel "Moved turn" bila `source_conversation_id === conversation_id` | `routes/chat.tsx`, komponen menu ⋯, `components/inspector/background-tasks-card.tsx`, tes | cocok dengan `bg-b1/b2/b3` di mockup; uji Electron nyata terang + gelap, semua keadaan (menu, sesudah, tanpa giliran, buka ulang saat berjalan, kirim pesan ditolak) | Sonnet, high (uji Electron) |
| S5 dokumen | Catat alur adopsi, `conversation_busy`, dan keputusan sambung otomatis di `ARCHITECTURE.md` (bagian run/background) dan `docs/status/` | `docs/ARCHITECTURE.md`, `docs/status/*` | `test_docs_sync` OK | Haiku, medium |

## 6. Pertanyaan terbuka

Tidak ada; semua pertanyaan awal sudah dijawab (lihat Keputusan pemilik).
