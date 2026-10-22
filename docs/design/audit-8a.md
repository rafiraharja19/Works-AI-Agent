# Audit 8a: keadaan `apps/ui` (2026-10-21)

Hasil spike baca-saja untuk Fase 8a. Status dan tugas tetap hanya di [PLAN.md](../PLAN.md); dokumen ini bukti dan usulan.

## 1. Spike `npm install` + `vite build`
| Langkah | Hasil |
|---|---|
| `npm install` (Node 24.19, npm 11.17; workspace root `works`) | berhasil, 627 paket, ±4 menit; menghasilkan `package-lock.json` di root (belum ditambahkan ke git) |
| `npx tsc --noEmit` | 7 galat, semuanya kecil: 5 modul bahasa `react-syntax-highlighter` tanpa tipe, `mammoth/mammoth.browser` tanpa tipe, dan satu galat rute (`"/_authenticated/works"`) akibat `routeTree` tidak ada |
| `npx vite build` | **gagal**: `Cannot resolve entry module index.html` |

**Temuan utama:** `apps/ui` bukan aplikasi yang bisa dibangun; ia hanya pustaka komponen dan logika hasil salinan. Tidak ada `vite.config.ts`, `index.html`, titik masuk (`main.tsx`), `router`/`routeTree.gen.ts`, maupun skrip `build`/`dev` di `package.json` (hanya `typecheck`). `tsconfig.json` merujuk `vite.config.ts` yang tidak ada. Di `src/routes` hanya ada `_authenticated/works.tsx`. Artinya 8a harus **membuat kerangka SPA** (Vite + React + TanStack Router file-based), bukan hanya "melepas" sesuatu.

## 2. Ukuran
210 berkas `.ts/.tsx`, ±40.000 baris. `chat-store.ts` 2614 baris, `conversations.ts` 341, `use-works-chat.ts` 187.

## 3. Yang masih terikat cloud
- **22 berkas** menyebut `supabase`/`useAuth`/`_authenticated` (daftar: `grep -rlE "supabase|useAuth|_authenticated" apps/ui/src`).
- **2 fungsi server** TanStack Start: `lib/bootstrap.functions.ts` (`ensureUserBootstrap`) dan `integrations/supabase/auth-middleware.ts`; `client.server.ts` memakai kunci service-role.
- **i18n:** 79 impor `@/lib/i18n` di 82 berkas; 4 impor kompresi (`lib/compress`, `chat-compress`).
- Variabel `VITE_*`: `VITE_CHAT_API_BASE` (basis API chat; kini bawaan lokal), `VITE_CONVERSATION_TREE`, `VITE_WORKS_RELEASE_STAGE`, kunci Google Drive/Picker (`lib/files/google/config.ts`; Google Drive tidak termasuk rencana Works lokal, perlu diputuskan: buang atau simpan).

## 4. Peta akses data UI → backend
Backend punya REST untuk chat, tugas, izin, MCP, memori, skill, jadwal, subagent, rahasia, riset, tree (`active-branch`, `fork`), side-chat, berkas (`GET /api/files/...`). UI **tidak** memakainya untuk data utama; semuanya lewat PostgREST/RPC Supabase:

| Data (Supabase) | Operasi di UI | Padanan backend sekarang | Kekurangan |
|---|---|---|---|
| `conversations` | list, terbaru, cari judul, arsip (satu/semua), buat, ubah nama, pin, unread, hapus (satu/semua) | fungsi `store/db.py` saja | **tidak ada route** |
| `messages` | list per percakapan, hapus mulai dari titik, jalur aktif | `store/rpc.conversation_active_path`; route `active-branch`, `fork` | **tidak ada route** list/hapus/jalur |
| RPC `search_messages` | cari isi pesan | `GET /api/search` | cocok (bentuk baris disesuaikan) |
| `chat_files` + storage `chat-uploads` | unduh lampiran | `GET /api/files/{path}` | perlu pemetaan id → path |
| `pending_tool_calls` | ambil dan hapus pertanyaan tertunda | `store/rpc.pending_tool_call_*` | **tidak ada route** |
| `message_explain_notes` | baca/tulis catatan penjelasan | tabel ada (skema v1) | **tidak ada route** |
| `action_decisions` | baca keputusan | `POST /api/chat/action-response` | perlu route baca |
| `ai_response_feedback` | simpan/ubah/hapus umpan balik | **tabel tidak ada** | migrasi + route |
| `visual_events` | catat kejadian visual | **tabel tidak ada** | migrasi + route (atau buang) |
| `reminders`, `reminder_completions`, `task_submissions`, `profiles`, `user_roles` | pengingat/tugas kelas | `personal_reminders` + `POST /api/reminders/quick-create`; sisanya warisan agenda kelas TasKU | putuskan: pengingat pribadi saja; buang `task_submissions`/`profiles`/`user_roles` |
| storage `ai-generated` | gambar AI | `GET /api/files/...` | cocok |
| `supabase.auth` (`getSession`, `getUser`) | token dan identitas | token sesi lokal (`WORKS_API_TOKEN`) | ganti dengan klien API tunggal |

Pemanggilan backend yang sudah ada di UI hanya `/api/research*` dan `/api/chat/action-response` (selain SSE chat lewat `chat-sse.ts`).

## 5. Dampak ke rencana (keputusan pemilik 2026-10-21 sudah diambil dan dicatat di PLAN.md, Fase 8)
1. **8-API jauh lebih besar** daripada "CRUD provider + route backup": harus mencakup REST percakapan/pesan/pending/catatan penjelasan/umpan balik/pengingat, ditambah provider/model/peran dan backup. Usul: pecah menjadi **8-API-1 (data chat, blokir 8a/8b)** dan **8-API-2 (pengaturan: provider/model/peran, backup, anggaran token)** yang tetap paralel dengan UI.
2. **8a harus membuat kerangka SPA** lebih dulu; gerbang "`vite build` bersih tanpa server Node" tetap benar tetapi dimulai dari nol (config, index.html, entry, router). Perlu keputusan: TanStack Router file-based (sesuai kode sekarang) tetap dipakai, tanpa TanStack Start.
3. **Urutan di dalam 8a:** (a) kerangka + typecheck bersih + halaman health; (b) klien API tunggal; (c) ganti akses data per modul sejalan dengan tersedianya route 8-API-1 (percakapan → pesan → lainnya); (d) buang i18n/Supabase/compress/Google; (e) smoke Electron.
4. **Pemangkasan ruang lingkup:** buang modul warisan agenda kelas (`reminders`/`completions` versi cloud, `task_submissions`, `profiles`, `user_roles`) dan Google Drive/Picker kecuali pemilik ingin menyimpannya.
