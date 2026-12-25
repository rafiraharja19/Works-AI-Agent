# 🛡️ Penanganan Error & Rate Limit Works

> **Catatan Fase 1a (Works):** Supabase, auth (`auth.py`), kuota (`usage.py`), penyapu cloud, `tools_rooms.py`, dan retrieval agenda kelas (`rag.py` beserta intent `REMINDER_QUERY`/`TASK_QUERY`/`CALENDAR_QUERY`) sudah dihapus. Bagian dokumen ini yang menyebutnya adalah catatan sejarah; data kini di SQLite lokal ([database.md](database.md)).

## Rate Limiting (`usage.py`) -- belum ada di dokumentasi versi lama

Dua lapis proteksi dijalankan setelah validasi pesan dan unggahan, sebelum resolve referensi atau unggah berkas di `/api/chat/stream` (`chat_pipeline/stream_response.py`):

### 1. Burst guard (in-memory, per proses)

```python
_last_request_at: Dict[str, float] = {}  # bukan Supabase -- disimpan di memori proses

def check_burst_guard(user_id):
    # Tolak kalau request sebelumnya dari user yang sama < BURST_GUARD_SECONDS (default 3 detik) yang lalu
```

**Catatan penting:** karena `_last_request_at` adalah dict Python biasa (bukan Supabase/Redis), guard ini **hilang saat server restart** dan **tidak konsisten** kalau backend dijalankan lebih dari satu worker/instance (tiap proses punya dict sendiri). Cukup untuk deployment single-instance, tidak akan bekerja benar kalau di-scale horizontal.

Gagal → `HTTPException(429, "Terlalu cepat -- tunggu sebentar sebelum mengirim pesan lagi.")`.

### 2. Kuota harian (`check_and_increment`, tabel `ai_usage`)

```python
DAILY_LIMITS = {"text_calls": DAILY_TEXT_CALL_LIMIT}  # default tetap 200; <= 0 tanpa batas
```

`DAILY_LIMITS` hanya memuat `text_calls`. Bila limit untuk `call_type` tidak ada (`None`) atau bernilai `<= 0`, `check_and_increment()` langsung mengembalikan `True` tanpa query maupun upsert ke database. Untuk limit positif, row `ai_usage` (PK `user_id`+`day`) dibaca dan kategori tersebut di-upsert bila pemakaian masih di bawah limit.

Handler `/api/chat/stream` memanggil `check_and_increment(..., "text_calls")` di awal request. `DAILY_TEXT_CALL_LIMIT` tetap default `200`; nilai `<= 0` mematikan kuota harian dan pencatatannya melalui fungsi ini. Cabang kuota `pro_calls` yang tidak terpakai dihapus pada Phase 238.

Sesuai keputusan user K3, tidak ada kuota baru untuk TTS, gambar, maupun resume; tidak ada batas panjang pesan/teks atau pemotongan TTS. Penjaga ukuran body Phase 250 di bawah hanya menjadi jaring pengaman memori yang longgar (revisi K3). Keputusan mengenai pemberlakuan kuota chat lama masih menunggu konfirmasi user; burst guard tetap berlaku.

Gagal → `HTTPException(429, "Kuota chat harian kamu sudah habis. Coba lagi besok.")`.

## Penjaga ukuran body non-chat (Phase 250, audit M9, revisi K3)

`BodySizeLimitMiddleware` di `upload_limits.py` membatasi body request HTTP
`POST`, `PUT`, `PATCH`, dan `DELETE` di luar `UPLOAD_LIMITED_PATHS`. Saat ini
`/api/chat/stream` dikecualikan karena tetap memakai `UploadSizeLimitMiddleware`
dengan batas total unggahan lama (default 30 MB + overhead 512 KB).
Penjaga baru berlaku antara lain pada `/api/chat/action-response`,
`/api/chat/ask-user-response`, `/api/reminders/quick-create`, `/api/tts`,
`/api/export/document`, `/api/export/table`, dan `/api/memory/preferences/...`.
Request `GET` dan `OPTIONS` (termasuk preflight CORS) tidak dibatasi middleware ini.

**Ekspor PDF (Phase 269)** `POST /api/export/document` dengan `format=pdf`: **413** konten melebihi `PDF_MAX_CONTENT_CHARS` (pesan menyarankan Word/pecah dokumen), **504** render melewati `PDF_RENDER_TIMEOUT_SECONDS` (subproses dihentikan paksa), **503** + `Retry-After: 5` bila semua slot render (`PDF_RENDER_MAX_CONCURRENCY`) penuh > 2 detik, **502** kegagalan render lain (pesan generik; isi dokumen tidak pernah masuk log/pesan galat). DOCX memakai batas waktu (504) dan slot (503) yang sama lewat `render_docx_guarded` (21.7-4b).

