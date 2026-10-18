> Catatan sejarah (Works Fase 1a): dokumen ini menggambarkan database Postgres/Supabase chatbot sumber. Works memakai SQLite lokal; lihat [../database.md](../database.md).

# 🗄️ Database Works (Supabase)

Skema live diambil langsung dari project Supabase (`mcp__supabase__list_tables`) per audit 2026-09-14 -- bukan dari file migrasi lokal, karena migrasi lokal dan live **bisa berbeda** (lihat catatan di bagian bawah). Backend selalu memakai **service-role key** (`rag.py: supabase`, `auth.py: supabase_auth`) -- RLS ada di tiap tabel sebagai lapisan pertahanan kalau suatu saat diakses lewat anon/authenticated key, tapi backend sendiri WAJIB filter `user_id` eksplisit di kode karena service-role melewati RLS.

## 🗺️ Diagram Relasi (ERD)

Relasi = foreign key formal pada `apps/ui/src/lib/db/database.types.ts` (`Relationships`, dicek 2026-10-08). Hanya kolom kunci yang ditampilkan; kolom lengkap ada di tabel di bawah. Kolom `user_id` merujuk `auth.users` (tidak digambar). `ai_response_feedback.message_id` bertipe text dan BUKAN FK.

```mermaid
erDiagram
    conversations ||--o{ messages : "conversation_id"
    conversations ||--o{ pending_tool_calls : "conversation_id"
    pending_tool_calls ||--o{ pending_tool_call_receipts : "generation + attempt"
    conversations ||--o{ pending_tool_call_receipts : "conversation_id"
    conversations ||--o{ chat_files : "conversation_id"
    messages ||--o{ chat_files : "message_id"
    messages ||--o{ pending_tool_call_receipts : "message_id"
    messages ||--o{ action_decisions : "message_id"
    conversations ||--o{ account_preferences : "source conversation"
    messages ||--o{ account_preferences : "source_message_id"
    reminders ||--o{ agenda_reminders : "reminder_id"
    reminders ||--o{ agenda_comments : "reminder_id"
    reminders ||--o{ reminder_completions : "reminder_id"
    reminders ||--o{ task_submissions : "reminder_id"
    profiles ||--o{ room_members : "user_id"
    rooms ||--o{ room_members : "room_id"
    rooms ||--o{ tasks : "room_id"
    profiles ||--o{ tasks : "FK ke profiles"
    rooms ||--o{ activities : "room_id"
    rooms ||--o{ chat_messages : "room_id"
    tasks ||--o{ task_progress : "task_id"
    tasks ||--o{ task_progress_history : "task_id"
    tasks ||--o{ task_attachments : "task_id"
    tasks ||--o{ room_task_submissions : "task_id"
    conversations {
        string id PK
        string user_id
        text title
        text running_summary
    }
    messages {
        string id PK
        string conversation_id FK
        text role
        jsonb artifacts
    }
    rooms {
        string id PK
        text access_code
        string created_by
    }
    tasks {
        string id PK
        string room_id FK
        text type
    }
    reminders {
        string id PK
        string at
        tsvector search_vector
    }
```

> **Aturan:** migrasi yang menambah/menghapus tabel atau foreign key → ubah ERD ini (dan tabel di bawah) dalam commit yang sama.

## 🗂️ Kelompok Tabel

### 1. Identitas & Role

| Tabel | Kolom kunci | Dipakai oleh |
|---|---|---|
| `profiles` | `id` (FK ke `auth.users`), `full_name`, `nim`, `major`, `avatar_url`, `whatsapp_number`, `email` | Frontend (`auth-context.tsx`) |
| `user_roles` | `user_id`, `role` (enum `app_role`: `admin`\|`student`\|`developer`), `name` | `auth.py: get_current_user()` |

### 2. Chat AI (`/api/chat/stream`) -- **belum ada di dokumentasi versi lama**

