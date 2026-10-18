# 🤖 AI Layer Works -- Ringkasan

> **Catatan Fase 1a (Works):** Supabase, auth (`auth.py`), kuota (`usage.py`), penyapu cloud, `tools_rooms.py`, dan retrieval agenda kelas (`rag.py` beserta intent `REMINDER_QUERY`/`TASK_QUERY`/`CALENDAR_QUERY`) sudah dihapus. Bagian dokumen ini yang menyebutnya adalah catatan sejarah; data kini di SQLite lokal ([database.md](database.md)).

Dokumen ini adalah **ringkasan/index** lapisan AI backend. Untuk detail teknis penuh tiap komponen, lihat file spesifiknya -- dokumen ini sengaja tidak mengulang isi lengkap supaya tidak ada dua sumber kebenaran yang bisa saling basi.

## Komponen & Dokumentasinya

| Komponen | File kode | Dokumentasi detail |
|---|---|---|
| Routing (intent, complexity, model, task_kind) | `router.py` | `Docs/routing.md` |
| Context (riwayat + summary) | `context_manager.py` | `Docs/context-manager.md` |
| RAG (data agenda kampus bersama) | `rag.py` | `Docs/rag.md` |
| Prompt assembly (system_instruction + contents) | `prompt_builder.py` | `Docs/prompt-engineering.md` |
| Komunikasi Gemini (4 jalur generate + fallback) | `gemini_client.py` | `Docs/gemini-client.md` |
| Sistem artifact (16 tipe) + native tool-calling | `artifacts.py`, `stream_filter.py`, `tools_reminders.py`, `tools_rooms.py` | `Docs/architecture.md` |
| Siklus hidup percakapan/pesan | `conversations.py` | `Docs/conversation.md` |
| Auth & otorisasi | `auth.py`, `resource_policy.py` | `Docs/auth.md` |
| Rate limit & error handling | `usage.py` | `Docs/error-handling.md` |
| File upload/analisis | `chat_pipeline/files.py` (file handling) | `Docs/file-processing.md` |
| Skema database | Supabase | `Docs/database.md` |
| Contoh alur satu turn lengkap | - | `Docs/chat-flow.md` |

## Pipeline Chat Aktif

Jalur streaming (`POST /api/chat/stream`) dipakai halaman `/works` frontend: SSE, native tool-calling (`generate_agentic_stream`), sistem artifact, dan persistensi Supabase. Fitur AI chat mengikuti jalur ini.

Endpoint lama `POST /api/chat-v2` dan `POST /api/chat`, beserta `run_new_chat_pipeline`, dihapus pada 2026-10-07 (Phase 238, keputusan user K2).

Kuota harian chat yang sudah ada memakai `DAILY_TEXT_CALL_LIMIT` (default tetap `200`). Nilai `<= 0` mematikan kuota tanpa query database. Cabang kuota `pro_calls` yang tidak terpakai dihapus; tidak ada kuota atau batas baru untuk TTS, gambar, panjang pesan, maupun resume (keputusan user K3).

## Alur Singkat (jalur streaming, versi padat)

```
Request -> burst guard + kuota harian (usage.py)
        -> router.classify_message() -> RouteResult
        -> context_manager.build_context() -> ContextResult (jendela turn adaptif berbasis token budget + summary)
        -> [jika needs_works_data] rag.retrieve_for_intent() -> RAGResult
        -> prompt_builder.build_prompt() -> {system_instruction, contents}
        -> simpan pesan user
        -> [task_kind==IMAGE_GEN] generate_image()
           [lainnya] generate_agentic_stream(tools=[reminders, rooms]) + ArtifactStreamFilter
        -> parse_artifacts() pada teks terkumpul
        -> simpan pesan assistant (+artifacts+sources+model+route)
        -> SSE: status* -> token* -> artifacts? -> done
```

## 🗺️ Diagram Komponen Lapisan AI

Sumber: tabel komponen di atas, `Backend/ai/chat_pipeline/stream_response.py`, dan dokumen domain masing-masing.

```mermaid
flowchart TD
    REQ["POST /api/chat/stream"] --> AUTH["auth.py get_current_user"]
    AUTH --> USE["usage.py: burst guard + kuota harian"]
    USE --> FIL["chat_pipeline/files.py: unggah / resolve berkas"]
    FIL --> RT["router.py classify_message -> RouteResult"]
    RT --> CTX["context_manager.py build_context"]
    RT -->|"needs_works_data"| RAG["rag.py retrieve_for_intent"]
    CTX --> PB["prompt_builder.py build_prompt (+ response_planner, account_memory)"]
    RAG --> PB
    PB --> KIND{"task_kind"}
    KIND -- "IMAGE_GEN" --> IMG["gemini_client.generate_image"]
    KIND -- "TEXT" --> QG["quality_gate.gated_agentic_stream"]
    QG --> AG["gemini_client.generate_agentic_stream (+ tools reminders / rooms / web / calculate)"]
    AG --> SEG["response_segments / artifacts parser"]
    IMG --> SEG
    SEG --> DB[("conversations.py: simpan pesan assistant")]
    SEG --> SSE["SSE: status, token / segment_*, artifacts, done"]
```

Detail tiap komponen: lihat kolom dokumentasi pada tabel di atas.

> **Aturan:** ubah komponen atau urutan pipeline AI → ubah diagram ini dalam commit yang sama.

Detail tiap panah ada di `Docs/architecture.md` (diagram lengkap) dan `Docs/chat-flow.md` (contoh konkret dengan sequence diagram).

---

*Ditulis ulang jadi dokumen ringkasan/index per audit dokumentasi 2026-09-14 -- versi lama berisi duplikasi detail teknis yang sekarang sudah dipecah ke file masing-masing (routing, context-manager, rag, prompt-engineering, gemini-client) supaya lebih mudah dirawat.*
