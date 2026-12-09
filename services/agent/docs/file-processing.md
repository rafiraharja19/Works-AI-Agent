# 📎 Pemrosesan File Works

> **Catatan Fase 1a (Works):** Supabase, auth (`auth.py`), kuota (`usage.py`), penyapu cloud, `tools_rooms.py`, dan retrieval agenda kelas (`rag.py` beserta intent `REMINDER_QUERY`/`TASK_QUERY`/`CALENDAR_QUERY`) sudah dihapus. Bagian dokumen ini yang menyebutnya adalah catatan sejarah; data kini di SQLite lokal ([database.md](database.md)).

## Perubahan penting dibanding versi lama dokumen ini

**Multi-file SUDAH didukung** di jalur streaming. `POST /api/chat/stream` menerima `files: list[UploadFile]` (plural) dan `prepare_file_contexts()` mengiterasi SEMUA file yang dikirim (`for file in (files or [])`), bukan cuma 0-atau-1 seperti diklaim versi lama dokumen ini (dan status "❌ Multi-file upload" di README lama root). Jalur lama (`/api/chat-v2`, satu `file` saja) sudah dihapus (Phase 238); multi-file ada di satu-satunya jalur chat, `/api/chat/stream`.

## Dua Cara Masuk File

1. **Upload langsung** (`files`, multipart) -- disalin ke file temporer (`tempfile.NamedTemporaryFile`, suffix dari ekstensi asli), lalu di-upload ke Gemini Files API.
2. **File URL** (`file_url`) -- didownload dulu, lalu jalur sama seperti upload langsung.
3. **File reference** (`file_references`, JSON array URI Gemini Files API dari upload sebelumnya) -- di-resolve LANGSUNG lewat `resolve_file_reference()`, TIDAK lewat `prepare_file_contexts()` lagi (skip re-upload).

## 🗺️ Diagram Alur Berkas Masuk

Sumber: `chat_pipeline/stream_response.py`, `upload_limits.py`, `prepare_file_contexts`, dan bagian di bawah serta `Docs/error-handling.md` ("Sebelum stream dibuka").

```mermaid
flowchart TD
    UP["POST /api/chat/stream (files, file_url, file_references)"] --> MW{"UploadSizeLimitMiddleware: body total <= MAX_UPLOAD_REQUEST_MB (+512 KB)?"}
    MW -- "tidak" --> E413["413 request_too_large"]
    MW -- "ya" --> VU{"validate_uploads: ukuran per file, jumlah, tidak kosong"}
    VU -- "gagal" --> EV["413 file_too_large / 400 too_many_files / 400 file_empty"]
    VU -- "ok" --> FR{"Referensi file lama?"}
    FR -- "ya" --> RES["resolve_file_reference (client.files.get), tanpa upload ulang"]
    FR -- "file baru" --> PFC["prepare_file_contexts: file temp -> client.files.upload (Gemini Files API)"]
    PFC -- "gagal" --> E502["502 + bersihkan file temp"]
    RES & PFC --> WR{"wait_until_readable (maks ~10 dtk)"}
    WR -- "FAILED / tetap PROCESSING" --> E422["422"]
    WR -- "siap" --> ROUTE["classify_message(has_file, file_count) -> prompt -> Gemini"]
    ROUTE --> FIN["finally: cleanup_temp_file untuk semua path temp"]
    PFC -. "lampiran tersimpan" .-> CF["chat_files + bucket chat-uploads; chat_files_sweeper menguras storage_cleanup_queue"]
```

> **Aturan:** ubah alur unggah/pemrosesan berkas → ubah diagram ini dalam commit yang sama.

## `prepare_file_contexts(files, file_url)`

Return `(uploaded_file_refs, file_contexts, temporary_file_paths)`:
- Tiap file → file temporer → `client.files.upload()` (Gemini Files API) → `uploaded_file_refs`
- `file_contexts`: metadata (`FileContext { available, name, mime_type, instruction }`) -- **hanya elemen PERTAMA** (`file_contexts[0]`) yang dipakai `chat_pipeline/stream_response.py` untuk `file_context.instruction = message`, dan diteruskan ke `prompt_builder._format_file_context()`. Kalau ada beberapa file, hanya file pertama yang metadatanya masuk prompt teks -- **tidak diverifikasi** apakah ini disengaja (file ke-2 dst tetap terkirim ke Gemini sebagai lampiran, hanya metadata teksnya yang tidak disebut eksplisit di prompt).

## `resolve_file_reference(file_reference)`

Parse URI Gemini Files API (`.../v1beta/files/abc123` → `files/abc123`), lalu `client.files.get(name=file_name)`. Dipakai saat user melanjutkan chat dengan file yang SUDAH pernah di-upload sebelumnya (hindari re-upload). Raise `ValueError` kalau format URI tidak dikenali, `RuntimeError` kalau Gemini tidak menemukan file itu (mis. sudah expired -- Gemini Files API punya masa retensi terbatas, **tidak diverifikasi** berapa lama).

## File & Routing

