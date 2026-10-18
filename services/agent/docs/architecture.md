# 🏗️ Arsitektur Backend Works

> **Catatan Fase 1a (Works):** Supabase, auth (`auth.py`), kuota (`usage.py`), penyapu cloud, `tools_rooms.py`, dan retrieval agenda kelas (`rag.py` beserta intent `REMINDER_QUERY`/`TASK_QUERY`/`CALENDAR_QUERY`) sudah dihapus. Bagian dokumen ini yang menyebutnya adalah catatan sejarah; data kini di SQLite lokal ([database.md](database.md)).

Dokumen ini menjelaskan arsitektur teknis backend Works (`Backend/ai/`) per kondisi kode saat ini. Backend berfungsi sebagai orkestrator AI: routing, manajemen konteks, RAG, tool-calling native, sistem artifact/widget, dan komunikasi dengan Gemini.

> **Phase 238 (2026-10-07, keputusan user K2):** endpoint chat lama `POST /api/chat-v2` dan `POST /api/chat` beserta `run_new_chat_pipeline` dihapus. Jalur chat aktif adalah `/api/chat/stream` yang dipakai frontend `/bot`, dengan SSE, native tool-calling, dan artifact.

## 🗺️ Peta Modul

| Modul | Tanggung Jawab |
|---|---|
| `main.py` | Perakit aplikasi FastAPI (Phase 266): `app`, router, middleware (urutan luar→dalam: `RequestIdMiddleware`, CORS, `BodySizeLimitMiddleware`, `UploadSizeLimitMiddleware`), lifespan penyapu, titik masuk `python main.py` |
| `routers/*` | Endpoint per domain: `health`, `tts`, `exports`, `reminders`, `chat_actions` (`/api/chat/action-response`), `chat_stream` (`/api/chat/stream`), `chat_resume` (`/api/chat/ask-user-response`) |
| `chat_pipeline/*` | Alur chat: `stream_response` (persiapan + generator SSE), `resume_response` (lanjutan ask_user_question), `finalize` (finalisasi segment/artifact/persistensi terminal bersama), `files` (riwayat, berkas, unggah Gemini), `helpers` (dispatcher tool, sumber UI, judul), `sse` (format frame) |
| `app_state.py`, `app_logging.py` | Klien Gemini bersama (`client`) dan pencatat frame exception tanpa pesan |
| `stream_runtime.py` | Jembatan iterator sinkron ke async dalam satu thread daemon per stream, dengan konteks, backpressure, dan cleanup |
| `router.py` | Klasifikasi intent & complexity, pemilihan model (`select_model`) |
| `context_manager.py` | Follow-up detection, ekstraksi topik, seleksi riwayat relevan |
| `rag.py` | Klien Supabase (service-role) + retrieval data personal berdasarkan intent |
| `response_planner.py` | Kontrak deterministik intent jawaban, subquestions, depth, risk/currentness, output mode, dan completion checks |
| `prompt_builder.py` | Rakit prompt target versioned + response plan + context + protocol artifact |
| `tools_calculator.py` | Native calculator read-only dengan AST whitelist dan Decimal 40 digit |
| `gemini_client.py` | `generate()`/`generate_with_fallback()` (helper non-streaming), `generate_stream()`, `generate_agentic_stream()` (jalur streaming, native tool-calling), `generate_image()`, `generate_speech()` |
| `response_telemetry.py` | Telemetry metadata per request/attempt: model aktual, usage, finish reason, tool/parser/interruption, durasi, dan status terminal tanpa raw content/PII |
| `artifacts.py` | `parse_artifacts()`: ekstrak & validasi tag `<artifact>` dari teks mentah Gemini |
| `stream_filter.py` | `ArtifactStreamFilter`: cegah tag `<artifact>` bocor ke frame `token` SSE, deteksi tipe terminal |
| `schemas.py` | Semua Pydantic model: `RouteResult`, `ArtifactPayload` (union 15 tipe), request/response schema |
| `tools_reminders.py` | Native function-calling untuk `personal_reminders` (baca real-time, tulis di-staging) |
| `action_decisions.py` | Klaim atomik approve/reject dan hasil tersimpan per `(message_id, op_id)` |
| `tools_rooms.py` | Native function-calling untuk rooms/tasks (read-only) |
| `conversations.py` | CRUD `conversations`/`messages` di Supabase |
| `auth.py` | Validasi JWT Supabase, `get_current_user()` |
| `resource_policy.py` | `ResourcePolicy`/`is_authorized()` -- otorisasi berbasis scope & role |
| `usage.py` | Rate limit harian (`check_and_increment`) + burst guard (`check_burst_guard`) |
| `document_export.py` | Markdown → PDF (xhtml2pdf) / Word (htmldocx) |
| `pdf_isolation.py`, `pdf_worker.py` | Render PDF di subproses terpisah dengan batas waktu/konkurensi/ukuran (Phase 269) |
| `table_export.py` | columns+rows → Excel (openpyxl) |
| `storage_utils.py` | Upload gambar AI, signed URL, path stabil, dan retensi incognito |
| `retention_sweeper.py` | Retensi otomatis (Phase 270): jeda `ask_user_question` > 7 hari dihapus + percakapan kembali `idle`; `visual_events` > 90 hari dihapus. Idempoten, dijalankan dari lifespan tiap `RETENTION_SWEEP_INTERVAL_HOURS` |
| `ai_generated_sweeper.py` | Pembersihan gambar incognito kedaluwarsa dan gambar percakapan terhapus melalui Storage API |
| `config.py` | Env vars, `CORS_ALLOWED_ORIGINS`, konstanta rate limit |

Skrip eksperimen/manual berada di `Backend/ai/scripts/manual/` (termasuk `manual_list_models.py` dan `manual_pipeline.py`), bukan bagian dari aplikasi yang dijalankan `main.py` atau gate `run_offline_tests.py`; skrip ini memanggil layanan nyata dengan konfigurasi `.env` asli aplikasi.

## 🔌 Daftar Endpoint (per kode saat ini)

| Endpoint | Method | Jalur | Keterangan |
|---|---|---|---|
| `/` | GET | - | Health check |
| `/health` | GET | - | Status kesehatan |
| `/api/chat/stream` | POST | **Utama** | SSE, dipakai `/bot` frontend -- streaming token + artifact + native tool-calling |
| `/api/chat/action-response` | POST | - | Approve/reject `ActionArtifact` (staged create/update/complete/delete reminder) |
| `/api/reminders/quick-create` | POST | - | Buat `personal_reminders` langsung tanpa lewat chat AI |
| `/api/tts` | POST | - | Teks → audio WAV (Gemini TTS), ephemeral (tidak disimpan) |
| `/api/export/document` | POST | - | Markdown (artifact `document`) → PDF/Word |
| `/api/export/table` | POST | - | Data tabel (artifact `table`) → Excel |

## Eksekusi sinkron di threadpool (Phase 244)

