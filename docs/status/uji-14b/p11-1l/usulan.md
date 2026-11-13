# 11.1l Status "Waiting for <profil>" subagen: usulan desain (tahap 1)

Status: **usulan, menunggu keputusan pemilik** (migrasi + skema). Belum ada kode. Dasar: `origin/main` f47ad7ea.

## 1. Temuan runtime (jawaban "apakah menunggu sudah terjadi?")

- `delegate` (`services/agent/subagents.py:234`) menjalankan semua `tasks` dalam satu panggilan **paralel dan independen** lewat `ThreadPoolExecutor(max_workers=min(n, max_parallel))`. Versi latar (`background.start_delegate`, `background.py:195`) sama. Tidak ada parameter ketergantungan; satu subagen tidak bisa memakai hasil subagen lain.
- Baris `subagent_runs` baru dibuat di dalam `run_subagent` (`store.create_run`, `subagents.py:442`), yaitu saat thread sudah mulai. Sub-tugas yang antre karena `n > max_parallel` **belum punya baris**, jadi UI tidak melihatnya.
- Pola "writer memakai hasil researcher" hari ini hanya terjadi lewat model induk: panggilan `delegate` #1 (researcher), induk menunggu, lalu panggilan #2 (writer) dengan hasil di instruksi. Saat researcher jalan, baris writer belum ada; yang menunggu adalah induk, bukan subagen.
- Jadi mockup (`a2` "Waiting for researcher", mulai di langkah 12 saat `a1` selesai) menggambarkan perilaku yang **belum ada**, bukan hanya status yang belum tercatat.
- Status yang ada: tabel `subagent_runs` (migrasi 0008) dengan `CHECK status IN ('running','completed','failed','cancelled','budget_exceeded','needs_approval')`. `needs_approval` sudah dipetakan ke `waiting` (alasan `approval`) di `run_status._SUBAGENT`.

Kesimpulan: tidak ada keadaan "menunggu subagen lain" yang bisa diturunkan dari data sekarang. Menampilkannya jujur butuh fitur ketergantungan (bagian 2b), bukan hanya kolom.

## 2. Usulan (Opsi A, direkomendasikan bila pemilik ingin sama dengan mockup)

### (a) Model status
Nilai baru `waiting` di `subagent_runs.status`.

| Transisi | Pemicu |
|---|---|
| (baru) → `waiting` | `delegate` menerima sub-tugas dengan `after` (lihat b); baris dibuat saat `delegate` dipanggil, sebelum thread jalan |
| `waiting` → `running` | run yang ditunggu `completed`; hasilnya disuntikkan ke instruksi |
| `waiting` → `cancelled` | pengguna menekan Stop, atau induk dibatalkan |
| `waiting` → `failed` (`error='dependency_failed'`) | run yang ditunggu `failed`/`cancelled`/`budget_exceeded`/`needs_approval` |
| `running` → ... | tidak berubah |

`waiting` tidak dihitung ke `max_parallel` (belum ada thread aktif); tetap dihitung ke `max_per_task` (`count_runs`).

### (b) Relasi
- Kolom `waiting_for_run_id TEXT NULL` (id run yang ditunggu; tanpa FK keras agar pembersihan retensi tidak gagal). Tetap terisi setelah run mulai, sebagai riwayat; nama profil yang ditunggu diambil dengan join ke `profile_name` (kartu: "Waiting for researcher").
- Pengisi: argumen opsional baru di tool `delegate`: `tasks[i].after` = indeks (0-based) sub-tugas lain **dalam panggilan yang sama**. Validasi: indeks ada, bukan diri sendiri, tanpa siklus (cek topologi sebelum mulai), satu ketergantungan per sub-tugas (cukup untuk mockup; banyak ketergantungan ditunda).
- Eksekusi: `dispatch_delegate_tool_call` dan `background.start_delegate` membuat baris semua sub-tugas dulu (yang punya `after` berstatus `waiting`), lalu menjalankan yang bebas; saat sebuah run selesai, dependennya diangkat. Instruksi dependen ditambah blok `Hasil dari <profil>: <result_text>` (dibatasi `max_result_chars` run sumber), ditandai tak tepercaya (`untrusted.mark`) seperti hasil subagen lain.
- Perlu pemecahan `run_subagent` menjadi `create` + `execute` (sekarang membuat baris sendiri). Event Stop (`_STOPS`) didaftarkan saat baris dibuat, bukan saat thread mulai, supaya Stop berfungsi pada run `waiting`.

### (c) Migrasi DB: `0072_subagent_waiting.sql`
SQLite tidak bisa mengubah `CHECK`, jadi tabel dibangun ulang (pola 0071: `ALTER TABLE ... RENAME` lalu salin).

```sql
ALTER TABLE subagent_runs RENAME TO subagent_runs_v1;
CREATE TABLE subagent_runs (
  -- kolom 0008 + tokens (0009) + seen_at (0044) tidak berubah
  ...,
  status TEXT NOT NULL DEFAULT 'running'
    CHECK (status IN ('running','waiting','completed','failed','cancelled','budget_exceeded','needs_approval')),
  waiting_for_run_id TEXT
);
INSERT INTO subagent_runs (...) SELECT ... FROM subagent_runs_v1;
DROP TABLE subagent_runs_v1;
CREATE INDEX subagent_runs_parent_idx ON subagent_runs (parent_task_id, created_at);
CREATE INDEX subagent_runs_created_idx ON subagent_runs (created_at);
```