Batas default body adalah **10 MB** (10 × 1.024 × 1.024 byte), dapat diubah melalui
env `MAX_JSON_BODY_MB` saat aplikasi dimulai. Nilai tidak sah seperti `abc`, `0`,
atau `-1` kembali ke default 10 MB melalui `_env_number`. Ini hanya jaring pengaman
konsumsi memori yang jauh di atas pemakaian wajar, **bukan batas panjang pesan atau
teks**. Tidak ada pemotongan isi atau TTS (K3).

`Content-Length` yang melebihi batas ditolak sebelum body dibaca/di-parse dan
sebelum dependency autentikasi dipanggil. Byte body yang mengalir juga dihitung,
termasuk request chunked tanpa `Content-Length`; saat melewati batas,
`UploadLimitError` (turunan `HTTPException`) menghasilkan **413** dengan bentuk:

```json
{
  "detail": {
    "code": "request_too_large",
    "message": "Ukuran permintaan terlalu besar (maksimal 10 MB).",
    "max_bytes": 10485760,
    "size": 10485761
  }
}
```

`max_bytes` selalu memuat batas yang dipakai; `size` memuat ukuran yang diketahui
dari header atau total byte yang sudah diterima. Body di bawah atau tepat pada
batas diteruskan utuh. Middleware ini dan middleware unggahan didaftarkan sebelum
`CORSMiddleware` di `main.py`, sehingga respons 413 tetap mendapat
`access-control-allow-origin` ketika `Origin` diizinkan.

## Error Handling per Jalur Chat

### 🗺️ Diagram: dari request sampai penutupan stream

Sumber: `chat_pipeline/stream_response.py`, `usage.py`, `upload_limits.py`, dan bagian di bawah. Status sebelum stream = respons HTTP; setelah stream dibuka, galat menjadi frame SSE `error` (HTTP tetap 200).

```mermaid
flowchart TD
    REQ["POST /api/chat/stream"] --> MW{"Middleware: ukuran unggahan"}
    MW -- "melebihi batas" --> E413["413 request_too_large"]
    MW -- "ok" --> AUTH["get_current_user"]
    AUTH -- "gagal" --> E401["401"]
    AUTH -- "ok" --> V{"Pesan / unggahan valid?"}
    V -- "tidak" --> E400["400"]
    V -- "ya" --> BG{"Burst guard"}
    BG -- "terlalu cepat" --> E429A["429 terlalu cepat"]
    BG -- "ok" --> Q{"Kuota harian text_calls"}
    Q -- "habis" --> E429B["429 kuota habis"]
    Q -- "ok" --> CV{"conversation_id milik pemanggil?"}
    CV -- "tidak" --> E404["404"]
    CV -- "ya" --> FILES{"Resolve dan unggah berkas, cek keterbacaan"}
    FILES -- "tidak terbaca" --> E422["422"]
    FILES -- "unggah Gemini gagal" --> E502["502"]
    FILES -- "ref tidak valid" --> E400
    FILES -- "ok" --> NEWC{"Buat percakapan baru bila perlu"}
    NEWC -- "gagal" --> E500["500"]
    NEWC -- "ok" --> SSE["StreamingResponse (HTTP 200)"]
    SSE --> GEN{"Generator _stream_chat_response"}
    GEN -- "CancelledError" --> CAN["mark_cancelled, raise"]
    GEN -- "GeneratorExit / ConnectionError / BrokenPipe" --> DIS["mark_disconnected, raise"]
    GEN -- "HTTPException" --> FE1["frame error: detail"]
    GEN -- "Exception lain" --> FE2["frame error: pesan generik"]
    GEN -- "selesai" --> DONE["frame done"]
    CAN & DIS & FE1 & FE2 & DONE --> FIN["finally: telemetry.emit + cleanup berkas sementara"]
```

> **Aturan:** ubah urutan validasi, kode status, atau penanganan galat stream → ubah diagram ini dalam commit yang sama.

### Jalur lama (dihapus)

`POST /api/chat-v2`, `POST /api/chat`, dan `run_new_chat_pipeline` dihapus pada 2026-10-07 (Phase 238, keputusan user K2). Kedua route tidak lagi terdaftar, sehingga handler error lama juga tidak lagi menjadi bagian aplikasi.

### Sebelum stream `/api/chat/stream` dibuka (Phase 251)

Urutannya: validasi pesan/unggahan → burst guard → kuota → parse dan validasi `file_references` → cek kepemilikan ID percakapan yang diberikan → resolve/siapkan berkas → `wait_until_readable` → buat percakapan baru bila diperlukan → `StreamingResponse`.