| Tabel | Kolom kunci | Catatan |
|---|---|---|
| `conversations` | `id`, `user_id`, `title`, `archived`, `running_summary`, `summary_upto`, `last_message_at` | `archived`: dipulihkan (`false`) oleh backend hanya saat pesan PENGGUNA baru disimpan (`conversations.unarchive_conversation`, Phase 284); jawaban asisten, status, dan judul tidak mengubahnya. `running_summary`/`summary_upto` dipakai `context_manager.py`/`prompt_builder.py` (lihat `Docs/context-manager.md`) -- BUKAN riwayat penuh, hanya ringkasan |
| `messages` | `id`, `conversation_id`, `role` (CHECK `user`\|`assistant`), `content`, `artifacts` (jsonb array), `stages` (jsonb), `image_url`, `attachments` (jsonb), `model`, `route`, `sources` (jsonb) | `conversations.py`. Kolom `artifacts` di-set lewat migrasi `rename_messages_artifact_to_artifacts` (semula `artifact` singular) |
| `ai_usage` | PK komposit (`user_id`, `day`), `text_calls`, `pro_calls`, `image_calls`, `tts_calls` | `usage.py: check_and_increment()`/`check_burst_guard()` -- rate limit harian per user per kategori panggilan |
| `pending_tool_call_receipts` | PK (`pending_id`, `attempt_id`), `user_id`, `conversation_id`, `message_id`, `response` | Receipt hasil finalisasi `ask_user_question`; hanya `service_role`, untuk replay retry sesudah commit tanpa provider kedua. Delta R06 `20261011120000` menormalkan field array JSON opsional bernilai `null` menjadi SQL `NULL` sebelum RPC menyisipkan pesan, agar constraint array tetap terpenuhi. |

### 3. Personal Reminders (native tool-calling) -- **belum ada di dokumentasi versi lama**

| Tabel | Kolom kunci |
|---|---|
| `personal_reminders` | `id`, `user_id`, `title`, `detail`, `category`, `due_at`, `is_completed`, `completed_at`, `priority` (CHECK `low`\|`medium`\|`high`), `recurrence` (CHECK `none`\|`daily`\|`weekly`\|`monthly`), `tags` (text[]) |

Ini **terpisah total** dari `reminders` (grup 4 di bawah). `personal_reminders` murni milik satu user, dibaca/ditulis lewat `tools_reminders.py` (native function-calling Gemini di jalur `/api/chat/stream`) atau langsung via `POST /api/reminders/quick-create`. Tidak pernah disentuh oleh `rag.py`.

### 4. Agenda Kampus / Reminders Bersama (RAG) -- tabel lama, masih aktif dipakai

| Tabel | Kolom kunci |
|---|---|
| `reminders` | `id`, `title`, `course`, `category`, `day_label`/`date_label`/`time_label`, `location`(_url), `detail`, `at`, `is_completed`, `is_due_tomorrow`, `allow_submission`, `requires_file_submission`, `attachment_url`/`name`, `visibility_start`/`end`, `republish_until`, `created_by`(_name/_role/_whatsapp), `search_vector` (tsvector, full-text), `recurrence_rule`/`interval`/`until`/`group_id` |
| `agenda_reminders` | `reminder_id` (FK), `offset_days`/`hours`/`minutes`, `trigger_at` |
| `agenda_comments` | `reminder_id` (FK), `user_id`, `author_name`/`avatar`, `content` |
| `reminder_completions` | `reminder_id` (FK), `user_id`, `category`, `completed_at` -- status selesai PER USER, terpisah dari `reminders.is_completed` (status global) |
| `task_submissions` | `reminder_id` (FK), `user_id`, `student_name`, `file_name`/`size`/`path` -- **0 baris live, tidak diverifikasi masih dipakai aktif** |

Ini tabel yang dibaca `rag.py` (`retrieve_reminders`/`retrieve_tasks`/`retrieve_calendar`) ketika `router.py` mengklasifikasikan intent sebagai `REMINDER_QUERY`/`TASK_QUERY`/`CALENDAR_QUERY`. Konsep "agenda kampus" ini didorong oleh Admin/publisher (`created_by_role`), bukan personal seperti grup 3.

### 5. Rooms / Kelas -- **belum ada di dokumentasi versi lama sama sekali**

| Tabel | Kolom kunci |
|---|---|
| `rooms` | `id`, `name`, `description`, `course_name`, `access_code` (CHECK 4 digit), `color_accent`, `created_by`, `teacher_name` |
| `room_members` | `room_id` (FK), `user_id` (FK ke `profiles` DAN `auth.users`) |
| `tasks` | `id`, `room_id` (FK), `title`, `description`, `due_date`, `due_time`, `type` (CHECK: `tugas`\|`ujian`\|`kompetisi`\|`seminar`\|`pertanyaan`\|`materi`\|`acara`\|`pengumuman`), `allow_submission`, `course`, `location`(_url), `created_by` |
| `task_progress` | `task_id` (FK), `user_id`, `status` (CHECK `in_progress`\|`completed`), `completed_at` |
| `task_progress_history` | `task_id`, `user_id`, `old_status`, `new_status`, `changed_at` -- audit trail perubahan status |
| `task_attachments` | `task_id` (FK), `uploaded_by`, `file_name`, `file_size`, `storage_path` (unique) |
| `room_task_submissions` | `task_id` (FK), `user_id`, `file_name`, `file_size` (CHECK `> 0`), `storage_path` (unique), `finalized_at` |

