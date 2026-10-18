# 📚 RAG (Retrieval-Augmented Generation) Works

> **Catatan Fase 1a (Works):** Supabase, auth (`auth.py`), kuota (`usage.py`), penyapu cloud, `tools_rooms.py`, dan retrieval agenda kelas (`rag.py` beserta intent `REMINDER_QUERY`/`TASK_QUERY`/`CALENDAR_QUERY`) sudah dihapus. Bagian dokumen ini yang menyebutnya adalah catatan sejarah; data kini di SQLite lokal ([database.md](database.md)).

`rag.py` mengambil data dari tabel `reminders` (agenda kampus bersama, lihat `Docs/database.md` grup 4) berdasarkan intent yang sudah diklasifikasikan `router.py`. **Modul ini tidak menyentuh `personal_reminders`** -- itu domain `tools_reminders.py` (native function-calling, lihat `Docs/architecture.md`), sistem yang benar-benar terpisah.

RAG hanya jalan kalau `route.needs_works_data == True`, yaitu intent `REMINDER_QUERY`, `TASK_QUERY`, atau `CALENDAR_QUERY`. Dipanggil di kedua jalur chat lewat `retrieve_for_intent(intent, query, limit, user_id)`.

## 🗺️ Diagram Alur RAG

Sumber: `Backend/ai/rag.py` (`retrieve_for_intent`, `retrieve_*`, `_get_personal_completions`), `rag_time.py`, dan `chat_pipeline/stream_response.py`.

```mermaid
flowchart TD
    R["RouteResult.needs_works_data"] --> Q{"true? (REMINDER / TASK / CALENDAR)"}
    Q -- "tidak" --> NONE["RAGResult kosong, TIDAK query Supabase"]
    Q -- "ya" --> POL{"Intent REMINDER_QUERY?"}
    POL -- "ya" --> AZ{"is_authorized(REMINDERS_POLICY)"}
    AZ -- "tidak" --> E403["HTTP 403"]
    AZ -- "ya" --> RT
    POL -- "tidak" --> RT["rag_time.resolve_time_window(pesan)"]
    RT --> RET["retrieve_reminders / retrieve_tasks / retrieve_calendar (tabel reminders, max 3 x limit)"]
    RET --> VIS["is_reminder_visible + buang yang selesai (reminder_completions per user)"]
    VIS --> OUT["RAGResult(found, data) -> prompt"]
    RET -- "exception" --> EMPTY["RAGResult found=False (turn tetap jalan)"]
```

> **Aturan:** ubah alur retrieval → ubah diagram ini dalam commit yang sama.

## Klien Supabase

`rag.py` menginisialisasi klien Supabase service-role sendiri (`supabase: Client = create_client(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY)`) -- modul lain (`conversations.py`, `auth.py`) mengimpor ulang instance ini (`from rag import supabase`) alih-alih membuat klien baru, jadi `rag.py` secara de-facto jadi titik inisialisasi Supabase untuk seluruh backend meski namanya spesifik "RAG".

## Tiga Fungsi Retrieval

| Fungsi | Intent | Filter | Order | Limit |
|---|---|---|---|---|
| `retrieve_reminders()` | `REMINDER_QUERY` | `at` dalam jendela waktu pesan DAN `is_completed=False` DAN lolos visibilitas | `at` asc | 10 (default) |
| `retrieve_tasks()` | `TASK_QUERY` | sama + `category='tugas'`; yang sudah diselesaikan pengguna dibuang | `at` asc | 10 |
| `retrieve_calendar()` | `CALENDAR_QUERY` | sama seperti reminders (acara dalam jendela, bukan yang terlama sepanjang masa) | `at` asc | 10 |

Kolom yang di-select sama di ketiganya: `id, title, course, category, day_label, date_label, time_label, location, detail, at, is_completed,
visibility_start, visibility_end, republish_until`. Query mengambil hingga `3 x limit` (maks 50) baris, lalu memotong ke `limit` setelah
aturan visibilitas/penyelesaian.

