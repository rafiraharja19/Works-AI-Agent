# 🧭 Routing Engine Works

> **Catatan Fase 1a (Works):** Supabase, auth (`auth.py`), kuota (`usage.py`), penyapu cloud, `tools_rooms.py`, dan retrieval agenda kelas (`rag.py` beserta intent `REMINDER_QUERY`/`TASK_QUERY`/`CALENDAR_QUERY`) sudah dihapus. Bagian dokumen ini yang menyebutnya adalah catatan sejarah; data kini di SQLite lokal ([database.md](database.md)).

`router.py` mengklasifikasikan tiap pesan user SEBELUM dikirim ke Gemini, menghasilkan `RouteResult` (dataclass di `schemas.py`):

```python
@dataclass
class RouteResult:
    intent: str            # REMINDER_QUERY, TASK_QUERY, CALENDAR_QUERY, FILE_ANALYSIS, CASUAL_CHAT, GENERAL_KNOWLEDGE
    complexity: str         # LOW, MEDIUM, HIGH
    needs_works_data: bool  # True jika RAG harus jalan
    model: str              # model Gemini hasil model_registry.decide() (mode legacy: select_model(complexity))
    task_kind: str = "TEXT" # TEXT (default) | IMAGE_GEN | TTS
    # opsional (schemas.py): task_class, route_reason, routing_mode, route_status, response_profile, max_output_tokens,
    # fallback_model, fallback_verified, gate_level, gate_reasons, task_risk, needs_calculation, currentness, prefers_brief
```

Dipanggil sekali per turn lewat `classify_message(message, has_file, file_count, prefers_brief)` di jalur `/api/chat/stream` (satu-satunya jalur chat; `/api/chat-v2` dan `/api/chat` dihapus 2026-10-07, Phase 238). Di mode registry, `classify_message` juga menghitung `gate_level`/`gate_reasons` lewat `classify_gate` (Phase 6; lihat `Docs/quality-gate.md`).

## 🗺️ Diagram Alur Routing

Sumber: `Backend/ai/router.py` (`classify_message` ±490, `classify_intent`, `classify_task_kind`, `classify_complexity`) dan `model_registry.py`. Urutan kelas tugas: lihat §4.

```mermaid
flowchart TD
    M["Pesan user (+ has_file, file_count)"] --> CM["classify_message()"]
    CM --> TK{"classify_task_kind"}
    TK -- "IMAGE_GEN" --> IMG["generate_image() + upload Storage"]
    TK -- "TEXT (atau IMAGE_GEN yang berisi kata kunci visual terstruktur)" --> INT["classify_intent (kata kunci, berhenti di match pertama)"]
    INT --> I1{"Intent"}
    I1 -- "REMINDER / TASK / CALENDAR" --> RAG["needs_works_data = true -> rag.py"]
    I1 -- "FILE_ANALYSIS / CASUAL / GENERAL" --> NR["tanpa RAG"]
    RAG & NR --> CX["classify_complexity LOW/MEDIUM/HIGH"]
    CX --> TP["TaskProfile -> kelas tugas (works_data > high_risk > current_web > ... > simple_stable)"]
    TP --> REG{"routing_mode(): kohort legacy (rollout) atau AI_ROUTING_MODE"}
    REG -- "registry (default)" --> MR["model_registry.ROUTING_TABLE -> model, fallback, anggaran output"]
    REG -- "legacy" --> LG["select_model(complexity) + legacy_fallback"]
    MR --> GT["classify_gate -> gate_level"] --> RR["RouteResult"]
    LG --> RR
```

> **Aturan:** ubah alur router/registry → ubah diagram ini dalam commit yang sama.

## 1. Intent Classification (`classify_intent`)

Keyword-based, urutan pengecekan (berhenti di match pertama):

| Intent | Keyword set | Memicu RAG? |
|---|---|---|
| `REMINDER_QUERY` | `REMINDER_KEYWORDS`: agenda, jadwal, deadline, tenggat, acara, besok, hari ini, minggu ini, minggu depan | Ya |
| `TASK_QUERY` | `TASK_KEYWORDS`: tugas, assignment, dikumpulkan, kumpulkan, belum selesai, submission | Ya |
| `CALENDAR_QUERY` | `CALENDAR_KEYWORDS`: kalender, calendar, jadwal kuliah, schedule | Ya |
| `FILE_ANALYSIS` | butuh `has_file=True` DAN `FILE_KEYWORDS` (analisis file, baca file, dokumen ini, dll) | Tidak |
| `CASUAL_CHAT` | `CASUAL_KEYWORDS`: halo, hai, terima kasih, selamat pagi, dll | Tidak |
| `GENERAL_KNOWLEDGE` | default, atau match `ACADEMIC_KEYWORDS` (jelaskan, apa itu, teori, dll) | Tidak |