Ini fondasi fitur "kelas/room" (route `/room/$roomId` di frontend). Dibaca oleh `tools_rooms.py` (native function-calling, read-only: `list_my_rooms`, `list_room_tasks`, `list_room_task_progress`, `list_room_submissions`). **Tidak ada tool tulis** untuk rooms lewat chat AI -- pembuatan room/task/submission terjadi lewat UI biasa (query langsung Supabase dari frontend), bukan lewat backend AI.

### 5b. Tabel pendukung (diperbarui 2026-10-07; sumber: migrasi di repo `docs/reference`)

| Tabel | Kolom kunci | Catatan |
|---|---|---|
| `pending_tool_calls` | `id`, `user_id`, `conversation_id`, `tool_name`, `state` (jsonb) | state jeda `ask_user_question`; ditulis/diklaim backend (`pending_tool_calls.py`); kolom `questions` (jsonb, daftar pertanyaan untuk kartu; Phase 271) diisi backend. Klien: DELETE miliknya + SELECT kolom `id, conversation_id, tool_name, questions, created_at` saja — `state` TIDAK terbaca klien (migrasi `20261008110000`, setelah backend/frontend baru live); INSERT/UPDATE klien dicabut sejak migrasi 235 (diterapkan di produksi 2026-10-08). Phase 284 (migrasi `20261008130000`): `status` (`pending`/`running`, default `pending`), `attempt_id`, `lease_expires_at` untuk klaim tahan gagal; kolom ini tidak terbaca klien |
| `action_decisions` | PK `(message_id, op_id)`, `user_id`, `decision` (`approve`\|`reject`), `status` (`pending`\|`applied`\|`rejected`\|`failed`), `detail` | keputusan approve/reject per operasi artifact `action`; klaim idempoten oleh `action_decisions.py` (migrasi 246); klien hanya SELECT |
| `chat_files` | `user_id`, `conversation_id`, `message_id`, `name`, `size`, `storage_path`, `status` (`stored`\|`expired`\|`deleted`), `expires_at` | lampiran chat di bucket privat `chat-uploads`; `chat_files_sweeper.py` |
| `storage_cleanup_queue` | `bucket_id`, `storage_path` (unik bersama bucket), `reason`, `attempts`, `last_error` | antrean blob yatim; diisi trigger saat baris `chat_files` terhapus (migrasi 262); dikuras penyapu backend |
| `sweeper_leases` | `name` (PK), `holder`, `expires_at` | lease penyapu antar-worker (Phase 273); hanya service_role; RPC `try_acquire_sweeper_lease(name, holder, ttl)` mengembalikan boolean (tabel lease, bukan advisory lock, karena pool PostgREST) |
| `account_preferences` | `user_id`, `preference_key`, `preference_value` (jsonb), `source_message_id` | memori akun (`account_memory.py`) |
| `visual_events` | `user_id`, `message_id`, event penggunaan visual tanpa isi pesan | telemetri UI |
| `room_join_attempts` | `user_id`, percobaan kode room gagal | pembatas RPC `join_room_by_code` (migrasi 240); tidak diakses klien |

Bucket Storage: `chat-uploads` (lampiran chat), `ai-generated` (gambar AI; path `<user_id>/<conversation_id|incognito>/<uuid>.png`),
`task-attachments`, `room-task-submissions`, `agenda-attachments`, `avatars`, `task-submissions`. Fungsi RPC penting:
`join_room_by_code(p_code)` (satu-satunya jalan bergabung ke room), `search_messages`, `shared_room_member_identities`.
Tabel yang dapat ditulis klien dan batas kepercayaannya: [security-model.md](security-model.md).

### 6. Lain-lain

| Tabel | Catatan |
|---|---|
| `ai_response_feedback` | `user_id`, `message_id` (text, bukan FK), `feedback` (CHECK `like`\|`dislike`), `comment` -- thumbs up/down di UI chat |
| `feedback` | `user_id`, `message`, `page_url`, `user_agent`, `email_sent` -- form feedback umum (bukan spesifik AI) |
| `course_units` | `name`, `created_by` -- unit mata kuliah, hubungan ke fitur lain **tidak diverifikasi** |
| `activities` | `room_id`, `user_id`, `content` -- **0 baris live, tidak diverifikasi dipakai aktif** |
| `chat_messages` | `room_id`, `user_id`, `content` -- **0 baris live, kemungkinan sisa fitur chat-per-room yang tidak jadi dipakai (superseded oleh `conversations`/`messages` global); tidak diverifikasi** |