| Status HTTP | Kondisi sebelum stream |
|---|---|
| **400** | Pesan dan unggahan kosong; unggahan tidak sah menurut `validate_uploads`; JSON `file_references` sah tetapi bukan list berisi string atau melebihi `MAX_FILES_PER_MESSAGE`; referensi tidak dapat di-resolve. |
| **404** | `conversation_id` tidak ditemukan atau bukan milik pemanggil non-incognito. Pemeriksaan ini mendahului resolve/unggah berkas. |
| **422** | Berkas belum dapat dibaca menurut `wait_until_readable`: `Berkas belum dapat dibaca: nama1, nama2. Coba unggah ulang.` |
| **502** | Pembuatan/penulisan berkas sementara atau unggah Gemini gagal: `Gagal mengunggah berkas ke layanan AI. Coba lagi.` |
| **500** | Percakapan baru gagal dibuat setelah berkas siap, dengan perilaku error pembuatan yang tetap sama. |

JSON `file_references` yang tidak valid tetap diabaikan menjadi list kosong. `HTTPException` dari `fetch_allowed_file` mempertahankan status dan detail aslinya. Batas unggahan **413** dan burst guard/kuota **429** tetap berlaku. Kuota tetap diperiksa sebelum unggah; tidak ada batas panjang pesan/riwayat baru (K3).

Galat di atas dikembalikan sebagai respons HTTP sebelum SSE dimulai. Berkas sementara dibersihkan dan percakapan baru belum dibuat bila persiapan berkas gagal. Setelah respons SSE dikembalikan, generator menangani galat melalui frame `error` dan membersihkan berkas di `finally`.

### Jalur streaming (`/api/chat/stream`, `_stream_chat_response`)

```python
except asyncio.CancelledError:
    telemetry.mark_cancelled()
    raise
except (GeneratorExit, ConnectionError, BrokenPipeError):
    telemetry.mark_disconnected()
    raise
except HTTPException as exc:
    telemetry.mark_error(exc)
    yield _sse({"type": "error", "message": str(exc.detail)})
except Exception as exc:
    telemetry.mark_error(exc)
    print(f"CHAT-STREAM ERROR: {exc}")
    yield _sse({"type": "error", "message": "Maaf, terjadi kendala saat memproses pesan kamu."})
finally:
    telemetry.emit()
    for path in temporary_file_paths: cleanup_temp_file(path)
```

Frame `error` dikirim lewat SSE (bukan status HTTP non-200 -- koneksi tetap 200, error ada di payload). Frontend (`chat-sse.ts`) yang menampilkan `type: "error"` sebagai pesan gagal di UI.

### Resume (`POST /api/chat/ask-user-response`)

Header `X-Response-Protocol: 2` hanya mengubah framing jawaban resume yang berhasil (`segment_*` dan `response_done` serta dual-write
segments); ia tidak mengubah klaim generation, receipt, atau bentuk v1 saat header tidak ada. R02 memfinalkan pesan, CAS leaf, receipt,
penghapusan checkpoint dan status percakapan dalam satu RPC. Bila RPC finalisasi gagal sebelum commit, stream mengirim frame `error` lalu
melepas attempt yang sama; ia tidak mengirim `done` dengan hasil yang belum tersimpan.

```mermaid
flowchart TD
    R["POST /api/chat/ask-user-response"] --> L{"load_pending_tool_call milik user?"}
    L -- "tidak" --> E404["404"]
    L -- "ya" --> V{"tool = ask_user_question dan state valid?"}
    V -- "tidak" --> E400["400 (baris tidak diklaim)"]
    V -- "ya" --> O{"percakapan milik user?"}
    O -- "tidak" --> E404b["404"]
    O -- "ya" --> C{"RPC claim generation + leaf + lease"}
    C -- "lease aktif attempt lain" --> E409["409 resume_in_progress"]
    C -- "cabang/generation berubah" --> E409b["409 pending_branch_changed"]
    C -- "hilang" --> E404c["404"]
    C -- "ok (attempt_id)" --> S["stream resume"]
    S -- "jawaban selesai" --> FIN["RPC finalize: pesan + leaf CAS + receipt + hapus + status"]
    S -- "pause lagi" --> REP["RPC replace: pending_id baru"]
    S -- "gagal sebelum commit" --> REL["RPC release attempt yang sama"]
```

Validasi tetap terjadi sebelum stream dibuka. R02 membekukan jalur mutasi pada RPC `service_role`; tidak ada fallback DELETE/upsert lama bila
RPC belum tersedia. `pending_id` adalah generation publik, sedangkan `attempt_id` dan lease hanya server. Kunci selalu diambil berurutan
`conversations` lalu `pending_tool_calls`; klaim juga memeriksa active leaf saat berada di transaksi. Receipt sesudah commit membuat retry
mengembalikan hasil kanonik tanpa provider kedua. Respons endpoint:

- **404** jika baris tidak ditemukan, sudah dipakai, atau bukan milik pemanggil: "Pertanyaan ini tidak ditemukan atau sudah tidak berlaku."
- **409** `{"detail": {"code": "resume_in_progress", ...}}` jika baris sedang diproses attempt lain yang lease-nya masih aktif.
- **409** `pending_branch_changed` jika generation atau leaf tidak lagi sama saat klaim berpagar.
- **503** `pending_resume_generation_unavailable` bila database belum menyediakan RPC R02 atau RPC gagal; kartu tidak dimutasi lewat jalur lama.
- **429** "Kuota chat harian kamu sudah habis. Coba lagi besok." bila kuota `text_calls` habis (Phase 284: lanjutan jawaban ikut
  dihitung); dicek setelah validasi tetapi SEBELUM klaim, jadi kartu pertanyaan tetap ada.
- `POST /api/tts` memotong teks di atas 5.000 karakter pada akhir kalimat dan menandainya dengan header `X-TTS-Truncated: 1` (21.9-2, R-03); mengembalikan **429** "Kuota suara harian kamu sudah habis. Coba lagi besok." bila `tts_calls` mencapai
  `DAILY_TTS_CALL_LIMIT`. Percakapan kosong, tidak ditemukan, atau bukan milik pemanggil juga menghasilkan **404**: "Percakapan tidak ditemukan."
- **400** jika state tidak valid: "Pertanyaan ini sudah tidak valid. Kirim ulang pertanyaanmu." Baris dengan `tool_name` selain `ask_user_question` tetap menghasilkan **400**: "Pending tool call ini bukan ask_user_question."
- **200** `text/event-stream` setelah state sah dan kepemilikan percakapan lolos; state yang ditolak tidak diteruskan ke Gemini.

### 🗺️ Diagram: klaim idempoten keputusan action

Sumber: bagian Phase 247 di bawah dan `action_decisions.py`.

```mermaid
flowchart TD
    R["POST /api/chat/action-response"] --> P{"payload_override valid?"}
    P -- "tidak" --> E422["422 (sebelum klaim)"]
    P -- "ya" --> M{"get_owned_message"}
    M -- "tidak ditemukan / bukan milik" --> E404["404"]
    M -- "ok" --> A{"Ada artifact action yang dapat disetujui?"}
    A -- "tidak" --> E400["400"]
    A -- "ya" --> OP{"ID operasi ditemukan?"}
    OP -- "tidak" --> F1["200: hasil failed (Operasi tidak ditemukan)"]
    OP -- "ya" --> CL{"Klaim (message_id, op_id)"}
    CL -- "klaim sudah ada: applied / rejected / failed" --> SAVED["200: kembalikan hasil tersimpan"]
    CL -- "klaim masih pending" --> F2["200: failed (sedang diproses), operasi tidak diulang"]
    CL -- "klaim Supabase gagal" --> E500["500, operasi tidak dieksekusi"]
    CL -- "klaim baru" --> D{"decision"}
    D -- "reject" --> REJ["simpan rejected"]
    D -- "approve" --> APPLY["apply_operation"]
    APPLY -- "sukses / failed terminal" --> FIN["simpan applied atau failed"]
    APPLY -- "exception tak terduga" --> REL["lepas klaim pending, lempar ulang"]
```

> **Aturan:** ubah alur klaim/keputusan → ubah diagram ini dalam commit yang sama.

### Keputusan action (`POST /api/chat/action-response`, Phase 247)

`public.action_decisions` menjadi sumber kebenaran hasil per `(message_id, op_id)`.
Status `failed` dalam `results` adalah hasil operasi pada response HTTP 200,
sedangkan kegagalan bentuk request atau layanan memakai status HTTP berikut:

| Respons | Kondisi |
|---|---|
| **422** | `payload_override` memuat field selain `title`/`detail`/`category`/`due_at`, tipe selain string/null, atau tanggal ISO 8601 tidak valid. Ditolak sebelum klaim dan eksekusi. |
| **404** | Pesan atau percakapan tidak ditemukan atau bukan milik pemanggil (`get_owned_message`). |
| **400** | Pesan tidak memuat artifact action yang dapat disetujui. |
| **200**, hasil `failed` | ID operasi tidak ditemukan: `Operasi tidak ditemukan.`; tidak ada klaim. |
| **200**, hasil tersimpan | Klaim sudah ada: kembalikan `applied`/`rejected`/`failed` serta detail asli. Detail kosong memakai `Sudah diproses sebelumnya.`. |
| **200**, hasil `failed` | Klaim masih `pending`: `Keputusan ini sedang diproses.`; operasi tidak diulang. |
| **500** | Klaim Supabase gagal (selain tabel Phase 246 yang belum ada — itu fail-open ke perilaku lama tanpa idempotensi); operasi tidak dieksekusi. Exception tak terduga dari eksekusi atau penyimpanan hasil juga naik ke penanganan error umum. |

