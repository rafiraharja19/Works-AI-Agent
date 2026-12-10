# Fase 31.9d + 31.9i — ContextCard memakai batas konteks nyata per model (S2, R10, R11, R12)

Branch `fase-31-9i-konteks-nyata`. Keputusan pemilik 2026-12-10: max token kartu = batas konteks model yang dipakai percakapan; ambang seragam; copy jujur.

## A. Investigasi
1. **Sebelum:** `context_usage.limit_for` membaca kapabilitas model terdaftar (`input_token_limit`, lalu `context_tokens`), lalu `model_registry.MODELS` (hanya 2 model Gemini), selain itu `null`. Kapabilitas `context_tokens` terisi dari katalog models.dev/OpenRouter (`model_catalog._entry_capabilities`, `ctx`) saat model didaftarkan lewat `resolve_model`, atau manual. Jatuh ke `null`: model Ollama/LM Studio (tidak ada katalog; Ollama lokal punya `catalog/ollama_models.json` hanya untuk unduhan), model cloud terdaftar manual tanpa `context_tokens`, mesin CLI (tidak punya model terdaftar). Angka basi: `context_tokens` hasil katalog tidak diperbarui bila katalog berubah setelah model didaftarkan; untuk Ollama angka arsitektur (mis. 131072) hampir selalu jauh di atas `num_ctx` efektif.
2. **Orca (MIT, stablyai/orca):** acuan `src/shared/native-chat/native-chat-context-usage.ts` (`NativeChatContextWindowLookup`: "model's context window, or null when the host does not know it"), `src/shared/agent-session/conversation-context/agent-session-context-usage.ts` (`window.tokens` dicatat dari laporan provider, `used` dari usage respons), `src/main/acp/timeline/acp-context-usage.ts` (ACP `usage_update`) dan `src/main/claude/context-usage/*`. Prinsipnya: window selalu datang dari sumber provider/host per model, tidak pernah angka tetap; tidak diketahui = `null`. Tidak ada kode yang disalin, hanya prinsip, jadi tidak ada entri `THIRD_PARTY_NOTICES.md` baru.
3. **Rancangan:** `limit_for(model)` -> `(batas, sumber)`: `capability` (kapabilitas terdaftar) > `registry` > Ollama lokal via `POST /api/show` (jalur loopback terpin yang sudah ada di `local_models._request`): `num_ctx` Modelfile = `provider` (batas efektif), hanya `<arsitektur>.context_length` = `estimate` (maksimum arsitektur; default efektif Ollama bergantung versi) > `unknown` (`null`, tanpa batang). Hasil Ollama di-cache 60 dtk per model (kartu menyegar tiap 5 dtk selama giliran). Model dipilih seperti sebelumnya: override percakapan, lalu model asisten terakhir di jalur aktif.
   - **Belum:** LM Studio (tidak ada klien loopback terpin yang aman; modelnya `unknown` kecuali kapabilitas diisi), mesin CLI (tanpa angka tersimpan; `unknown`). Dapat dikerjakan sebagai irisan lanjutan bila pemilik mau menambah klien LM Studio (`GET /api/v0/models`, `loaded_context_length`).

## B. Implementasi
- Backend (non-skema, tanpa rute baru, allowlist remote tidak berubah): `services/agent/context_usage.py` (`limit_for` -> tuple, `limit_source` di respons, cache), `local_models.context_window`. `test_local_models.test_only_the_providers_router_imports_local_models` kini mengizinkan `context_usage.py` (hanya baca batas konteks).
- UI: `lib/context-usage.ts` (`limit_source`, `CONTEXT_WARN_RATIO=0.6`, `CONTEXT_HIGH_RATIO=0.85` satu sumber untuk header kartu, status kartu, dan strip chat via `chat-notice.ts`; `percentOf(tokens, limit, digits)` satu pemformat persen; `formatK` satu pemformat token di kartu; `limitSourceLabel`), `components/inspector/context-card.tsx`.
- Ambang: dekat limit (`low`) = used/limit >= 85%; lewat limit (`over`) = used > limit. Sebelumnya low/over memakai 70%/80% dan header 85%.

### Teks akhir (disetujui pemilik lewat keputusan 2; untuk dilihat di PR)
| Sebelum | Sesudah |
|---|---|
| `Past auto-compact point` | `Over the model limit` |
| `45.9K until auto-compact` | `45.9K left before the model limit` |
| `Used tokens passed the auto-compact buffer by 10K. Compact the session to keep replies reliable.` | `Used tokens passed the model limit by 10K. Compact the session before the next reply.` |
| segmen `Autocompact buffer` | `Reserved buffer` |
| (tidak ada) | baris model + label sumber: `Set by Ollama` (num_ctx efektif), `Estimated limit` (maksimum arsitektur); sumber resmi tanpa label |
Tombol `Compact session` tetap memanggil aksi Shorten history yang sama. Elemen baru yang tidak ada di mockup: baris `model · label sumber` di bawah judul persen (satu baris footnote), minta persetujuan screenshot.

## R10/R11/R12
- R10: docstring `usage` dikoreksi; tes `test_buffer_invariant_ranges` (used <= limit-buffer: jumlah == limit; limit-buffer < used <= limit dan used > limit: free 0, jumlah > limit).
- R11: ukur `usage()` (DB kosong, tanpa MCP/skills): `_baseline_sources` 2,6 ms, `usage` 2,7 ms per panggilan (rata-rata 20 panggilan). Tidak perlu cache baseline; hanya `/api/show` Ollama yang di-cache (jaringan loopback).
- R12: kartu memakai satu `percentOf` dan satu `formatK` (`formatTokens` huruf kecil tetap untuk `chat-actions`, di luar kartu).

## Uji
pytest-setara (`run_offline_tests.py -k test_b3_data`, `-k test_local_models`) hijau; Vitest inspector + chat-notice; `apps/desktop/test/31-9i-konteks-nyata-interaksi.mjs` Electron 111/111 terang/gelap 720/1280/1920; screenshot `docs/design/screenshots/fase-31-9i-konteks-nyata/` (model-a 1,0M registry, model-b 200K, local Ollama, estimate, unknown, near, over, tooltip).

## Sisa
Persetujuan pemilik atas screenshot, CI `ci-ok`, merge oleh koordinator.
