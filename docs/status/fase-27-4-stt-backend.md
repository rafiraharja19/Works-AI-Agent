# Fase 27.4: backend STT `POST /api/stt` 🔒
- Status: **berjalan (PR terbuka ke `main`, menunggu tinjauan keamanan pemilik sebelum merge)**
- Diperbarui: 2026-12-08 WIB (Works Backend)
- Branch / worktree: `fase-27-4-stt-backend` di `D:\Works-AI-Agent\fase-27-4-stt-backend`
- Item papan: 63
- Langkah terakhir selesai: implementasi `POST /api/stt` di `routers/stt.py`, registrasi di `main.py`, validasi format & durasi WebM/Ogg di memori, integrasi `provider_router` + `key_pool`, pemetaan galat non-500, uji offline `test_stt.py` + `test_route_inventory.py` + sinkronisasi dokumen
- Langkah berikutnya: CI `ci-ok` hijau, tinjauan keamanan pemilik (🔒), merge ke `main`, lalu lanjut 27.5 (UI `MediaRecorder` + `Settings > Chat > Voice & Input`)
- Menunggu: tinjauan keamanan & izin merge pemilik
- Rencana disetujui: `docs/design/rencana-fase-27-36.md` (§3 butir A4, §5 irisan 27.4)
- Aturan khusus alur: tidak mengubah logika `provider_router.py` maupun `key_pool.py` (pemakaian saja), tidak menyentuh `apps/ui` (27.5) maupun gateway kanal, audio tidak disimpan (tidak ke disk/DB/log), berhenti di PR

## Ringkasan perubahan
Semua jalur kode relatif `services/agent/`.

| Berkas | Perubahan |
|---|---|
| ✅ `routers/stt.py` *(baru)* | Endpoint `POST /api/stt`: menerima `multipart/form-data` (`audio`, opsional `language`/`duration_seconds`) atau body biner langsung `audio/webm`/`audio/ogg`; batas laju 20/menit (`KeyedLimiter`), batas ukuran 5 MB (ditolak dari `Content-Length` maupun saat streaming tanpa `SpooledTemporaryFile`), batas durasi 120 detik (diverifikasi dari `duration_seconds` dan parsing wadah biner EBML `DocType=webm` / Ogg Opus & Vorbis di memori), panggilan Gemini Flash (`gemini-3.5-flash-lite`) lewat `provider_router.adapter_for_model` + `key_pool`, pemetaan semua galat tanpa kunci/penyedia ke kode jelas non-500 tanpa log audio/kunci/transkrip |
| ✅ `main.py` | Mendaftarkan `stt_router` di `app.include_router(stt_router)` |
| ✅ `test_stt.py` *(baru)* | Uji offline dengan klien Gemini palsu & SQLite `:memory:` untuk format valid/tidak valid, MIME spoofing, batas ukuran (raw/multipart/chunked), batas durasi (klaim & biner WebM/Ogg), tanpa kunci/provider nonaktif, failover `key_pool`, seluruh galat penyedia non-500, auth Bearer `LocalAccessMiddleware`, rate limit 429, serta jaminan audio > 1 MB tidak menyentuh disk (`tempfile`), log, maupun DB |
| ✅ `test_route_inventory.py` | Tambah `POST /api/stt` (`speech_to_text_api_stt_post`) dan perbarui `EXPECTED_CONTRACT_SHA256` |
| ✅ `docs/api-endpoints.md`, `docs/code-map.md`, `docs/error-handling.md` | Sinkronisasi rute, peta modul, dan katalog kode galat STT |
| ✅ `docs/PLAN.md` | Pembaruan status baris Fase 27 |

## Kontrak API untuk irisan 27.5 (UI)
- **Endpoint:** `POST /api/stt` (auth `Authorization: Bearer <WORKS_API_TOKEN>`, loopback/Origin lewat `LocalAccessMiddleware`).
- **Masukan:**
  - `multipart/form-data` dengan bagian `audio` (`Content-Type`: `audio/webm` atau `audio/ogg`, parameter seperti `; codecs=opus` diperbolehkan), serta bidang opsional `language` (tag BCP-47, mis. `id`, `en-US`, atau `auto`) dan `duration_seconds` (angka non-negatif).
  - Atau body biner langsung (`Content-Type: audio/webm` / `audio/ogg`) dengan query `?language=&duration_seconds=`.
- **Batas:** ukuran maks 5 MB (`413 audio_too_large`), durasi maks 120 detik (`400 audio_too_long`), batas laju 20 permintaan/menit (`429 rate_limited`).
- **Respons 200:** `{"text": "<transkrip>", "language": "<tag|auto>", "model": "gemini-3.5-flash-lite"}` (rekaman senyap mengembalikan `"text": ""`).
- **Galat kunci/penyedia (bukan 500):** `503 stt_no_api_key` / `stt_provider_disabled`, `429 stt_rate_limited`, `502 stt_provider_rejected` / `stt_provider_denied` / `stt_model_unavailable` / `stt_provider_error`, `503 stt_provider_unavailable` / `stt_network_error`, `504 stt_timeout`.

## Verifikasi offline
- Uji terarah: `test_stt` (23 uji), `test_docs_sync`, `test_route_inventory`, `test_repo_hygiene`, `test_logging_privacy` → 46 uji, 0 gagal.
- Suite penuh `run_offline_tests.py` lokal (`--shard 1/2` 3.074 uji, `--shard 2/2` 2.651 uji): 0 koneksi non-loopback diblokir; seluruh 5.712 uji non-SDK-3.2 (termasuk 23 uji `test_stt`) lulus, sedangkan 13 uji bawaan (`test_decide`, `test_smart_approval`, `test_channel_screening`, `test_key_pool.GeminiPoolClientTests`) gagal hanya karena `.venv` bersama di checkout utama masih memasang `google-genai==2.28.0` sementara `requirements.txt` mensyaratkan `google-genai>=3.2`. Verifikasi penuh 0 gagal pada `google-genai>=3.2` dipastikan lewat CI `ci-ok` pada PR.
