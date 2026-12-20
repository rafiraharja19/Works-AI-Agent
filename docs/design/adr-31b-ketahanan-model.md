# ADR Fase 31b: Ketahanan Model, Circuit Breaker, Rate-Limit, dan Auto-Continue

Status: **DISETUJUI pemilik 2026-12-20** (gerbang 31b.0 selesai; seluruh keputusan K31b-1..K31b-5 = Opsi A)  
Sumber keputusan & rencana: [audit-orca-menyeluruh-2026-12-15.md](audit-orca-menyeluruh-2026-12-15.md) (butir B1, B2, C1, C5, C6) dan [rencana-fase-31b-31d.md](rencana-fase-31b-31d.md) (§Fase 31b).  
Mockup pasangan: [mockup-31b-ketahanan-model.html](mockup-31b-ketahanan-model.html) (screenshot terang & gelap di `docs/design/screenshots/31b-0-ketahanan-model/`).  
Urutan implementasi: `31b.0 ⏸ → 31b.1 🔒 → 31b.2 → 31b.3 → 31b.4 ∥ 31b.5 → 31b.6 🔒 → 31b.9`.

---

## 1. Konteks & Bukti Kode Nyata

Audit baca-saja terhadap basis kode `main` (migrasi terakhir `0084_side_proposals.sql`) membuktikan 8 celah ketahanan model dan provider yang melatarbelakangi Fase 31b:

| # | Area | Bukti kode nyata (`path:baris`) | Dampak operasional |
|---|---|---|---|
| 1 | Rantai fallback dipotong di indeks 1 | `services/agent/provider_router.py:221-234` (`_override`) hanya menyetel `model: models[0]` dan `fallback_model: models[1] if len(models) > 1 else None`. Padahal `role_routes` & `provider_admin.MAX_ROLE_MODELS = 8` (`provider_admin.py:27`) sudah menyimpan hingga 8 model per peran. | Model ke-3 s.d. ke-8 di Settings > Models tidak pernah dipakai runtime. |
| 2 | `/model` menghapus seluruh cadangan | `services/agent/provider_router.py:170-191` (`apply_conversation_model`) memaksa `"fallback_model": None`. | Percakapan dengan override `/model` langsung gagal total saat 429/503 meski peran punya cadangan. |
| 3 | `RecoveryState` hanya 1 hop, tanpa breaker | `services/agent/gemini_client.py:559-661` (`RecoveryState`, `_stream_with_recovery`) hanya memegang satu `fallback_model` dan flag boolean `fallback_used`; `schemas.py:29` hanya punya `fallback_model: Optional[str]`; `resume_guard.py:43-47` hanya memvalidasi 1 fallback. | Tidak ada fallback multi-hop lintas provider, dan model yang terus gagal 5xx/429 tetap dipukul pada giliran berikutnya. |
| 4 | Jalur non-agentic masih hardcode Gemini | `services/agent/gemini_client.py:155-157, 416, 464-468` memakai `model_registry.FALLBACK_CHAIN` (`("gemini-3.5-flash", "gemini-3.6-flash", "gemini-3.5-flash-lite")`, `model_registry.py:165`). | Pemanggil non-legacy jatuh ke nama model Gemini yang di-hardcode saat `fallback_models=None`. |
| 5 | Cooldown kunci hilang saat restart & bypass pada 1 kunci | `services/agent/key_pool.py:33-35, 110-127` menyimpan `_cooldowns` dan `_metrics` di memori saja (`time.monotonic()`); hanya status `disabled` (401/402) yang masuk tabel `provider_key_state` (`0025_key_pool.sql:6-12`). Selain itu, `provider_router.py:765-767` hanya membungkus `KeyPoolAdapter` bila `key_pool.has_pool(row)` (`len(refs) > 1`, `key_pool.py:67-68`), sehingga provider berkunci tunggal (`QuotaGuardedAdapter`, `:422-429`) tidak pernah mencatat cooldown 429 atau menonaktifkan kunci 401/402. | Restart langsung memukul ulang kunci yang sedang kena rate-limit; provider berkunci tunggal tidak terlacak di status kesiapan. |
| 6 | Klasifikasi galat hanya 3 kelas; `Retry-After` Gemini tidak dibaca | `services/agent/providers/errors.py:208-217` (`classify_error`) hanya mengenal `quota`, `transient`, `permanent` (tanpa `auth` dan `model_unavailable`; `404` & `413` dicampur di `model_unfit`, `:119-123`). `providers/gemini.py:166-183, 203-214` tidak menangkap `google.genai.errors.APIError` pada `stream()`/`generate()`, sehingga `exc.retry_after` selalu `None` pada `KeyPoolAdapter._failover` (`provider_router.py:646`) walau `APIError` membawa `exc.response` & `exc.details` (`google.rpc.RetryInfo`). `providers/common.py:83-88` hanya mem-parse `retry-after` numerik dan membuang format tanggal HTTP serta seluruh header `x-ratelimit-*` / `anthropic-ratelimit-*`. | Tidak bisa membedakan model tidak tersedia vs auth vs payload terlalu besar; cooldown Gemini selalu jatuh ke default 60 dtk; tidak ada data jendela rate-limit untuk roster UI. |
| 7 | Peralihan model tidak terlihat & `messages.model` menyimpan model diminta | `services/agent/response_telemetry.py:592-608` hanya menghasilkan `fallback_from` (tanpa alasan, tanpa urutan hop). Tidak ada frame SSE `model_switch`. Di `chat_pipeline/stream_response.py:882, 927`, pesan disimpan dengan `model=route.model` (model yang diminta), bukan `actual_model` hasil fallback. | Pengguna tidak tahu model mana yang benar-benar menjawab atau mengapa beralih; riwayat tidak bisa merender chip transkrip. |
| 8 | Tidak ada cek kesiapan pra-kirim & auto-continue | `routers/inbox.py:234-258` (`setup_status`) hanya mengecek `enabled` + `has_key` / lokal — tidak mengecek semua kunci cooldown/nonaktif, budget bulanan (`budget_guard.py:38-50`), batas harian provider, atau circuit breaker terbuka. `scheduler.py:74-93` selalu membuat percakapan baru (`conversation_id=None`), belum ada mekanisme melanjutkan percakapan yang terhenti karena kuota. | Pengguna baru tahu kunci/kuota bermasalah setelah pesan gagal; giliran panjang yang kena 429 harian harus diulang manual. |

### Pemetaan Dampak (`graphify-out/graph.json`)

Diperiksa lewat `graphify query` terhadap `D:/VSCode/Works-AI-Agent/graphify-out/graph.json` sebelum audit berkas:

| Berkas | Derajat | Pemanggil kode utama (non-test) | Irisan 31b |
|---|---:|---|---|
| `provider_router.py` | 775 | `gemini_client.py`, `chat_pipeline/stream_response.py`, `provider_admin.py`, `resume_guard.py`, `routers/conversations.py`, `routers/stt.py`, `routers/usage.py`, `context_usage.py` | 31b.1, 31b.2, 31b.4, 31b.5 |
| `gemini_client.py` | 672 | `chat_pipeline/stream_response.py`, `chat_pipeline/resume_response.py`, `chat_pipeline/helpers.py`, `subagents.py`, `goal.py`, `learning.py`, `proactive.py`, `smart_approval.py`, `explain_notes.py` | 31b.1, 31b.2, 31b.3 |
| `chat_pipeline/stream_response.py` | 452 | `channels.py`, `chat_pipeline/resume_response.py`, `routers/chat_stream.py` | 31b.2, 31b.3, 31b.6 |
| `response_telemetry.py` | 430 | `chat_pipeline/stream_response.py`, `chat_pipeline/resume_response.py`, `chat_pipeline/finalize.py`, `gemini_client.py`, `schemas.py`, `subagents.py` | 31b.2, 31b.3 |
| `run_manager.py` | 310 | `channels.py`, `main.py`, `scheduler.py`, `routers/tasks.py`, `routers/schedule.py`, `routers/side_chat.py` | 31b.6 |
| `provider_admin.py` | 298 | `routers/providers.py`, `routers/secrets.py` | 31b.1, 31b.4 |
| `providers/errors.py` | 277 | `gemini_client.py`, `provider_router.py`, `providers/{common,gemini,anthropic}.py`, `chat_pipeline/{stream_response,resume_response}.py`, `run_manager.py`, `routers/stt.py` | 31b.1, 31b.2, 31b.3 |
| `routers/providers.py` | 259 | `main.py` | 31b.4 |
| `providers/gemini.py` | 206 | `provider_router.py`, `gemini_client.py` | 31b.1, 31b.5 |
| `key_pool.py` | 167 | `provider_router.py`, `provider_admin.py`, `routers/stt.py` | 31b.1, 31b.4, 31b.5 |
| `providers/common.py` | 166 | `providers/{gemini,openai_compat,anthropic}.py`, `prompt_builder.py` | 31b.5 |
| `providers/openai_compat.py` | 166 | `provider_router.py` | 31b.5 |
| `scheduler.py` | 157 | `main.py`, `background.py`, `routers/schedule.py`, `webhooks.py`, `workflows.py` | 31b.6 |
| `providers/anthropic.py` | 129 | `provider_router.py` | 31b.5 |