## ⚠️ Status migrasi lokal vs live

Repo `docs/reference` (`supabase/migrations/`) adalah *source of truth* yang DIMAKSUDKAN, tapi migrasi baru **tidak otomatis ter-apply** ke project Supabase live -- harus dijalankan manual (`mcp__supabase__apply_migration` atau `supabase db push`). Ini pernah menyebabkan bug nyata (kolom `messages.artifacts` belum ada di live padahal migrasinya sudah ada di repo, lihat riwayat commit `rename_messages_artifact_to_artifacts`). **Selalu cek `mcp__supabase__list_migrations` vs isi folder migrasi sebelum asumsi sebuah migrasi sudah aktif.** Per audit ini, migrasi `webapp_storage` (tabel penyimpanan artifact `web-app`, lihat memori proyek "Grup E") sudah ada sebagai file tapi **belum diterapkan ke live** -- diblokir Auto Mode classifier saat dicoba, menunggu approval manual pemilik project.

## 🔐 Row Level Security

Semua tabel `public.*` di atas punya `rls_enabled: true`. Backend TIDAK terpengaruh RLS ini (service-role key), tapi RLS tetap jadi lapisan keamanan wajib untuk akses langsung dari frontend (anon/authenticated key via `@supabase/ssr`). Pola standar tiap migrasi baru: `ENABLE ROW LEVEL SECURITY` + policy per operasi (`SELECT`/`INSERT`/`UPDATE`/`DELETE`) yang membandingkan `user_id = auth.uid()` -- lihat contoh di `personal_reminders.sql`/`webapp_storage.sql` di repo database.

---

*Dokumen ini ditulis ulang total per audit dokumentasi 2026-09-14 berdasarkan skema live Supabase (`mcp__supabase__list_tables`), bukan asumsi dari kode retrieval saja -- versi sebelumnya hanya mendaftar 6 tabel dan tidak menyebut `personal_reminders`, `conversations`/`messages`, atau seluruh grup Rooms.*
# Phase 292 — relasi pohon percakapan

`messages` memiliki `parent_id` dan unique `(id, conversation_id)`. FK `(parent_id, conversation_id)` menunjuk pasangan yang sama dengan `ON DELETE CASCADE`; `conversations.active_leaf_id` memakai FK komposit ke pesan dengan `ON DELETE SET NULL`. `summary_leaf_id` menandai leaf yang dicakup `running_summary`.

# Phase 293 — `research_jobs`

`research_jobs` adalah state tahan-restart untuk riset bertahap. Ia berelasi ke `conversations` dengan cascade, menyimpan ID pengguna eksplisit, `idempotency_key` unik per pengguna, checkpoint/progress/budget JSON, permintaan cancel, lease owner/expiry/heartbeat, serta token `fence` yang naik setiap claim. `result_message_id` kosong sampai Phase 294 menyimpan hasil pada jalur aktif. Delta R06 `20261011123000` menyamakan constraint serta RPC create/claim/heartbeat/checkpoint/finish dengan seluruh state durable Phase 294: `planning`, `searching`, `reading`, `noting`, `reconciling`, `synthesizing`, `quality`, dan `persisting`. Delta `20261011124500` membuat job `cancel_requested` tetap dapat diklaim lebih dahulu agar worker menutupnya `cancelled` tanpa menjalankan tahap.

RLS hanya memberi pemilik `SELECT`; browser tidak mendapat INSERT/UPDATE/DELETE. Backend service-role tetap memfilter `user_id`. Fungsi SECURITY DEFINER dengan `search_path=''` dan EXECUTE khusus `service_role` adalah satu-satunya kontrak worker untuk claim, heartbeat, checkpoint, dan finish. False atau galat berarti fence kalah/tidak tersedia dan worker berhenti.

```mermaid
erDiagram
  CONVERSATIONS ||--o{ RESEARCH_JOBS : "conversation_id cascade"
  MESSAGES o|--o| RESEARCH_JOBS : "request/result message"
  AUTH_USERS ||--o{ RESEARCH_JOBS : "user_id"
  RESEARCH_JOBS {
    uuid id PK
    uuid user_id
    uuid conversation_id FK
    text idempotency_key
    text status
    bigint fence
    timestamptz lease_expires_at
    jsonb checkpoint
    jsonb budget
  }
```

