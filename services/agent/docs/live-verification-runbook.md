# Runbook verifikasi live dengan auth + database NYATA (proyek/branch Supabase uji)

> **Catatan Fase 1a (Works):** Supabase, auth (`auth.py`), kuota (`usage.py`), penyapu cloud, `tools_rooms.py`, dan retrieval agenda kelas (`rag.py` beserta intent `REMINDER_QUERY`/`TASK_QUERY`/`CALENDAR_QUERY`) sudah dihapus. Bagian dokumen ini yang menyebutnya adalah catatan sejarah; data kini di SQLite lokal ([database.md](database.md)).

Status: **SELESAI DIJALANKAN (2026-09-27), 3/3 skenario PASS.** Keputusan pengguna 2026-09-25 (tidak memakai branch berpay per jam) direvisi 2026-09-27: pengguna membuat
proyek Supabase FREE TIER terpisah (`yryocpyhpgyhmcwmwfjs`, region ap-southeast-1) — bukan branch preview, jadi tanpa biaya per jam. `.env` backend berisi kredensial
PRODUKSI (`akuaygnhibyxtairrkkj`); tidak dipakai untuk verifikasi ini. MCP Supabase sesi ini ternyata tersambung ke proyek PRODUKSI, sehingga sengaja TIDAK dipakai untuk
proyek uji — migrasi/uji SQL dijalankan lewat koneksi Postgres langsung (`psycopg2`, connection string "Session pooler" IPv4; "Direct connection" hanya IPv6, tidak terjangkau dari mesin ini).

## Hasil (2026-09-27)
- Migrasi: 45/70 diterapkan bersih. 25 gagal berantai (fitur ruang kelas `rooms`/`tasks`, TIDAK terkait AI Response) karena bug urutan di `20260904000000_create_rooms_schema.sql`
  (lihat `Docs/AI_RESPONSE_IMPLEMENTATION_AUDIT.md` poin 2). Semua tabel yang relevan untuk verifikasi ini (`conversations`, `messages`, `account_preferences`, `chat_files`, dst.) berhasil dibuat.
- `supabase/tests/account_preferences_rls.sql` dan `messages_response_segments.sql`: PASS (tanpa exception) pada Postgres Supabase nyata.
- `evaluation/live_verify_real.py`: 3/3 skenario PASS — lihat `evaluation/results/live-real.json`. Pengguna uji dibuat lewat admin API dan dihapus otomatis di akhir (terverifikasi 0 baris tersisa di `auth.users`/`conversations`/`account_preferences`).
- BELUM: `supabase db lint`/advisors (tidak ada CLI/PAT untuk proyek uji ini), resume `ask_user_question` dengan auth nyata.
- Tindak lanjut disarankan: hapus proyek uji `yryocpyhpgyhmcwmwfjs` dari dashboard Supabase (sudah tidak diperlukan; password database yang sempat dibagikan di chat ikut tidak berlaku begitu proyek dihapus).

## Yang sudah terverifikasi tanpa ini
- Model Gemini + Tavily nyata dengan auth/DB dipalsukan: `evaluation/live_verify.py` (9/9, lihat `FINAL_EVALUATION_REPORT.md` bagian 2b).
- RLS/migrasi/constraint di Postgres asli lokal (tanpa Docker): `docs/reference/supabase/tests/local-verify/`.

## Yang hanya bisa dibuktikan dengan auth + DB nyata
1. Simpan pesan v2 (`segments`, `response_protocol_version=2`, dual-write) lewat PostgREST nyata dan urutan segmen sama setelah dibaca ulang.
2. Memory preferensi: event `preference_saved`, baris + provenance, upsert `ON CONFLICT` lewat supabase-py, Undo, isolasi user A vs B lewat API dan PostgREST (JWT nyata).
3. Isolasi percakapan: user B tidak dapat membaca/memakai percakapan user A (RLS + API 404).
4. Ringkasan percakapan (`running_summary`/`summary_upto`), resume `ask_user_question`, dan Supabase advisors/`db lint` pada proyek uji.

## Prosedur (setelah ada proyek/branch uji)
1. Buat proyek/branch uji di Supabase (biaya per jam untuk preview branch; hapus setelah selesai). Terapkan SEMUA migrasi repo, termasuk Phase 9/10
   (`supabase db push` terhadap proyek uji, atau `apply_migration` untuk `20260925103750_account_preferences.sql` dan `20260925105205_messages_response_segments.sql`).