Reject baru disimpan sebagai `rejected`; approve baru menyimpan `applied` atau
`failed` dari `apply_operation`. Hasil `failed` yang dikembalikan fungsi tetap
terminal, sehingga retry tidak menjalankan ulang operasi. Hanya exception tak
terduga dari `apply_operation` yang memicu penghapusan klaim `pending` milik user
lalu dilempar ulang sebagai exception yang sama. Bila release ikut gagal, exception
eksekusi asal tetap naik. Bila finish gagal, klaim tidak dilepas untuk mencegah
pengulangan mutasi yang mungkin sudah selesai; tidak ada pemulihan pending otomatis.

Request yang seluruh keputusannya duplikat mengembalikan summary tanpa menulis
pesan ringkasan atau menyentuh percakapan. `due_at: null` sah dan tetap diteruskan
ke payload; field yang tidak dikirim tidak menimpa nilai asli. Batas mutasi null
untuk operasi `update` dijelaskan di [Arsitektur Backend](architecture.md).

### Klasifikasi penghentian dan batas observasi

Product Phase 2 menambahkan satu event JSON `[response_telemetry]` per request pada
jalur stream utama dan resume `ask_user_question`. Event ini membedakan:

| Penyebab | Sinyal utama |
|---|---|
| `natural_stop` | finish reason provider `STOP` atau padanan normal |
| `output_limit` | finish reason `MAX_TOKENS`/limit output |
| `safety` | finish reason safety/block |
| `tool_call` | model meminta native tool pada attempt tersebut |
| `application_stop` | aplikasi menghentikan stream setelah artifact terminal/limit loop |
| `cancel` | task asyncio dibatalkan |
| `network_disconnect` | `GeneratorExit`, `ConnectionError`, atau `BrokenPipeError` |
| `parser_failure` | parsing artifact melempar exception |
| `exception` | exception lain, termasuk HTTP error di dalam generator |
| `unknown` | provider/runtime tidak memberi sinyal yang cukup |

`cancel` dan `network_disconnect` adalah klasifikasi berdasarkan exception yang terlihat
oleh generator, bukan bukti identitas tindakan pengguna. Beberapa server/proxy dapat
memetakan client abort menjadi cancellation; bila transport tidak mengekspos sinyal,
status tetap `unknown`/`exception` dan tidak boleh ditebak.

Payload hanya memuat metadata tersanitasi: request ID acak, route, model, ukuran
prompt/context, usage, finish reason, tool name/count, hasil parsing, durasi, dan status.
Raw prompt/jawaban, isi/argumen/hasil tool, isi file, user/conversation ID, credential,
PII mentah, dan chain-of-thought tidak dicatat. Telemetry dapat dimatikan dengan
`AI_RESPONSE_TELEMETRY_ENABLED=false` tanpa mengubah response ke pengguna.

## Fallback Model -- **BEDA per jalur**, ini yang paling penting dipahami

| Jalur | Fungsi generate | Ada fallback? |
|---|---|---|
| `/api/chat/stream` (teks biasa/tool-calling) | `generate_agentic_stream()` | Recovery terbatas -- lihat bagian Pembaruan Phase 5 |
| `/api/chat/stream` (task_kind IMAGE_GEN) | `generate_image()` | Fallback antar-model (`GEMINI_IMAGE_MODELS`); semua gagal → frame `error` ramah "Pembuatan gambar sedang tidak tersedia. Coba lagi beberapa saat lagi." (Phase 278) |
| `POST /api/tts` | `generate_speech()` | **Tidak diverifikasi** |

Endpoint chat lama yang memakai `generate()`/`generate_with_fallback()` sudah dihapus. Kebijakan recovery jalur streaming dijelaskan di bagian Pembaruan Phase 5; telemetry merekam attempt, model aktual, partial output, dan exception.

## Validasi Startup

`config.py` melempar `RuntimeError` saat import kalau `SUPABASE_URL`/`SUPABASE_SERVICE_ROLE_KEY`/`GEMINI_API_KEY` tidak diset -- mencegah server start dengan konfigurasi tidak lengkap.

## File Temporer

`prepare_file_contexts` mencatat path segera setelah berkas sementara dibuat dan membersihkan semua path pada panggilan itu bila persiapan/unggah gagal, termasuk berkas yang sedang diproses. `chat_stream` membersihkan path yang sudah diterima bila resolve, pemeriksaan keterbacaan, pembuatan percakapan, atau pembentukan respons gagal sebelum `StreamingResponse` dikembalikan. Setelah respons dikembalikan, pembersihan tetap berjalan di `finally` generator lewat `cleanup_temp_file()`.

