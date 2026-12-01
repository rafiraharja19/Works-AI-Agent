# Status: Perbaikan "Provider rejected the key" (audit kunci Gemini + pemetaan galat backend & UI)

- Status: siap PR (menunggu CI `ci-ok` dan merge pemilik)
- Diperbarui: 2026-12-01 (worker Orca Works Debugger, Antigravity)
- Branch / worktree: `fix-provider-key-ditolak` di `D:\Works-AI-Agent\fix-provider-key-ditolak`
- Persetujuan: pemilik 2026-12-01 (item 48: "Audit dan perbaiki ini.")

## Akar masalah (hasil audit lintas lapisan)
Audit menelusuri jalur dari penyimpanan kunci (`secret_store`, `provider_admin`, `key_pool`) hingga klien Gemini (`gemini_client`, `provider_router`, `providers/gemini.py`) dan pemetaan galat (`providers/errors.py`, `stream_response.py`, `resume_response.py`, `run_manager.py`, `describe-error.ts`, `answer-retry.ts`):

1. **Pemetaan galat terlalu luas di `providers/errors.py::answer_error_code`:**
   - Semua HTTP `403` langsung dipetakan menjadi `provider_rejected` ("Provider rejected the key"), padahal Google Gemini mengembalikan `403 PERMISSION_DENIED` untuk API belum diaktifkan di proyek (`SERVICE_DISABLED`), pembatasan wilayah (`User location is not supported`), atau izin billing/model.
   - HTTP `404` (mis. nama model `gemini-3.5-flash-lite` tidak ditemukan di endpoint `v1beta`) tidak dipetakan sehingga jatuh ke `unknown`, dan HTTP `400` non-kunci juga jatuh ke `unknown`.
   - `user_reason()` hanya membaca `ProviderError`, bukan `google.genai.errors.APIError` (`code` int).
   - Log error stream (`stream_response.py`, `resume_response.py`, `run_manager.py`) hanya mencatat nama kelas exception tanpa status HTTP atau kode status/reason upstream.
2. **Bug jalur kunci provider bawaan `gemini` & pool kunci:**
   - `provider_router._build()` hanya membuat klien per-ref untuk `row["id"] != "gemini"`. Jika provider `gemini` bawaan memakai `api_key_ref` selain `env:GEMINI_API_KEY` (mis. `secret:gemini_k_*`), `provider.has_key` tampil hijau namun adapter tetap memakai `LiveClient` global yang membaca `GEMINI_API_KEY` (placeholder `"kunci-gemini-belum-diisi"`), sehingga upstream menolak kunci.
   - `key_pool.on_secret_changed(secret_name)` hanya menghapus status `disabled`/cooldown untuk `secret:<name>`, bukan `env:<NAME>`. Saat pemilik memperbaiki `gemini_api_key` di Settings > Models, `env:GEMINI_API_KEY` yang sebelumnya dinonaktifkan tetap terkunci sehingga tombol "Try again" tetap mengembalikan `provider_rejected`.
   - `secret_store.resolve_env()` tidak men-`.strip()` nilai dari variabel lingkungan, dan `provider_admin._public_provider()` hanya mengecek `api_key_ref` (bukan seluruh `key_pool.refs_for(row)`) untuk `has_key`.
   - `google-genai` 2.28.0 diverifikasi mengirim header `x-goog-api-key` dengan benar ke `/v1beta/models/<model>:streamGenerateContent?alt=sse`.
3. **Bug tambahan (alur "Finish setup" -> Google Gemini -> Step 3 -> "Add 2 models" tidak bereaksi):**
   - Preset resmi `google` di `services/agent/catalog/provider_presets.json` memakai `"id": "gemini"` (`BUILTIN_PROVIDER_ID`), yang sudah ada sebagai baris bawaan di DB sejak migrasi `0002_providers.sql`.
   - Namun `provider_admin.quick_add()` menolak setiap `provider_id == "gemini"` dengan HTTP 400 (`"The built-in 'gemini' provider cannot be added again."`) dan memeriksa konflik baris `providers` untuk `id = "gemini"`.
   - Di UI (`apps/ui/src/components/settings/provider-quick-add.tsx`), `errorBox` pada Step 3 diletakkan di bagian paling bawah daftar 65 model di dalam kontainer `overflow-auto`, sehingga pesan galat berada di luar layar (off-screen) dan dialog tampak statis tanpa aksi.

