# Status: Perbaikan cache `model_catalog` basi di Windows (`fix-model-catalog-cache`)

- Status: selesai (sebelumnya: siap PR (menunggu CI `ci-ok` dan merge pemilik); ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-12-02 07:06 WIB (worker Orca Works Backend, Antigravity)
- Branch / worktree: `fix-model-catalog-cache` di `D:\Works-AI-Agent\fix-model-catalog-cache`
- Rujukan: CI `main` merah di `933404b2` (run 46696490594, backend shard 2/4), persetujuan pemilik 2026-12-02 (item 54).

## Penyebab
`services/agent/model_catalog.py` (`_read_cached_json`) menyimpan cache memori `_file_cache` dengan tanda tangan `(st_mtime_ns, st_size)`. Pada `test_openrouter_401_or_429_does_not_retry_and_models_dev_still_updates`, `refresh()` dipanggil dua kali dengan `now=NOW` yang sama sehingga `state.json` ditulis dua kali dengan panjang identik (`key_rejected` dan `rate_limited` sama-sama 12 karakter). Di Windows, resolusi mtime kasar dapat menempatkan kedua tulisan pada tik yang sama, sehingga `_read_cached_json` mengembalikan salinan lama dari `_file_cache` (`AssertionError: 'key_rejected' != 'rate_limited'`).

## Bukti
Tes regresi deterministik `TransportAndCacheTests.test_atomic_write_invalidates_file_cache_when_mtime_and_size_unchanged` menulis dua payload berukuran sama lewat `_atomic_write_json` ke `state.json` dengan `os.utime` dipaksa ke timestamp tetap `1_700_000_000_000_000_000` ns setelah tiap tulis lalu membaca lewat `_read_cached_json`:
- Sebelum perbaikan: **GAGAL** (`AssertionError: {'last_error': 'key_rejected'} != {'last_error': 'rate_limited'}`).
- Sesudah perbaikan: **LULUS**.

Audit pemanggil (`rg -n "_atomic_write_json|_file_cache|_read_cached_json" services/agent/` dan jalur tulis di `model_catalog.py`): seluruh penulisan berkas katalog (`state.json`, `models_dev.json`, `openrouter.json`) hanya melalui `_atomic_write_json`.

## Perubahan
- `services/agent/model_catalog.py`: menambahkan `_file_cache.pop(str(target), None)` di `_atomic_write_json` tepat setelah `os.replace(tmp, target)` berhasil.
- `services/agent/test_model_catalog.py`: menambahkan `test_atomic_write_invalidates_file_cache_when_mtime_and_size_unchanged` (tanpa mengubah tes yang ada).

## Hasil tes
- `run_offline_tests.py -k test_model_catalog`: 12/12 lulus (0 gagal, 0 galat, 0 skip).
- `run_offline_tests.py --shard 2/4`: 1376/1376 lulus (96 modul, 0 gagal, 0 galat, 6 skip, 0 koneksi non-loopback diblokir).
