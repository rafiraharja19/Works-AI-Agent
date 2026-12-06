# 25.6 Key pool: batas 50, impor, metrik per kunci (backend, D1, KB-1)
- Status: selesai (sebelumnya: siap commit & buka PR (implementasi, 33 tes `test_key_pool`, 7 tes `test_logging_privacy`, sinkronisasi dokumen, kontrak OpenAPI, serta tinjauan kode & keamanan selesai); ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-26 (worker Antigravity, Gemini 4 Neon High)
- Branch / worktree: fase-25-6-key-pool di D:\Works-AI-Agent\fase-25-6-key-pool
- Langkah terakhir selesai: menyelesaikan batas 50 kunci (`MAX_KEYS = 50`, `MAX_EXTRA_KEYS = 49`), `POST /api/providers/{provider_id}/keys/import` (pembacaan streaming terbatas 513 KiB / 128 KiB teks, pola per `kind`, dedupe tersimpan + dalam kiriman, atomik via `secret_store.atomic()`, `409 key_limit`), metrik proses per kunci di `public_keys()` (`hint` `…abcd`, `calls`, `tokens`, `last_error_code`, `cooldown_until`, `cooldown_seconds`), pembersihan memori saat kunci/provider dihapus, 33 tes `test_key_pool.py`, 7 tes `test_logging_privacy.py`, sinkronisasi `api-endpoints.md`, `error-handling.md`, `providers.md`, `code-map.md`, dan `test_route_inventory.py` (SHA `be84b17e9fee96043ce33cc7384990bb866bc54dccad1045e8d83b8e573bbfe7`)
- Langkah berikutnya: commit, cek tidak ada run CI paralel berjalan, push cabang `fase-25-6-key-pool`, buka PR, pantau `ci-ok` (dua shard) dan review, lalu `worker_done` (jangan merge)
- Menunggu: CI PR (`ci-ok`) setelah push
- Rencana disetujui: `docs/design/rencana-fase-25-34.md` §2 (KB-1), §5 baris 25.6 (dan 25.9 untuk keselarasan kontrak UI); `docs/design/mockup-fase-25-34.html` tab D1

## Keputusan pola kunci impor per `kind` (keputusan koordinator 2026-11-26)
- `gemini`: `^AIza[0-9A-Za-z_-]{35}$` — format resmi kunci API Google AI Studio / Gemini (39 karakter).
- `anthropic`: `^sk-ant-[A-Za-z0-9_-]{20,4089}$` — awalan resmi kunci Anthropic dengan batas atas total 4.096 karakter selaras `secret_store.MAX_VALUE_CHARS` sehingga baris terlalu panjang ditolak sebagai `invalid` (tidak memicu `SecretError` di tengah loop).
- `openai_compat`: `^[\x21-\x7e]{8,4096}$` — bentuk longgar yang sama dengan `provider_admin._PROBE_KEY` (ASCII tercetak tanpa spasi/kontrol, panjang 8–4.096) karena `openai_compat` mencakup banyak vendor dengan beragam format (`sk-`, `gsk_`, `sk-or-v1-`, hex polos, dan token server lokal).
- Penyimpanan: lewat `secret_store.atomic()` sebagai `secret:<provider>_k_<8hex>` (tanda `-` pada `provider_id` menjadi `_`); kunci pertama mengisi `api_key_ref` bila masih kosong, sisanya masuk `extra_key_refs`.
- Keamanan: nilai kunci tidak pernah keluar di respons API (hanya `hint` `…abcd` untuk panjang ≥ 12), log, pesan galat `409`/`422` (`include_input=False`), maupun `audit_log` (hanya hitungan `{found, duplicates, invalid, total}`); ukuran body HTTP dibatasi streaming (`413 body_too_large`) dan teks dibatasi `128 KiB`; rute tidak masuk daftar putih `remote_access.py`.

## Ringkasan uji lokal
- `test_key_pool`: 33/33 lulus, 0 koneksi diblokir.
- `test_logging_privacy`: 7/7 lulus (termasuk uji anti-bocor `keys/import` pada 200/409/422, log, stdout/stderr, `audit_log`, `providers`, `provider_models`).
- `test_docs_sync`: 4/4 lulus.
- `test_route_inventory`: 3/3 lulus.
- `test_shipped_manifest`: 12/12 lulus.
- `test_model_provider_21_7_3`: 5/5 lulus; `test_provider_router`: 13/13 lulus; `test_remote_access`: 29/29 lulus.
- `run_offline_tests.py` penuh: 5494/5495 lulus, 0 error, 0 koneksi non-loopback diblokir; 1 gagal pra-ada di `test_model_catalog.TransportAndCacheTests.test_openrouter_401_or_429_does_not_retry_and_models_dev_still_updates` (flaki resolusi `st_mtime` Windows saat `len("key_rejected") == len("rate_limited") == 12`; di luar lingkup 25.6; saat dijalankan terpisah `test_model_catalog` lulus 11/11).