Jebakan yang harus ditangani di tahap 2:
- `subagent_run_events` (0067) punya `REFERENCES subagent_runs (id) ON DELETE CASCADE`. Dengan `foreign_keys=ON`, `RENAME` menulis ulang referensi anak ke `subagent_runs_v1`, lalu `DROP` merusaknya. Perlu bangun ulang `subagent_run_events` juga (salin isi, buat ulang indeks), atau `PRAGMA legacy_alter_table`. Tes wajib: event lama tetap terhubung setelah naik.
- Kompatibilitas mundur: aplikasi lama menolak DB dengan `user_version` lebih tinggi (`migrate.py`); tidak ada jalur turun. Data lama tidak berubah (semua baris lama valid, `waiting_for_run_id` NULL). Sama dengan migrasi sebelumnya.
- Tes: naik dari 0071 pada `WORKS_DATA_DIR` sementara dengan baris seed semua status lama + event; cek jumlah baris, isi, FK event, `CHECK` menerima `waiting` dan menolak nilai lain; masuk `test_migration_upgrade.py` (tercatat sekali, tanpa kehilangan data).

### (d) API / frame
Tidak ada SSE khusus subagen; UI memakai polling.
- `GET /api/subagents/runs`: baris membawa `waiting_for_run_id` dan `waiting_for_profile` (nama profil, hasil join; null bila tidak ada). Nilai `status` baru `waiting`. Klien lama melihat status asing (jatuh ke label "Failed" di `statusLabel`); UI dalam repo ikut diperbarui di tahap 2.
- `GET /api/subagents/runs/{id}/events`: `status` bisa `waiting`.
- `POST /api/subagents/runs/{id}/stop`: izinkan `status in ('running','waiting')`; run `waiting` langsung `cancelled` tanpa menunggu thread.
- Tool `delegate`: skema argumen `tasks[].after` (integer, opsional); hasil tiap sub-tugas membawa `run_id` seperti sekarang.
- UI (`subagents-card.tsx`): `refetchInterval` dan `running` mencakup `waiting`; label `Waiting for {profil}` (kunci i18n baru `subagent.waitingFor`); tombol Stop tetap tampil.

### (e) Dampak
- **Activity / Tasks / Inbox** (`run_status.py`, `store/activity.py`): `waiting` di Activity berarti "menunggu pengguna" (urutan paling atas, memicu Inbox). Menunggu subagen lain **bukan** itu, jadi petakan ke `("running", "dependency")` agar tidak muncul sebagai keputusan di Inbox. `ACTIVE_RAW` sudah memuat `waiting`; daftar `seen_at` (`NOT IN (...)`) perlu `'waiting'`.
- **Pembersihan**: `retention.py:82` (`status != 'running'`) menjadi `NOT IN ('running','waiting')`. `mark_interrupted_runs` (restart backend) harus ikut membatalkan `waiting` (`error='backend_restarted'`); kalau tidak, run menggantung selamanya.
- **Remote, Telegram, WhatsApp**: tidak merujuk `subagent_runs` langsung (grep `remote_server.py`, `telegram_gateway.py`: tanpa hasil). Ringkasan tugas latar (`background._format_results`) perlu kasus `dependency_failed`. Dampak minimal; dipastikan lagi dengan tes di tahap 2.
- **Anggaran**: `max_tokens_per_task` tidak berubah; run `waiting` belum memakai token.
- **Keamanan**: hasil sumber masuk ke instruksi subagen lain = jalur injeksi baru. Wajib ditandai tak tepercaya, dibatasi panjang, dan `_profile_guard` tetap membatasi tool dependen ke daftar tool profilnya.

## 3. Alternatif tanpa migrasi

| Opsi | Isi | Kelemahan |
|---|---|---|
| B. Status turunan | UI menurunkan "waiting" dari data yang ada | Tidak ada data yang bisa diturunkan: baris dependen belum ada selama menunggu (bagian 1). Tidak mungkin tanpa perubahan runtime. |
| C. Tanpa CHECK baru | Baris dependen dibuat `running` dengan `error='waiting:<run_id>'`, diganti saat jalan; UI membaca prefiks itu | Menyalahgunakan kolom `error`; Activity tampil "running"; tidak ada CHECK yang menjaga. Butuh perubahan runtime yang sama (`after`). Hemat migrasi, tambah hutang teknis. |
| D. Antrian saja | "Waiting" hanya untuk sub-tugas yang antre karena `max_parallel` | Tetap butuh status baru (migrasi CHECK) dan bukan "Waiting for researcher". Tidak sama dengan mockup. |
| E. Ubah mockup | Hapus "Waiting for researcher" dari mockup, kartu apa adanya | Melawan keputusan pemilik 2026-11-13. Nol kode. |
| F. Seed saja | Status hanya ada di seed/demo | Tampilan palsu; ditolak aturan gerbang mockup. |

## 4. Rekomendasi dan pertanyaan untuk pemilik

Rekomendasi: **Opsi A** (migrasi 0072, kolom `waiting_for_run_id`, argumen `after` di `delegate`). Hanya ini yang membuat "Waiting for researcher" benar-benar terjadi. Opsi E bila pemilik menilai fitur ketergantungan terlalu besar untuk label satu kartu.

Keputusan yang dibutuhkan:
1. Setuju migrasi 0072 (bangun ulang `subagent_runs` dan `subagent_run_events`)?
2. Setuju menambah `after` ke tool `delegate` (perubahan tool yang dilihat model)? Satu ketergantungan per sub-tugas cukup?
3. `waiting` subagen di Activity dipetakan ke "running" (bukan menunggu pengguna). Setuju?
4. Hasil dependen disuntikkan otomatis ke instruksi (tanpa model induk ikut campur). Setuju?

Perkiraan tahap 2: backend + migrasi + tes (satu PR), lalu UI + vitest + gerbang Electron. Satu sesi Sonnet high.
