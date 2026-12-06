# Insiden DB setelah update 1.9.7 → 1.10.0 (2026-11-17)
- Status: selesai (sebelumnya: menunggu pemilik (langkah manual penempatan berkas pulihan); ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-17 02:00 WIB (sesi insiden-db, Sonnet)
- Branch / worktree: claude/insiden-db-1-10-0-72e0c8 di D:\VSCode\Works-AI-Agent\.claude\worktrees\fase-14b-l-ci-1-percepat-ci-f6da48
- Langkah terakhir selesai: pemulihan ke berkas baru, verifikasi backend 1.10.0 pada salinan, analisis akar masalah, perbaikan backup 0 byte
- Langkah berikutnya: pemilik menempatkan berkas pulihan; PR perbaikan `pre_migration_backup` ditinjau dan di-merge dengan izin pemilik
- Menunggu: pemilik
- Bahan: berkas pulihan `D:\VSCode\Works-pulih-20261117\works-pulih-20261117.db` (di luar repo, berisi rahasia terenkripsi: jangan di-commit)

## Gejala
Setelah update, Works menampilkan "Works cannot read its database. The database file is damaged and no healthy backup was found." (mode `db_corrupt`). `works.db` nyata 2.580.480 byte, `user_version` 60.

## Pemulihan (dikerjakan pada salinan; DB nyata tidak disentuh)
- Sumber: salinan `works.db` (tanpa `-wal`/`-shm`: tidak ada di folder nyata). `integrity_check` → "malformed", tetapi semua tabel terbaca.
- Metode: skema dibuat ulang dari `sqlite_master`, baris disalin per tabel, indeks/trigger dibuat sesudahnya, FTS (`messages_fts`, `agent_memories_fts`) di-`rebuild`, `secrets` disalin apa adanya.
- Hasil `quick_check` dan `integrity_check` = ok, `foreign_key_check` kosong.
- `user_version` diset 62 (bukan 60): tabel `schema_migrations` mencatat 1–62 terpasang; angka 60 di berkas rusak itu sendiri basi (lihat akar masalah). Migrasi 63–74 tetap dijalankan 1.10.0 sendiri.

| Tabel | Asli | Pulihan |
|---|---|---|
| conversations | 31 | 31 |
| messages | 154 | 154 |
| secrets | 6 | 6 |
| agent_memories / agent_memory_vec | 0 | 0 |
| schema_migrations | 62 | 62 |
| 84 tabel lain | sama | sama |
| pending_action_results | 10 | **0** (hilang) |

`pending_action_results` hanya menyimpan hasil tool yang menunggu persetujuan (transien); halamannya itu yang rusak dan tidak terbaca. Data terakhir di DB: pesan 2026-11-03, `audit_log` 2026-11-07 22:24, sama dengan pemakaian terakhir di `supervisor.log` (2026-11-07 22:30), jadi tidak ada indikasi data pemakaian yang hilang.

## Verifikasi (backend kode `main`, `WORKS_DATA_DIR` = salinan sementara)
- Migrasi 63–74 sukses; `user_version` 74; `quick_check` ok; sqlite-vec termuat.
- `GET /api/conversations?limit=100` → 200, 31 percakapan.
- 6 rahasia (`groq_api_key`, `claude_code_oauth_token`, `tavily_api_key`, `telegram_bot_token`, `gemini_api_key`, `openrouter_api_key`) semuanya terdekripsi dengan master key di Credential Manager (nilai tidak dicetak; master key hanya dibaca).
- Backup pra-migrasi pada DB sehat tidak 0 byte (1,9 MB, `...-pre-migrate-v62.db`).
- Catatan: pemeriksaan dilakukan lewat `TestClient` tanpa lifespan (tanpa memulai MCP/kanal), bukan lewat `Works.exe`.

## Akar masalah
### (a) Backup 0 byte
`store/db.py::pre_migration_backup` memakai `VACUUM INTO`. Pada DB rusak SQLite membuat berkas tujuan lalu gagal ("malformed"): berkas 0 byte tertinggal. Pengecualian membatalkan migrasi dengan benar, tetapi berkas sisa tidak dihapus. Direproduksi pada salinan: galat + berkas 0 byte. Jadi kelima berkas 0 byte (14 Nov ×3, 17 Nov ×2) adalah percobaan backup yang gagal, bukan backup. Tidak pernah ada backup sehat sebelum migrasi karena DB sudah rusak setiap kali backup dicoba. `usable_backups` sudah menyaring berkas tidak sehat, sehingga pesan "no healthy backup" benar; yang salah hanya sisa berkas yang menyesatkan dan ikut dihitung retensi.

### (b) Kenapa DB rusak
Fakta berkas (read-only, analisis halaman):
- Halaman 584, 585 (tabel `pending_action_results` dan autoindex-nya) dan 369 sekaligus dipakai tabel DAN tercatat di freelist. Itu bentuk korupsi "malformed".
- Header halaman 1 basi: `user_version` 60, padahal `schema_migrations` mencatat 61 dan 62 (diterapkan 2026-11-01 05:11 UTC). Header berasal dari keadaan sebelum 1 Nov, sedangkan isi halaman lain lebih baru. Berkas utama adalah campuran dua keadaan, pola khas WAL yang hilang/tidak cocok dengan berkas utama (sama seperti insiden 2026-10-28), bukan kerusakan migrasi.

Apa yang dapat dipastikan:
- **Bukan migrasi 1.10.0.** Migrasi tidak pernah berjalan: backup pra-migrasi gagal lebih dulu, `schema_migrations` tetap berhenti di 62.
- **Sudah rusak sebelum 17 Nov.** Percobaan backup 14 Nov 18:35 UTC (kode lebih baru dari 1.9.7, mis. build dev/uji dengan data dir nyata) sudah gagal dengan 0 byte. 1.9.7 start 01:25 normal karena tidak ada pemeriksaan integritas saat start dan halaman rusak tidak tersentuh; backup dengan `VACUUM INTO` adalah yang pertama membaca semuanya.
- Kill saat `quitAndInstall` (01:27) tidak terbukti menyebabkan; di mode WAL kill normal tidak merusak berkas. `mtime` 01:39:52 = checkpoint saat koneksi 1.10.0 menutup.

Yang TIDAK dapat dibuktikan: proses/peristiwa persis yang membuat berkas utama dan WAL tidak serasi (kandidat: proses lain/dev yang membuka DB nyata pada 14–15 Nov, atau berkas `-wal` yang hilang/tersalin terpisah). Tidak ada `-wal`/`-shm` tersisa, jadi tidak bisa dibuktikan dari berkas. Pertanyaan ke pemilik: adakah `npm start`/dev run atau salinan manual `works.db` sekitar 15 Nov 01:35–03:53 WIB?

## Perbaikan kode
`pre_migration_backup`: bila `VACUUM INTO`/`_strip_secrets` gagal, berkas tujuan dihapus lalu galat diteruskan (migrasi tetap dibatalkan). Uji: `PreMigrationBackupTests.test_failed_backup_leaves_no_empty_file_and_aborts_open`.

Tidak dikerjakan (usulan terpisah): pemeriksaan `quick_check` ringan saat start 1.9.x/1.10 agar korupsi terdeteksi saat terjadi, bukan saat migrasi; backup terjadwal berkala (tidak ada backup sehat sama sekali sekarang).
