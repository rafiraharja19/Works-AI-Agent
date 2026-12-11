# Fase 26b.1: adapter Gemini Decision
- Status: **selesai, merge ke `main` (PR #868)**. Uji live pemilik (`generate`, embed, satu `decide`) belum dicatat.
- Diperbarui: 2026-12-08 (Works Planner, penutupan status); sebelumnya 2026-12-04 (sesi 9e492ed3, Sonnet)
- Branch / worktree: claude/suspicious-elbakyan-bc3ecf di .claude/worktrees/suspicious-elbakyan-bc3ecf (melanjutkan claude/fase-26b-1-decision-fb7ce1 @ 2cceeb3d)
- Langkah terakhir selesai: suite penuh 0 gagal, PR #868 dibuka; `main` (sesudah #869, 26c.1) di-merge ke cabang, uji terarah 163 uji 0 gagal (decide, key_pool, provider_router, event_loop, tools_connect, skill_requirements, resume_guard, docs_sync)
- Langkah berikutnya: 26b.2 ∥ 26b.3 (status baru per irisan)
- Menunggu: uji live pemilik saja
- Rencana disetujui: docs/design/rencana-fase-26b.md (§4 baris 26b.1, §5); docs/ARCHITECTURE.md §14
- Bahan: -
- Aturan khusus alur: berhenti di PR. Jangan ubah blok approval/resume `gemini_client.py` (±1030-1260), `resume_response.py` (26c.1), `skill_requirements.py`, `skills_store.py`, `store/subagents.py`, `mcp_manager.py` (26c.4). SDK 3.x tidak lolos = berhenti dan tanya, jangan pindah ke REST.

## Catatan

### Hasil spike SDK
- `google-genai` 3.7.0 terpasang di Python 3.14.6. `pip check` bersih.
- API ada: `client.decisions.create(input=, model="models/...", questions={id: {...}})`; jawaban di `answers`, blokir di `prompt_feedback.block_reason`, token di `usage.total_input_tokens`.
- SDK 3.x memakai `httpx2`. Galat `decisions` punya hirarki sendiri (`google/genai/_interactions_errors.py`, `status_code`/`body`/`response`) dan mengulang 408/409/429/5xx sendiri kecuali `retry_options.attempts=1`. Jalur lama memang tidak mengulang.
- `catalog/curated.json` (disebut rencana) adalah katalog skill/MCP, bukan harga. Snapshot `models_dev` belum memuat `gemini-decision-1`, jadi harga ditaruh sebagai entri bawaan di `model_catalog.py`. **Penyimpangan dari rencana; sebut di PR.**
- Migrasi tidak diperlukan: `role_routes` diisi pemilik, bawaan `decide` ada di kode.

### Yang sudah ditulis
- `providers/errors.py` (`DecisionBlocked`), `providers/base.py` (`DecisionResult`, `decide`), `providers/gemini.py` (`decide`), `provider_router.py` (`decide_models`, `decide` di adapter kuota dan key pool, `attempts=1`).
- `gemini_client.py` `build_client()`: `attempts=1`, `api_version="v1beta"` (di luar blok approval/resume).
- `model_catalog.py` (harga bawaan), `test_decide.py` (baru).
- `requirements.txt` (`google-genai>=3.2`), `requirements.lock` (3.7.0 + hash; `httpx2` sudah terkunci lewat `mcp`), `services/agent/docs/deployment.md` baris 26, `THIRD_PARTY_NOTICES.md`.

### Triase uji
- 10 gagal + 7 galat sesi sebelumnya berasal dari jalan manual tanpa runner. Lewat runner dengan venv baru, sisanya:
  - `test_decide`: `import db` salah, jadi `from store import db`.
  - `test_key_pool`: mock menambal `httpx`, SDK 3.x memakai `httpx2`. Mock dipindah ke `httpx2`, ditambah assert path `/v1beta/`.
  - `test_decide` mengharap `/v1beta/decisions`, SDK mengirim `/v1/...`: lihat di bawah.
  - `test_event_loop_responsiveness`: ekspektasi `http_options` memuat `api_version`.
- Hasil: `test_decide` 6, `test_key_pool` 39, `test_provider_router` 13, `test_event_loop_responsiveness` 3 = 61 uji, 0 gagal, 0 galat. `test_decide.py` masuk shard 2/2.
- 44 modul lain yang menyebut `google.genai`/`httpx2`, satu per satu lewat runner: 0 gagal (4 skip).

### Cek kerusakan SDK 3.x
- **Satu kerusakan:** bawaan API Gemini pindah dari `v1beta` (2.28.0) ke `v1` (3.7.0). Dikunci `api_version="v1beta"` di `build_client()`, `provider_router._gemini_client_for`, `evaluation/benchmark_models.py`, `evaluation/blind_score.py`. Client Gemini baru wajib memuatnya.
- Probe SDK asli dengan transport palsu, 2.28.0 vs 3.7.0: request (method, path, query, body) dan hasil parse identik untuk `generate`, streaming, structured output, tool call + hasil tool, `tool_mode` ANY, embedding, gambar, TTS, upload/get file, galat 429, timeout, gagal koneksi.
- Klien async SDK (`.aio`) tidak dipakai kode produksi.
- `except httpx.*` di kode produksi hanya untuk panggilan `httpx` milik aplikasi; `map_transport_error` hanya dipakai adapter Anthropic/OpenAI-compat. `classify_error` dan `answer_error_code` memberi hasil sama untuk galat transport SDK lama dan baru.
- `Client.__del__` masih memanggil `close()` di 3.7.0: cache client pool tetap perlu (komentar diperbarui).
- Tidak diubah: `scripts/manual/` (`live_providers.py`, `manual_gemini_file.py`, `manual_list_models.py`) membuat `genai.Client` tanpa kunci versi, jadi memakai `v1`.
- Temuan lama (bukan regresi, di luar irisan): `classify_error` menggolongkan `ConnectError` sebagai `permanent`.
- Belum diuji terhadap API Google sungguhan.

### Sisa
1. ~~Triase uji~~ selesai (26b.1a).
2. ~~`requirements.txt`, `requirements.lock`, `deployment.md`~~ selesai (26b.1a).
3. ~~Cek kerusakan SDK 3.x~~ selesai (26b.1a).
4. ~~Suite penuh~~ selesai (26b.1b): shard 1/2 modul=193, test=2924, skip=3; shard 2/2 modul=192, test=2706, skip=9; 0 failure, 0 error, 0 koneksi non-loopback.
5. Status, baris 26b di `docs/PLAN.md`, PR ke `main` dengan daftar uji live pemilik (`generate`, embed, satu `decide`), CI hijau. Jangan merge.