Catatan: `chat_pipeline/stream_response.py` juga dipakai oleh Fase 31c dan 31d, sehingga Fase 31b, 31c, dan 31d berjalan berurutan sesuai `rencana-fase-31b-31d.md:20`.

---

## 2. Spike Analisis Provider: Klasifikasi Galat & Header Rate-Limit

### 2.1 Klasifikasi Galat Kanonik (`providers/errors.py`)

`classify_error(exc)` diperluas dari 3 kategori menjadi **5 kategori** (`quota`, `transient`, `model_unavailable`, `auth`, `permanent`). Agar backward-compatible dengan pemanggil lama, `ProviderError.kind` selalu salah satu dari 5 nilai ini, dan setiap kategori menentukan aksi otomatis yang pasti:

| Kategori (`kind`) | Arti | Aksi di `KeyPool` (kunci) | Aksi di `model_health` (breaker) | Aksi di `RecoveryState` (sebelum delta pertama) | Auto-continue (`31b.6`) |
|---|---|---|---|---|---|
| `quota` | Rate limit / kuota habis (429, `RESOURCE_EXHAUSTED`, `rate_limit_error`, kuota harian lokal) | Cooldown kunci (`retry_after` atau default 60 dtk, maks 24 jam untuk reset harian / 1 jam jika tanpa sinyal eksplisit) | Tidak langsung membuka breaker permanen; catat cooldown model bila semua kunci provider sedang cooldown | Coba kunci lain di provider sama → bila habis, langsung pindah ke model berikutnya di rantai (tanpa retry sabar di model sama) | **Ya**, bila seluruh rantai gagal karena `quota` dan waktu reset paling awal `<= 24 jam` |
| `transient` | Gangguan sementara (500, 502, 503, 504, Anthropic 529 `overloaded_error`, timeout, putus koneksi) | Tidak mengubah status kunci | Tambah `consecutive_failures`; buka breaker saat mencapai ambang (`N = 3`) | Retry sabar / 1x retry cepat → setelah `PATIENT_FALLBACK_AFTER = 2` gagal, pindah ke model berikutnya di rantai | Tidak |
| `model_unavailable` | Model tidak ditemukan, dihentikan, atau tidak bisa diakses kunci/paket ini (404, `NOT_FOUND`, `model_not_found`, `decommissioned`, 400 `model ... not supported`) | Tidak menonaktifkan kunci (kunci sah, hanya modelnya tidak ada) | Buka breaker model dengan TTL pendek-menengah (mis. 15 mnt) agar tidak terus dipukul; tertutup otomatis bila model diubah/di-reset | **Pola `codex-unavailable-model-retry`:** bila model saat ini berasal dari override `/model` atau bukan model utama peran, ulangi **sekali** di model utama peran (`role[0]`, bila berbeda & sehat); sisanya lanjut ke rantai cadangan tanpa mengulang model yang sama | Tidak |
| `auth` | Kunci tidak valid, kedaluwarsa, tanpa kredit, atau diblokir (401, 402, 403 key-rejected, Gemini 400 `API_KEY_INVALID` / `API key not valid`) | **Nonaktifkan kunci** di `provider_key_state` (persisten sampai kunci diganti / di-reset) | Tidak membuka breaker model lintas kunci; bila seluruh kunci provider nonaktif, model milik provider itu dilewati | Coba kunci lain di provider sama → bila semua kunci provider nonaktif, pindah ke model berikutnya di rantai (bisa lintas provider) | Tidak |
| `permanent` | Parameter salah (400 non-auth, non-model), 403 izin region/project, 413 payload melebihi batas konteks/paket, `DecisionBlocked`, filter keamanan | Tidak mengubah status kunci | Tidak menambah gagal breaker | **Kecuali `413` (`payload_too_large`):** boleh pindah sekali ke model cadangan di rantai yang punya batas konteks lebih besar (`context_tokens` lebih tinggi). Galat `permanent` lain langsung berhenti tanpa retry/fallback. | Tidak |

#### Bukti Pemetaan Galat per Provider

| Provider | `quota` | `transient` | `model_unavailable` | `auth` | `permanent` |
|---|---|---|---|---|---|
| **Google Gemini** (`google-genai` `APIError` memiliki `.code`, `.status`, `.details`, `.response` — terverifikasi di `.venv` `google.genai.errors.APIError.__init__`) | `code == 429` atau `status == "RESOURCE_EXHAUSTED"` (body `details[]` dapat memuat `google.rpc.RetryInfo` & `QuotaFailure`) | `code in {500, 502, 503, 504}`, `status in {"INTERNAL", "UNAVAILABLE", "DEADLINE_EXCEEDED"}`, `TimeoutError`, `ConnectionError` | `code == 404` atau `status == "NOT_FOUND"` atau (`code == 400` + `"not found"` / `"not supported for generatecontent"` / `"is no longer available"` pada teks model) | `code in {401, 402}`, `code == 403` saat `_is_key_rejected_403` True (`API_KEY_INVALID`, `API_KEY_SERVICE_BLOCKED`, dll.), `code == 400` + `reason == "API_KEY_INVALID"` atau marker `"api key not valid"` / `"api key expired"` | `code == 400` lain, `code == 403` region/project (`PERMISSION_DENIED` non-key, `SERVICE_DISABLED`, `location is not supported`), `code == 413`, `DecisionBlocked` |
| **OpenAI-compatible** (OpenAI, Groq, OpenRouter, DeepSeek, Mistral, xAI, Cerebras, Together, Fireworks, Ollama/LM Studio) | `code == 429` atau `error.code in {"rate_limit_exceeded", "insufficient_quota"}` atau `error.type == "tokens"` / `"requests"` | `code in {500, 502, 503, 504, 520, 522, 524}`, `httpx.TimeoutException`, `httpx.ConnectError`, `httpx.RemoteProtocolError` | `code == 404` atau `error.code in {"model_not_found", "model_decommissioned"}` atau (`code == 400` + `"model"` + (`"does not exist"` / `"not found"` / `"decommissioned"` / `"not available"`)) | `code in {401, 402}` (`invalid_api_key`, `authentication_error`, OpenRouter `402` kredit habis), `code == 403` dengan `invalid_api_key` / `unauthorized` | `code == 400` lain (`context_length_exceeded`, `invalid_request_error`), `code == 413`, `code == 422` |
| **Anthropic** (`api.anthropic.com/v1/messages` + SSE `event: error`) | `code == 429` atau `error.type == "rate_limit_error"` (HTTP maupun SSE `ProviderErrorFromEvent`, `providers/anthropic.py:215-224`) | `code in {500, 502, 503, 504, 529}`, `error.type in {"api_error", "overloaded_error"}`, transport `httpx` | `code == 404` atau `error.type == "not_found_error"` + `"model"` | `code in {401, 402}`, `error.type in {"authentication_error", "billing_error"}`, `code == 403` + `permission_error` terkait kunci | `code == 400` (`invalid_request_error`), `code == 413` (`request_too_large`) |

Catatan penting hasil audit kode:
1. Substring `"429"` mentah pada `providers/errors.py:211` (`"429" in text`) dihapus untuk mencegah false-positive terhadap request ID / port; gunakan `code == 429`, token `RESOURCE_EXHAUSTED`, atau `error.type == "rate_limit_error"`.
2. Di `providers/gemini.py`, `stream()` dan `generate()` akan menangkap `google.genai.errors.APIError` untuk mengekstrak `retry_after` (dari header `retry-after` maupun `details[].retryDelay`) dan `upstream_code`/`quota_metric` tanpa membocorkan isi pesan rahasia, lalu meneruskannya sebagai `ProviderError` yang terklasifikasi.

### 2.2 Header Rate-Limit & Semantik Waktu Reset per Provider (`31b.5`)