`has_file`/`file_count` diteruskan ke `router.classify_message()` -- kehadiran file mempengaruhi `complexity` (lihat `Docs/routing.md`: intent `FILE_ANALYSIS` selalu `MEDIUM`). **Tidak diverifikasi ulang** apakah jumlah file (>1) menaikkan complexity lebih lanjut secara eksplisit -- versi lama dokumen mengklaim "multiple files → HIGH" tapi `classify_complexity()` (dibaca lengkap untuk `Docs/routing.md`) tidak punya cabang khusus jumlah file, hanya `has_file` boolean.

## Cleanup

Semua path di `temporary_file_paths` dihapus di blok `finally` (`cleanup_temp_file()`) di jalur chat (`/api/chat/stream`), terlepas hasil request sukses/gagal.

## Batas & Keterbatasan (tidak berubah dari versi lama)

Backend TIDAK melakukan text extraction manual, chunking, embedding, vector DB, atau OCR -- semua pemrosesan konten file didelegasikan penuh ke Gemini Files API + model generation. Tidak ada penyimpanan file permanen di sisi backend AI (beda dari `room_task_submissions`/`task_attachments` di Supabase Storage, yang itu jalur upload tugas kelas, bukan lampiran chat AI).

---

*Diperbarui per audit dokumentasi 2026-09-14. Perubahan utama: koreksi klaim "hanya 1 file" (sekarang multi-file di jalur streaming) dan koreksi klaim "multiple files → HIGH" yang tidak ditemukan di kode `classify_complexity()` saat ini.*

## Batas unggahan (Fase 2 penyimpanan file, `upload_limits.py`)

Sebelumnya backend tidak punya batas ukuran/jumlah/tipe sama sekali. Sekarang dua lapis, berlaku untuk `/api/chat/stream` (`/api/chat-v2` dan `/api/chat` sudah dihapus, Phase 238):

| Lapis | Menolak | Kode / status |
|---|---|---|
| `UploadSizeLimitMiddleware` (ASGI murni, sebelum multipart diproses) | body total > `MAX_UPLOAD_REQUEST_MB` (+512 KB overhead), lewat header `Content-Length` ATAU byte yang mengalir (chunked) | `request_too_large` / 413 |
| `validate_uploads()` (di endpoint, sebelum kuota harian dikonsumsi dan sebelum unggah ke Gemini) | file > `MAX_UPLOAD_FILE_MB` | `file_too_large` / 413 |
| | jumlah file > `MAX_FILES_PER_MESSAGE` | `too_many_files` / 400 |
| | file kosong | `file_empty` / 400 |

Default: 10 MB per file (**25 MB untuk audio/video**, 15.2-d: `MAX_MEDIA_FILE_MB`; dikenali dari MIME `audio/*`/`video/*` atau ekstensi mp3/wav/m4a/aac/ogg/flac/opus/mp4/mov/webm/mkv; tidak dikompres di browser, diunggah ke Gemini Files API dan ditunggu sampai `ACTIVE` hingga ±90 dtk), 20 file per pesan, 60 MB per request; dapat diubah lewat environment (`MAX_UPLOAD_FILE_MB`,
`MAX_FILES_PER_MESSAGE`, `MAX_UPLOAD_REQUEST_MB`) tanpa mengubah kode. Semua galat berbentuk
`{"detail": {"code": "...", "message": "...", ...}}` supaya frontend memetakan pesan yang tepat. Tipe file TIDAK dibatasi
(keputusan produk: hanya ukuran); Gemini terbukti membaca DOCX/XLSX/ZIP dan menjawab sopan untuk biner tak dikenal.

Catatan desain: middleware dipasang SEBELUM `CORSMiddleware` supaya respons 413 memperoleh header CORS (tanpa itu browser hanya
melihat galat jaringan buram). Galat saat membaca body dari `receive` harus `HTTPException`: FastAPI mengubah pengecualian
generik pada tahap itu menjadi 400 "error parsing the body". Batas 10 MB adalah batas file yang BOLEH DIPROSES AI (hasil kompres di
frontend); batas mentah 50 MB hanya berlaku di klien.

## Antrean pembersihan blob (Phase 262)
Baris `chat_files` bisa hilang tanpa blob-nya terhapus (hapus langsung oleh pengguna, atau kaskade hapus akun). Trigger DB
`chat_files_enqueue_blob_cleanup` memasukkan `storage_path` (status `stored`/`deleted`) ke tabel `storage_cleanup_queue` (bucket
`chat-uploads`). `chat_files_sweeper.sweep_once` menguras antrean itu lewat Storage API: sukses → baris antrean dihapus; gagal →
`attempts` + `last_error`, berhenti setelah 10 percobaan (diperiksa manual); bucket selain `chat-uploads` tidak pernah disentuh.
Untuk baris `deleted`, penyapu mengosongkan `storage_path` sebelum menghapus baris agar trigger tidak mengantrekan blob yang sudah terhapus.
Hasil `sweep_once` memuat kunci `queued` hanya bila ada baris yang berhasil dikuras. Migrasi: `20261007190000_storage_cleanup_queue.sql`
(diterapkan ke produksi 2026-10-08; sebelum itu tabel antrean tidak ada dan pembacaan antrean dicatat sebagai `failed`, tanpa merusak penyapuan lain).

