# Kapasitas & uji beban (Phase 275)

> **Catatan Fase 1a (Works):** Supabase, auth (`auth.py`), kuota (`usage.py`), penyapu cloud, `tools_rooms.py`, dan retrieval agenda kelas (`rag.py` beserta intent `REMINDER_QUERY`/`TASK_QUERY`/`CALENDAR_QUERY`) sudah dihapus. Bagian dokumen ini yang menyebutnya adalah catatan sejarah; data kini di SQLite lokal ([database.md](database.md)).

Skrip: `Backend/ai/scripts/manual/load_test_chat.py` (manual, bukan bagian gate). Ia menjalankan `main.app` di uvicorn 1 worker (subproses, HTTP loopback nyata, SSE
sungguhan) dengan layanan eksternal PALSU berlatensi sintetis (default: 40 ms per panggilan DB, token pertama Gemini 800 ms, 20 potongan × 50 ms), lalu menembakkan N stream
`/api/chat/stream` bersamaan dari klien async dan mengukur waktu-sampai-token-pertama (TTFT), total, dan latensi `/health`.

```bash
cd Backend/ai
.venv/Scripts/python.exe scripts/manual/load_test_chat.py --levels 1,20,80,160 --rounds 2          # executor aplikasi (default 64)
.venv/Scripts/python.exe scripts/manual/load_test_chat.py --levels 20,80 --threads 4               # bandingkan ukuran executor
```

## Temuan utama
`asyncio.to_thread` (dipakai tiap pesan chat untuk belasan panggilan DB sinkron) memakai **executor bawaan event loop**: `min(32, cpu_count + 4)` thread — hanya **5 pada 1 vCPU**.
Bukan limiter anyio (menaikkan `anyio...total_tokens` ke 200 tidak mengubah apa pun; hipotesis itu diuji dan ditolak). CPU server hanya ±0,1–0,3 core pada semua level,
jadi hambatannya antrean thread, bukan CPU atau event loop.

| Thread executor | TTFT p50 @20 stream | @80 stream | @160 stream |
|---|---|---|---|
| 4 (≈1 vCPU) | 2.667 ms | 8.159 ms | 15.545 ms |
| 8 | 1.728 ms | 4.506 ms | 8.182 ms |
| 24 (mesin uji 20 core, bawaan Python) | 1.218 ms | 2.042 ms | 3.257 ms |
| 64 | 1.212 ms | 1.339 ms | 1.800 ms |

Lantai teoretis tanpa kontensi ≈ 1.120 ms. Sejak Phase 275 `main.lifespan` memasang executor eksplisit: `ASYNC_THREAD_POOL_SIZE` (default **64**, dijepit 4–256; thread dibuat
sesuai kebutuhan dan dipakai ulang, jadi biaya memori hanya terjadi saat beban tinggi).

## 🗺️ Diagram Jalur Kapasitas (executor I/O)

Sumber: `Backend/ai/main.py` `lifespan()` (`ThreadPoolExecutor`, `io_pool_size`) dan temuan Phase 275 di atas.

```mermaid
flowchart LR
    C["N klien stream /api/chat/stream"] --> EL["Event loop (1 per worker uvicorn)"]
    EL -->|"asyncio.to_thread (belasan panggilan DB sinkron per pesan)"| POOL["Default executor: ThreadPoolExecutor(ASYNC_THREAD_POOL_SIZE, default 64, dijepit 4-256)"]
    POOL --> SB[("Supabase / PostgREST")]
    EL --> GM["Gemini streaming (async)"]
    POOL -. "antrean thread penuh" .-> TTFT["TTFT naik (hambatan utama, bukan CPU)"]
    W["uvicorn --workers 2"] -. "tiap worker punya executor sendiri" .-> POOL
```

> **Aturan:** ubah executor, jumlah worker, atau jalur I/O → ubah diagram ini dalam commit yang sama.

## Cara membaca hasil (batas kesahihan)
- Konstanta latensi sintetis dan satu mesin untuk klien + server: ini mengukur overhead KODE KITA (thread/event loop), bukan kapasitas absolut produksi. Latensi Supabase/Gemini nyata,
  batas koneksi PostgREST, dan kuota Gemini belum ikut terukur — ulangi di staging dengan layanan nyata sebelum menetapkan jumlah instance.
