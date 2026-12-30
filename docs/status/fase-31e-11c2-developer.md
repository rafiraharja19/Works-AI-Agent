# 31e.11c2 Settings › Developer: Instruction set

Branch `fase-31e-11c2-developer`. Rencana: `docs/design/rencana-agent-context.md` baris 31e.11c2.

## Selesai
- `GET/PUT /api/agent-instructions`: pilihan Classic/Lean (bawaan Classic, `AI_CONTEXT_PROFILE` menang), maksimum 20 jawaban, hanya nama berkas, nama tool, model, waktu, dan `conversation_id` buram.
- Settings › Developer: menu Instruction set, daftar per jawaban, Copy list, Open chat (chat Bot lewat tim; chat terhapus dinonaktifkan).
- Profil beku sepanjang satu jawaban (`run_context.outcome`), ikut tersimpan di kartu jeda, diwarisi subagen; tes `test_context_profile_turn.py`.
- Tanpa migrasi skema.
- Bukti Electron (data sementara, model tiruan): `docs/design/screenshots/31e-11c2-developer/`.

## Status
- Merge, PR #1224.
