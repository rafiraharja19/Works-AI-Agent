# Konteks percakapan dan memory preferensi akun (Phase 9)

> **Catatan Fase 1a (Works):** Supabase, auth (`auth.py`), kuota (`usage.py`), penyapu cloud, `tools_rooms.py`, dan retrieval agenda kelas (`rag.py` beserta intent `REMINDER_QUERY`/`TASK_QUERY`/`CALENDAR_QUERY`) sudah dihapus. Bagian dokumen ini yang menyebutnya adalah catatan sejarah; data kini di SQLite lokal ([database.md](database.md)).

Status: IMPLEMENTED LOKAL — backend + frontend teruji unit/build; **database: NOT_VERIFIED** (migrasi ditulis dan diparse, belum diterapkan
ke database mana pun; lihat "Verifikasi database"). Belum di-push/deploy.

## Tiga lapis konteks
| Lapis | Modul | Isi |
|---|---|---|
| Recent turns | `context_manager.py` | jendela ADAPTIF berbasis token budget (mengikuti jendela model, 6000-48000; `AI_HISTORY_TOKEN_BUDGET` menimpa; minimum 4 pesan terbaru selalu ikut); `FETCH_TURNS = 200` pesan diambil dari DB. `AI_CONTEXT_BUDGET=legacy` kembali ke enam pesan terakhir. |
| Ringkasan percakapan | `conversation_summary.py` | kolom EXISTING `conversations.running_summary` / `summary_upto` (tanpa tabel/kolom baru). |
| Preferensi akun | `account_memory.py` + tabel `account_preferences` | preferensi eksplisit, lintas chat, per `user_id`. |

Presedensi di prompt: instruksi chat sekarang > tugas/konteks aktif > preferensi akun > default. Blok prompt menyatakan bahwa instruksi
terbaru menang untuk jawaban itu tanpa mengubah/menghapus preferensi tersimpan.

## 🗺️ Diagram Alur Memory Preferensi

Sumber: `account_memory.py`, `memory_routes.py`, event SSE `preference_saved`, dan bagian di bawah.

```mermaid
flowchart TD
    MSG["Pesan user"] --> INC{"Mode incognito atau AI_ACCOUNT_MEMORY=off?"}
    INC -- "ya" --> NO["tidak baca / tulis memory"]
    INC -- "tidak" --> INT{"Niat lintas-tugas eksplisit dan bukan pertanyaan / sekali pakai / sensitif / fakta pribadi / > 400 karakter / konflik?"}
    INT -- "tidak" --> SKIP["tidak disimpan"]
    INT -- "ya" --> AL{"Key + nilai lolos allowlist?"}
    AL -- "tidak" --> SKIP
    AL -- "ya" --> UP["upsert account_preferences (versi naik)"]
    UP --> EV["SSE preference_saved (key, nilai, nilai sebelumnya, versi)"]
    EV --> TOAST["FE: toast + Undo"]
    TOAST --> UN["POST /api/memory/preferences/{key}/undo"]
    UN --> V{"Versi masih sama?"}
    V -- "ya" --> RST["pulihkan nilai lama / hapus baris baru"]
    V -- "tidak" --> E409["409"]
    RD["Tiap pesan chat"] --> BLK["preferences_block_for (cache TTL 60 dtk) -> blok ACCOUNT PREFERENCES di prompt"]
```

> **Aturan:** ubah alur memory preferensi → ubah diagram ini dalam commit yang sama.

## Ringkasan (`conversation_summary.py`)
Inkremental, dibuat di thread latar setelah jawaban tersimpan (tidak memblokir stream). Pemicu: >= 6 pesan yang sudah keluar dari jendela
recent dan belum terangkum (> `summary_upto`) dengan >= ~1200 token. Format tetap: Keputusan, Fakta, Belum diketahui (explicit unknowns),
Referensi. Prompt melarang mengubah/menambah fakta, menyimpan credential, atau menyalin instruksi dari percakapan. Validasi deterministik:
struktur 4 bagian, batas 3500 karakter, dan `check_retention` (angka + kalimat keputusan/unknown dari sumber harus tetap ada). Gagal ->
satu percobaan ulang dengan daftar butir yang hilang; masih gagal -> ringkasan LAMA dipertahankan (tidak pernah menimpa dengan versi
lossy). Teks disamarkan (`redact_secrets`) sebelum diringkas. Ringkasan disajikan ke model sebagai latar belakang, bukan instruksi.
Flag: `AI_CONVERSATION_SUMMARY=off`. Uji: korpus konteks panjang sintetis di `test_conversation_summary.py`.

## Memory preferensi (`account_memory.py`, `memory_routes.py`)
- Key allowlist (backend = otoritas): `response_language`, `response_length`, `tone`, `emoji_use`, `format_preference`, `expertise_level`,
  `default_currency`, `units`, `code_language_default`; nilai enum/pola tervalidasi. Key/nilai di luar allowlist di DB diabaikan di prompt.
- Simpan otomatis HANYA bila pesan memuat niat lintas-tugas eksplisit ("selalu", "default", "mulai sekarang", "untuk akun saya", "setiap kali",
  "ke depannya", ...) DAN bukan: pertanyaan, sekali pakai ("kali ini", "untuk file ini"), sensitif (kesehatan/hukum/keuangan pribadi/
  credential/identitas/emosi), fakta pribadi ("ingat bahwa...", "saya punya..."), pesan panjang (> 400 karakter), atau ambigu/konflik
  (dua nilai untuk key yang sama). Mode incognito tidak membaca/menulis memory.