## Perubahan
- Backend:
  - `services/agent/providers/errors.py`: bedakan `403` soal kunci (`provider_rejected`) vs izin/layanan/wilayah (`provider_permission_denied`), tambah pemetaan `404` -> `model_not_found` dan `400` non-kunci -> `provider_bad_request`; perluas `user_reason()` untuk `APIError`; tambah `upstream_diagnostic()` yang hanya mengekstrak `http=<status>` dan token status/reason aman (tanpa pesan bebas, header, atau kunci API).
  - `services/agent/provider_router.py` & `services/agent/gemini_client.py`: pakai `_gemini_client_for` bila provider `gemini` memakai ref non-default atau `base_url` kustom; dukung `GEMINI_BASE_URL` opsional di `http_options` untuk pengujian penyedia palsu lokal.
  - `services/agent/key_pool.py`: `on_secret_changed()` membersihkan status `disabled` dan cooldown untuk kedua bentuk referensi `secret:<name>` dan `env:<NAME>`.
  - `services/agent/secret_store.py`: `resolve_env()` men-`.strip()` nilai env.
  - `services/agent/provider_admin.py`: `has_key` mengecek semua ref di `key_pool.refs_for(row)`; `quick_add()` mengizinkan `preset_id == "gemini"` (menyimpan `gemini_api_key`, memastikan provider `gemini` aktif, dan menambahkan model yang dipilih tanpa menimpa model provider lain, sambil tetap menolak `preset_id=None, provider_id="gemini"`); `_models_request()` mendukung `GEMINI_BASE_URL` opsional untuk uji penyedia palsu lokal.
  - `services/agent/chat_pipeline/stream_response.py`, `services/agent/chat_pipeline/resume_response.py`, `services/agent/run_manager.py`: catat `upstream_diagnostic(exc)` aman ke log diagnostik.
  - `services/agent/docs/kode-galat.md`: dokumentasikan `provider_permission_denied`, `model_not_found`, dan `provider_bad_request`.
- UI:
  - `apps/ui/src/lib/describe-error.ts`: tambah judul + saran bahasa Inggris untuk `provider_permission_denied`, `model_not_found`, `provider_bad_request`.
  - `apps/ui/src/lib/chat/answer-retry.ts`: masukkan ketiga kode ke `PERMANENT_CODES` (tanpa auto-retry sia-sia, tombol Retry manual tetap tampil) dan teks bahasa Inggris di `answerErrorText`.
  - `apps/ui/src/components/settings/provider-quick-add.tsx`: pindahkan `role="alert"` Step 3 ke atas `<footer>` (di luar area `overflow-auto`) agar galat selalu terlihat, dan tampilkan label `"Adding…"` saat menyimpan.

## Hasil tes
- Backend unit tests (`test_provider_key_errors`, `test_settings_api`, `test_answer_error_code`, `test_key_pool`, `test_secret_store`, `test_provider_pairing`): **101/101 lulus** (termasuk uji penyedia palsu HTTP di `127.0.0.1` untuk 200 streaming, 400 bad request, 400 bad key, 401, 403 key, 403 disabled, 403 region, 404, 429, 500, alur perbaikan kunci + Try again, dan `quick_add(preset_id="gemini")` untuk 2 model).
- UI: `npm run typecheck -w @works/ui` lulus, `npm run lint -w @works/ui` lulus, Vitest terfokus (`provider-quick-add.test.tsx`, `chat-stream-status.test.tsx`, `answer-retry.test.ts`, `settings-api.test.ts`) lulus semua.
- Electron 3 tema (`light` `rgb(255, 255, 255)`, `dark` `rgb(28, 28, 30)`, `tasku-light` `rgb(243, 236, 220)`) dengan penyedia palsu lokal di `127.0.0.1`: **13/13 skenario chat lulus** (streaming 200 di ketiga tema, seluruh kategori galat 400/401/403/404/429/500, dan klik "Try again" pasca-401 -> 200 sukses; 24/24 permintaan membawa header `x-goog-api-key`), plus **uji Electron alur Finish Setup -> Google Gemini (65 model) -> Add 2 models lulus** (`14-finish-setup-step3-65-models.png`, `15-finish-setup-after-add-2-models.png`). Bukti tangkapan layar di `docs/status/komparasi/bukti/fix-provider-key-ditolak/`.

## Catatan untuk pemilik
- Jika saat uji live ke Google dengan `gemini-3.5-flash-lite` sebelumnya muncul "Provider rejected the key", kini kartu galat akan menampilkan penyebab sebenarnya dari upstream (mis. `Model not found` bila nama model tidak tersedia di endpoint `v1beta`, atau `Provider denied access` bila Generative Language API belum aktif / dibatasi wilayah).
