# Perbaikan deteksi biner diff checkpoint, ketahanan FileArtifact, & endpoint konten checkpoint (`fix-preview-biner`, irisan 2 backend)

- Status: selesai (sebelumnya: berjalan; ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-27 22:40 WIB (worker Antigravity `orca_session_id:2944febf`, Gemini 4 Neon High — Works Backend)
- Branch / worktree: `fix-preview-biner` di `D:\Works-AI-Agent\fix-preview-biner`
- Langkah terakhir selesai: implementasi 4 komponen backend, seluruh tes terfokus hijau (85/85 + `test_docs_sync` 4/4 + `test_route_inventory` 3/3 + `test_logging_privacy` + `test_run_rollback_21_6_10` + `test_shell_file_artifact_25c7`), suite penuh 2 shard lokal (shard 1/2: 2530/2530 lulus 0 gagal; shard 2/2: 3013/3014 lulus, 1 gagal pra-eksis pada `test_model_catalog` akibat resolusi `mtime_ns` NTFS pada panjang string error sama), sinkronisasi dokumen selesai
- Langkah berikutnya: commit, push `fix-preview-biner`, buka PR, dan pantau gerbang CI backend dua shard (`ci-ok`) hingga hijau
- Menunggu: gerbang CI (`ci-ok`) lalu keputusan pemilik untuk merge
- Rencana disetujui: keputusan pemilik 2026-11-27 (item 38, Opsi A1) atas `docs/status/investigasi-preview-berkas.md` §4 Irisan 2
- Bahan: `docs/status/investigasi-preview-berkas.md` (§2 Gejala 2, §4 Irisan 2, §5 Risiko 1–2)
- Aturan khusus alur: backend saja (jangan sentuh UI irisan 1 & 3); jangan ubah `_SHELL_ARTIFACT_EXTENSIONS` maupun batas 10 MB / 5 kartu

## Ringkasan perubahan
1. **`services/agent/rollback.py` (`diff_for`):** deteksi biner diperkuat dengan allowlist ekstensi biner dikenal (`_BINARY_EXTENSIONS`), *magic bytes* (`%PDF-`, PNG, JPEG, `PK\x03\x04`, GIF, RIFF, gzip, SQLite), dan validitas UTF-8 ketat pada sampel 8.192 byte pertama dengan pemotongan aman di batas multibyte (`_trim_utf8_boundary`). PDF ReportLab tanpa byte NUL mengembalikan `{"diff": None, "binary": True, "truncated": False}`; teks UTF-8 (termasuk emoji 4-byte di batas 8.192 byte) tetap menghasilkan diff normal.
2. **`services/agent/quality_gate.py` (`gated_agentic_stream`):** artifact efek samping tool (`file`, `audio`, `image`) dipisahkan dari artifact render per pass sehingga bertahan lintas pass `repair` dan di-flush sebelum `__paused__`.
3. **`services/agent/chat_pipeline/finalize.py`, `stream_response.py`, `resume_response.py`, `resume_guard.py`:** artifact yang terakumulasi sebelum `__paused__` diserialisasi ke `resumable_state["earlier_artifacts"]`, dibawa lintas jeda berulang (multi-pause), divalidasi oleh `resume_guard`, dan digabungkan pada finalize (dengan pergeseran `artifact_index` segmen v2 dan event `artifacts` v1).
4. **`services/agent/routers/checkpoints.py` + `services/agent/rollback.py` (`read_content`):** endpoint baru `GET /api/checkpoints/{checkpoint_id}/content?conversation_id=` (baca-saja, desktop-only / tidak di `remote_access.ALLOWED`) dengan pengecekan kepemilikan `conversation_id` (404 seragam), `_resolve`, penolakan symlink/junction di seluruh komponen jalur (`_has_link_component`), penolakan nama sensitif & allowlist MIME eksplisit (`_CHECKPOINT_CONTENT_MIMES`, 415 di luar daftar), pembukaan tunggal berpenjagaan TOCTOU (`O_NOFOLLOW`, `fstat`/`samestat`/`_same_regular_file`, re-`_resolve(realpath)`), batas baca `MAX_UPLOAD_FILE_BYTES` (413), dan header `X-Content-Type-Options: nosniff`, `Content-Security-Policy: sandbox`, `Cache-Control: no-store`.
5. **Dokumen & kontrak:** diperbarui `services/agent/docs/api-endpoints.md`, `services/agent/test_route_inventory.py`, `services/agent/docs/security-model.md`, dan `docs/design/works-design.md` Lampiran A §11.