2. Jalankan uji SQL di proyek uji (SQL editor / psql): `supabase/tests/account_preferences_rls.sql` dan `supabase/tests/messages_response_segments.sql` (semuanya dalam transaksi yang di-rollback; harus mencetak PASS).
3. Jalankan advisors (dashboard atau MCP `get_advisors`, tipe security dan performance) dan `supabase db lint --linked`; selesaikan temuan material.
4. Buat berkas env uji TERPISAH di luar repo (atau `*.env`, sudah di-`.gitignore`), mis. `test-branch.env`:
   ```
   SUPABASE_URL=https://<ref-uji>.supabase.co
   SUPABASE_SERVICE_ROLE_KEY=<service role proyek uji>
   SUPABASE_ANON_KEY=<anon key proyek uji>
   ```
5. Cek guard tanpa koneksi: `python evaluation/live_verify_real.py --env-file <path> --dry-run` (dari `Backend/ai`). Skrip MENOLAK bila URL sama dengan proyek produksi, kunci hilang/tertukar.
6. Jalankan: `python evaluation/live_verify_real.py --env-file <path>`. Skrip membuat dua pengguna uji lewat admin API, menjalankan R1–R3 dengan JWT nyata, lalu menghapus pengguna uji (cascade membersihkan data).
   Gunakan `--keep-users` hanya untuk debugging dan hapus manual sesudahnya.
7. Simpan `evaluation/results/live-real.json`, perbarui `FINAL_EVALUATION_REPORT.md` dan `Docs/AI_RESPONSE_IMPLEMENTATION_AUDIT.md` (ubah status "live" dari PARTIAL), lalu hapus proyek/branch uji.

## 🗺️ Diagram Alur Verifikasi Live

Sumber: bagian "Prosedur" di atas dan `evaluation/live_verify_real.py`.

```mermaid
flowchart TD
    A["Buat proyek Supabase uji (terpisah dari produksi)"] --> B["Terapkan semua migrasi (psycopg2 Session pooler atau db push)"]
    B --> C["Jalankan supabase/tests/*.sql (rollback, harus PASS)"]
    C --> D["Advisors security + performance, supabase db lint --linked"]
    D --> E["Buat env uji terpisah (SUPABASE_URL, SERVICE_ROLE_KEY, ANON_KEY)"]
    E --> G{"live_verify_real.py --dry-run: URL beda dari produksi dan kunci benar?"}
    G -- "tidak" --> STOP["Skrip menolak: perbaiki env"]
    G -- "ya" --> H["live_verify_real.py: buat 2 pengguna uji lewat admin API"]
    H --> I["R1 simpan pesan v2, R2 memory + isolasi user, R3 isolasi percakapan (JWT nyata)"]
    I --> J["Hapus pengguna uji (cascade)"]
    J --> K["Simpan evaluation/results/live-real.json, perbarui laporan evaluasi dan audit"]
    K --> L["Hapus proyek uji"]
```

> **Aturan:** ubah prosedur atau guard verifikasi live → ubah diagram ini dalam commit yang sama.

## Catatan keamanan
- Service role key hanya untuk backend/skrip uji; tidak pernah di frontend atau di-commit. Rotasi kunci uji bila pernah tertempel di chat/log.
- Skrip menolak URL produksi berdasarkan `SUPABASE_URL` di `.env` backend; guard ini diuji (`evaluation/test_live_verify_guard.py`), tetapi tetap periksa target sebelum menjalankan.
- Pengguna uji memakai domain `example.test` dan dihapus otomatis; data uji tidak boleh bercampur dengan data produksi.

## R06 - verifikasi aplikasi terpadu (2026-10-11)

Target saat ini adalah proyek uji `elmnqfufqbjhjmuaydur`; guard skrip menolak ref lain. Jalankan dari root backend dengan provider tiruan:

```text
Backend/ai/.venv/Scripts/python.exe Backend/ai/scripts/manual/r06_integrated_e2e.py --env-file test-project.env --frontend-dir ../apps/ui --output .orchestration/r06-integrated-e2e.json
```

Run final PASS mencakup persistence legacy/v1/v2, reload tanpa duplikasi, arsip/search/undo dengan dua subscriber Realtime, lampiran Storage, edit/switch/regenerate/fork tree, ask-user reload/retry, job riset idempoten/restart lease/cancel/SSE, ekspor DOCX, isolasi pengguna, dan cleanup `profiles/conversations/storage_objects = 0`. Provider AI tidak dipanggil. Tiga migrasi koreksi R06 diterapkan hanya pada proyek uji; produksi tetap menunggu paket R08 dan persetujuan rilis.