> **Phase 275:** `asyncio.to_thread` memakai executor bawaan event loop yang dipasang `main.lifespan` dengan ukuran eksplisit (`ASYNC_THREAD_POOL_SIZE`, default 64) karena bawaan Python hanya `min(32, cpu+4)` thread (5 pada 1 vCPU). Data pengukuran: [capacity.md](capacity.md).

FastAPI menjalankan dependency dan handler yang dideklarasikan dengan `def` di threadpool.
Operasi sinkron pada fungsi berikut berjalan di luar event loop:

- `auth.get_current_user`: validasi Bearer token dan pembacaan peran.
- `routers.tts.text_to_speech`, `routers.reminders.quick_create_reminder`, dan `routers.chat_actions.chat_action_response`:
  pembuatan audio, pembuatan reminder langsung, dan eksekusi keputusan action.
- Keempat route `memory_routes`: daftar, ubah, hapus, dan Undo preferensi akun.

Dengan demikian, request yang menunggu operasi tersebut tidak menahan handler `/health`
yang berjalan di event loop. Isi fungsi, kontrak autentikasi, dan response endpoint tetap sama.
Handler ekspor dokumen/tabel sudah memakai `def` sejak Phase 243.
Jalur `/api/chat/stream` dan `/api/chat/ask-user-response` memakai handler/generator async;
sejak Phase 245, persiapan dan I/O sinkron keduanya dijalankan di thread seperti dijelaskan di bawah.

### Finalisasi respons bersama (Phase 289)

```mermaid
flowchart TD
    N["chat stream normal"] --> F["chat_pipeline/finalize.py\nResponseFinalizer"]
    R["ask-user resume"] --> H{"X-Response-Protocol = 2?"}
    H -- ya --> F
    H -- tidak --> F
    F --> I["terima teks, __artifact__, __staged__, __tool_result__"]
    I --> S{"protokol"}
    S -- v2 --> V2["SegmentStreamer -> segments + response_done"]
    S -- v1 --> V1["ArtifactStreamFilter -> token/artifacts/done"]
    V2 --> P["persist dual-write: segments + response_protocol_version"]
    V1 --> P
    P --> T["terminal tepat sekali -> follow_ups + explain_notes best-effort (paralel)"]
```

Jalur resume meneruskan negosiasi header ke generator. Saat normal stream berhenti untuk `ask_user_question`, ia menaruh kontrak
`plan_summary` minimal dalam state jeda. Resume yang memiliki ringkasan hanya memeriksa kesesuaian Phase 288 (tanpa repair quality
gate karena konteks parsial); state jeda lama tetap kompatibel dengan melewati pemeriksaan. Claim/complete/release checkpoint Phase 284
tetap mengelilingi persistensi final dan jeda kedua.