Semua adapter HTTP (`openai_compat.py`, `anthropic.py`) dan `gemini.py` (saat `APIError` memiliki `.response`/`.details`, serta bila `google-genai` menyertakan response headers) menormalisasi snapshot rate-limit ke satu objek `RateLimitSnapshot` di `providers/common.py`.

| Provider / Keluarga | Header / Sumber Resmi | Format Nilai Reset | Catatan & Kondisi `"unknown"` |
|---|---|---|---|
| **OpenAI & OpenAI-compatible** (OpenAI, Groq, Cerebras, Together, Fireworks, Mistral) | `x-ratelimit-limit-requests`, `x-ratelimit-remaining-requests`, `x-ratelimit-reset-requests`, `x-ratelimit-limit-tokens`, `x-ratelimit-remaining-tokens`, `x-ratelimit-reset-tokens`, `retry-after` | Durasi kompak Go-style (`6m0s`, `1s`, `500ms`, `2h15m30s`, `1d4h`) atau angka detik (`60`) atau Unix epoch (`1797720000`) | Bila header tidak ada (mis. Ollama, LM Studio, DeepSeek, beberapa proxy), status jendela = **`"unknown"`**, `remaining = None`, `limit = None` — **bukan `0`**. |
| **OpenRouter** | `x-ratelimit-limit`, `x-ratelimit-remaining`, `x-ratelimit-reset` (sering ms epoch), `retry-after` | Unix epoch dalam milidetik (`> 1e12`) atau detik (`> 1e9`), plus `retry-after` pada 429 | Bedakan epoch detik vs milidetik secara eksplisit; bila tidak dikirim, status = `"unknown"`. |
| **Anthropic** | `anthropic-ratelimit-requests-limit`, `anthropic-ratelimit-requests-remaining`, `anthropic-ratelimit-requests-reset`, `anthropic-ratelimit-tokens-limit`, `anthropic-ratelimit-tokens-remaining`, `anthropic-ratelimit-tokens-reset`, `anthropic-ratelimit-input-tokens-*`, `anthropic-ratelimit-output-tokens-*`, `retry-after` | ISO-8601 RFC 3339 UTC (`2026-12-20T05:00:00Z`) dan `retry-after` detik/HTTP-date | Header tersedia pada **respons 200 sukses maupun 429**. Parser membaca `requests` + `tokens` (fallback ke `input-tokens` bila `tokens` tidak ada). |
| **Google Gemini** | Respons 200 umumnya **tidak mengirim header `x-ratelimit-*`**. Pada 429 `RESOURCE_EXHAUSTED`: (1) header `retry-after` bila ada; (2) body `error.details[]` dengan `@type` `type.googleapis.com/google.rpc.RetryInfo` → `retryDelay` (format protobuf duration mis. `"42s"`, `"3600.5s"`); (3) `QuotaFailure.violations[].quotaId` (mis. `PerDay` vs `PerMinute`) untuk membedakan jendela RPM/TPM vs RPD. | Protobuf duration (`"Ns"` / `"N.Ns"`) + `retry-after` (detik atau HTTP-date RFC 7231) | Pada kondisi normal tanpa header: `rate_limit_status = "unknown"` (digabung dengan `daily_request_limit` lokal bila pengguna mengaturnya di Settings > Models). Bila 429 dengan `RetryInfo`, `reset_at = now + retryDelay` disimpan untuk cooldown & auto-continue. |
| **Provider lokal** (Ollama, LM Studio, llama.cpp, vLLM, Jan) | Tidak mengirim header rate-limit | — | Selalu `"unknown"` (atau `"local"` / tanpa batas remote), tidak pernah dilaporkan sebagai `0` tersisa. |

**Parser `retry-after` bersama (`providers/common.py`):**
- Mendukung 3 format: (1) angka detik (`"30"`, `"1.5"`), (2) HTTP-date RFC 7231 (`email.utils.parsedate_to_datetime`), (3) Go/protobuf duration (`"6m0s"`, `"42s"`, `"500ms"`).
- Nilai negatif atau tak terbaca dianggap `None`. Nilai positif dijepit ke rentang aman untuk cooldown kunci (`[1s, 86400s]`), sementara `reset_at` asli tetap dicatat untuk cek batas `<= 24 jam` pada `31b.6`.

---

## 3. Desain per Irisan (`31b.1` s.d. `31b.6`)

### 31b.1 🔒 — Cooldown Kunci & Circuit Breaker Model Persisten (C6)

**Tujuan:** Cooldown kunci API bertahan melintasi restart, provider berkunci tunggal ikut terlacak, dan model yang rusak berturut-turut dilewati otomatis tanpa menabrak terus-menerus.

1. **Perbaikan celah kunci tunggal (`provider_router.py`):**
   - `KeyPoolAdapter` dipakai untuk **semua** provider yang punya minimal 1 `api_key_ref` (atau `QuotaGuardedAdapter` memanggil helper `key_pool.cooldown()` / `key_pool.disable()` yang sama saat 1 kunci gagal 429/401/402/403-key). Rekomendasi: **satu jalur `KeyPoolAdapter` untuk `len(refs) >= 1`** agar logika failover, cooldown, disable, dan audit identik antara 1 kunci dan N kunci (provider lokal tanpa `api_key_ref` tetap langsung ke `_build()`).
2. **Persistensi cooldown di `provider_key_state` (`key_pool.py`):**
   - Tabel `provider_key_state` yang sudah ada (`0025_key_pool.sql`) diperluas dengan kolom `cooldown_until TEXT`, `cooldown_reason TEXT`, `last_error_code INTEGER`, `updated_at TEXT` (lihat §4).
   - `disabled_reason` dan `disabled_at` diubah menjadi nullable (via rebuild tabel standar SQLite, pola `0064_b3_data_baru.sql:4-17`) sehingga satu baris `(provider_id, ref)` dapat mewakili keadaan `disabled` (kunci mati 401/402/403-key) **atau** `cooldown` sementara (429) tanpa perlu dua tabel terpisah.
   - `key_pool.cooldown()` menulis `cooldown_until` (UTC ISO-8601) ke SQLite **dan** memperbarui cache memori (wall-clock UTC, bukan `time.monotonic()` murni, supaya konsisten setelah restart). Saat startup / cache miss, `key_pool` membaca baris aktif dari `provider_key_state`.
   - `key_pool.reset(provider_id)` dan `key_pool.on_secret_changed(secret_name)` membersihkan status `disabled` **dan** `cooldown_until` sekaligus.
   - **Invarian rahasia:** hanya `provider_id` dan `ref` (`env:NAME` / `secret:name`) yang boleh ditulis ke `provider_key_state`. Nilai kunci mentah tidak pernah masuk kolom, alasan, log, atau audit.
3. **Circuit breaker per model (`model_health.py` baru + tabel `model_health`):**
   - Kunci primer: `model_id TEXT PRIMARY KEY`.
   - State machine 3 keadaan:
     - `closed` (sehat): panggilan normal.
     - `open` (terbuka): model dilewati oleh `RecoveryState` hingga `open_until` (UTC ISO-8601) lewat.
     - `half_open` (probe): setelah `now >= open_until`, tepat **1** permintaan diizinkan mencoba model ini (dijaga lock proses). Jika berhasil → kembali ke `closed` (`consecutive_failures = 0`, `open_until = NULL`). Jika gagal `transient`/`model_unavailable` → kembali ke `open` dengan durasi backoff yang meningkat.
   - Parameter bawaan (konstanta terpusat, dapat diuji deterministik lewat clock suntikan):
     - Ambang buka pada `transient`: **3 kegagalan berturut-turut** (`FAILURE_THRESHOLD = 3`).
     - Durasi buka awal pada `transient`: **60 dtk**, backoff eksponensial `60s → 180s → 600s` (maks `900s` / 15 mnt).
     - Pada `model_unavailable`: buka segera (`consecutive_failures` langsung mencapai ambang) selama **15 menit** (`900s`) agar model yang dihapus/tidak tersedia tidak terus dicoba.
     - Pada `quota` di semua kunci provider: tidak membuka breaker permanen; `key_pool` sudah melacak `cooldown_until` per kunci (sehingga model langsung dilewati saat semua kunci provider cooldown).
     - Reset manual: `POST /api/providers/{id}/keys/reset` juga menutup breaker model milik provider itu, dan endpoint baru `POST /api/models/{model_id:path}/health/reset` disediakan untuk Diagnostics/Settings (Fase 36.5c).