- `health_max_ms` pada level ≥ 80 bisa melonjak (ratusan ms – detik) pada semua konfigurasi; sebagian berasal dari klien uji yang memegang 160 koneksi di satu event loop,
  jadi angka itu pesimis dan tidak dipakai sebagai bukti server.
- Dengan `uvicorn --workers 2` setiap worker punya executor sendiri (2 × 64 thread maksimum); hitung RAM per worker sebelum menaikkan `--workers`.

## Panggilan provider per giliran (Phase 284)

Telemetry `provider_calls` (per giliran: `total` + label) dihitung oleh `request_context.record_provider_call` di setiap
lokasi panggilan Gemini. Ini observasi untuk menimbang biaya fitur multi-panggilan (Phase 286-288); belum membatasi apa pun.
Kuota harian per pengguna (`ai_usage`) dinaikkan atomik lewat RPC `ai_usage_try_increment` (fallback baca->upsert bila RPC
belum diterapkan); chat, lanjutan ask_user (`text_calls`), dan TTS (`tts_calls`) kini dihitung.

| Label | Lokasi | Kapan |
|---|---|---|
| `agentic_stream` | `gemini_client._stream_with_recovery` | tiap iterasi loop tool + tiap retry/fallback jawaban utama (chat dan resume) |
| `forced_final` | `gemini_client._forced_final_answer` | jawaban akhir paksa setelah batas iterasi tool |
| `stream` | `gemini_client.generate_stream` | stream non-agentic |
| `generate` | `gemini_client._generate_once` | panggilan non-stream tanpa label tujuan |
| `follow_up_chips` | `follow_up_chips.py` (lewat `generate`) | chip saran setelah jawaban |
| `explain_notes` | `explain_notes.py` (lewat `generate`) | catatan Explain setelah jawaban (maks 1 panggilan, timeout 15 dtk, paralel dengan chip) |
| `title` | `chat_pipeline/helpers._maybe_generate_title` | judul percakapan pertama |
| `summary` | `conversation_summary.py` | ringkasan berjalan (latar belakang) |
| `file_digest` | `chat_file_memory.py` | ringkasan file tersimpan (latar belakang) |
| `capability_repair` | `capability_repair.repair` (Phase 288) | hanya bila jawaban bercelah dan `AI_CAPABILITY_REPAIR=on` (probe: 1 dari 16 giliran) |
| `image` / `tts` | `gemini_client._generate_image_once` / `_generate_speech_once` | gambar / suara |

Baseline umum satu giliran chat biasa: 1 `agentic_stream` (+1 per iterasi tool/retry) + 1 `follow_up_chips` (+1 `title` pada giliran
pertama). Pekerjaan latar belakang yang selesai setelah telemetry dikirim tidak masuk hitungan giliran itu.

## Anggaran job Riset Mendalam (Phase 293)

Riset bukan stream chat dan tidak boleh memakai batas provider chat sebagai proxy. Satu job menyimpan rencana/pemakaian maksimum: 6 sub-pertanyaan, 24 pencarian, 30 fetch, **9 panggilan provider**, dan 420 detik. Default 9 berarti 1 rencana + <=6 catatan + 1 sintesis + <=1 perbaikan. Penghitung dinaikkan sebelum operasi; reservasi yang melebihi batas ditolak. Bila bahan sudah ada, worker mensintesis bahan itu dan memberi label parsial; bila rencana tidak dapat divalidasi setelah satu perbaikan, job gagal terdokumentasi tanpa menembus batas.

`RESEARCH_GLOBAL_CONCURRENCY=2` adalah batas lintas proses di fungsi claim database, bukan jumlah task Python. Kuota harian `research_jobs=5` dinaikkan atomik sekali pada pembuatan job. Phase 294 menaruh setiap panggilan dalam `provider_call_purpose("research_*")` serta memakai snapshot budget yang sama.

## Rekomendasi
1. Pertahankan `ASYNC_THREAD_POOL_SIZE=64` (default) untuk 1–2 worker; naikkan ke 128 hanya bila TTFT melebihi lantai pada konkurensi target dan RAM cukup.
2. Phase 274 (klien Supabase/Gemini async native) TIDAK dibenarkan oleh data ini: hambatan utama sudah teratasi dengan ukuran executor, dan CPU server rendah.
3. Ukur ulang di staging: TTFT vs konkurensi dengan Supabase nyata (jalankan skrip, ganti fake dengan klien nyata pada proyek uji) — butuh keputusan user karena memakai kuota Gemini.