Klien Gemini pada `app_state.py` dan `gemini_client.py` dibuat melalui `gemini_client.build_client()`
dengan timeout HTTP default `120000` ms. Override environment dan validasi nilainya
tercatat di [Gemini Client](gemini-client.md#timeout-http-phase-244).

## Konkurensi stream SSE (Phase 245)

Event loop menjalankan handler async, membuat `StreamingResponse`, merakit frame SSE,
menangani item stream, dan menjalankan fungsi ringan seperti klasifikasi, penyusunan
prompt, serta parsing artifact. Jeda retry tetap memakai `await asyncio.sleep`, sehingga
request lain, termasuk `/health`, dapat diproses selama chat menunggu jaringan.

Persiapan `/api/chat/stream` dijalankan sebagai satu fungsi sinkron melalui
`asyncio.to_thread`: validasi, burst guard/kuota, kepemilikan, referensi berkas, unggah dan
polling keterbacaan Gemini, lalu pembuatan percakapan baru. Urutan dan galat Phase 251
serta cleanup berkas dipertahankan. Handler menunggu notifikasi hasil melalui `asyncio.Event`,
sehingga pembatalan request tidak membatalkan task persiapan. Bila request berhenti saat
thread bekerja, hasil berkas dibersihkan setelah persiapan selesai, termasuk saat thread gagal.
Klaim pending, validasi state, dan kepemilikan resume juga dijalankan dalam satu threadpool call.

Di generator SSE, setiap pembacaan/penulisan status, riwayat, preferensi, RAG, lampiran,
pesan, jeda pending, memori akun, gambar, touch percakapan, dan auto-title memakai
`await asyncio.to_thread`. Kohort ditetapkan oleh `begin_rollout_request` di event loop
sebelum offload; `to_thread` mewarisi konteks permintaan. Pembaruan summary tetap memakai
thread yang sudah dimilikinya, dan mekanisme offload/timeout chip follow-up tetap sama.

`stream_runtime.aiter_in_thread` membuat dan mengiterasi `gated_agentic_stream`, termasuk
stream Gemini dan eksekusi tool, dalam **satu thread daemon khusus per stream**. Factory,
seluruh `next()`, dan `close()` selalu berjalan pada thread yang sama, dalam salinan
`contextvars.copy_context()` yang diambil ketika iterasi async mulai. Queue berkapasitas
satu item dan `threading.Condition` menjaga urutan dan backpressure tanpa busy-wait;
produser baru melanjutkan setelah konsumen meminta item berikutnya. Dengan demikian,
jeda retry dan penghentian pada artifact tidak didahului pembacaan chunk atau eksekusi tool.
Exception iterator diteruskan pada posisi semula dengan tipe dan pesan aslinya.

Kedua generator memakai `contextlib.aclosing` agar break, return, penutupan, atau
pembatalan langsung memberi sinyal berhenti. Event loop tidak menunggu thread selesai;
setelah `next()` yang sedang berjalan kembali, thread menutup iterator sendiri sehingga
`finally` generator sinkron berjalan. I/O sinkron yang sedang berlangsung tidak diputus
paksa. Jalur `finally` SSE menjadwalkan status IDLE melalui executor tanpa `await`, lalu
membersihkan berkas sementara; tanpa loop aktif, penulisan status memakai fallback sinkron.
Status sukses/jeda tetap ditunggu sebelum frame akhir, dan urutan/payload SSE tidak berubah.
Tidak ada kuota, batas panjang, atau batas jumlah stream baru (K3).

```mermaid
flowchart TD
    A[Handler async di event loop] --> B[Persiapan sinkron di threadpool]
    B --> C[StreamingResponse di event loop]
    C --> D[begin_rollout_request di event loop]
    D --> E[I/O tunggal melalui asyncio.to_thread]
    E --> F[Factory dan next stream di satu thread daemon]
    F --> G[Queue satu item dan Condition]
    G --> H[Penanganan item dan frame SSE di event loop]
    H -->|Minta item berikut| F
    H -->|Selesai atau berhenti| I[Sinyal stop tanpa menunggu thread]
    I --> J[close iterator di thread daemon]
```

## 🔄 Jalur Utama: `/api/chat/stream` (SSE)

Ini yang dipakai halaman `/bot` di frontend. Endpoint `chat_stream` (`routers/chat_stream.py`) menyiapkan berkas dan percakapan (`_prepare_chat_stream`) sebelum menyerahkan respons ke generator `_stream_chat_response`; keduanya ada di `chat_pipeline/stream_response.py`.

### Validasi dan persiapan sebelum SSE (Phase 251)

1. Pesan dan unggahan yang sama-sama kosong ditolak **400**. `validate_uploads` memeriksa unggahan, lalu burst guard dan kuota harian diperiksa sebelum berkas diunggah.
2. `file_references` di-parse sebagai JSON. JSON tidak valid diabaikan menjadi `[]`; JSON yang sah wajib berupa list berisi string dengan jumlah paling banyak `MAX_FILES_PER_MESSAGE`, selain itu **400**.
3. Untuk non-incognito dengan `conversation_id`, kepemilikan diperiksa sebelum resolve/unggah berkas (**404** bila tidak ditemukan atau bukan milik pengguna). Tanpa ID, percakapan belum dibuat.
4. Referensi di-resolve, atau unggahan/`file_url` disiapkan jika list referensi kosong. Seluruh berkas menunggu `wait_until_readable`; berkas yang belum dapat dibaca ditolak **422**. Kegagalan pembuatan/penulisan berkas sementara atau unggah Gemini menghasilkan **502**; `HTTPException` dari `fetch_allowed_file` tetap dipertahankan.
5. Setelah berkas siap, percakapan baru dibuat untuk non-incognito tanpa ID. Kegagalan pembuatan tetap menghasilkan **500**. Mode incognito tidak membuat percakapan.
6. `StreamingResponse` dikembalikan dengan media type `text/event-stream`; pembersihan berkas sementara selanjutnya menjadi tanggung jawab `finally` generator. Setiap galat sebelum respons dikembalikan membersihkan seluruh berkas sementara yang sudah dibuat.

Suffix berkas sementara berasal dari `os.path.splitext(os.path.basename(nama))[1]`, hanya menerima `[A-Za-z0-9.]` dengan panjang maksimal 16 karakter; suffix yang tidak sah menjadi kosong. Nama klien tidak membentuk path sementara. Tidak ada batas panjang pesan atau riwayat baru (K3), dan kuota tetap diperiksa sebelum unggah.

Alur endpoint dan generator:

```mermaid
flowchart TD
    A[POST /api/chat/stream] --> A0[Validasi pesan dan unggahan]
    A0 --> B{Burst guard & kuota harian OK?}
    B -->|Tidak| B1[429, hentikan]
    B -->|Ya| B2[Validasi bentuk dan jumlah file_references]
    B2 --> B3[Cek kepemilikan conversation_id jika ada]
    B3 --> B4[Resolve referensi atau siapkan berkas lalu tunggu keterbacaan]
    B4 --> B5[Buat percakapan baru jika non-incognito tanpa ID]
    B5 --> C[StreamingResponse → status: routing]
    C --> D["router.classify_message()"]
    D --> E[status: context]
    E --> F["context_manager.build_context()"]
    F --> G{needs_works_data?}
    G -->|Ya| H[status: rag → rag.retrieve_for_intent]
    G -->|Tidak| I[skip RAG]
    H --> J["prompt_builder.build_prompt()"]
    I --> J
    J --> J2[response planner + prompt target]
    J2 --> K[simpan pesan user ke messages, jika bukan incognito]
    K --> L[status: generating]
    L --> M{task_kind == IMAGE_GEN?}
    M -->|Ya| N["generate_image: coba GEMINI_IMAGE_MODELS berurutan → upload Storage → ImageArtifact"]
    N -->|semua model gagal| N2[frame error ramah: pembuatan gambar tidak tersedia]
    M -->|Tidak| O["generate_agentic_stream() + tools termasuk calculate + ArtifactStreamFilter"]
    O --> P[parse_artifacts pada teks terkumpul]
    N --> Q[status: saving]
    P --> Q
    Q --> R[simpan pesan assistant + artifacts + sources]
    R --> S[frame: done]
    S --> T{turn pertama di percakapan?}
    T -->|Ya| U[auto-generate judul percakapan]
    D -. route .-> V[ResponseTelemetry]
    J -. ukuran prompt/context .-> V
    N -. model/usage/finish .-> V
    O -. attempt/tool/usage/finish .-> V
    P -. parse artifact .-> V
    S -. status final .-> V
    V --> W[1 log JSON tersanitasi per request]
```

### Frame SSE

| `type` | Isi | Kapan |
|---|---|---|
| `status` | `{stage: "routing"\|"context"\|"rag"\|"generating"\|"saving"}` | Progress pipeline |
| `token` | `{text}` | Potongan teks jawaban yang aman ditampilkan (tag `<artifact>` sudah difilter `ArtifactStreamFilter`) |
| `artifacts` | `{artifacts: [...]}` | Daftar artifact tervalidasi (lihat bagian Sistem Artifact) |
| `done` | `{conversation_id, message_id, model, route, sources, message, file_uris}` | Akhir turn |
| `error` | `{message}` | `HTTPException` atau exception lain -- pesan generik "Maaf, terjadi kendala..." untuk exception tak terduga |

### Observability response (Product Phase 2)

Setiap generator stream membuat satu `ResponseTelemetry`. Metadata route, ukuran prompt
dan context, model diminta/aktual, usage provider, finish reason, attempt/fallback, nama
tool, hasil parse artifact, durasi, serta status final dicatat sepanjang pipeline lalu
diemit sekali pada blok `finally`. Jalur resume `ask_user_question` memakai lifecycle
yang sama.

Telemetry sengaja tidak menyimpan raw prompt/jawaban, argumen atau hasil tool, isi file,
user/conversation ID, credential, PII mentah, maupun chain-of-thought. Nilai provider
yang tidak tersedia ditulis `unknown`. Fitur aktif default dan dapat dimatikan dengan
`AI_RESPONSE_TELEMETRY_ENABLED=false` tanpa mengubah response pengguna.

Klasifikasi disconnect/cancel adalah proxy exception di boundary generator. Ia dapat
membedakan sinyal runtime yang diterima (`CancelledError` vs
`GeneratorExit`/`ConnectionError`/`BrokenPipeError`), tetapi tidak selalu dapat
membuktikan apakah penyebab fisiknya tombol Cancel, tab ditutup, atau jaringan putus.

### Mode incognito

`incognito=true`: TIDAK ada baca/tulis ke `conversations`/`messages`. Riwayat dipakai dari `client_history` yang dikirim klien sendiri (satu-satunya jalur yang boleh pakai history dari body request). Kalau model mengusulkan `ActionArtifact`, artifact tetap dikirim tapi TIDAK BISA di-approve lewat `/api/chat/action-response` (butuh `message_id` nyata) -- keterbatasan yang disengaja, bukan bug.

### Siklus hidup gambar AI (Phase 256)

Cabang `IMAGE_GEN` menghasilkan bytes melalui `generate_image`, lalu memanggil
`storage_utils.upload_ai_generated_image` dalam thread dengan `asyncio.to_thread`.
Fungsi unggah mengembalikan `(url, storage_path)` dari bucket privat `ai-generated`.
Folder pertama selalu berasal dari `current_user["user_id"]` hasil autentikasi;
ID percakapan berasal dari percakapan yang sudah diselesaikan dan diperiksa
kepemilikannya oleh backend. Nama objek dibuat backend dengan UUID baru, bukan
nama atau path unggahan klien.

| Mode | Path objek PNG | Masa berlaku signed URL | `ImageArtifact.storage_path` |
|---|---|---|---|
| Percakapan tersimpan | `<user_id>/<conversation_id>/<uuid>.png` | 7 hari secara default | Path relatif dalam bucket, identik dengan path unggahan |
| Incognito (`conversation["id"] is None`) | `<user_id>/incognito/<uuid>.png` | Sama dengan retensi incognito, default 24 jam | `None` |

Untuk percakapan tersimpan, artifact dikirim melalui SSE dan disimpan dalam
`messages.artifacts`. Protokol v2 juga membawa payload dengan field yang sama
pada event `segment_complete` dan array artifact dalam `response_done`; segmen
tersimpan memakai `artifact_ref` dengan indeks yang merujuk array artifact. `storage_path` memungkinkan klien membuat signed URL baru saat memuat
riwayat, dengan akses pemilik folder pertama sesuai policy `ai-generated read own`.
Penandatanganan ulang di frontend merupakan pasangan Phase 257. Masa berlaku URL
bukan masa retensi objek percakapan tersimpan: sweeper mempertahankan gambar
selama percakapan pemiliknya masih ada.

Incognito tetap mengunggah gambar sementara agar dapat ditampilkan melalui URL,
tanpa baris `conversations` atau `messages`. Setelah retensi lewat, objek memenuhi
syarat penghapusan pada putaran sweeper berikutnya; waktu penghapusan fisik juga
bergantung pada interval, backlog, dan keberhasilan Storage API. URL incognito
selalu memakai retensi ini walaupun parameter `expires_in` fungsi unggah diberikan.
Incognito tidak menyertakan path untuk penandatanganan ulang riwayat.

`ImageArtifact.storage_path` opsional dengan default `None`, sehingga artifact lama
yang hanya memiliki `url` tetap tervalidasi. `model_dump()` menyertakan
`storage_path: None` ketika tidak tersedia, konsisten dengan field opsional lain
seperti `title` dan `alt`; `exclude_none=True` dapat menghilangkannya. Phase ini
tidak melakukan backfill path untuk artifact lama yang URL-nya sudah kedaluwarsa.
Pemanggil unggah pengganti yang masih mengembalikan URL saja juga diterima di
cabang `IMAGE_GEN`, menghasilkan artifact tanpa path.

`ai_generated_sweeper.sweep_once(client=None, now=None)` menelusuri katalog Storage
secara bertingkat dengan pagination berdasarkan nama. Setiap putaran memeriksa
maksimal 500 entri katalog (termasuk folder) dan melakukan maksimal 100 panggilan
`list`. Cursor per klien dipertahankan dalam memori proses agar putaran berikutnya
melanjutkan scan, termasuk saat banyak objek awal masih dipertahankan. Cursor
dimulai ulang setelah satu siklus selesai atau proses dimulai ulang.

Aturan penghapusan:

- `<user_id>/incognito/*` dihapus hanya bila `created_at` lebih tua dari retensi.
  Objek tepat pada cutoff, lebih baru, atau bertanggal masa depan dipertahankan.
- Segmen UUID diperiksa terhadap `conversations.id` dalam batch maksimal 100 ID,
  dengan filter `user_id` pemilik folder. Objek tanpa percakapan pemilik dihapus.
  Aturan ini juga membersihkan sisa incognito lama yang menggunakan segmen UUID
  acak dan tidak pernah mempunyai baris percakapan.
- Segmen selain UUID dan `incognito`, serta struktur path yang tidak dikenali,
  dipertahankan. Metadata waktu yang tidak terbaca atau query percakapan gagal
  juga mempertahankan objek; kegagalan dicatat dalam `failed`.

Seluruh penghapusan memakai `bucket.remove([path])`, tanpa mutasi SQL pada objek
Storage atau baris percakapan. Kegagalan satu objek tidak menghentikan objek lain;
objek yang gagal tetap dapat dicoba pada siklus berikutnya. Penghapusan berulang
atau penghapusan oleh instance lain aman karena Storage remove terhadap objek
sudah hilang merupakan no-op. Cursor diserialisasi dalam satu proses dan offset
halaman disesuaikan dengan penghapusan sendiri; perubahan katalog oleh instance
lain dapat menunda objek hingga siklus scan berikutnya. Hitungan hasil adalah
`{"incognito": n, "orphaned": n, "failed": n}`; dua hitungan pertama menghitung
panggilan penghapusan yang berhasil, termasuk no-op ketika instance lain mendahului.

Task startup `_start_ai_generated_sweeper` dibuat hanya jika sweeper aktif.
`sweeper_loop` menjalankan `sweep_once` melalui `await asyncio.to_thread` dan
menunggu interval dengan `await asyncio.sleep`, sehingga I/O Storage dan query
sinkron tidak menahan event loop. Tidak ada scheduler eksternal atau migrasi DB baru.

| Environment variable | Default | Perilaku |
|---|---|---|
| `AI_IMAGE_INCOGNITO_RETENTION_HOURS` | `24` | Integer positif dalam jam; nilai tidak sah seperti `abc`, `0`, atau `-5` kembali ke 24 jam; dipakai bersama oleh unggah dan sweeper |
| `AI_IMAGE_SWEEP_ENABLED` | `true` | `0`, `false`, `no`, atau `off` (tanpa membedakan kapitalisasi) mematikan startup task dan seluruh kerja `sweep_once` |
| `AI_IMAGE_SWEEP_INTERVAL_HOURS` | `1` | Jam antarputaran; nilai tidak sah, tidak finite, atau nonpositif kembali ke 1 jam; interval positif minimum 0,1 jam |

```mermaid
flowchart TD
    A[IMAGE_GEN dengan user terautentikasi] --> B{ID percakapan tersedia?}
    B -->|Ya| C[Upload ke user / conversation UUID / image UUID]
    C --> D[URL 7 hari dan storage_path dalam artifact serta riwayat]
    D --> E[Klien menandatangani ulang URL dari path]
    B -->|Tidak| F[Upload ke user / incognito / image UUID]
    F --> G[URL sesuai retensi dan artifact tanpa storage_path]
    H[Startup sweeper dan loop async] --> H2{sweeper_lease.try_acquire}
    H2 -->|Ya, atau RPC gagal fail-open| I[Scan terbatas melalui thread]
    H2 -->|worker lain memegang lease| M
    I --> J{Incognito melewati retensi atau UUID tanpa percakapan pemilik?}
    J -->|Ya| K[Hapus lewat Storage API dan hitung hasil]
    J -->|Tidak atau pemeriksaan gagal| L[Pertahankan objek]
    K --> M[Lanjutkan cursor pada putaran berikutnya]
    L --> M
```

### Rate limit

Sebelum apa pun diproses: `check_burst_guard()` (jarak antar pesan, `BURST_GUARD_SECONDS`, default 3 detik) dan `check_and_increment(..., "text_calls")` (kuota harian, `DAILY_TEXT_CALL_LIMIT`, default tetap 200) -- keduanya 429 kalau gagal. Nilai `DAILY_TEXT_CALL_LIMIT <= 0` mematikan kuota harian: `check_and_increment()` langsung mengembalikan `True` tanpa membaca atau memperbarui `ai_usage`. Burst guard tetap berlaku.

Cabang kuota `pro_calls` yang tidak terpakai dihapus pada Phase 238. Sesuai keputusan user K3, tidak ada kuota atau batas baru untuk TTS, gambar, panjang pesan, maupun resume; keputusan mengenai pemberlakuan kuota chat lama masih menunggu konfirmasi user.

## 🧩 Sistem Artifact

Model diarahkan lewat `DYNAMIC_SYSTEM_INSTRUCTION` (`prompt_builder.py`, 15 section bernomor) untuk membungkus konten terstruktur dalam tag `<artifact type="..." title="...">...</artifact>`. Ada 16 tipe artifact:

| Kategori | Tipe | Body | Terminal? |
|---|---|---|---|
| JSON tervalidasi Pydantic | `carousel`, `table`, `suggestions`, `featured-card`, `comparison-card`, `options-card`, `recipe`, `chart`, `recommendation-carousel`, `quiz` | JSON | Tidak |
| JSON tervalidasi (aksi) | `action` | JSON (`ActionOperation[]`) -- HANYA muncul lewat `pending_operations` dari tool-calling, TIDAK PERNAH lewat tag teks model | **Ya** (secara klasifikasi, meski jalurnya berbeda) |
| Raw/mentah | `web-app`, `document`, `diagram` | HTML / Markdown / Mermaid mentah | Tidak |
| Programatik | `image` | Dibuat langsung oleh `chat_pipeline/stream_response.py` (jalur `IMAGE_GEN`), bukan dari tag model | Tidak |

**Tipe terminal** (`TERMINAL_ARTIFACT_TYPES = {"action"}`) menghentikan generasi begitu ditemukan valid -- `ArtifactStreamFilter.halted` jadi `True`, sisa stream dibuang, `parse_artifacts()` juga memotong `clean_message` di titik yang sama. Tipe non-terminal boleh digabung maksimal 2 dalam satu turn kalau benar-benar saling melengkapi (aturan di `prompt_builder.py`).

`parse_artifacts()` (`artifacts.py`) memvalidasi tiap tag lewat `JSON_MODEL_BY_TYPE` (untuk tipe JSON) atau pengecekan panjang/format mentah (untuk `web-app`/`document`/`diagram`). **Artifact yang gagal validasi dibuang secara diam-diam** (log `[artifacts] Validasi gagal (...)"` ke server, tidak ke user) -- kalau ini satu-satunya artifact di respons, user hanya melihat teks pengantar tanpa widget apa pun (dead-end turn). Ini pernah terjadi nyata karena model mengeluarkan body kosong untuk `options-card` (flake generasi, bukan bug kode -- lihat catatan pengujian di memori proyek).

`ArtifactStreamFilter` (`stream_filter.py`) bekerja incremental per-chunk selama streaming supaya tag `<artifact>` mentah TIDAK PERNAH bocor ke frame `token` yang dilihat user, bahkan saat tag terpotong di tengah chunk.

## 🛠️ Native Function-Calling (Tools)

Jalur `/api/chat/stream` memanggil `generate_agentic_stream()` dengan tool
reminder, room, Web Search, calculator, ask-user (non-incognito), dan open-file
bila tersedia. Gemini memanggil fungsi ini secara native, bukan lewat tag artifact.

**`PERSONAL_REMINDERS_TOOL`** (`tools_reminders.py`, tabel `personal_reminders`):
- Baca (eksekusi langsung, hasil dikembalikan ke model dalam turn yang sama): `list_personal_reminders`, `get_personal_reminder`
- Tulis (**hanya staging**, tidak ada mutasi DB langsung): `create_personal_reminder`, `update_personal_reminder`, `complete_personal_reminder`, `delete_personal_reminder`

**`ROOM_TOOL`** (`tools_rooms.py`, read-only): `list_my_rooms`, `list_room_tasks`, `list_room_task_progress`, `list_room_submissions`

**`CALCULATOR_TOOL`** (`tools_calculator.py`, read-only): `calculate`. Tool ini
mengevaluasi batch expression aritmetika dengan AST whitelist dan `Decimal` 40
digit. Tidak menerima identifier, function call, assignment, atau akses sistem.
Response planner mewajibkannya untuk kalkulasi multi-langkah/berisiko tinggi.

Semua tool baca selalu di-scope `user_id` milik pemanggil (lihat `_dispatch_any_tool_call` di `chat_pipeline/helpers.py`). Hasil staging dari tool tulis dikumpulkan sebagai `pending_operations`, lalu dibungkus jadi SATU `ActionArtifact` (bukan tag teks) yang dikirim ke user untuk approve/reject lewat `/api/chat/action-response` -- endpoint ini yang benar-benar mengeksekusi mutasi ke `personal_reminders` setelah user menyetujui.

## Keputusan action idempoten (Phase 247)

`POST /api/chat/action-response` memvalidasi body dan kepemilikan pesan melalui
`get_owned_message()`, lalu mencari ID operasi pada artifact action yang tersimpan.
ID yang tidak ditemukan menghasilkan `failed` tanpa klaim. ID `op-N` dari artifact
server menjadi kunci keputusan; request tidak dapat membuat klaim untuk ID bebas.

Sumber kebenaran keputusan adalah `public.action_decisions` (Phase 246), dengan
PK `(message_id, op_id)`. Backend memakai klien service-role dari `rag` yang diimpor
malas oleh `action_decisions.py`. Klaim atomik memakai upsert
`on_conflict="message_id,op_id", ignore_duplicates=True`: hanya insert yang
mengembalikan baris baru memperoleh hak eksekusi. Kepemilikan dicantumkan pada
baris baru; read/update/delete memfilter `user_id`, `message_id`, dan `op_id`.
Finish dan release hanya menyentuh `pending`; keputusan terminal tidak ditimpa.

```mermaid
flowchart TD
    A[Validasi body, kepemilikan pesan, dan ID operasi] --> B[Klaim pending atomik]
    B -->|Baris baru, approve| C[apply_operation]
    B -->|Baris baru, reject| D[Simpan rejected]
    C --> E[Simpan applied atau failed dan detail]
    C -->|Exception tak terduga| F[Lepas pending dan lempar exception asal]
    B -->|Duplikat| G[Baca status dan detail tersimpan]
    D --> H[Gabungkan results dan summary]
    E --> H
    G --> H
    H --> I{Ada keputusan baru?}
    I -->|Ya| J[insert_message dan touch_conversation]
    I -->|Tidak| K[Kembalikan response]
    J --> K
```

Duplikat tidak memanggil `apply_operation()`. Hasil terminal dikembalikan sesuai
status dan detail tersimpan; detail kosong memakai `Sudah diproses sebelumnya.`.
`pending` dilaporkan sebagai `failed` dengan `Keputusan ini sedang diproses.`.
Respons tetap `{"results": [{"id", "status", "detail"}], "summary": str}` dengan
status UI hanya `applied`/`rejected`/`failed`. Ringkasan dihitung dari seluruh hasil,
tetapi pesan percakapan dan touch hanya ditulis bila request memiliki keputusan baru.

`ActionPayloadOverride` menolak field tambahan dan tipe selain string/null. Field
opsionalnya hanya `title`, `detail`, `category`, dan `due_at`, tanpa batas panjang
baru (K3). Validasi `due_at` mengikuti `_parse_due_at`: ISO 8601 melalui
`datetime.fromisoformat` dengan `Z` sebagai UTC; nilai kosong/null menjadi `None`.
Merge memakai `model_dump(exclude_unset=True)` agar field yang tidak dikirim
mempertahankan payload asli dan `due_at: null` eksplisit diteruskan sebagai `None`.
Pada kode mutasi saat ini, `tools_reminders.apply_operation()` masih mengabaikan
`due_at=None` untuk operasi `update`, sehingga penerimaan null pada endpoint belum
menghapus tenggat yang sudah ada untuk operasi tersebut.

Migrasi Phase 246 sebaiknya diterapkan sebelum/bersama rilis backend ini. Bila tabel `action_decisions` belum ada (kode PostgREST
`PGRST205`/`42P01`), `claim_decision` fail-open: operasi tetap dijalankan tanpa idempotensi (perilaku lama) dan satu peringatan dicatat;
`finish_decision`/`release_decision` mengabaikan galat yang sama; galat database lain tetap naik. Klaim dan mutasi
reminder bukan satu transaksi; crash atau kegagalan finish dapat menyisakan `pending`
yang tidak dipulihkan otomatis. Release untuk exception eksekusi memungkinkan retry
sesuai kontrak endpoint.

## 🔀 Riwayat Penghapusan Jalur Lama

Pada 2026-10-07 (Phase 238, keputusan user K2), `POST /api/chat-v2`, `POST /api/chat`, dan `run_new_chat_pipeline()` dihapus dari aplikasi. Frontend `/bot` memakai `/api/chat/stream`; kedua route lama tidak lagi terdaftar.

## 🤖 Model & Fallback

Routing (`router.classify_message` -> `model_registry.decide`, Phase 5; detail `routing.md`): kelas tugas dari `TaskProfile`
(risiko, currentness, kalkulasi, berkas, ambiguitas, brevity) dipetakan ke model oleh registry berbasis bukti benchmark
Phase 4/103 -- BUKAN lagi oleh panjang teks. Status per kelas: `APPROVED`, `UNAPPROVED_DEFAULT` (high_risk, current_web),
`UNBENCHMARKED_DEFAULT` (works_data). Model: `gemini-3.1-flash-lite` dan `gemini-3.5-flash-lite` (batas output 65.536 token;
anggaran per profil compact 2048 / standard 8192 / deep 16384). `AI_ROUTING_MODE=legacy` (atau kohort rollout legacy) memakai
`router.select_model()` lama (LOW/MEDIUM -> 3.1-flash-lite, HIGH -> 3.5-flash-lite).

Pemulihan (`gemini_client._stream_with_recovery`): satu retry model yang sama untuk galat transien SEBELUM output, lalu paling
banyak satu model alternatif untuk galat transien/kuota; tidak ada retry setelah output parsial dan tool tidak pernah diputar ulang.
Jalur `generate_agentic_stream()` kini memakai kebijakan ini (temuan lama "tidak mengiterasi fallback" sudah tidak berlaku).
`FALLBACK_MODELS` tetap berada di helper non-streaming `generate_with_fallback()`; endpoint chat lama yang memakai helper tersebut sudah dihapus.

Setelah generasi: quality gate adaptif (`quality-gate.md`), sitasi/sumber (`web-search-citations.md`), kontrak berkas
(`file-extraction.md`), protokol segmen v2 (`response-segments.md`), dan memory/ringkasan (`account-memory.md`). Semuanya diaktifkan
per kohort lewat `rollout.py` (`rollout-runbook.md`); default deploy = perilaku legacy untuk semua pengguna.

## 💾 Persistensi Percakapan

`conversations`/`messages` (Supabase, lihat `conversations.py`) -- **bukan** localStorage seperti versi lama dokumen ini. Tiap turn di jalur streaming (non-incognito) disimpan lewat `insert_message()`, termasuk kolom `artifacts` (array JSON, lihat migrasi `rename_messages_artifact_to_artifacts`), `stages`, `sources`, `model`, `route`. Judul percakapan di-generate otomatis (`gemini-3.5-flash-lite`, temperature 0.3) setelah turn pertama jika belum ada judul.

## 🔐 Autentikasi & Otorisasi

`auth.py: get_current_user()` memvalidasi Bearer token via `supabase.auth.get_user()` dan membaca peran, sedangkan `resource_policy.py: is_authorized()` memeriksa scope/role. Sejak Phase 244, dependency autentikasi menggunakan `def` agar operasi sinkron berjalan di threadpool FastAPI. Isi validasi, respons 401, dan pembacaan peran tetap sama; lihat [Autentikasi & Otorisasi](auth.md) untuk detail.

## 🧭 Alur aplikasi pasca-pemecahan `main.py` (Phase 266–276)

Urutan middleware (luar → dalam), router, dan siklus hidup. `RequestIdMiddleware` paling luar sehingga setiap respons (termasuk 413/CORS) membawa `X-Request-ID`.

```mermaid
flowchart LR
    C[Klien] --> RID[RequestIdMiddleware: set id + header]
    RID --> CORS[CORSMiddleware: expose X-Request-ID]
    CORS --> BODY[BodySizeLimitMiddleware]
    BODY --> UP[UploadSizeLimitMiddleware]
    UP --> R{router}
    R --> RS[chat_stream / chat_resume / chat_actions]
    R --> RE[exports / tts / reminders / health]
    R --> RM[memory_routes]
    LS[lifespan] -. executor I/O ASYNC_THREAD_POOL_SIZE .-> RS
    LS -. penyapu + lease .-> SW[chat_files / ai_generated / ai_status / retention]
```

Penyapu: tiap putaran meminta lease dulu (satu worker menyapu per interval; RPC gagal = tetap menyapu). `retention_sweeper` menghapus jeda `ask_user_question` > 7 hari (percakapan kembali `idle`) dan `visual_events` > 90 hari.

```mermaid
flowchart TD
    A[loop penyapu bangun] --> B{try_acquire_sweeper_lease}
    B -->|ditolak: worker lain memegang| W[tunggu interval]
    B -->|diperoleh atau RPC gagal| C{jenis penyapu}
    C -->|retention| D[pending_tool_calls > 7 hari: percakapan awaiting_input → idle, lalu hapus baris]
    C -->|retention| E[visual_events > 90 hari: hapus per batch]
    C -->|chat_files / ai_generated / ai_status| F[sapu sesuai modul masing-masing]
    D --> W
    E --> W
    F --> W
```

## 📄 Ekspor dokumen dan tabel (Phase 243, 269)

**Render PDF di subproses (Phase 269).** Render PDF itu CPU-bound murni Python (dokumen ±157 KB ≈ 30 detik CPU). Endpoint memanggil `pdf_isolation.render_pdf_isolated`, yang menjalankan `pdf_worker.py` lewat `subprocess.run`: tidak berebut GIL dengan event loop, dihentikan paksa setelah `PDF_RENDER_TIMEOUT_SECONDS` (default 20 → HTTP 504 dengan pesan ramah), maksimal `PDF_RENDER_MAX_CONCURRENCY` render bersamaan (default 2; slot penuh lebih dari 2 detik → HTTP 503 + `Retry-After`), dan konten PDF dibatasi `PDF_MAX_CONTENT_CHARS` (default 100.000 → HTTP 413; DOCX tetap sampai 200.000 sesuai skema). Pekerja hanya menerima variabel lingkungan aman (PATH/TEMP dsb.), tanpa kunci Supabase/Gemini, dan log hanya memuat kode keluar + nama tipe exception.

`POST /api/export/document` menghasilkan PDF/DOCX dan `POST /api/export/table` menghasilkan XLSX. Hasil tetap ephemeral: dikirim dalam response tanpa disimpan ke Storage/DB. Kedua handler menggunakan `def`, sehingga FastAPI menjalankan konversi sinkron di threadpool dan bukan di event loop.

- **Judul tidak digandakan (Phase 280):** PDF dan DOCX menambahkan judul dokumen sebagai H1 hanya bila isi tidak diawali heading level 1 (`# …`); bila isi sudah punya H1, judul itu yang dipakai.
```mermaid
flowchart TD
    A[POST /api/export/document format=pdf] --> B{konten > PDF_MAX_CONTENT_CHARS?}
    B -->|Ya| X1[413 pesan ramah: unduh Word atau pecah dokumen]
    B -->|Tidak| C{slot render tersedia dalam 2 detik?}
    C -->|Tidak| X2[503 + Retry-After]
    C -->|Ya| D["subprocess pdf_worker.py (env aman, tanpa rahasia)"]
    D --> E{selesai sebelum PDF_RENDER_TIMEOUT_SECONDS?}
    E -->|Tidak| X3[proses dihentikan paksa, 504]
    E -->|Ya, keluaran diawali %PDF| OK[200 application/pdf]
    E -->|Ya, galat lain| X4[502 generik tanpa isi dokumen]
```

- Markdown biasa (heading, list, tabel) tetap didukung. Instance Markdown dibuat baru pada setiap konversi agar tidak berbagi state antar-thread.
- HTML mentah tidak didukung dan ditampilkan sebagai teks literal yang di-escape. Judul PDF di-escape; judul DOCX ditulis langsung melalui heading dokumen.
- Gambar dalam markdown ditampilkan sebagai teks; gambar dari HTML mentah juga tidak diambil. Jalur ekspor menolak request jaringan dan pembacaan resource dari berkas lokal server, termasuk URL/path dari atribut CSS markdown. Opsi gambar DOCX dimatikan dan PDF memakai callback resource serta kebijakan akses yang menolak jaringan/berkas lokal.
- Nama berkas Unicode didukung melalui parameter `filename*=UTF-8''` pada `Content-Disposition`, disertai fallback ASCII yang dinormalisasi dan dibersihkan dari tanda kutip serta karakter kontrol.
- Judul sheet Excel mengganti karakter `[]:*?/\` dengan `_`, mengikuti batas 31 karakter milik Excel, dan memakai `Tabel` untuk judul kosong. Sel string yang diawali `=` (termasuk header kolom) disimpan sebagai teks tanpa mengubah nilainya atau menambah prefiks apostrof; sel `+1`, `-5`, dan teks lain tetap sama.

Versi pustaka ekspor dipin sesuai venv teruji: `markdown==3.10.3`, `xhtml2pdf==0.2.20`, `htmldocx==0.0.6`, `python-docx==1.2.0`, dan `openpyxl==3.1.5`. Batas skema yang sudah ada tetap dipertahankan; Phase 243 tidak menambah batas panjang.

## 📦 Dependencies (requirements.txt)

`fastapi`, `uvicorn`, `google-genai`, `python-multipart`, `supabase`, `google-api-core`, `python-dotenv`, `pydantic`, `markdown`, `xhtml2pdf`, `python-docx`, `htmldocx`, `openpyxl` (5 terakhir ditambahkan untuk fitur ekspor dokumen/tabel).

---

*Dokumen ini disinkronkan dengan kode di `Backend/ai/` per audit dokumentasi 2026-09-14. Untuk detail per-modul (routing, RAG, prompt engineering, dsb.), lihat file `Docs/` lain -- catatan: sebagian masih dalam proses pembaruan, lihat status di masing-masing file.*

> **Phase 5 (2026-09-25):** routing model kini berbasis profil tugas (`response_profile.py`) dan registry (`model_registry.py`); lihat `Docs/routing.md`. Recovery model: `Docs/gemini-client.md` bagian 2b.
# Phase 292 — pemilihan jalur

```mermaid
sequenceDiagram
  participant API as chat stream
  participant DB as conversations/messages
  API->>DB: baca active_leaf sekali di awal giliran
  API->>DB: simpan pesan dengan parent yang dibekukan
  API->>DB: advance_active_leaf(expected, new) CAS
  Note over DB: CAS gagal bila pengguna telah pindah cabang
  API->>DB: conversation_active_path untuk konteks aktif
```

# Phase 294 — Riset Mendalam B

Jalur riset dipisahkan dari SSE chat: `routers/research.py` hanya membuat/membaca/membatalkan job tersimpan, sedangkan satu `ResearchWorker` per proses API (hanya ketika `AI_DEEP_RESEARCH=on`) mengambilnya lewat RPC lease berpagar. Tidak seperti `sweeper_lease.py`, kegagalan claim/heartbeat/checkpoint/finish adalah **fail-closed**. Worker tidak menjalankan tahap sebelum heartbeat fence valid, dan tidak melanjutkan setelah RPC mengembalikan false. Phase 294 menjalankan tahap nyata dan mencatat setiap hasil mahal sebelum tahap berikutnya.

```mermaid
flowchart LR
  C[Klien pemilik] -->|POST idempotent| A[routers/research]
  A -->|quota research_jobs + insert| J[(research_jobs)]
  H[health features.deep_research flag] --> C
  C -->|GET discovery conversation owner + bounded active/terminal| A
  C -->|GET/SSE/cancel milik sendiri| A
  A --> J
  L[main lifespan: flag on] --> W[ResearchWorker]
  W -->|claim owner + lease| J
  J -->|row + fence atau kosong| W
  W -->|heartbeat fence| J
  W -->|checkpoint per operasi| S[plan search read notes reconcile synthesize quality persist]
  S -->|checkpoint + budget + fence| J
  J -->|false/error| X[Worker berhenti fail-closed]
  J -->|cancel_requested| K[finish cancelled]
```

Detail RPC, status, anggaran, dan pembaca halaman publik ada di [research.md](research.md). `url_fetch.py` tetap khusus lampiran ber-allowlist dan tidak berada pada alur ini.

Phase 283-FE menambahkan discovery read-only dan metadata SSE untuk reload UI; scope conversation/request dikirim tanpa mengubah worker/stage. REST tetap memberi checkpoint durable milik pemanggil, SSE hanya metadata UI. `/health` melaporkan flag, bukan kesiapan migrasi.

## Phase 282-FE2 — discovery checkpoint aman

routers/chat_resume menambah GET /api/conversations/{conversation_id}/pending-question di threadpool. pending_tool_calls memuat row terikat user/conversation, memvalidasi resumable_state privat serta mencocokkan parent-user/path/expected leaf, lalu mengembalikan whitelist pertanyaan bounded. Kegagalan storage fail closed503; bukan fallback legacy. _prepare_ask_user_response mengecek ulang path untuk tree checkpoint sebelum quota/claim; alur lama tanpa tree metadata tetap sama. Discovery tidak membuat provider call.

~~~mermaid
flowchart LR
  A[Bearer GET pending-question] --> B[Tree capability dan owned conversation]
  B --> C[Scoped internal pending + active path]
  C --> D{Valid state + parent user + expected leaf + lease}
  D -->|valid| E[Bounded public question metadata]
  D -->|legacy invalid off-path running| F[null]
  R[POST resume] --> V[Validate owned parent/path/leaf lagi]
  V -->|changed| X[409 tanpa quota atau claim]
  V -->|valid| K[Existing quota + fenced claim + SSE]
~~~

Claim tree juga menyertakan filter atomik conversation_id serta state->>tree_parent_id dan state->>tree_expected_leaf_id (UPDATE lease maupun fallback DELETE). Upsert checkpoint pada binding lain antara load dan claim tidak tersentuh; helper mendeteksi perbedaan dan mengembalikan409 pending_branch_changed tanpa release/delete checkpoint baru. Pembacaan cabang dan klaim tetap bukan satu transaksi; CAS finalisasi existing melindungi perpindahan cabang setelah validasi.

## Producer outline default-off (Phase 281C-BE)

`response_outline.py` dibaca prompt_builder dan generator normal/resume. Producer deterministik menggunakan plan yang sudah ada; hint dan SSE memakai metadata sama. Pipeline hanya menerbitkan metadata sebelum content pada request eligible, tidak mengulang saat retry/repair, dan tidak menambah panggilan Gemini. Finalizer/persistensi pesan tetap sama.

```mermaid
flowchart TD
  PLAN[ResponsePlan existing] --> G{Flag + rich + heading + bahasa aman}
  G -- eligible --> CAT[Katalog judul publik ID/EN]
  G -- skip --> OLD[Prompt dan wire existing]
  CAT --> HINT[Hint H2 kondisional + hash prompt aktual]
  HINT --> STREAM[Normal: outlining + response_outline sebelum content]
  STREAM --> MODEL[Alur model dan quality gate existing]
  MODEL -- pause --> CK[Checkpoint privat outline safe]
  CK --> VALID{Resume: flag + katalog valid}
  VALID -- ya --> RES[Outline sekali sebelum content resume]
  VALID -- tidak --> NO[Resume existing tanpa outline]
  MODEL --> FINAL[Finalizer dan messages tanpa outline]
  RES --> FINAL
  NO --> FINAL
```

## R01 — tahap drawing_diagram dari pekerjaan nyata

SDK declared render_diagram dan parser tag existing memancarkan marker start/end internal, diterjemahkan finalizer bersama normal/resume ke status drawing_diagram/generating. Pipeline mengiterasi event sebelum meminta pekerjaan berikutnya; tidak mengakumulasi list sebelum menerbitkan stage. State stage hanya per stream, kunjungannya dicatat ke metadata stages existing, bukan progress aktif yang dimuat ulang. Plan-only, tool tidak tersedia, prosa, non-diagram tidak memicunya.

```mermaid
flowchart TD
  SDK[SDK render_diagram declared] --> START[Yield marker start sebelum validator]
  TAG[Parser existing: header diagram sesuai grammar] --> START
  START --> FINAL[Finalizer iterator bersama]
  FINAL --> STATUS[Status drawing_diagram]
  STATUS --> WORK[Validasi atau penyusunan actual]
  WORK --> RESULT[Artifact atau fallback existing]
  RESULT --> END[Status generating]
  END --> SAVE[Saving + terminal]
  WORK -- error/pause --> CLEAN[Close diagram sebelum terminal/card]
  WORK -- cancel/disconnect --> STOP[Cleanup lokal tanpa wire write]
```

Safety tambahan R01: tag/header terpotong tidak masuk final message/persist mentah. Filter v1 menggunakan tail count existing untuk memparse prefix utuh dan fallback aman; v2 header terpotong mengikuti fallback body terpotong existing. Ini perbaikan eksplisit malformed/truncated, sementara complete valid artifact/tool payload dan konten tetap existing. Artifact capability-repair hanya ditandai saat penyusunan hasil nyata; panggilan repair sendiri tetap expanding dengan budget/timeouts existing.

## R02 — transaksi resume `ask_user_question`

R02 memindahkan seluruh perubahan checkpoint ke RPC `service_role`. Jalur normal membuat generation `pending_id`; resume mengklaim generation dengan `attempt_id` dan lease. Finalisasi tidak lagi merangkai insert pesan, CAS leaf, delete checkpoint, dan status sebagai panggilan terpisah: `pending_tool_call_finalize` menjalankannya sebagai satu transaksi serta menyimpan receipt. Re-pause memakai `pending_tool_call_replace` dengan fence generation+attempt dan mengembalikan ID baru. Backend gagal tertutup dengan 503 bila kapabilitas RPC belum tersedia, sehingga rollout harus menguras backend lama sebelum backend R02 mulai menerima turn baru.

```mermaid
flowchart LR
  N[Normal turn pause] --> R[replace: generation pending_id]
  R --> C[claim: conversation lock lalu checkpoint lock]
  C -->|running| X[409]
  C -->|branch changed| B[409]
  C -->|attempt| M[Resume model]
  M -->|pause lagi| R
  M -->|final| F[finalize atomik]
  F --> D[Pesan + leaf CAS + receipt + delete + idle]
  D --> T[Retry: receipt sama]
  M -->|gagal| L[release attempt]
```