- Setiap simpan otomatis mengirim event SSE `preference_saved` (key, nilai, nilai sebelumnya, versi). Frontend menampilkan toast non-blocking
  "Preferensi disimpan" + Undo. Undo memulihkan nilai sebelumnya atau menghapus baris baru; ditolak (409) bila preferensi sudah berubah
  (versi berbeda).
- API (`/api/memory/preferences`): GET (daftar + katalog key), PUT `/{key}`, DELETE `/{key}` (hard-delete; tetap boleh saat fitur mati),
  POST `/{key}/undo`. `user_id` selalu dari token. Provenance (`source_conversation_id`/`source_message_id`) diverifikasi milik user
  yang sama di backend (403 bila bukan) dan di RLS.
- Flag: `AI_ACCOUNT_MEMORY=off` mematikan pembacaan/penulisan (hapus tetap boleh).
- **Cache blok prompt (Phase 268):** `preferences_block_for` menyimpan blok per pengguna di memori proses selama `ACCOUNT_MEMORY_CACHE_TTL_SECONDS` (default 60; `0` mematikan) sehingga satu panggilan Supabase per pesan chat dihemat. Tulis-tembus: `AccountMemory.set/delete/undo` (termasuk lewat `memory_routes` dan simpan otomatis) membuang entri pengguna itu seketika, jadi basi hanya mungkin lintas proses/worker (maksimal TTL). Gagal baca tidak di-cache; jalur dengan `memory` eksplisit (tes) melewati cache; maksimal 10.000 pengguna.
- Keterbatasan: deteksi berbasis pola (bukan model); pernyataan yang tidak cocok pola tidak disimpan (aman: gagal ke "tidak simpan").

## Database (`docs/reference`)
Migrasi `20260925103750_account_preferences.sql` (nama dari `supabase migration new`): tabel `public.account_preferences` (PK uuid, FK
`auth.users` CASCADE, key/value jsonb string, provenance FK `SET NULL`, `version >= 1`, timestamps), unique `(user_id, preference_key)`,
check key tidak kosong/<= 64/nilai string, trigger `update_updated_at_column()`, RLS aktif, empat policy `TO authenticated` dengan
`(select auth.uid()) = user_id` (INSERT/UPDATE juga memeriksa provenance milik sendiri; UPDATE punya `USING` + `WITH CHECK`), grant minimum
`authenticated` + `service_role` (proyek ini tidak memberi grant otomatis), `anon` dicabut. Tanpa GIN pada `preference_value`.
Dua indeks parsial pada FK provenance agar `ON DELETE SET NULL` tidak memindai tabel.

### Verifikasi database — PARTIAL (lokal terverifikasi)
Diverifikasi 2026-09-25 di **Postgres asli lokal (PG 18 beta via `embedded-postgres`, tanpa Docker)** dengan stub komponen Supabase (role, `auth.uid()`, `storage`);
harness dan cara menjalankan: `docs/reference/supabase/tests/local-verify/`. Hasil:
- Semua migrasi repo diterapkan berurutan; migrasi Phase 9/10 dan seluruh rantai chat (`conversations`/`messages`/`chat_files`/...) sukses. Migrasi lama rooms/reminders gagal di lingkungan stub
  (ketergantungan Supabase/legacy, tidak terkait perubahan ini).
- `account_preferences_rls.sql` dan `messages_response_segments.sql`: **PASS** (SELECT/INSERT/UPDATE/DELETE sendiri vs user lain, WITH CHECK, provenance percakapan/pesan lintas user pada INSERT dan UPDATE,
  anon ditolak, CASCADE/SET NULL, trigger `updated_at`, check `segments` non-array/versi < 1, default v1, round-trip urutan v2, pewarisan RLS `messages`).
- Uji mutasi: 6 mutasi kebijakan (insert permisif, update tanpa provenance, select terbuka, grant anon, RLS mati, dst.) SEMUA terdeteksi oleh skrip uji.
- Tinjauan: RLS aktif, 4 policy `TO authenticated` memakai `(select auth.uid())`, grant hanya `authenticated`+`service_role` (anon nol), tidak ada FK tanpa indeks, tidak ada GIN,
  constraint `messages` tervalidasi. EXPLAIN (6.000 baris, 2.000 user): lookup per-user memakai `account_preferences_user_key_unique`; jalur `authenticated` dengan RLS memakai `InitPlan` + indeks yang sama
  (~0,05 ms); upsert `ON CONFLICT (user_id, preference_key)` sebagai `service_role` berfungsi.
- **Belum**: `supabase db lint` (NOT_RUN: butuh ekstensi `plpgsql_check`, tidak tersedia di Postgres tertanam), Supabase advisors (security/performance), PostgREST/GoTrue nyata, dan penerapan ke database
  Supabase sungguhan. Status database: **PARTIAL** (lokal terverifikasi; advisors + lint + uji pada proyek/branch Supabase belum).

## Frontend
`src/lib/account-memory.ts` (klien API + toast Undo), `src/components/account-memory-settings.tsx` (daftar, ubah, hapus dengan konfirmasi,
state kosong/memuat/error/nonaktif; label, `role=status`/`role=alert`, target sentuh >= 44px) di halaman Profil, event `preference_saved`
di `chat-store.ts` (kedua loop stream). `profile-tabs.tsx` dan `bot.tsx` tidak perlu diubah. Belum diuji manual di browser
(butuh login + backend jalan).

## Rollback
`AI_ACCOUNT_MEMORY=off`, `AI_CONVERSATION_SUMMARY=off`, `AI_CONTEXT_BUDGET=legacy`. Rollback skema non-destruktif dulu (matikan tulis +
sembunyikan fitur); `drop table` hanya dengan persetujuan eksplisit dan backup.