### 31b.2 — Rantai N Model Lintas Provider (C1)

**Tujuan:** Menjalankan seluruh urutan model (1..8 model) yang dikonfigurasi di `role_routes`, lintas provider, melewati breaker terbuka dan provider tanpa kunci siap, sambil menjaga invarian "tanpa retry/fallback setelah delta pertama".

1. **Kontrak `RouteResult` (`schemas.py`):**
   - Tambah field `fallback_models: tuple[str, ...] = ()` pada `RouteResult`.
   - Pertahankan properti / field `fallback_model: Optional[str] = None` tetap sinkron (`fallback_models[0] if fallback_models else None`) agar seluruh pemanggil dan tes lama (`test_routing_matrix.py`, `test_provider_router.py`, `response_telemetry.py`) tetap kompatibel.
2. **Perubahan `provider_router.py`:**
   - `_override(route, role, models)` mengembalikan `model = models[0]`, `fallback_models = tuple(models[1:])`, `fallback_model = models[1] if len(models) > 1 else None`.
   - `apply_conversation_model(route, model_override, has_image=False, role_models=None)`:
     - Model utama menjadi `model_override`.
     - Sisa rantai peran (`[m for m in role_models if m != model_override]`, difilter `vision != False` bila `has_image=True`) tetap disimpan sebagai `fallback_models` — **tidak lagi dikosongkan menjadi `None`**! (Keputusan terbuka K31b-2 memastikan apakah perilaku ini aktif bawaan atau opsional.)
   - **Jalur legacy:** `model_registry.FALLBACK_CHAIN` dan `LEGACY_FALLBACK` hanya dipakai bila `route.routing_mode == "legacy"` (atau tidak ada `role_routes` yang dikonfigurasi dan pemanggil adalah jalur Gemini bawaan). Pada jalur non-legacy dengan `role_routes`, tidak ada penyisipan hardcode Gemini 3.1/3.5.
3. **Perubahan `RecoveryState` & `_stream_with_recovery` (`gemini_client.py`):**
   - `RecoveryState` menerima `fallback_models: Sequence[str] = ()` (selain `fallback_model` untuk kompatibilitas pemanggil lama) dan `primary_role_model: Optional[str] = None` (untuk `31b.3`).
   - Membentuk antrean kandidat terurut tanpa duplikat: `[model, *fallback_models]`.
   - **Lewati kandidat tak sehat sebelum memanggil jaringan:** sebelum mencoba kandidat `m`, cek `model_health.is_open(m)` (kecuali jika *semua* kandidat dalam rantai sedang `open` — dalam kasus ekstrem ini, izinkan 1 percobaan pada kandidat yang `open_until`-nya paling cepat agar tidak gagal semu saat semua breaker sempat terbuka bersamaan).
   - **Batas keras tidak retry/fallback setelah delta pertama (INVARIAN WAJIB):**
     - `delivered` menjadi `True` segera setelah `delta` pertama (teks, thought, atau tool_call) di-yield dari `_stream_with_recovery`.
     - Jika galat terjadi saat `delivered == True`, **dilarang keras** melakukan retry, pindah kunci, atau pindah model. Galat langsung dilempar ke atas agar `stream_response` menandai respons sebagai parsial/interrupted.
     - Tool berefek samping tetap hanya dieksekusi setelah seluruh delta iterasi selesai tanpa error (`gemini_client.py:854-1071`).
   - **Konsistensi lintas iterasi tool & pause/resume:**
     - Setelah model beralih ke `m2` pada iterasi 0, iterasi 1 dst. memakai `m2` dengan sisa rantai `[m3, ...]` (tidak mundur ke `m1` yang gagal di giliran yang sama).
     - `resumable_state` menyimpan `"fallback_models": list(recovery.remaining_fallbacks())` (dan `"fallback_model"` pertama untuk kompatibilitas) serta divalidasi di `resume_guard.py` (panjang `<= provider_admin.MAX_ROLE_MODELS`, tiap elemen model terdaftar atau di `model_registry.MODELS`).
     - Pemanggil `subagents.py:655` ikut meneruskan rantai peran `subagent` / `agent_step` tanpa memutus kontrak lama.
   - **`max_output_tokens` per hop:** saat `request_factory(model_name)` membangun `TurnRequest` untuk model cadangan `m_k`, `max_output_tokens` dijepit ulang ke `model_capabilities(m_k).get("max_output_tokens")` agar perpindahan dari Gemini (65K output) ke model OpenAI/Anthropic (4K–16K output) tidak ditolak HTTP 400!

### 31b.3 — Event `model_switch` & Retry 1x Model Default pada `model_unavailable` (C1)

**Tujuan:** Setiap peralihan model transparan di live stream dan tersimpan permanen bersama pesan; galat `model_unavailable` dicoba ulang 1x di model utama peran tanpa loop.

1. **Retry 1x pada `model_unavailable` (pola Orca `codex-unavailable-model-retry`):**
   - Jika panggilan gagal dengan `kind == "model_unavailable"` pada model `M` (mis. pengguna memilih `/model` lama yang baru dihapus penyedia, atau model rute tertentu dikembalikan 404):
     - Bila `primary_role_model` ada, `primary_role_model != M`, belum pernah dicoba pada giliran ini, dan breaker-nya tidak `open`, sisipkan `primary_role_model` di depan antrean kandidat **tepat sekali** (`unavailable_default_retried = True`) dengan alasan `"model_unavailable"`.
     - Jika `primary_role_model` juga gagal (atau `M` memang sudah `primary_role_model`), lanjut ke model berikutnya di `fallback_models` secara normal. Set `tried_models: set[str]` menjamin **0 kemungkinan loop**.
2. **Kontrak Event `model_switch`:**
   - Dari `_stream_with_recovery`: setiap kali `state.model` berpindah dari `old_model` ke `new_model`, yield item internal `("__model_switch__", payload)` sebelum memulai stream kandidat baru.
   - Bentuk payload (baik untuk SSE frame `{"type": "model_switch", ...}` maupun elemen daftar yang disimpan di DB):
     ```json
     {
       "type": "model_switch",
       "from_model": "gemini-3.5-flash-lite",
       "from_provider": "gemini",
       "to_model": "claude-sonnet-4-5",
       "to_provider": "anthropic",
       "reason": "quota",
       "detail": "Rate limit reached; switched to next model in Agent role.",
       "attempt": 2,
       "at": "2026-12-20T04:12:03Z"
     }
     ```
   - `reason` memakai enum stabil: `"quota"` | `"transient"` | `"model_unavailable"` | `"auth"` | `"circuit_open"` | `"payload_too_large"`.
   - `detail` adalah kalimat singkat aman untuk manusia (tanpa pesan galat mentah atau kunci).
   - **Pemetaan ke UI (Fase 38.2e):** chip transkrip menampilkan `Switched to <to_model>` (dengan logo `to_provider` lewat `ProviderLogo`) + label alasan singkat (`Rate limited`, `Temporarily unavailable`, `Model unavailable`, `Key issue`, `Circuit open`, `Request too large`) dan disclosure klik untuk melihat `from_model` (logo `from_provider`), `to_model`, alasan, dan stempel waktu.
3. **Persistensi di DB & Telemetri:**
   - Tambah kolom `model_switches TEXT CHECK (model_switches IS NULL OR json_valid(model_switches))` pada tabel `messages` (JSON array maks 8 item, tiap item `{from_model, from_provider, to_model, to_provider, reason, detail, at}`).
   - `messages.fallback_from` (kolom lama dari `0064_b3_data_baru.sql:44`) tetap diisi dengan `switches[0]["from_model"]` demi kompatibilitas mundur.
   - **Perbaikan bug `messages.model`:** di `chat_pipeline/stream_response.py:882, 927` dan `_save_partial`, simpan `actual_model` (model terakhir yang berhasil menghasilkan jawaban dari `telemetry`, jatuh ke `route.model` bila tidak ada) sebagai `messages.model` dan field `"model"` di frame `done`/`response_done`, sehingga header pesan dan chip `Switched to <model>` selalu konsisten.
   - `ResponseTelemetry` mencatat `self.model_switches: list[dict]` (metadata-only, tanpa konten pengguna) dan mengekspornya di `to_payload()` dan `message_usage()`.
   - `chat_pipeline/finalize.py` meneruskan `("__model_switch__", payload)` menjadi frame SSE `{"type": "model_switch", ...}` dan mengumpulkannya di `finalizer.model_switches` (juga disimpan di `resumable_state` bila giliran dijeda kartu izin).

