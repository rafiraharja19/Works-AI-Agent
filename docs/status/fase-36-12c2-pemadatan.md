# Status 36.12c2: pemadatan basis data

- Status: merge (PR #1260)

Branch `pemadatan-basis-data`. Rencana: `docs/design/rencana-storage.md` (ST-5). Cakupan: backend saja. Belum: UI (36.12d), jadwal otomatis. PR 🔒: merge hanya oleh pemilik.

## Yang dibuat
- `storage_compact.py`: `POST /api/storage/compact` (tanpa isi), status di `GET /api/storage` (kunci `compact`). Ditolak 409 `compact_busy`, `work_running`, `not_enough_space`. Audit tool `storage_compact`, satu baris.
- Urutan: tolak bila ada pekerjaan → periksa ruang disk (database × 3 bila data dan TEMP satu disk, ditambah 200 MB) → `integrity_check` → backup `backups/works-<UTC>-before-compact.db` lewat `maintenance.backup_database`, dibuka dan diperiksa sebelum mendapat nama `.db` → `VACUUM` di tempat → `integrity_check` lagi.
- Selama berjalan `db._lock` dipegang dan middleware `Gate` menahan permintaan HTTP (bukan menolak) tanpa memblokir event loop; `/health` dan `GET /api/storage` tetap dijawab. Pindai dan bersih ditolak.
- Backup pra-pemadatan yang lama dipindah ke Recycle Bin setelah pemadatan berhasil; backup jenis lain tidak disentuh.
- `store/checkpoints._sweep_blobs`: terbukti (tes merah) mengikuti junction dan menghapus berkas di luar folder; diperbaiki.

`VACUUM` di tempat dapat menomori ulang rowid implisit pada tabel tanpa indeks apa pun. FTS dan vec0 bergantung pada rowid `messages` dan `agent_memories`, yang berkunci utama teks (punya indeks) sehingga tidak berubah; `test_compaction_keeps_every_row_index_and_setting` menjaganya.

## Lama permintaan tertahan
Server uvicorn sungguhan, database buatan (pesan acak + FTS), komputer sedang menjalankan beberapa worker.

| Database | Permintaan tertahan | `/health` terburuk | `GET /api/storage` terburuk |
|---|---|---|---|
| 52 MB | 4,7 dtk | 0,02 dtk | 0,03 dtk |
| 503 MB | 395 dtk (6,6 menit) | 3,1 dtk | 3,1 dtk |

Tidak ada permintaan yang gagal. Ukuran turun dari 527 MB ke 453 MB.

Waktu per tahap pada database buatan 503 MB yang lain (dibuat dengan cara yang sama):

| Tahap | Lama |
|---|---|
| `integrity_check` database asli | 230 dtk |
| `VACUUM INTO` (backup) | 38 dtk |
| Buang rahasia dari backup | 18 dtk |
| `integrity_check` backup | 24 dtk |
| `VACUUM` di tempat | 45 dtk |
| `integrity_check` sesudahnya | 18 dtk |

Pemeriksaan database asli memakan lebih dari separuh waktu, sedangkan pemeriksaan yang sama sesudah `VACUUM` hanya 18 dtk. Dugaan (tidak dibuktikan): halaman database asli tersebar, dan memori bebas komputer saat itu di bawah 500 MB.

Pilihan bila 6,6 menit terlalu lama (keputusan pemilik; yang dipakai sekarang pilihan 1, paling aman):
1. Tetap seperti sekarang: semua permintaan ditahan, database asli diperiksa penuh.
2. Hapus pemeriksaan database asli: hemat sekitar 230 dtk. Backup dibuat dengan `VACUUM INTO`, bukan salinan persis, jadi data yang hilang karena database sudah rusak tidak tersimpan di mana pun. Tidak diambil.
3. Ganti dengan `quick_check`: 196 dtk, hanya hemat 34 dtk dan tidak memeriksa indeks. Tidak diambil.
4. Periksa database asli lewat koneksi baca terpisah sebelum menahan permintaan: waktu tertahan diperkirakan turun menjadi sekitar 2,5 menit dengan pemeriksaan yang sama. Pekerjaan yang mulai selama pemeriksaan akan membatalkan pemadatan. Mengubah arti status `running` dan `Gate`, belum dibuat.

## Batas yang diketahui
- Permintaan yang tertahan tidak diberi batas waktu; layar 36.12d sebaiknya menampilkan "sedang memadatkan".
- Proses terpisah (worker supervisor) yang menulis selama `VACUUM` mendapat "database is locked", dicatat di log, lalu mencoba lagi.
- Jalur yang mengakses database secara sinkron di event loop (tidak diaudit menyeluruh) akan menahan event loop sampai pemadatan selesai.
- Proses mati di tengah backup meninggalkan `*.db.partial`; dihapus pada pemadatan berikutnya, tidak pernah tampil sebagai backup.
- Temuan di luar cakupan, tidak diubah: `store/maintenance.py` `_blobs` dan `_prune_empty_dirs` memakai `rglob`, yang di Python 3.14.6 mengikuti junction.

## Verifikasi
Semua data buatan di `%TEMP%\pemadatan-basis-data`, dengan `WORKS_DATA_DIR` ke sana.
- `test_storage_compact`: 12 tes, OK tiga kali berturut-turut (termasuk mematikan proses uji sendiri saat `VACUUM`). Merah dulu: modul belum ada.
- Tetangga: `test_storage_clean`, `test_storage_scan`, `test_retention`, `test_restore_backup`, `test_store_maintenance`, `test_db_recovery`, `test_local_access`, `test_checkpoints` (139 tes; satu gagal karena daftar importir `storage_clean`, diperbaiki, 4 tes permintaan lulus ulang); `test_route_inventory`, `test_docs_sync`, `test_repo_hygiene` lulus. Suite penuh: CI.

## Audit `securitymaxxing:diff`
Ditinjau pembuatnya sendiri. Tidak ada pemblokir. Rute baru di belakang `LocalAccessMiddleware`, tidak di `remote_access.ALLOWED`, bukan tool agen; tidak ada rahasia atau dependensi baru.