Suffix sementara hanya menerima `[A-Za-z0-9.]` dari ekstensi basename dengan panjang maksimal 16 karakter; ekstensi tidak sah menjadi kosong sehingga nama klien tidak membentuk path.

---

*Ditulis ulang total per audit dokumentasi 2026-09-14. Versi lama tidak menyebut rate limiting (`usage.py`) sama sekali dan salah mengasumsikan fallback model berlaku universal di semua jalur -- padahal jalur produksi utama justru tidak punya fallback.*

## Pembaruan Phase 5 (2026-09-25)

Jalur `/api/chat/stream` kini memakai recovery terbatas (lihat `Docs/gemini-client.md` bagian 2b): satu retry model yang
sama untuk error transien sebelum keluaran, lalu maksimal satu model alternatif dari `model_registry`. Gap "tidak ada
fallback di jalur agentik" di atas sudah ditutup; keluaran parsial tetap ditandai interrupted tanpa retry otomatis.

## Logging (Phase 261)
Semua modul aplikasi memakai `logger = logging.getLogger(__name__)`; **tidak ada `print()`** (dijaga `test_logging_privacy.py`). `main.py` memanggil
`logging.basicConfig` sekali (level dari `LOG_LEVEL`, default `INFO`; format `waktu LEVEL modul [request_id]: pesan`).

**Id request (Phase 272).** `RequestIdMiddleware` (`request_context.py`, paling luar) memberi tiap request satu id (UUID, atau `X-Request-ID` masuk bila hanya berisi `A-Za-z0-9._-` sepanjang 8–64 karakter; selain itu diganti), mengembalikannya di header respons `X-Request-ID` — termasuk respons 413/CORS dari middleware lain — dan menyimpannya di `ContextVar` yang ikut ke `asyncio.to_thread` serta generator SSE. Setiap `LogRecord` punya `request_id` (`-` di luar request), dan `ResponseTelemetry.request_id` memakai id yang sama, sehingga satu request dapat ditelusuri dari log aplikasi sampai baris `[response_telemetry]`. Id tidak berisi data pengguna.

Aturan isi log: pesan ASCII (tanpa emoji — `print` emoji pernah membuat unggahan gagal 500 di konsol Windows cp1252) dan **tidak boleh memuat**
isi pesan/riwayat pengguna, nama atau URL berkas, argumen tool, teks jawaban model, token/kunci, maupun teks pesan exception (dapat memuat
data pengguna/penyedia) — catat id, jumlah, panjang, atau `type(exc).__name__`. Traceback dicatat sebagai frame saja lewat
`app_logging._log_exception_frames()` (file, baris, fungsi; tanpa pesan exception). Telemetri respons (`[response_telemetry] {json}`) tetap satu log `INFO`.

Struktur memori per pengguna berbatas 10.000 entri: `usage._last_request_at` (burst guard; entri di luar jendela dibuang dulu) dan
`response_habit._cache` (entri kedaluwarsa dibuang dulu, lalu yang tertua).

# Phase 292 — galat pohon percakapan

`409 tree_disabled` berarti flag atau migrasi DB belum siap. `400 tree_incognito_unsupported` menolak cabang pada incognito. `400/422 invalid_branch_target` menolak pasangan parameter, peran target, atau target yang bukan milik percakapan. `409 conversation_archived` menolak fork arsip dan `413 fork_path_too_long` menolak jalur fork di atas 500 pesan.

## Phase 282-FE2 — galat discovery/resume pohon

GET /api/conversations/{conversation_id}/pending-question: 401 tanpa Bearer valid, 404 conversation bukan milik pengguna, 409 tree_disabled, 503 pending_question_unavailable. Baris pending invalid/legacy/off-path/lease aktif menghasilkan 200 dengan pending_question:null, bukan kartu kosong. Pesan 503 generik tidak mengandung exception database/state privat. Resume checkpoint pohon yang daun/parent-nya berubah menghasilkan409 pending_branch_changed SEBELUM quota check/claim sehingga checkpoint tidak dihapus. Kegagalan verifikasi storage menghasilkan503; klien perlu memuat ulang dan tidak boleh membuka jalur legacy karena error ini.

Phase 303 (Side Chat): `400 side_chat_unsupported` menolak `side_chat_of` bersama `regenerate_of`/`edit_of`. Pada `/api/conversations/{id}/side-chats`, `404` berarti percakapan/pesan bukan milik pengguna dan `422` berarti isi tab tidak valid atau anchor bukan jawaban asisten. Pertanyaan tentang file/artifact di side chat bukan error: dijawab dengan frame `side_chat_redirect`.