### 31b.4 — API Kesiapan `GET /api/readiness` (C5 Backend)

**Tujuan:** Memberi tahu UI status kesiapan sebelum pengguna mengirim pesan, **murni dari state lokal (DB + cache memori), 0 panggilan jaringan ke provider eksternal**, tanpa pernah menonaktifkan tombol Send (pola Orca "signed out").

- **Endpoint:** `GET /api/readiness?conversation_id=<opsional>&role=<opsional>`
  - Didaftarkan di `routers/providers.py`, logika agregasi di `provider_admin.readiness(conversation_id=None, role=None)`.
  - Tidak ada di daftar putih remote kecuali eksplisit dibutuhkan Web Remote (periksa `remote_gateway` saat implementasi).
- **Yang diperiksa per peran** (`agent_step`, `vision`, `decide`, ditambah peran lain di `role_routes`, serta model aktif percakapan bila `conversation_id` diberikan):
  1. `no_key`: provider non-lokal tidak punya kunci terisi (`has_key == False` pada semua `refs_for(row)`).
  2. `all_keys_disabled`: semua kunci pada provider berstatus `disabled` di `provider_key_state` (401/402/403-key).
  3. `all_keys_cooldown`: semua kunci yang tidak nonaktif sedang `cooldown` (`cooldown_until > now`), sertakan `ready_in_seconds` dan `next_ready_at` (UTC ISO-8601).
  4. `daily_limit_reached`: `provider_usage` hari ini `>= providers.daily_request_limit`.
  5. `budget_exceeded`: `budget_guard.status()["state"] == "over"` (catatan: di Works `budget_guard` memblokir otomasi, bukan chat manual; untuk banner chat kita tandai sebagai `warning` dengan `affects_chat: false, affects_automation: true`, lihat K31b-3).
  6. `circuit_open`: semua model dalam rantai peran sedang berstatus `open` di `model_health` (sertakan `open_until` paling awal).
  7. `provider_disabled`: semua provider pada rantai peran dimatikan (`enabled = 0`).
- **Status ringkasan per peran:**
  - `"ready"` — minimal 1 model dalam rantai siap dipakai (model utama siap).
  - `"degraded"` — model utama tidak siap (cooldown/breaker terbuka/kunci habis), **tetapi** minimal 1 model cadangan di rantai siap dipakai.
  - `"blocked"` — tidak ada model dalam rantai yang siap (semua model terblokir oleh kombinasi alasan di atas).
- **Contoh payload respons:**
  ```json
  {
    "overall": "degraded",
    "budget": { "state": "under", "spent_usd": 4.12, "limit_usd": 20.0, "pct": 20 },
    "roles": {
      "agent_step": {
        "status": "degraded",
        "primary_model": "gemini-3.5-flash-lite",
        "primary_provider": "gemini",
        "primary_issue": "all_keys_cooldown",
        "ready_model": "claude-sonnet-4-5",
        "ready_provider": "anthropic",
        "next_ready_at": "2026-12-20T04:15:30Z",
        "ready_in_seconds": 42,
        "issues": [
          {
            "code": "all_keys_cooldown",
            "severity": "warning",
            "provider_id": "gemini",
            "provider_name": "Google Gemini",
            "model_id": "gemini-3.5-flash-lite",
            "ready_in_seconds": 42,
            "next_ready_at": "2026-12-20T04:15:30Z"
          }
        ]
      }
    },
    "conversation": null
  }
  ```
- **Invarian:**
  - Tidak pernah melakukan HTTP request keluar (waktu respons target `< 10 ms` lokal).
  - Tidak pernah mengembalikan nilai kunci API (hanya `provider_id`, `provider_name`, `model_id`, kode masalah, dan angka waktu).
  - UI (Fase 38.2e) menampilkan banner di atas composer saat `status != "ready"` (atau `budget.state == "over"`), dengan tombol aksi cepat (`Open Models & keys` / `Reset breaker` / `Dismiss`), **tanpa menonaktifkan tombol Send** sehingga pengguna tetap bisa mencoba kirim atau beralih model.

### 31b.5 — Pemakaian & Waktu Reset `GET /api/usage/limits` (B2 Backend)

**Tujuan:** Mengumpulkan header rate-limit dan sinyal kuota dari setiap respons provider (sukses maupun 429) ke penyimpanan persisten sehingga roster pemakaian di status bar & Settings > Models (Fase 36.5c) bisa menampilkan jendela pemakaian, peringatan 80%, dan hitung mundur reset secara akurat.

1. **Pengumpulan di lapisan adapter (`providers/common.py`, `openai_compat.py`, `anthropic.py`, `gemini.py`):**
   - Tambah callback/hook ringan `on_rate_limit(snapshot: RateLimitSnapshot)` yang diteruskan dari `KeyPoolAdapter` / `QuotaGuardedAdapter` ke adapter (atau disimpan pada konteks panggilan `provider_id` + `key_ref` + `model_id`).
   - Pada `openai_compat.py` & `anthropic.py`: ekstrak header dari `response.headers` pada respons `2xx` **dan** di `raise_for_status()` pada `429`.
   - Pada `gemini.py`: ekstrak `RetryInfo.retryDelay` + `QuotaFailure` saat `APIError` `429` / `RESOURCE_EXHAUSTED`; pada respons `2xx` tanpa header, jangan menimpa angka dengan `0` — tetap catat `source = "unknown"` (kecuali jika provider memang punya `daily_request_limit` lokal di tabel `providers`, yang dilaporkan di blok `local_daily` terpisah).
2. **Aturan ketat `"unknown"` (bukan `0`):**
   - Setiap jendela (`requests`, `tokens`) memiliki field `status`: `"known"` | `"unknown"`.
   - Jika provider tidak mengirim header untuk jendela itu: `status = "unknown"`, `limit = null`, `remaining = null`, `used_pct = null`, `reset_at = null`.
   - Jika `reset_at` sudah lewat (`reset_at <= now`), jendela ditandai `stale = true` (UI tidak menampilkan "0% tersisa" basi dari kemarin).
3. **Endpoint:** `GET /api/usage/limits` (di `routers/usage.py`, selaras dengan `/api/usage`, `/api/usage/tools`, `/api/usage/style`).
   - Mengembalikan daftar per provider yang aktif + rincian per kunci (dengan `ref` + `hint` `…abcd`, **tanpa nilai kunci**):
     - `windows`: array jendela terukur (`requests_rpm`, `tokens_tpm`, `requests_rpd`, `local_daily`) masing-masing memuat `{window, status, limit, remaining, used_pct, reset_at, stale, warning_80}`.
     - `warning_80 = True` hanya bila `status == "known"` dan `used_pct >= 80` dan `not stale`.
     - `cooldown_until` & `key_state` (disatukan dari `key_pool.public_keys` agar UI Fase 36.5c cukup satu panggilan).

### 31b.6 🔒 — Auto-Continue Setelah Kuota Pulih ≤ 24 Jam (B1)

**Tujuan:** Jika sebuah giliran chat gagal karena seluruh rantai model terkena `quota` dan waktu reset terpendek diketahui `<= 24 jam`, jadwalkan lanjutan otomatis lewat `scheduler` agar pengguna tidak perlu menunggu manual, dengan opsi batal satu klik dan pagar keamanan ketat.

1. **Syarat penjadwalan (semua harus terpenuhi):**
   - Setelan `auto_continue_on_quota` aktif di `app_settings` (**bawaan: `true`**, sesuai `rencana-fase-31b-31d.md:34` & `audit-orca:50`).
   - Percakapan **bukan** `incognito` dan **bukan** `side_chat_mode` (side chat tidak memakai scheduler background).
   - Seluruh rantai fallback giliran gagal dengan `kind == "quota"` (bukan `auth`, `transient`, `permanent`, atau `cancelled`).
   - Tersedia `resume_at` (UTC) yang valid dari `retry_after` / `RetryInfo` / header `x-ratelimit-reset-*` / reset tengah malam UTC untuk `daily_request_limit` lokal, **dan** durasi tunggu memenuhi `0 < (resume_at - now) <= 86400 detik (24 jam)`.
     - **Bila `reset > 24 jam` atau waktu reset tidak diketahui (`None`):** **JANGAN** menjadwalkan auto-continue (tampilkan galat kuota biasa).
   - Tidak ada teks jawaban yang sudah terpotong di tengah stream (`delivered == False` pada attempt terakhir yang gagal).
   - Belum ada tugas auto-continue `pending` untuk `conversation_id` ini (ditegakkan dengan `UNIQUE` partial index di SQLite).
   - Jumlah auto-continue beruntun untuk giliran asal yang sama `< MAX_AUTO_CONTINUE_ATTEMPTS` (bawaan **2** kali, mencegah loop tak berujung jika kuota langsung habis lagi).
