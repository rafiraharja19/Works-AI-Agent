# 25.5 Katalog dan unduh model Ollama (backend, KL-5)
- Status: selesai (sebelumnya: PR #763 terbuka, head 83adeb78 (merge origin/main 19aed3c6, memuat 25.4 dan PR #764); CI hijau di run 45769592972: `ci-ok` pass, `backend (shard 1/2)` 24m27s, `backend (shard 2/2)` 19m25s, `ui-desktop` 7m25s; siap merge dengan izin pemilik; ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-26 (worker lanjutan 25.5: merge origin/main + CI dua shard)
- Branch / worktree: fase-25-5-katalog-ollama di D:\Works-AI-Agent\fase-25-5-katalog-ollama
- Langkah terakhir selesai: katalog 10 entri terverifikasi dari halaman resmi ollama.com (2026-11-26), `local_models.py`, tiga rute (blok terpisah di akhir `routers/providers.py`), 50 test di `test_local_models.py`, inventaris rute + kontrak OpenAPI, dokumen (api-endpoints, error-handling, providers, environment, code-map); perbaikan tinjauan kode (batal saat menyambung = `pull_cancelled`, `START_TIMEOUT`, cek disk memperhitungkan model terpasang, path dibuang dari teks galat Ollama)
- Langkah terakhir selesai: `git merge origin/main` (konflik docs/api-endpoints.md, error-handling.md, providers.md dan SHA kontrak test_route_inventory.py diselesaikan dengan mempertahankan 25.4 dan 25.5); tes terdampak hijau (test_model_catalog, test_local_models, test_route_inventory, test_docs_sync, test_shipped_manifest, test_migration_upgrade); push; CI dua shard hijau
- Langkah berikutnya: merge oleh koordinator hanya dengan izin pemilik ("merge setelah hijau"), lalu `git -C D:/VSCode/Works-AI-Agent pull --ff-only`
- Menunggu: izin merge pemilik. Jangan re-run CI dan jangan ubah .github/workflows
- Bahan: services/agent/catalog/ollama_models.json, services/agent/local_models.py, services/agent/test_local_models.py
- Aturan khusus alur: rute baru di blok terpisah paling akhir `routers/providers.py` (25.4 menyentuh berkas yang sama); tidak menyentuh rute 25.2; tidak ada UI (25.8), kunci (25.6), harga (25.4)

## Catatan
- Spesifikasi tiap model hanya dari halaman resmi ollama.com pada 2026-11-26. Tidak dimasukkan karena tidak terverifikasi: `qwen3-coder:480b-cloud` (halaman 404), `gemma3:1b` (lencana dan input tag bertentangan).
- `min_ram_gb` adalah perkiraan aturan (ukuran GB x 1,25 + 1, dibulatkan ke 2/4/8/12/16/24/32/48/64), bukan angka ollama.com.
- `nomic-embed-text:v1.5`: halaman tag menulis konteks 2K, blob parameter `num_ctx 8192`; dipakai 2048 (tabel tag).
- Pembatalan: menutup soket dari thread lain tidak membangunkan `recv` di Windows, jadi pembaca bangun tiap `POLL_SECONDS` dan memeriksa tanda batal.
