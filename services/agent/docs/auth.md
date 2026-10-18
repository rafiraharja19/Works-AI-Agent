# 🔐 Autentikasi & Otorisasi Works

> **Catatan Fase 1a (Works):** Supabase, auth (`auth.py`), kuota (`usage.py`), penyapu cloud, `tools_rooms.py`, dan retrieval agenda kelas (`rag.py` beserta intent `REMINDER_QUERY`/`TASK_QUERY`/`CALENDAR_QUERY`) sudah dihapus. Bagian dokumen ini yang menyebutnya adalah catatan sejarah; data kini di SQLite lokal ([database.md](database.md)).

Pada Phase 244, `get_current_user` menjadi dependency sinkron (`def`). FastAPI menjalankannya di threadpool agar validasi token dan pembacaan peran yang sinkron tidak menahan event loop. Kontrak Bearer token, respons 401, dan pembacaan peran tetap sama.

## `auth.py: get_current_user(request)`

Dependency FastAPI (`Depends(get_current_user)`) untuk validasi Bearer token Supabase:

```python
def get_current_user(request: Request) -> dict[str, Any]:
    # 1. Ambil header Authorization
    # 2. scheme, _, token = authorization.partition(" ") -- scheme harus "bearer" (case-insensitive)
    # 3. Cache hit (kunci sha256(token), belum kedaluwarsa) -> kembalikan hasil tersimpan
    # 4. supabase_auth.auth.get_user(token) -- validasi ke Supabase
    # 5. Return {user_id, email, roles: []} dan simpan ke cache
```

Phase 263: query `user_roles` per request dihapus karena tidak ada policy yang mensyaratkan peran; `roles` selalu `[]`
sehingga `is_authorized` tetap fail-closed bila kelak ada policy dengan `required_roles` (saat itu peran harus diambil di sana).
Hasil validasi yang SUKSES di-cache per proses: kunci sha256(token) (token mentah tidak disimpan), TTL =
min(`AUTH_CACHE_TTL_SECONDS` (default 60, `0` mematikan), sisa umur klaim `exp`), maksimum 2048 entri (yang tertua dibuang),
aman antar-thread. Kegagalan/401 tidak pernah di-cache. Konsekuensi: token yang dicabut (logout) masih diterima paling lama TTL.

Error: 401 kalau header tidak ada, scheme bukan Bearer, token kosong, token invalid/expired, atau exception apa pun saat validasi (semua exception dikonversi jadi 401 generik "Invalid or expired access token.").

`supabase_auth` di `auth.py` adalah klien Supabase **service-role terpisah** dari `rag.py: supabase` (dua instance `create_client` berbeda, walau parameter sama) -- **tidak diverifikasi** kenapa dipisah alih-alih reuse satu instance.

## 🗺️ Diagram Alur Autentikasi

Sumber: `Backend/ai/auth.py` (`get_current_user`, cache ±150) dan `resource_policy.py` (`is_authorized`).

```mermaid
flowchart TD
    REQ["Request + header Authorization"] --> A1{"Header ada, scheme Bearer, token tidak kosong?"}
    A1 -- "tidak" --> E401["401"]
    A1 -- "ya" --> C{"Cache aktif (TTL > 0) dan sha256(token) ada serta belum kedaluwarsa?"}
    C -- "ya" --> OK["{user_id, email, roles: []}"]
    C -- "tidak" --> V["supabase_auth.auth.get_user(token)"]
    V -- "gagal / exception apa pun" --> E401
    V -- "sukses" --> S["simpan ke cache (TTL = min(AUTH_CACHE_TTL_SECONDS, sisa exp))"] --> OK
    OK --> P{"Endpoint punya ResourcePolicy? (hanya REMINDERS_POLICY, intent REMINDER_QUERY)"}
    P -- "tidak" --> GO["lanjut ke handler"]
    P -- "ya" --> AZ{"is_authorized()"}
    AZ -- "ya" --> GO
    AZ -- "tidak" --> E403["403"]
```

> **Aturan:** ubah alur autentikasi/otorisasi → ubah diagram ini dalam commit yang sama.

## `resource_policy.py`

```python
@dataclass(frozen=True)
class ResourcePolicy:
    resource: str
    scope: Literal["shared", "personal", "classroom"]
    requires_auth: bool = True
    required_roles: tuple[str, ...] = ()

REMINDERS_POLICY = ResourcePolicy(resource="reminders", scope="shared", requires_auth=True)

def is_authorized(policy, current_user) -> bool:
    if policy.requires_auth and not current_user: return False
    if not policy.required_roles: return True
    return any(has_role(current_user.get("roles", []), r) for r in policy.required_roles)
```

**`REMINDERS_POLICY` adalah SATU-SATUNYA policy yang didefinisikan** di seluruh backend. Dipakai di `chat_pipeline/stream_response.py` sebelum RAG jalan untuk intent `REMINDER_QUERY` (lihat `Docs/rag.md`). Tidak ada `ResourcePolicy` terpisah untuk rooms/tasks/personal_reminders -- modul `tools_rooms.py`/`tools_reminders.py` melakukan scoping `user_id` langsung di query, bukan lewat mekanisme `ResourcePolicy` ini.

## Role Rank (frontend, `auth-context.tsx`)

```typescript
const ROLE_RANK = ["developer", "admin", "lecturer", "student", "user"];
```

Enum `app_role` di database (`user_roles.role`) sebenarnya hanya berisi 3 nilai: `admin`, `student`, `developer` (lihat `Docs/database.md`) -- `lecturer`/`user` di `ROLE_RANK` frontend **tidak diverifikasi** punya representasi di enum database saat ini, kemungkinan sisa desain lama atau role yang direncanakan tapi belum dipakai.

## 📋 Endpoint yang Dilindungi (per kode saat ini)

Semua endpoint berikut pakai `Depends(get_current_user)` kecuali disebutkan lain:

| Endpoint | Proteksi |
|---|---|
| `/api/chat/stream` | Bearer token + burst guard dan kuota harian (`check_burst_guard`, `check_and_increment`; `DAILY_TEXT_CALL_LIMIT` default 200, nilai `<= 0` mematikan kuota; lihat `Docs/error-handling.md`) |
| `/api/chat/action-response` | Bearer token + `get_owned_message()` (pastikan pesan milik user) |
| `/api/reminders/quick-create` | Bearer token |
| `/api/tts` | Bearer token |
| `/api/export/document`, `/api/export/table` | Bearer token |

Endpoint lama `POST /api/chat-v2` dan `POST /api/chat` dihapus pada 2026-10-07 (Phase 238, keputusan user K2), sehingga tidak lagi terdaftar di aplikasi.

Publik (tanpa auth): `/`, `/health`.

## Error Responses

| Error | Status |
|---|---|
| Tidak ada `Authorization` header | 401 |
| Scheme bukan Bearer / token kosong | 401 |
| Token invalid/expired | 401 |
| Tidak authorized untuk resource (`REMINDERS_POLICY`) | 403 |

---

*Diperbarui per audit dokumentasi 2026-09-14. Logika inti `auth.py`/`resource_policy.py` terverifikasi TIDAK BERUBAH dari versi lama dokumen -- hanya daftar endpoint dan catatan tentang `tools_rooms.py`/`tools_reminders.py` yang ditambahkan.*