2. **Pengaman anti-duplikat & larangan mengulang tool berefek samping (INVARIAN KRITIS):**
   - **Kasus A — Gagal di iterasi 0 (sebelum ada tool apa pun yang berjalan):**
     - Pesan user sudah tersimpan di tabel `messages` (`user_message_id`, `anchor_leaf_id = user_message_id`).
     - Simpan baris di `auto_continue_tasks` dengan `mode = 'retry_turn'`, `user_message_id`, `expected_leaf_id`, `resume_at`.
     - Saat `scheduler` memicu tugas, jalankan `_stream_chat_response(..., skip_user_persist=True, tree_parent_id=user_message_id, tree_expected_leaf_id=user_message_id)` sehingga pesan user **tidak pernah ditulis dua kali**.
   - **Kasus B — Gagal di iterasi > 0 (setelah satu atau lebih tool sudah berjalan pada giliran ini):**
     - **DILARANG** mengulang prompt user dari awal karena tool berefek samping (`run_shell`, `write_file`, kirim pesan, MCP tulis) sudah dieksekusi!
     - Dua opsi mekanisme (lihat Keputusan Terbuka K31b-1):
       - **Rekomendasi (Opsi A — Checkpoint lanjutan):** simpan `resume_state_json` (format netral yang sama dengan `resumable_state` di `pending_tool_calls`, berisi `messages` lengkap hingga `tool_result` terakhir yang sudah selesai, `system_instruction`, `model`, `fallback_models`, `partial_text`, `tool_activity`, `work_mode`) dengan `mode = 'resume_loop'`. Saat `resume_at` tiba, lanjutkan `_run_agentic_loop` **tepat pada panggilan model berikutnya** — tool yang sudah dieksekusi sudah tercatat sebagai `tool_result` sehingga tidak pernah dijalankan ulang. Validasi lewat `resume_guard.validate_resumable_state`.
       - *(Opsi B — Lebih konservatif):* jangan jadwalkan auto-continue bila ada tool berefek samping yang sudah berjalan di giliran itu; tampilkan pemberitahuan agar pengguna melanjutkan manual.
   - **Pengaman "percakapan sudah berlanjut" (wajib dicek atomik saat eksekusi):**
     - Sebelum memulai run, `scheduler` memverifikasi dalam satu cek:
       1. Status baris di `auto_continue_tasks` masih `'pending'` (klaim atomik `UPDATE ... SET status = 'running' WHERE id = ? AND status = 'pending'`).
       2. `run_manager.active_for(conversation_id)` adalah `False` (tidak ada giliran lain sedang berjalan).
       3. Percakapan belum dihapus/diarsipkan, dan `active_leaf_id` (atau pesan terakhir di `messages`) **masih sama persis** dengan `expected_leaf_id`. Jika pengguna sudah mengirim pesan baru, mengedit, atau regenerate sebelum `resume_at`, tugas langsung ditandai `status = 'superseded'` dan **dibatalkan diam-diam**.
       4. `budget_guard.block_reason("auto_continue")` bernilai `None` (mematuhi henti darurat `automation_paused` dan batas belanja bulanan `max_usd_per_month`).
     - Selain itu, setiap panggilan `POST /api/chat-stream` (pesan baru pengguna) atau `DELETE /api/conversations/{id}` otomatis membatalkan baris `pending` pada `conversation_id` terkait (`status = 'superseded'` / `ON DELETE CASCADE`).
3. **Kontrak API & SSE untuk UI (`38.2c`):**
   - Saat auto-continue dijadwalkan di akhir giliran gagal kuota, kirim frame SSE sebelum stream ditutup:
     ```json
     {
       "type": "auto_continue_scheduled",
       "task_id": "ac_...",
       "conversation_id": "conv_...",
       "resume_at": "2026-12-20T05:00:00Z",
       "wait_seconds": 2880,
       "provider_id": "gemini",
       "model_id": "gemini-3.5-flash-lite",
       "reason": "quota"
     }
     ```
   - `GET /api/conversations/{conversation_id}/auto-continue` → mengembalikan tugas `pending` aktif (atau `{"task": null}`) agar UI tetap menampilkannya sesudah reload/restart.
   - `DELETE /api/conversations/{conversation_id}/auto-continue` → membatalkan tugas `pending` (`status = 'cancelled'`, tombol `Don't continue`), dicatat di `audit_log`.
   - `PUT /api/settings/ui` (atau `/api/settings`) → sakelar `auto_continue_on_quota` (boolean, bawaan `true`).
   - Di `scheduler.py`: tambah langkah `await self._tick_auto_continue(moment)` pada `Scheduler.tick()` (setiap 15 dtk). Setelah app restart, baris `pending` dengan `resume_at <= now` yang masih valid (`<= 24 jam` sejak `created_at` dan percakapan belum berlanjut) langsung dieksekusi sekali; baris kedaluwarsa (`> 24 jam`) ditandai `expired`.

---

## 4. Rancangan DDL SQLite

**Konvensi penomoran migrasi:** Cabang `main` saat ini berakhir di `services/agent/store/migrations/0084_side_proposals.sql`. Karena Fase 35 berjalan paralel dan juga menambah migrasi, seluruh skrip migrasi Fase 31b menggunakan nomor **`0085+` (nomor kosong berikutnya saat merge/implementasi masing-masing irisan)** — jangan mematok nomor keras sebelum irisan di-rebase ke `main` terbaru.

### 4.1 Migrasi `31b.1 🔒` (`0085+_key_cooldown_and_model_health.sql`)

```sql
-- 31b.1: cooldown kunci persisten pada provider_key_state + circuit breaker per model (model_health).
-- INVARIAN KEAMANAN: nilai kunci API TIDAK PERNAH disimpan di tabel ini; hanya provider_id dan ref (env:*/secret:*).

ALTER TABLE provider_key_state RENAME TO provider_key_state_old;

CREATE TABLE provider_key_state (
  provider_id     TEXT NOT NULL REFERENCES providers (id) ON DELETE CASCADE,
  ref             TEXT NOT NULL CHECK (ref LIKE 'env:%' OR ref LIKE 'secret:%'),
  disabled_reason TEXT,
  disabled_at     TEXT,
  cooldown_until  TEXT,
  cooldown_reason TEXT,
  last_error_code INTEGER,
  updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now')),
  PRIMARY KEY (provider_id, ref)
);

INSERT INTO provider_key_state (provider_id, ref, disabled_reason, disabled_at, updated_at)
  SELECT provider_id, ref, disabled_reason, disabled_at, disabled_at FROM provider_key_state_old;

DROP TABLE provider_key_state_old;

CREATE INDEX provider_key_state_cooldown_idx ON provider_key_state (provider_id, cooldown_until);

CREATE TABLE model_health (
  model_id              TEXT PRIMARY KEY,
  state                 TEXT NOT NULL DEFAULT 'closed' CHECK (state IN ('closed', 'open', 'half_open')),
  consecutive_failures  INTEGER NOT NULL DEFAULT 0 CHECK (consecutive_failures >= 0),
  trip_count            INTEGER NOT NULL DEFAULT 0 CHECK (trip_count >= 0),
  last_error_kind       TEXT CHECK (last_error_kind IS NULL OR last_error_kind IN ('quota', 'transient', 'model_unavailable', 'auth', 'permanent')),
  last_error_code       INTEGER,
  last_failed_at        TEXT,
  open_until            TEXT,
  updated_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now'))
);

CREATE INDEX model_health_open_idx ON model_health (state, open_until);
```

### 4.2 Migrasi `31b.3` (`0085+_messages_model_switches.sql`)

```sql
-- 31b.3: simpan riwayat peralihan model per pesan asisten agar UI 38 dapat merender chip dari riwayat tersimpan.
ALTER TABLE messages ADD COLUMN model_switches TEXT
  CHECK (model_switches IS NULL OR (json_valid(model_switches) AND json_type(model_switches) = 'array' AND length(model_switches) <= 16384));
```

### 4.3 Migrasi `31b.5` (`0085+_provider_rate_limits.sql`)

