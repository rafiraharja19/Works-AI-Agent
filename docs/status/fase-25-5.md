# 25.5 Katalog dan unduh model Ollama (backend, KL-5)
- Status: PR #763 terbuka; suite lokal 5467 test 0 gagal; CI `backend` dibatalkan batas 45 menit (main juga sampai batas itu); menunggu keputusan orkestrator
- Diperbarui: 2026-11-26 (worker 25.5)
- Branch / worktree: fase-25-5-katalog-ollama di D:\Works-AI-Agent\fase-25-5-katalog-ollama
- Langkah terakhir selesai: katalog 10 entri terverifikasi dari halaman resmi ollama.com (2026-11-26), `local_models.py`, tiga rute (blok terpisah di akhir `routers/providers.py`), 50 test di `test_local_models.py`, inventaris rute + kontrak OpenAPI, dokumen (api-endpoints, error-handling, providers, environment, code-map); perbaikan tinjauan kode (batal saat menyambung = `pull_cancelled`, `START_TIMEOUT`, cek disk memperhitungkan model terpasang, path dibuang dari teks galat Ollama)
- Langkah berikutnya: pantau `ci-ok` dan tinjauan; perbaiki bila gagal; kirim worker_done; tidak merge
- Menunggu: jawaban orkestrator soal batas `timeout-minutes: 45` job backend (di luar baris 25.5); CI dijalankan ulang oleh push ini
- Rencana disetujui: docs/design/rencana-fase-25-34.md §5 baris 25.5 (KL-5 disetujui 2026-11-20; mulai 25.5 disetujui pemilik 2026-11-26)
- Bahan: services/agent/catalog/ollama_models.json, services/agent/local_models.py, services/agent/test_local_models.py
- Aturan khusus alur: rute baru di blok terpisah paling akhir `routers/providers.py` (25.4 menyentuh berkas yang sama); tidak menyentuh rute 25.2; tidak ada UI (25.8), kunci (25.6), harga (25.4)

## Catatan
- Spesifikasi tiap model hanya dari halaman resmi ollama.com pada 2026-11-26. Tidak dimasukkan karena tidak terverifikasi: `qwen3-coder:480b-cloud` (halaman 404), `gemma3:1b` (lencana dan input tag bertentangan).
- `min_ram_gb` adalah perkiraan aturan (ukuran GB x 1,25 + 1, dibulatkan ke 2/4/8/12/16/24/32/48/64), bukan angka ollama.com.
- `nomic-embed-text:v1.5`: halaman tag menulis konteks 2K, blob parameter `num_ctx 8192`; dipakai 2048 (tabel tag).
- Pembatalan: menutup soket dari thread lain tidak membangunkan `recv` di Windows, jadi pembaca bangun tiap `POLL_SECONDS` dan memeriksa tanda batal.
