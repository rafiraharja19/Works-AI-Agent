# 31e.9b bagian A: penggantian fakta, riwayat, kedaluwarsa
- Status: ditahan
- Diperbarui: 2026-12-26 16:10 WIB (sesi fe35f6e4, claude-sonnet-5-6)
- Branch / worktree: fase-31e-9b-penggantian di D:\Works-AI-Agent\fase-38-2h-penanda-pesan
- Langkah terakhir selesai: backend bagian A, tes, dan dokumen; gerbang fokus hijau
- Langkah berikutnya: skrip eval, tinjauan keamanan diff, buka PR, kawal CI
- Menunggu: sesi lanjutan dari main chat (sesi ini sudah 2 kali compact)
- Rencana disetujui: docs/design/rencana-agent-context.md (baris 31e.9b, §2.4, §4.10, AC-11, AC-12)
- Bahan: services/agent/test_memory_replacement_31e9b.py, services/agent/docs/memory.md
- Aturan khusus alur: jangan panggil model sungguhan; jangan ubah docs/PLAN.md, docs/status/agent-context.md, stream_response.py, turn/*, resume_response.py, permissions.py, store/audit.py

## Catatan

### Sisa pekerjaan
1. `services/agent/scripts/manual/eval_memory_ops.py`: 28 kasus §4.10. Tanpa argumen hanya mencetak perkiraan jumlah panggilan dan token; model hanya dipanggil dengan `--run`. JANGAN dijalankan tanpa izin pemilik.
2. `securitymaxxing:diff` atas seluruh diff branch ini.
3. PR ke `main` bertanda 🔒, kawal sampai `ci-ok` hijau pada SHA terakhir, JANGAN merge. Akhiri deskripsi PR dengan baris atribusi Claude Code.
4. `worker_done` ke koordinator.

### Hasil verifikasi (lokal, 2026-12-26)
`run_offline_tests.py -k <nama>`, semuanya 0 failure / 0 error: memory (164 tes, termasuk 18 baru), learn (113), agent_context (72), permission (127, 1 skip), import_cycles, tool_table, docs_sync, route_inventory, repo_hygiene, migrat (39), mcp_serve, agent_import (1 skip), session_search, prompt_builder, curator, automation.
`permission`, `migrat`, `agent_import`, `session_search`, `prompt_builder`, dan `automation` berjalan sebelum perbaikan siklus impor terakhir (perbaikan itu hanya menyentuh `agent_memory.candidates`, `learning.py`, `tools_memory._save_origin`, dan tes). Suite penuh belum dijalankan (CI). Tes baru gagal 18 dari 18 sebelum implementasi. Mutu dengan model kecil belum diukur.

### Keputusan desain (tulis di PR)
- `origin = owner_said` hanya bila giliran bersih DAN isinya ada di pesan pemilik (`agent_memory.grounded`, heuristik kata; gagal tertutup ke NULL). Side chat: NULL.
- "Dilindungi" (AC-12) = `source = 'user'` atau disemat.
- Tanda luar lemah (`ext:`) juga memblokir penggantian: hanya usulan.
- Fakta sementara tidak pernah mengganti fakta tetap.
- Lupakan (`DELETE /api/memories/{id}`, bawaan) menghapus seluruh riwayat; Undo (`?undo=true`, kartu belajar dan Learned recently) hanya membatalkan versi itu dan menghidupkan sebelumnya, pin ikut kembali.
- Ganti otomatis hanya bila pemilik mengucapkan kata yang berubah (`change_said`); penghapusan kata saja pun menjadi usulan. Penggantian tidak menyeberang scope.
- `memory_extract` membiarkan `origin` NULL.
- `test_tool_table.py`: pengecualian baru `learning.OWNER_SAFE_TOOLS` (daftar asal isi, bukan izin).
- Rute baru: `GET /api/memories/{id}/history`, `POST /api/memories/{id}/restore`.

### Batas yang diketahui (tulis di PR)
- Kartu usulan di UI belum menampilkan ingatan yang akan diganti (UI milik 31e.10/31e.11).
- Tes lingkup memakai Bot lain; Team lain tidak diuji terpisah (pemeriksaannya sama, `scope_of`).
- Bagian B belum dikerjakan: MEMORY Bot per baris, belajar per sesi, 60 soal uji.

### Jebakan
- Tes API gagal `403 host_not_allowed` di bawah `python -m unittest`; pakai `run_offline_tests.py`.
- Test siklus impor (aturan 17) menolak impor baru di dalam fungsi.