`WORKS_INTENTS = {REMINDER_QUERY, TASK_QUERY, CALENDAR_QUERY}` -- hanya tiga ini yang men-trigger `rag.py`.

Catatan kode (`classify_intent`, diverifikasi 2026-10-08): ketiga intent Works hanya dicek pada bagian instruksi pesan (`instruction_part`) dan hanya bila `is_works_data_request` benar; bila bukan permintaan data Works, teks itu dikosongkan sehingga klasifikasi lanjut ke FILE/CASUAL/GENERAL. `REMINDER_QUERY` juga cocok lewat `_REMINDER_MANAGEMENT_RE` (pengelolaan pengingat), bukan hanya kata kunci. Pesan kosong → `GENERAL_KNOWLEDGE`.

## 2. Task Kind Classification (`classify_task_kind`) -- terpisah dari intent

```python
IMAGE_GEN_KEYWORDS = {"buatkan gambar", "buat gambar", "gambarkan", "buat ilustrasi", "buatkan ilustrasi", "buat poster", "buatkan poster", "generate image", "create image", "buat desain"}
TTS_KEYWORDS = {"bacakan", "bacakan ini", "baca dengan suara", "ucapkan ini", "suarakan", "read this aloud"}
```

- `IMAGE_GEN` hanya bila kata kunci gambar cocok DAN tidak ada kata kunci visual terstruktur (`STRUCTURED_VISUAL_KEYWORDS`, mis. diagram/tabel); bila ada, hasilnya `TEXT`.
- `IMAGE_GEN` → jalur `/api/chat/stream` melompat ke `generate_image()` + upload Storage, hasilnya `ImageArtifact` (bukan lewat Gemini text generation biasa).
- `TTS` → diklasifikasikan tapi **tidak diverifikasi dipakai** oleh `_stream_chat_response` (hanya `IMAGE_GEN` yang dicek eksplisit di `chat_pipeline/stream_response.py`). Konversi teks-ke-suara yang benar-benar jalan ada di endpoint terpisah `POST /api/tts`, dipanggil langsung oleh frontend, tidak lewat routing ini.
- `TRANSCRIBE` disebut di docstring sebagai rencana masa depan, belum diimplementasikan (`mime-type` file audio belum tersedia di signature `classify_message`).

## 3. Complexity Classification (`classify_complexity`)

```python
def classify_complexity(message, intent, has_file=False):
    if intent == "FILE_ANALYSIS":
        return "MEDIUM"
    if intent in WORKS_INTENTS:          # REMINDER/TASK/CALENDAR
        return "LOW" if len(text.split()) <= 12 else "MEDIUM"
    if intent == "CASUAL_CHAT":
        return "LOW"
    word_count = len(text.split())        # GENERAL_KNOWLEDGE & sisanya
    if word_count >= 30: return "HIGH"
    if word_count >= 15: return "MEDIUM"
    return "LOW"
```

## 4. Model Selection -- Phase 5 (registry berbasis bukti)

Sejak Phase 5, model TIDAK lagi ditentukan panjang teks. `classify_message()` membentuk `TaskProfile`
(`response_profile.py`) dari sinyal risiko, currentness, kalkulasi, berkas, ambiguitas, dan permintaan ringkas/rinci,
memetakannya ke salah satu kelas Phase 4, lalu mengambil model dari `model_registry.ROUTING_TABLE`.
`RouteResult` kini juga membawa `task_class`, `route_reason`, `routing_mode`, `route_status`, `response_profile`,
`max_output_tokens`, `fallback_model`, dan `fallback_verified` (semua opsional).

Prioritas kelas (berhenti di yang pertama cocok): `works_data` -> `high_risk` -> `current_web` (bukan bila ada berkas)
-> `multi_source_ambiguity` (>= 2 berkas, ambiguitas, permintaan kurang spesifik, sinyal konflik/instruksi menimpa)
-> `calculation` (mengalahkan berkas: irisan model layak adalah 3.1) -> `file_extraction` -> `long_format_artifact`
-> `complex_stable` (rinci/HIGH/>= 3 subpertanyaan/perbandingan-analisis-tutorial-kode) -> `simple_stable`.