# Fase 25.2 — server lokal

`POST /api/providers/local/start` selalu 200 dengan `status` bila `preset_id` dikenal: `already_running`, `not_installed`, `started`, `timeout` (port tidak menjawab dalam 20 dtk; proses tetap berjalan terlepas), atau `failed` (proses tidak bisa dijalankan). `400 not_startable` untuk preset selain Ollama dan LM Studio, `404 not_found` untuk `preset_id` yang tidak ada di preset, `422` bila ada kolom lain di body, `500 presets_invalid` bila berkas preset rusak. Tidak ada percobaan ulang otomatis: UI yang mengulang probe atau giliran setelah `started`.

`providers/errors.py::error_frame_code` membaca `routers.inbox.setup_status()["ready"]` tanpa panggilan jaringan: provider lokal aktif ber-`base_url` loopback (`localhost`, `127.0.0.1`, `::1`, selain `gemini`) dihitung siap walau tanpa kunci, sehingga galat koneksi saat server lokal mati dipetakan menjadi `network` (bukan `provider_unconfigured`). Provider cloud tetap wajib berkunci.

# Fase 25.4 — katalog model

`POST /api/providers/catalog/refresh` selalu 200 (tidak memblokir atau melempar 500 saat luring/gagal) dan mempertahankan salinan cache/snapshot terakhir; kode galat per sumber dan keseluruhan: `not_reachable` (DNS/jaringan/timeout 15 dtk), `key_rejected` (HTTP 401/403, mis. OpenRouter tanpa kunci: dilewati sementara models.dev tetap jalan), `rate_limited` (HTTP 429, berhenti tanpa retry), `invalid_catalog` (HTTP galat lain, redirect lintas host, ukuran > 16 MB, JSON rusak, atau skema tidak valid). `PUT /api/providers/catalog/price-source` mengembalikan `404 not_found` bila model tidak terdaftar pada provider itu, `400` bila sumber katalog tidak punya entri untuk model tersebut, dan `422` bila payload tidak sah.

# Fase 25.5 — unduh model Ollama

`POST /api/providers/local/pull`: `404 not_in_catalog` (nama bukan `name:tag` persis dari katalog), `409 pull_in_progress` (sudah ada unduhan), `409 ollama_signin_required` (model cloud, server lokal belum masuk akun Ollama; tidak ada yang didaftarkan), `409 pull_cancelled` (`DELETE` datang selagi permintaan masih menyambung ke Ollama; tidak ada unduhan dimulai), `507 insufficient_disk` (dengan `required_bytes`/`free_bytes`; ditolak sebelum Ollama dihubungi), `503 ollama_unreachable` (Ollama tidak menjawab di 127.0.0.1:11434; juga bila pemeriksaan akun gagal), `502 ollama_error` (Ollama menolak permintaan, atau pemeriksaan akun menjawab selain 200/401), `500 catalog_invalid` (berkas katalog rusak), `422` (kolom lain di body atau `model` hilang/terlalu panjang). Setelah respons 200, kegagalan datang sebagai `event: error` di aliran dengan `code` `ollama_unreachable` (Ollama mati atau diam lebih dari 5 menit di tengah unduhan, atau tidak mengirim status pertama dalam 20 detik), `ollama_error` (Ollama mengirim galat), atau `invalid_response` (baris bukan JSON, bentuk tak terduga, baris lebih dari 64 KiB, atau lebih dari 256 lapisan). Pesan mentah Ollama hanya ada di `audit_log` (potongan mirip path berkas diganti `<path>`). Tidak ada percobaan ulang otomatis; berkas sebagian dikelola Ollama dan dilanjutkan oleh unduhan berikutnya. `DELETE /api/providers/local/pull` selalu 200.

# Fase 25.6 — impor pool kunci

`POST /api/providers/{provider_id}/keys/import`: `413 body_too_large` (badan HTTP melampaui batas byte `MAX_IMPORT_CHARS * 4 + 1024`, ditolak dari `Content-Length` maupun saat membaca stream), `422` (JSON tidak valid, kolom `text` hilang/bukan string, atau kolom tak dikenal; detail dibangun dengan `include_input=False` agar nilai kunci tidak pernah terpantul), `400` (`len(text) > 131072` karakter atau galat penyimpanan rahasia `SecretError` tanpa nilai kunci), `404 not_found` (provider tidak terdaftar), dan `409 key_limit` (dengan `{code, message, found, duplicates, invalid, total}` bila `total > 50`; seluruh impor dibatalkan secara atomik tanpa menyimpan rahasia atau mengubah `providers`). Tidak ada nilai kunci atau baris masukan yang masuk respons, log, maupun `audit_log`.