```sql
-- 31b.5: snapshot jendela rate-limit per (provider, key_ref, window) dari header/galat provider.
-- INVARIAN KEAMANAN: hanya key_ref (env:*/secret:* atau '__default__' untuk lokal); tidak pernah nilai kunci mentah.
CREATE TABLE provider_rate_limits (
  provider_id     TEXT NOT NULL REFERENCES providers (id) ON DELETE CASCADE,
  key_ref         TEXT NOT NULL CHECK (key_ref = '__default__' OR key_ref LIKE 'env:%' OR key_ref LIKE 'secret:%'),
  window_kind     TEXT NOT NULL CHECK (window_kind IN ('requests_rpm', 'tokens_tpm', 'requests_rpd', 'tokens_tpd', 'requests_window', 'tokens_window')),
  status          TEXT NOT NULL DEFAULT 'unknown' CHECK (status IN ('known', 'unknown')),
  limit_value     INTEGER CHECK (limit_value IS NULL OR limit_value >= 0),
  remaining_value INTEGER CHECK (remaining_value IS NULL OR remaining_value >= 0),
  reset_at        TEXT,
  source          TEXT NOT NULL DEFAULT 'header' CHECK (source IN ('header', 'error_body', 'unknown')),
  observed_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now')),
  PRIMARY KEY (provider_id, key_ref, window_kind)
);

CREATE INDEX provider_rate_limits_provider_idx ON provider_rate_limits (provider_id, observed_at);
```

### 4.4 Migrasi `31b.6 🔒` (`0085+_auto_continue_tasks.sql`)

```sql
-- 31b.6: penjadwalan auto-continue setelah kuota pulih (maks 24 jam).
-- UNIQUE partial index menjamin paling banyak 1 tugas pending/running per percakapan (anti-duplikat).
CREATE TABLE auto_continue_tasks (
  id                TEXT PRIMARY KEY,
  conversation_id   TEXT NOT NULL REFERENCES conversations (id) ON DELETE CASCADE,
  user_message_id   TEXT NOT NULL,
  expected_leaf_id  TEXT NOT NULL,
  mode              TEXT NOT NULL CHECK (mode IN ('retry_turn', 'resume_loop')),
  resume_state_json TEXT CHECK (resume_state_json IS NULL OR (json_valid(resume_state_json) AND length(resume_state_json) <= 524288)),
  provider_id       TEXT NOT NULL,
  model_id          TEXT NOT NULL,
  reason            TEXT NOT NULL DEFAULT 'quota' CHECK (reason IN ('quota')),
  attempt           INTEGER NOT NULL DEFAULT 1 CHECK (attempt BETWEEN 1 AND 5),
  status            TEXT NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending', 'running', 'completed', 'cancelled', 'superseded', 'failed', 'expired')),
  resume_at         TEXT NOT NULL,
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now')),
  started_at        TEXT,
  finished_at       TEXT,
  run_id            TEXT,
  error_code        TEXT
);

CREATE UNIQUE INDEX auto_continue_one_active_per_conv
  ON auto_continue_tasks (conversation_id)
  WHERE status IN ('pending', 'running');

CREATE INDEX auto_continue_due_idx ON auto_continue_tasks (status, resume_at);
```

---

## 5. Rencana Tes per Irisan

Semua tes backend bersifat deterministik (SQLite `:memory:` / temp DB terisolasi, fake provider, clock suntikan, `threading.Event` — tanpa `sleep` buta dan tanpa menyentuh `%APPDATA%\Works\works.db`).

| Irisan | Berkas tes utama | Skenario wajib lulus |
|---|---|---|
| `31b.1 🔒` | `test_key_pool_persistence.py`, `test_model_health.py` | (1) Cooldown 429 + `Retry-After` (detik, HTTP-date, protobuf duration Gemini) bertahan setelah `key_pool.reset_memory()` (simulasi restart); (2) provider berkunci tunggal ikut mencatat cooldown & disable 401/402/403-key; (3) breaker `closed → open` setelah 3x `transient`, `open → half_open → closed` saat probe sukses, `half_open → open` dengan backoff saat probe gagal; (4) `model_unavailable` langsung buka breaker; (5) **tes negatif keamanan:** nilai kunci API mentah tidak pernah muncul di kolom `provider_key_state`, `model_health`, atau `audit_log`; `CHECK` SQLite menolak `ref` selain `env:*`/`secret:*`. |
| `31b.2` | `test_fallback_chain.py`, update `test_provider_router.py`, `test_model_override.py`, `test_resume_guard.py` | (1) Rantai 3 model lintas provider (`gemini → openai_compat → anthropic`) jatuh sampai model ke-3; (2) model dengan breaker terbuka dilewati tanpa memanggil adapter-nya; (3) **invarian pasca-delta:** galat setelah delta teks/tool pertama tidak retry dan tidak fallback; (4) `/model` per percakapan tetap memakai sisa rantai peran (dan men-clamp `max_output_tokens` per hop); (5) `FALLBACK_CHAIN` Gemini hanya dipakai pada `routing_mode=legacy`; (6) `resumable_state` menyimpan & memvalidasi `fallback_models`. |
| `31b.3` | `test_model_switch_event.py` | (1) Frame SSE `model_switch {from_model, to_model, reason, ...}` terpancar tepat sekali per peralihan; (2) `messages.model_switches` dan `messages.model` (model aktual) tersimpan benar di SQLite; (3) `model_unavailable` pada `/model` mengulang tepat 1x di `role[0]` lalu lanjut rantai bila gagal, 0 loop walau `role[0]` juga 404; (4) pesan yang disimpan tidak membocorkan teks galat mentah/kunci. |
| `31b.4` | `test_readiness_api.py` | Matriks lengkap `GET /api/readiness` tanpa panggilan jaringan (socket diblokir/assert 0 HTTP): semua siap (`ready`), primer cooldown tapi cadangan siap (`degraded`), kunci kosong (`no_key`), semua kunci nonaktif (`all_keys_disabled`), semua kunci cooldown (`all_keys_cooldown` + `ready_in_seconds`), daily limit habis (`daily_limit_reached`), budget bulanan habis (`budget_exceeded`), semua breaker terbuka (`circuit_open`), dan override `/model` per `conversation_id`. |
| `31b.5` | `test_usage_limits.py` | (1) Parser header palsu OpenAI/Groq (`6m0s`), OpenRouter (ms epoch), Anthropic (RFC 3339), Gemini (`RetryInfo` protobuf + `QuotaFailure`); (2) provider tanpa header (Ollama/LM Studio/Gemini 200) mengembalikan `status="unknown"`, `remaining=null`, `limit=null` (bukan `0`); (3) `warning_80` aktif hanya saat `status="known"`, `used_pct >= 80`, dan `not stale`; (4) `GET /api/usage/limits` tidak pernah mengembalikan nilai kunci mentah. |
| `31b.6 🔒` | `test_auto_continue.py` | (1) Gagal `quota` dengan reset ≤ 24 jam menjadwalkan 1 baris `pending`, mengirim SSE `auto_continue_scheduled`, dan `scheduler.tick(now=resume_at)` melanjutkan percakapan tanpa menduplikasi pesan user; (2) reset > 24 jam atau reset `None` tidak dijadwalkan; (3) `DELETE /api/conversations/{id}/auto-continue` membatalkan tugas sehingga tick tidak menjalankannya; (4) jika user mengirim pesan baru sebelum `resume_at`, status menjadi `superseded` dan tidak dijalankan; (5) **anti-ulang tool berefek samping:** gagal di iterasi > 0 tidak pernah menjalankan ulang tool yang sudah selesai (memakai `resume_loop` atau tidak di-retry dari awal sesuai keputusan K31b-1); (6) `automation_paused` / `budget_exceeded` menahan eksekusi; (7) `incognito` & `side_chat` tidak pernah dijadwalkan; (8) klaim atomik mencegah eksekusi ganda bila dua tick bertabrakan. |

Setiap irisan juga wajib lulus `test_docs_sync.py`, `test_route_inventory.py`, `test_repo_hygiene.py`, dan `run_offline_tests.py`, serta `securitymaxxing:diff` khusus untuk `31b.1 🔒` dan `31b.6 🔒` (pada `31b.9`).

---

## 6. Risiko & Invarian Keamanan

1. **Kebocoran kredensial ke DB kesehatan/rate-limit/SSE (Mitigasi wajib di `31b.1`, `31b.3`, `31b.5`):**
   - `provider_key_state` dan `provider_rate_limits` hanya menerima referensi kunci (`env:*` / `secret:*`, ditegakkan lewat `CHECK` SQLite).
   - `model_switch.detail`, `readiness.issues`, dan `auto_continue_tasks.error_code` hanya memakai enum & pesan tetap yang disanitasi — tidak pernah menyalin body galat upstream mentah atau header `Authorization`/`x-api-key`.