```mermaid
erDiagram
  CONVERSATIONS ||--o{ MESSAGES : "conversation_id"
  MESSAGES ||--o{ MESSAGES : "parent_id + conversation_id"
  CONVERSATIONS }o--o| MESSAGES : "active_leaf_id + id"
```

## Phase 283-FE — query discovery read-only

Tidak ada perubahan schema/migrasi/RPC. `ResearchJobsRepository.list_owned(conversation_id,user_id)` memakai dua SELECT `research_jobs`, keduanya menyaring `user_id` dan `conversation_id`, lalu status, `order(created_at DESC)` dan limit 4/1 (aktif/terminal). Router lebih dulu memverifikasi `conversations.id + user_id`. Indeks existing user/created_at tetap dipakai; performa/explain produksi belum diuji. Discovery tidak menyentuh lease, checkpoint, atau active_leaf.

```mermaid
flowchart LR
  T[Bearer tervalidasi] --> C[conversations id + user_id]
  C --> A[research_jobs owner + conversation + active limit 4]
  C --> D[research_jobs owner + conversation + terminal limit 1]
  A --> M[Merge sort created_at DESC max 5]
  D --> M
```

Job yang selesai di antara SELECT aktif dan terminal dideduplikasi berdasarkan ID; snapshot terminal terakhir menang sehingga UI tidak menerima dua state job yang sama.

## Phase 282-FE2 — pembacaan pending terikat jalur

Tidak ada tabel/kolom/migrasi/RPC baru. load_conversation_pending_question membaca kolom existing id,conversation_id,tool_name,questions,state,status,lease_expires_at dengan filter user_id AND conversation_id dan limit1 (UNIQUE conversation_id existing). State/status/lease hanya untuk validasi server; respons API tidak memuatnya. Ownership conversation dibaca sebelum query pending; active path memakai RPC conversation_active_path existing. Schema pending lease yang tidak tersedia menyebabkan503 discovery; tidak mencoba DELETE atau fallback legacy dari endpoint read-only ini. Resume legacy tetap menggunakan helper claim existing.

Claim tree juga menyertakan filter atomik conversation_id serta state->>tree_parent_id dan state->>tree_expected_leaf_id (UPDATE lease maupun fallback DELETE). Upsert checkpoint pada binding lain antara load dan claim tidak tersentuh; helper mendeteksi perbedaan dan mengembalikan409 pending_branch_changed tanpa release/delete checkpoint baru. Pembacaan cabang dan klaim tetap bukan satu transaksi; CAS finalisasi existing melindungi perpindahan cabang setelah validasi.

Batas checkpoint: filter klaim membandingkan conversation/parent/expected leaf, bukan revision atau seluruh contents. Upsert yang mengganti state/questions pada binding parent/leaf yang sama belum memiliki generation-CAS; alur existing tetap menggunakan state yang divalidasi saat load. Guarantee phase ini adalah menolak binding cabang berbeda, bukan revision checkpoint penuh. Schema/revision token dan pemulihan checkpoint legacy-delete berada di luar scope; perlu audit sebelum mengklaim jaminan generation-CAS produksi.

# Phase 301 — `message_explain_notes` dan `side_chats`

Dua tabel aditif untuk Mode Explain dan Side Chat (/btw). Catatan Explain sengaja disimpan di tabel terpisah (bukan kolom `messages`) agar `conversation_active_path` dan RPC finalize pesan tidak berubah. `message_explain_notes` (PK `message_id` → `messages` cascade, `user_id`, `notes` jsonb array maks 64 KB) hanya dibaca pemilik lewat RLS dan ditulis backend (service_role). `side_chats` menyimpan /btw yang di-pin: satu per (`user_id`, `conversation_id`), `anchor_message_id` → `messages` cascade, `messages` jsonb array maks 512 KB; pemilik boleh SELECT dan DELETE, penulisan hanya backend. Migrasi: `20261015100000_explain_notes_side_chats.sql`; uji: `supabase/tests/explain_notes_side_chats.sql`.

```mermaid
erDiagram
  conversations ||--o{ messages : memuat
  messages ||--o| message_explain_notes : "catatan explain"
  conversations ||--o| side_chats : "/btw di-pin per pengguna"
  messages ||--o{ side_chats : "anchor_message_id"
```
