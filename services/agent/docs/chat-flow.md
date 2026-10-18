# 🔄 Alur End-to-End: Satu Turn Chat Works

> **Catatan Fase 1a (Works):** Supabase, auth (`auth.py`), kuota (`usage.py`), penyapu cloud, `tools_rooms.py`, dan retrieval agenda kelas (`rag.py` beserta intent `REMINDER_QUERY`/`TASK_QUERY`/`CALENDAR_QUERY`) sudah dihapus. Bagian dokumen ini yang menyebutnya adalah catatan sejarah; data kini di SQLite lokal ([database.md](database.md)).

Contoh konkret: user bertanya **"Apa saja tugas saya untuk besok?"** lewat `/bot`, jalur `POST /api/chat/stream` (jalur produksi aktual -- versi lama dokumen ini memakai `/api/chat-v2`, yang sekarang cuma jalur kompatibilitas, lihat `Docs/architecture.md`).

## Sequence Diagram (akurat per kode saat ini)

```mermaid
sequenceDiagram
    participant User
    participant FE as Frontend (bot.tsx / chat-sse.ts)
    participant API as routers/chat_stream.py: /api/chat/stream
    participant Usage as usage.py
    participant Router as router.py
    participant Ctx as context_manager.py
    participant RAG as rag.py
    participant Prompt as prompt_builder.py
    participant Gemini as generate_agentic_stream
    participant Telemetry as response_telemetry.py
    participant DB as Supabase (conversations/messages)

    User->>FE: "Apa saja tugas saya untuk besok?"
    FE->>API: POST multipart {message, conversation_id, history utk incognito, ...}
    API->>Usage: check_burst_guard() + check_and_increment(text_calls)
    Usage-->>API: OK (belum 429)
    API->>DB: get_or_create_conversation()
    API-->>FE: SSE status: routing
    API->>Router: classify_message() -> intent=TASK_QUERY, complexity=LOW/MEDIUM, model, needs_works_data=true
    API->>Telemetry: record route/model
    API-->>FE: SSE status: context
    API->>DB: get_recent_messages(limit=6)
    API->>Ctx: build_context() -> ContextResult (recent_history apa adanya, TANPA scoring)
    API-->>FE: SSE status: rag
    API->>RAG: retrieve_for_intent(TASK_QUERY) -> query tabel reminders WHERE category='tugas' AND is_completed=false
    RAG-->>API: RAGResult(found=true, data=[...])
    API->>Prompt: build_prompt() -> {system_instruction, contents}
    API->>Telemetry: record ukuran prompt/context
    API->>DB: insert_message(role=user)
    API-->>FE: SSE status: generating
    API->>Gemini: generate_agentic_stream(reminder, room, web, ask-user/open-file bila berlaku)
    Note over Gemini: tidak ada tool call di kasus ini -- RAG sudah cukup
    Gemini-->>API: potongan teks (di-filter ArtifactStreamFilter)
    Gemini-->>Telemetry: model aktual, usage, finish reason, tool/attempt
    API-->>FE: SSE token (berkali-kali)
    API->>API: parse_artifacts() pada teks terkumpul (mis. artifact "table")
    API-->>FE: SSE artifacts (jika ada)
    API-->>FE: SSE status: saving
    API->>DB: insert_message(role=assistant, artifacts, sources, model, route)
    API-->>FE: SSE done {conversation_id, message_id, ...}
    API->>Telemetry: emit satu event final tersanitasi
    FE->>User: Render jawaban + widget artifact
```

## Perbedaan Kunci vs Versi Lama Dokumen Ini

| Aspek | Versi lama | Kenyataan sekarang |
|---|---|---|
| Endpoint | `/api/chat-v2`, JSON sekali balas | `/api/chat/stream`, SSE progresif (`status`→`token`→`artifacts`→`done`) |
| Context | Scoring follow-up/topik | 6 turn terakhir mentah + `running_summary` (lihat `Docs/context-manager.md`) |
| Data tugas | Hanya lewat RAG (`reminders` table) | RAG (`reminders`, agenda BERSAMA) **DAN** native tool-calling (`personal_reminders`, MILIK PRIBADI user) -- dua sumber berbeda tergantung apa yang ditanya |
| Output | Teks polos | Teks + artifact terstruktur (table/carousel/dll, lihat `Docs/architecture.md`) |
| Persistensi | localStorage frontend | `conversations`/`messages` Supabase |
| Model | Selalu Flash | LOW/MEDIUM memakai `gemini-3.1-flash-lite`; HIGH memakai `gemini-3.5-flash-lite` (mapping aktif, belum keputusan benchmark final) |
| Observability | Tidak ada metadata lifecycle terstruktur | Satu telemetry event tersanitasi per request: model aktual, usage, finish reason, attempt/tool/parser/interruption, durasi, status |

## State Diagram: Personal Reminder (lewat native tool-calling)

Berbeda dari `reminders` (agenda kampus, status `is_completed` global), `personal_reminders` (lihat `Docs/database.md`) statusnya sepenuhnya dikontrol lewat approval action:

```mermaid
stateDiagram-v2
    [*] --> Diusulkan: Model panggil create_personal_reminder (staged, BELUM tersimpan)
    Diusulkan --> Tersimpan: User approve lewat /api/chat/action-response
    Diusulkan --> Dibatalkan: User reject
    Tersimpan --> Selesai: complete_personal_reminder (via chat) atau UI biasa
    Tersimpan --> Dihapus: delete_personal_reminder (via chat, juga staged+approval)
    Dibatalkan --> [*]
    Selesai --> [*]
    Dihapus --> [*]
```

Semua operasi TULIS (`create`/`update`/`complete`/`delete`) via chat AI **selalu** lewat staging + approval -- tidak ada mutasi langsung dari satu panggilan tool. Ini beda dari `POST /api/reminders/quick-create` (lihat `Docs/conversation.md`), yang memang sengaja skip approval karena user sendiri yang memicu (bukan proposal AI).

---

*Disinkronkan kembali dengan pipeline dan telemetry aktif pada 2026-09-22 dalam Product Phase 2.*

> **Phase 5 (2026-09-25):** langkah routing menghasilkan kelas tugas + model + anggaran output dari registry (bukan panjang teks); rollback lewat `AI_ROUTING_MODE=legacy`. Lihat `Docs/routing.md`.

## Phase 282-FE2 — kartu kembali setelah navigasi/reload

Restore tree memakai endpoint server, bukan SELECT state privat dari klien. Pending valid ditautkan ke parent user pada active path, bukan pesan terakhir berdasarkan waktu. Pending legacy/off-path/live lease tidak ditampilkan. Resume memeriksa path lagi sebelum klaim; cabang berubah ->409 dan checkpoint tetap ada. Card metadata dibatasi; provider hanya dipanggil setelah user menjawab dan klaim lolos.

~~~mermaid
flowchart TD
  L[Load atau switch tree conversation] --> G[Authenticated pending-question GET]
  G -->|valid active path| Q[Ask user card pada parent]
  G -->|null| N[Tidak restore kartu]
  G -->|storage error| E[Reload tanpa fallback legacy]
  Q --> U[User menjawab]
  U --> V[Server memverifikasi ulang path]
  V -->|valid| S[Claim dan resume SSE existing]
  V -->|changed| C[409 kartu perlu reload]
~~~
