# Fase 26b.1: adapter Gemini Decision
- Status: berhenti (sesi sudah 2 kali compact); sisa menunggu dipecah main chat
- Diperbarui: 2026-12-04 (sesi e8908d9b, Sonnet)
- Branch / worktree: claude/fase-26b-1-decision-fb7ce1 di .claude/worktrees/fase-26-6c-dokumen-e20b56
- Langkah terakhir selesai: spike SDK; kode adapter dan `test_decide.py` ditulis (commit WIP, belum lolos uji)
- Langkah berikutnya: triase kegagalan uji (lihat Catatan), lalu sisa di bawah
- Menunggu: main chat memecah sisa pekerjaan
- Rencana disetujui: docs/design/rencana-fase-26b.md (§4 baris 26b.1, §5); docs/ARCHITECTURE.md §14
- Bahan: -
- Aturan khusus alur: berhenti di PR. Jangan ubah blok approval/resume `gemini_client.py` (±1030-1260), `resume_response.py` (26c.1), `skill_requirements.py`, `skills_store.py`, `store/subagents.py`, `mcp_manager.py` (26c.4). SDK 3.x tidak lolos = berhenti dan tanya, jangan pindah ke REST.

## Catatan

### Hasil spike SDK
- `google-genai` 3.7.0 terpasang di Python 3.14 (venv worktree: `requirements.lock` + 3.7.0). Hanya paket itu yang berubah di `pip freeze`; `pip check` bersih.
- API ada: `client.decisions.create(input=, model="models/...", questions={id: {...}})`; jawaban di `answers`, blokir di `prompt_feedback.block_reason`, token di `usage.total_input_tokens`.
- SDK 3.x memakai `httpx2`. Galat `decisions` punya hirarki sendiri (`google/genai/_interactions_errors.py`, `status_code`/`body`/`response`) dan mengulang 408/409/429/5xx sendiri kecuali `retry_options.attempts=1`. Jalur lama memang tidak mengulang.
- `catalog/curated.json` (disebut rencana) adalah katalog skill/MCP, bukan harga. Snapshot `models_dev` belum memuat `gemini-decision-1`, jadi harga ditaruh sebagai entri bawaan di `model_catalog.py`. **Penyimpangan dari rencana; sebut di PR.**
- Migrasi tidak diperlukan: `role_routes` diisi pemilik, bawaan `decide` ada di kode.

### Yang sudah ditulis
- `providers/errors.py` (`DecisionBlocked`), `providers/base.py` (`DecisionResult`, `decide`), `providers/gemini.py` (`decide`), `provider_router.py` (`decide_models`, `decide` di adapter kuota dan key pool, `attempts=1`).
- `gemini_client.py` `build_client()`: `attempts=1` (di luar blok approval/resume).
- `model_catalog.py` (harga bawaan), `test_event_loop_responsiveness.py` (ekspektasi `http_options`), `test_decide.py` (baru).

### Keadaan uji: BELUM LOLOS
- Jalan manual `unittest test_decide test_key_pool test_provider_router test_event_loop_responsiveness` (tanpa lingkungan runner penuh): 56 uji, 10 gagal, 7 galat. Belum ditriase. Yang terlihat: `403 != 200` di `test_key_pool` (dugaan: lingkungan jalan manual, belum dibuktikan) dan uji TTS di `test_event_loop_responsiveness`. Hasil tiap uji `test_decide` belum diperiksa.
- Suite penuh di latar dihentikan sebelum selesai; sumber diubah saat ia berjalan, jadi tidak dipakai sebagai bukti.

### Sisa
1. Triase uji di atas lewat `run_offline_tests.py` (lingkungan yang benar); pastikan `test_decide` ikut terambil shard.
2. `requirements.txt` (`google-genai>=3.2`), `requirements.lock` (3.7.0 + hash, `uv pip compile requirements.lock --generate-hashes --no-deps`), `docs/deployment.md` baris 26.
3. Periksa kerusakan SDK 3.x di `generate`, streaming, tool calling, embedding, gambar, TTS; kode yang menangkap galat `httpx` dari SDK; komentar 2.28.0 soal `Client.__del__` di `provider_router.py` (regresi di `test_key_pool.py`).
4. Suite penuh `--shard 1/2` dan `--shard 2/2`, 0 gagal.
5. Status, baris 26b di `docs/PLAN.md`, PR ke `main` dengan daftar uji live pemilik (`generate`, embed, satu `decide`), CI hijau. Jangan merge.
