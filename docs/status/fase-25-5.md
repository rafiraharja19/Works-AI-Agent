# 25.5 Katalog dan unduh model Ollama (backend, KL-5)
- Status: PR #763 terbuka, head b52a225c; suite lokal 5467 test 0 gagal; CI `backend` dibatalkan batas 45 menit (run 45736989226 dan 45742248485); menunggu perbaikan CI item 14 (dua shard)
- Diperbarui: 2026-11-26 (worker 25.5, serah-terima ke orkestrator)
- Branch / worktree: fase-25-5-katalog-ollama di D:\Works-AI-Agent\fase-25-5-katalog-ollama
- Langkah terakhir selesai: katalog 10 entri terverifikasi dari halaman resmi ollama.com (2026-11-26), `local_models.py`, tiga rute (blok terpisah di akhir `routers/providers.py`), 50 test di `test_local_models.py`, inventaris rute + kontrak OpenAPI, dokumen (api-endpoints, error-handling, providers, environment, code-map); perbaikan tinjauan kode (batal saat menyambung = `pull_cancelled`, `START_TIMEOUT`, cek disk memperhitungkan model terpasang, path dibuang dari teks galat Ollama)
- Langkah berikutnya: setelah PR CI item 14 merge dan 25.4 (#762) merge, worker baru di worktree ini: `git merge origin/main` (selesaikan konflik docs/error-handling.md, docs/providers.md, SHA kontrak di test_route_inventory.py), satu run CI, `ci-ok` hijau, lalu merge hanya dengan izin pemilik
- Menunggu: PR perbaikan CI item 14 (worker ctx_eea46244b477), merge #762, dan izin merge pemilik. Jangan re-run CI dan jangan ubah .github/workflows
- Rencana disetujui: docs/design/rencana-fase-25-34.md §5 baris 25.5 (KL-5 disetujui 2026-11-20; mulai 25.5 disetujui pemilik 2026-11-26)
- Bahan: services/agent/catalog/ollama_models.json, services/agent/local_models.py, services/agent/test_local_models.py
- Aturan khusus alur: rute baru di blok terpisah paling akhir `routers/providers.py` (25.4 menyentuh berkas yang sama); tidak menyentuh rute 25.2; tidak ada UI (25.8), kunci (25.6), harga (25.4)

## Catatan
- Spesifikasi tiap model hanya dari halaman resmi ollama.com pada 2026-11-26. Tidak dimasukkan karena tidak terverifikasi: `qwen3-coder:480b-cloud` (halaman 404), `gemma3:1b` (lencana dan input tag bertentangan).
- `min_ram_gb` adalah perkiraan aturan (ukuran GB x 1,25 + 1, dibulatkan ke 2/4/8/12/16/24/32/48/64), bukan angka ollama.com.
- `nomic-embed-text:v1.5`: halaman tag menulis konteks 2K, blob parameter `num_ctx 8192`; dipakai 2048 (tabel tag).
- Pembatalan: menutup soket dari thread lain tidak membangunkan `recv` di Windows, jadi pembaca bangun tiap `POLL_SECONDS` dan memeriksa tanda batal.
