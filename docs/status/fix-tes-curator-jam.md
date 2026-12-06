# Perbaikan tes curator bergantung jam (fix-tes-curator-jam)
- Status: selesai (sebelumnya: menunggu pemilik; ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-25 (sesi fix-tes-curator-jam, Sonnet, Works Debugger)
- Branch / worktree: fix-tes-curator-jam di D:\Works-AI-Agent\fix-tes-curator-jam
- Langkah terakhir selesai: tes `ApiTests` membekukan jam curator di `NOW`; PR #753 dibuka
- Langkah berikutnya: merge oleh main chat setelah `ci-ok` hijau dan izin pemilik
- Menunggu: main chat

## Akar masalah
`test_memory_curator.ApiTests.test_settings_and_merge_decisions` memakai `NOW = 2026-10-25` untuk mengisi data, tetapi `POST /api/curator/run` memanggil `curator.run(manual=True)` tanpa `now`, sehingga curator membaca `datetime.now(timezone.utc)`. Memori `a` terakhir dipakai 1 hari sebelum `NOW`; begitu jam nyata lewat sekitar 29 hari dari `NOW` (mulai 2026-11-23), memori itu diarsipkan sebelum `_propose_merges` jalan dan usulan gabung kosong (`0 != 1`).

## Bukti repro (deterministik)
Jam `memory_curator.datetime` dibekukan lewat `run_offline_tests.py -k test_memory_curator`: tanggal 2026-10-26 lulus (28/28); 2026-11-23 dan 2026-11-25 gagal `0 != 1`. Setelah perbaikan, tes lulus pada jam nyata 2026-11-25.

## Perbaikan
Hanya berkas tes: `FrozenDatetime` dan `mock.patch.object(curator, "datetime", ...)` di `ApiTests.setUp`. Kode aplikasi tidak diubah.