# Fase 27.4 — transkripsi suara (`POST /api/stt`)

`POST /api/stt` memvalidasi masukan di batas kepercayaan sebelum menyentuh penyedia dan memproses audio murni di memori (tanpa `SpooledTemporaryFile` atau berkas sementara):
- **429 `rate_limited`** (`Retry-After: 60`): melebihi 20 permintaan/menit per sumber (`KeyedLimiter`).
- **415 `unsupported_media_type`**: `Content-Type` permintaan atau bagian `audio` bukan `audio/webm` atau `audio/ogg`.
- **413 `audio_too_large`**: ukuran melebihi 5 MB (ditolak dari `Content-Length`, saat streaming chunked, maupun saat parsing multipart di memori).
- **400**: `audio_required` (bagian `audio` hilang), `audio_empty` (0 byte), `invalid_multipart`/`invalid_request` (multipart rusak atau bidang tak dikenal), `invalid_language` (bukan tag BCP-47), `invalid_duration` (bukan angka non-negatif berhingga), `invalid_audio` (magic bytes / header EBML `DocType=webm` / halaman Ogg Opus/Vorbis tidak sah), `audio_too_long` (durasi klaim atau hasil pembacaan wadah > 120 detik).
- **503**: `stt_no_api_key` (tidak ada kunci Gemini terisi di pool), `stt_provider_disabled` (provider Gemini dimatikan), `stt_provider_unavailable` (provider bukan Gemini atau galat 5xx sementara), `stt_network_error` (gagal sambungan).
- **429 `stt_rate_limited`** (dengan `Retry-After` bila tersedia): kuota/rate limit penyedia atau semua kunci di pool sedang cooldown.
- **502**: `stt_provider_rejected` (kunci ditolak atau semua kunci pool nonaktif), `stt_provider_denied` (wilayah/izin proyek ditolak), `stt_model_unavailable` (model tidak tersedia), `stt_provider_error` (galat penyedia lain — tidak pernah 500).
- **504 `stt_timeout`**: batas waktu permintaan penyedia terlampaui.
Audio, nama berkas, transkrip, kunci API, dan isi teks galat mentah tidak pernah ditulis ke disk, DB, log, atau respons galat.

# Fase 35.6c-1: perapian memori per Bot

`409 paused` / `budget_exceeded` / `upkeep_running`: tidak dihitung gagal, memori tetap. `409 upkeep_nothing_to_undo` / `upkeep_undo_conflict`: Undo ditolak. Kegagalan model atau usulan yang tidak sah bukan galat HTTP: respons 200 ber-`result: "failed"`, dihitung; pada 10 beruntun perapian mati dan `upkeep_cfg.last_error` menyimpan galat terakhir.

Look around (35.6c-2): `409 paused` / `budget_exceeded` / `look_around_running` tidak dihitung gagal dan tidak menyimpan apa pun (termasuk Hard Stop selagi berjalan). Kegagalan model, jawaban bukan daftar saran, atau lewat batas waktu/token bukan galat HTTP: 200 ber-`result: "failed"`, dihitung; pada 10 beruntun dimatikan dengan notifikasi. Penolakan tool (`not_available_in_look_around`, `outside_bot_folders`, `secret_file`, `skipped_needs_permission`) hanya dibalas ke model.

# Fase 36.10a: resource manager (`GET /api/resources`)

`503 process_list_unavailable`: daftar proses Windows tidak bisa dibaca, atau hasilnya tidak lolos pemeriksaan letak kolom (bukan Windows 64-bit, buffer di luar batas, data proses sendiri tidak cocok). Endpoint gagal dengan jelas, tidak mengembalikan angka yang salah.

# Fase 36.10b: Stop di resource manager (`POST /api/resources/stop`, `/stop-unused`)

- `404 resource_not_found`: baris sudah hilang, PID dipakai ulang (waktu mulai berbeda), atau jendela tidak lagi memegang tab/terminal itu. Layar cukup membaca ulang.
- `403 resource_not_stoppable`: baris milik Works sendiri (jendela, layanan, sidecar) atau aplikasi lain.
- `409 confirmation_required`: baris masih bekerja (atau `stop-unused` tanpa `confirm`). Kirim ulang dengan `confirm: true`.
- `503 desktop_unavailable`: tab atau terminal hanya bisa dihentikan jendela Works, dan jendela tidak menjawab. Tidak ada yang dimatikan dari sisi backend.
- `503 process_list_unavailable`: sama seperti `GET /api/resources`.

`stop-unused` tidak gagal karena satu baris: baris yang gagal dihitung di `failed`, baris yang sudah selesai sendiri tidak dihitung.