| Kelas | Primer | Fallback | Status | Dasar (`.orchestration/phase-103.md`) |
|---|---|---|---|---|
| calculation | gemini-3.1-flash-lite | 3.5 (tidak terverifikasi) | APPROVED | 3.1 layak; 3.5 ditolak (NPV critical) |
| simple_stable | 3.1 | 3.5 | APPROVED | keduanya layak; lulus 21/24 vs 18/24 |
| complex_stable | 3.1 | 3.5 | APPROVED | keduanya layak; 19/24 vs 18/24 |
| file_extraction | gemini-3.5-flash-lite | 3.1 | APPROVED | keduanya layak; 24/24 vs 18/24 |
| long_format_artifact | 3.5 | 3.1 | APPROVED | keduanya layak; 24/24 vs 23/24 |
| multi_source_ambiguity | 3.5 | 3.1 (tidak terverifikasi) | APPROVED | 3.5 layak; 3.1 ditolak (AM-005) |
| high_risk | 3.5 | 3.1 | APPROVED (sementara) | 2026-09-26 pipeline penuh: 3.5 lolos 23/24, 0 critical, nilai buta Claude 4,40; 3.1 ditolak (3 critical). Hitungan eksplisit (hitung/NPV/bunga) tetap ke 3.1 karena 3.5 ditolak untuk calculation. Verifikasi ulang Codex tertunda |
| current_web | 3.5 | 3.1 | UNAPPROVED_DEFAULT | kedua model BLOCKED; critical 1 vs 3 pada planner 3.14.0 |
| works_data | 3.1 | 3.5 | UNBENCHMARKED_DEFAULT | di luar korpus Phase 4 |

Status `UNAPPROVED_DEFAULT` berarti TIDAK ada bukti kelayakan; pemetaan dipertahankan hanya agar ada model
yang menjawab, dan jawaban kelas ini harus melewati quality gate (Phase 6). Bukti kelas nonweb selain
calculation/high_risk/current_web dinilai Claude (keputusan pengguna 2026-09-25) dan disarankan diverifikasi
ulang oleh Codex.

**Anggaran output** (`model_registry.OUTPUT_BUDGET_TOKENS`, batas model 65.536 token dari
`https://ai.google.dev/gemini-api/docs/models/gemini-3.1-flash-lite` (2026-07-21) dan `.../gemini-3.5-flash-lite`
(2026-07-30)): `compact` 2.048, `standard` 8.192, `deep` 16.384 (Phase 144, 2026-10-01: standard/deep dilonggarkan 2x untuk jawaban lengkap berlapis; angka lama 4.096/8.192 mengukur gaya ringkas). Dasar: 450 sampel benchmark berakhir `STOP`,
keluaran maksimum 2.677 token. `compact` HANYA untuk mode ringkas (permintaan ringkas eksplisit, chip "Lebih sederhana", obrolan santai, kebiasaan ringkas terpelajar `prefers_brief`; `simple_stable` kini `standard`);
`deep` untuk rinci eksplisit, kompleks, multi-berkas, atau dokumen; risiko tinggi tidak pernah `compact`.

**Rollback**: set `AI_ROUTING_MODE=legacy`, atau request masuk kohort legacy (`rollout.is_legacy_request()`, Phase 12; dicek lebih dulu di `model_registry.routing_mode()` sehingga mengalahkan flag). Mode legacy memakai `select_model(complexity)` (`model_registry.LEGACY_ROUTE`: `HIGH`->3.5, selain itu 3.1) tanpa anggaran output registry, dengan satu fallback dari `legacy_fallback(model)` (`fallback_verified=False`). Default `registry`. Telemetry mencatat `routing.{mode,task_class,reason,status,
response_profile,max_output_tokens,fallback_model}` dan hash SHA-256 (16 hex) system instruction.

Cabang kuota `pro_calls` untuk `gemini-3.1-pro-preview` sudah tidak ada di kode; model Pro tidak terdaftar di
registry sehingga tidak terjangkau.

## 🔀 Routing dan Tool-Calling -- bukan lagi "belum diimplementasikan"

Versi lama dokumen ini menyebut "Tool/Function Routing... belum menjadi bagian dari implementasi saat ini." Ini **sudah tidak benar**: jalur `/api/chat/stream` memanggil `generate_agentic_stream()` dengan reminder, room, dan web-search tools; `ask_user_question` ditambahkan pada mode non-incognito, sedangkan `open_file` ditambahkan bila percakapan mempunyai file tersimpan. Router TIDAK menentukan apakah tool-calling aktif. Router hanya menentukan model + apakah RAG dijalankan. Lihat `Docs/architecture.md` bagian "Native Function-Calling" untuk detail lengkap.

## 📋 Tanggung Jawab Router

Router **bertanggung jawab** atas: intent, task_kind, complexity, kebutuhan RAG, pemilihan model.

Router **tidak bertanggung jawab** atas: UI, penyimpanan database, pembuatan response AI, tool-calling (aktif/tidaknya ditentukan hardcoded di `chat_pipeline/stream_response.py`, bukan oleh hasil routing), file cleanup, autentikasi.

---

*Dikoreksi terhadap `router.py` dan `model_registry.py` pada 2026-10-08 (jalur lama dihapus, kohort legacy, gate, pengecualian IMAGE_GEN). Disinkronkan sebelumnya pada 2026-09-22 dalam Product Phase 2. Mapping ini akan dievaluasi, bukan diasumsikan final, pada Phase 4–5.*