### Jendela waktu (Phase 259, modul `rag_time.py`)
`resolve_time_window(pesan, now)` memakai zona `APP_TIMEZONE` (default `Asia/Jakarta`; zona tidak dikenal → Jakarta → UTC+7):
"hari ini/besok/lusa" = hari kalender (beberapa kata → satu rentang), "minggu ini/depan" = Senin 00:00–Senin berikutnya, selain itu
(termasuk "deadline") = sekarang s.d. 7 hari ke depan. Hari spesifik menang atas minggu. Pencocokan kata utuh ("besokan" bukan "besok").
Parameter `query` yang dikirim `retrieve_for_intent` adalah pesan pengguna dan kini benar-benar dipakai.

### Visibilitas (`is_reminder_visible`)
Sama dengan `isReminderVisible` di frontend (`src/lib/reminders.ts`): sebelum `visibility_start` → tersembunyi; bila `visibility_end` ada →
terlihat hanya sampai batas itu; selain itu terlihat bila `republish_until` belum lewat atau tenggat (`at`) belum lewat. Baris tanpa `at`
terbaca dipertahankan (kolom NOT NULL di database; tidak membuang data yang tidak bisa dinilai).

## Personal Completions

Karena `reminders.is_completed` adalah status GLOBAL (di-set publisher/admin), status "sudah selesai menurut user tertentu" dicek terpisah lewat tabel `reminder_completions`:

```python
def _get_personal_completions(reminder_ids, user_id):
    # WAJIB filter user_id eksplisit -- service-role key bypass RLS
    supabase.table("reminder_completions")
        .select("reminder_id, user_id, category, completed_at")
        .eq("user_id", user_id)
        .in_("reminder_id", reminder_ids)
        .execute()
```

Hasilnya di-merge ke item ketiga jalur sebagai `personal_is_completed`/`personal_completed_at` (Phase 259; prompt menampilkannya). `retrieve_tasks()` juga MEMBUANG tugas yang sudah diselesaikan pengguna karena pertanyaannya "yang belum selesai".

## `RAGResult`

```python
@dataclass
class RAGResult:
    source: Optional[str]   # "reminders" | "tasks" | "calendar" | None
    data: Any
    found: bool
```

## Safety: `retrieve_for_intent()`

```python
def retrieve_for_intent(intent, query=None, limit=10, user_id=None):
    if intent == "REMINDER_QUERY": return retrieve_reminders(...)
    if intent == "TASK_QUERY":     return retrieve_tasks(...)
    if intent == "CALENDAR_QUERY": return retrieve_calendar(...)
    return RAGResult(source=None, data=[], found=False)  # intent lain: TIDAK query apa pun
```

Ini pencegahan kebocoran data yang disengaja -- intent yang tidak dikenal (`GENERAL_KNOWLEDGE`, `CASUAL_CHAT`, dll) TIDAK PERNAH memicu query ke Supabase, jadi model tidak bisa "kebetulan" dapat data Works untuk pertanyaan yang tidak memintanya.

## Error Handling

Semua fungsi retrieval membungkus query dalam `try/except`; kalau gagal, log ke server (`print(f"[RAG] ... failed: {exc}")`) dan return `RAGResult` kosong (`found=False`) -- TIDAK melempar exception ke pemanggil. Konsekuensinya: kegagalan Supabase di RAG tidak pernah menggagalkan seluruh turn chat, user tetap dapat jawaban (tanpa data Works) alih-alih error.

## Otorisasi sebelum RAG

Khusus `REMINDER_QUERY`, `chat_pipeline/stream_response.py` memanggil `is_authorized(REMINDERS_POLICY, current_user)` (lihat `Docs/auth.md`) SEBELUM memanggil `retrieve_for_intent` -- kalau gagal, `HTTPException(403)` dilempar dan RAG tidak pernah jalan. `TASK_QUERY`/`CALENDAR_QUERY` **tidak** ada pengecekan otorisasi tambahan serupa di `main.py` per penelusuran kode saat ini.

---

*Diperbarui per audit dokumentasi 2026-09-14. Isi teknis modul ini sendiri TIDAK banyak berubah dari versi lama dokumen (rag.py memang belum disentuh sepanjang sesi pengembangan artifact/streaming) -- perbaikan utamanya adalah menegaskan bahwa modul ini terpisah dari `personal_reminders`/`tools_reminders.py`, dan referensi endpoint/pipeline yang sudah usang dihapus.*
