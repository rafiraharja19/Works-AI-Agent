# P2.2 Hapus chip lanjutan di backend

- Nama sesi: `p2-2-hapus-chip-backend`
- Id sesi: `local_7bc831da-f998-49a3-8696-91f05b74f669`
- Dimulai: 2026-11-06T23:47:57.102Z
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `claude/fase-14b-p2-2-hapus-chip-backend-d0664b`
- PR: [#305](https://github.com/rafiraharja19/Works-AI-Agent/pull/305) (MERGED)
- Aktivitas terakhir: 2026-11-07T00:42:53.950Z
- Diarsipkan: tidak

## Brief

Kerjakan sub-phase **2.2 Hapus chip di backend** dari `docs/design/rencana-perbaikan-pasca-audit-14b.md` (baca "Aturan kerja tiap sub-phase" dan "### 2.2"; logika di sana mengikat).

Langkah:
1. `git fetch origin && git checkout -B fase-14b-p2-2-hapus-chip-backend origin/main`.
2. `git grep -n -i "follow_up\|follow-up\|followUp\|FOLLOW_UP" -- services apps` untuk daftar lengkap.
3. Hapus `services/agent/follow_up_chips.py` dan `test_follow_up_chips.py`; hapus pemanggilan di `chat_pipeline/stream_response.py` (sekitar 848-874) dan `chat_pipeline/resume_response.py` (sekitar 405-424); bersihkan bagian chip di `request_context.py` dan `explain_notes.py`. Hapus event SSE chip dan tipenya di `apps/ui/src/lib/chat-sse.ts` (sekitar 186) dan `apps/ui/src/lib/chat/types.ts` (sekitar 58-60), serta `FOLLOW_UP_TAIL_TIMEOUT_MS` dan penantiannya di `apps/ui/src/lib/chat-store.ts`: akhir giliran langsung saat event `done`.
4. Sesuaikan tes yang menghitung panggilan provider atau memeriksa chip (`test_provider_call_counter`, `test_stream_offload`, `test_legacy_fallback`, `test_model_override`, `test_image_edit`, `test_ai_generated_images`, `test_internal_generate_failures`, dan lain-lain dari grep): jumlah panggilan berkurang satu. Perbarui dokumen `services/agent/docs/*.md` yang menyebut chip; `docs/history/` jangan diubah.
5. Uji: `cd services/agent && .venv/Scripts/python.exe run_offline_tests.py` (venv: `D:\VSCode\Works-AI-Agent\services\agent\.venv` bila worktree tidak punya) 0 gagal; tes unit UI dan typecheck hijau. Grep di langkah 2 bersih di luar `docs/history/`.
6. Perbarui baris 2.2 di `docs/status/perbaikan-pasca-audit-14b.md` (hanya baris itu). Stage path eksplisit, commit `git -c user.name="RAFI RAHARJA" commit`, push, PR. Tunggu CI dengan `gh pr checks <n> --watch` di latar (jangan akhiri giliran sebelum selesai), baca status sekali, merge `gh pr merge <n> --merge` hanya bila OPEN + MERGEABLE + semua SUCCESS. Konflik berkas status: merge `origin/main`, pertahankan semua baris.

Titik berhenti: bila chip dipakai fitur lain yang tidak disebut rencana (mis. Explain bergantung padanya), berhenti dan lapor.

## Latar (background)

Proyek Works (Electron + React + FastAPI + SQLite; backend `services/agent`). Rencana perbaikan pasca-audit 14b disetujui pemilik 2026-11-06: `docs/design/rencana-perbaikan-pasca-audit-14b.md` di main. K3: semua chip lanjutan dihapus. Sub-phase 2.1 (PR 294) sudah menghapus chip dan Reading mode di frontend, tetapi sengaja meninggalkan event SSE chip, tipenya, dan penantian ekor 8 detik di chat-store. Sub-phase ini menghapus pembuat chip di backend dan sisa SSE/store. Jangan menyentuh DB nyata. Sesi boleh merge sendiri setelah CI hijau (K15); bila perintah merge ditolak classifier, lapor ke main chat yang akan merge. Bahasa Indonesia, Python LF.