2. **Duplikasi efek samping pada auto-continue (`31b.6 🔒`):**
   - Tool tulis (`run_shell`, `write_file`, MCP tulis, kirim kanal) tidak boleh dieksekusi dua kali akibat auto-continue. Mode `retry_turn` hanya sah jika **0 tool** telah dieksekusi pada giliran gagal; bila tool sudah dieksekusi, wajib melalui `resume_loop` dengan `tool_result` tersimpan (atau ditolak dari auto-continue bila K31b-1 memilih Opsi B).
   - Auto-continue tetap tunduk pada `approval_policy` dan `work_mode` asli percakapan (tidak pernah menaikkan hak izin).
3. **Eskalasi biaya tersembunyi akibat fallback lintas provider (`31b.2`):**
   - Berpindah dari model gratis/murah (mis. Gemini Flash Lite) ke model berbayar (mis. Claude Sonnet / GPT) dapat menaikkan biaya. Mitigasi: (a) rantai fallback eksplisit disusun oleh pemilik di `role_routes`; (b) setiap peralihan langsung menampilkan chip `Switched to <model>` di chat (`31b.3` + `38.2e`); (c) `budget_guard.check_thresholds()` tetap berjalan tiap panggilan (`provider_router.py:369`).
4. **Loop tak berujung pada `model_unavailable` atau auto-continue:**
   - `tried_models: set[str]` + `unavailable_default_retried: bool` membatasi retry default maksimal 1x per giliran.
   - `auto_continue_tasks.attempt <= 2` (`CHECK (attempt BETWEEN 1 AND 5)`) + `UNIQUE` partial index per percakapan membatasi pengulangan otomatis.
5. **Konflik migrasi dengan Fase 35 (paralel):**
   - Karena Fase 35 berjalan paralel di cabang lain, setiap PR implementasi `31b.1`, `31b.3`, `31b.5`, `31b.6` wajib mengecek nomor migrasi tertinggi di `main` tepat sebelum dibuka/di-rebase dan memakai nomor kosong berikutnya (`0085+`).

---

## 7. Penempelan UI & Acuan Mockup

Fase 31b hanya membangun backend (kontrak data, SSE, REST, DB). Komponen UI menempel pada fase UI yang sudah ditetapkan di [rencana-fase-31b-31d.md](rencana-fase-31b-31d.md):

| Komponen UI | Kontrak backend 31b | Fase UI | Tergambar di mockup 31b.0? |
|---|---|---|---|
| Chip transkrip `Switched to <model>` + panel detail | SSE `model_switch` + `messages.model_switches` (`31b.3`) | `38.2e` | **Ya** ([mockup-31b-ketahanan-model.html](mockup-31b-ketahanan-model.html)) |
| Banner kesiapan di atas composer (kunci kosong, semua cooldown, budget habis, circuit breaker terbuka) | `GET /api/readiness` (`31b.4`) | `38.2e` | **Ya** ([mockup-31b-ketahanan-model.html](mockup-31b-ketahanan-model.html)) |
| Pemberitahuan auto-continue + tombol `Don't continue` | SSE `auto_continue_scheduled` + `GET/DELETE /api/conversations/{id}/auto-continue` (`31b.6`) | `38.2c` | **Ya** ([mockup-31b-ketahanan-model.html](mockup-31b-ketahanan-model.html)) |
| Editor rantai cadangan N model + status circuit breaker + roster pemakaian & peringatan 80% | `model_health` (`31b.1`) + `GET /api/usage/limits` (`31b.5`) | `36.5c` | Mengikuti mockup vault Settings & popover Usage (`D:\Obsidian-Vaults\mockup-works-unified.html`) |

---

## 8. Daftar Keputusan Terbuka untuk Pemilik (Sebelum `31b.1 🔒`)

Mohon persetujuan pemilik atas 5 keputusan berikut (dan persetujuan visual mockup [mockup-31b-ketahanan-model.html](mockup-31b-ketahanan-model.html)) sebelum implementasi `31b.1 🔒` dimulai:

1. **K31b-1 — Perilaku auto-continue (`31b.6 🔒`) bila kuota habis di iterasi tool > 0 (setelah sebagian tool sudah berjalan):**
   - **Opsi A (Disarankan):** Simpan checkpoint `resume_loop` (berisi riwayat `tool_call` + `tool_result` yang sudah selesai) lalu lanjutkan tepat pada panggilan model berikutnya ketika kuota pulih — pekerjaan tool tidak terbuang dan tool berefek samping tidak pernah diulang.
   - **Opsi B (Konservatif):** Jadwalkan auto-continue hanya bila gagal di iterasi 0 (sebelum ada tool yang berjalan); bila gagal setelah tool berjalan, hentikan dengan pesan manual agar pemilik meninjau sebelum melanjutkan.

2. **K31b-2 — Perilaku `/model` per percakapan terhadap rantai fallback peran (`31b.2`):**
   - **Opsi A (Disarankan):** `/model` hanya menimpa model utama (`models[0]`); sisa rantai peran (`agent_step` / `vision`) tetap menjadi fallback otomatis bila model pilihan terkena `quota`, `transient`, `model_unavailable`, atau semua kunci mati (sesuai `rencana-fase-31b-31d.md:30`).
   - **Opsi B:** `/model` mengunci percakapan hanya pada model itu (tanpa fallback ke model lain), dan fallback rantai hanya aktif pada mode peran otomatis.

3. **K31b-3 — Status `budget_exceeded` (batas belanja bulanan) pada banner kesiapan di composer (`31b.4` & `38.2e`):**
   - **Opsi A (Disarankan):** Tampilkan banner peringatan (`warning`) *"Monthly budget limit reached ($20.00 / $20.00). Automations are paused; manual chats still work."* tanpa memblokir kirim — konsisten dengan `budget_guard.py:4-5` yang hanya menghentikan pemicu otomatis.
   - **Opsi B:** Perketat sehingga chat manual juga diblokir saat 100% budget tercapai (memerlukan perubahan kebijakan `budget_guard.py`).

4. **K31b-4 — Ambang & durasi circuit breaker model (`31b.1 🔒`):**
   - **Opsi A (Disarankan):** Buka setelah **3 kegagalan `transient` berturut-turut** dengan backoff `60 dtk → 180 dtk → 600 dtk` (maks `15 mnt`), dan buka segera `15 mnt` pada `model_unavailable` (404), dengan `half_open` 1 probe setelah `open_until` lewat.
   - **Opsi B:** Lebih agresif — buka setelah **2 kegagalan `transient`** selama `5 mnt` tetap.

5. **K31b-5 — Penampilan chip `Switched to <model>` di transkrip chat (`31b.3` & `38.2e`):**
   - **Opsi A (Disarankan):** Baris chip ringkas tepat di atas jawaban asisten (`[logo] Switched to Claude Sonnet 4.5 · Rate limited ▸`), terlipat secara bawaan dan dapat diklik untuk membuka detail (`From` → `To`, alasan, waktu) — tenang sesuai prinsip `works-design.md §1`.
   - **Opsi B:** Tampilkan langsung 2 baris terbuka (asal → tujuan + kalimat alasan lengkap) tanpa lipatan.

### Keputusan Final Pemilik (2026-12-20)

- **K31b-1:** Opsi A — simpan checkpoint `resume_loop` bila kuota habis di iterasi tool > 0, lanjutkan tepat pada panggilan model berikutnya tanpa mengulang tool berefek samping.
- **K31b-2:** Opsi A — `/model` hanya menimpa model utama; sisa rantai cadangan peran tetap aktif.
- **K31b-3:** Opsi A — `budget_exceeded` pada banner composer bersifat peringatan non-blokir (otomasi dijeda, chat manual tetap bisa kirim).
- **K31b-4:** Opsi A — circuit breaker buka setelah 3x gagal `transient` (backoff `60s -> 180s -> 600s`, maks `15 mnt`) dan buka langsung `15 mnt` pada `model_unavailable`, `half_open` 1 probe.
- **K31b-5:** Opsi A — chip `Switched to <model>` tampil ringkas 1 baris terlipat di atas jawaban, klik untuk melihat detail.
- **Mockup:** `docs/design/mockup-31b-ketahanan-model.html` disetujui pemilik.
