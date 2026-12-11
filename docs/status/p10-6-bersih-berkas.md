# 14b 10.6 Bersih berkas sementara (21.7)
- Status: selesai (sebelumnya: berjalan (PR dibuka, menunggu CI dan merge main chat); ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-11 (sesi p10-6-bersih-berkas, Sonnet 5.5)
- Branch / worktree: fase-14b-p10-6-bersih-berkas di .claude/worktrees/fase-14b-p10-6-bersih-berkas-c94c49
- Langkah terakhir selesai: tool `cleanup_temp_files` + deteksi + pindai cwd execute_code/run_skill_script + tes `test_bersih_berkas_14b_10_6.py`
- Langkah berikutnya: CI hijau, merge oleh main chat
- Menunggu: main chat (CI, merge)
- Rencana disetujui: docs/design/rencana-perbaikan-pasca-audit-14b.md §10.6

## Catatan
- Deteksi = baris checkpoint `existed=0` pada `task_id` berjalan (berkas lama pengguna tidak pernah tercatat begitu) + pola nama/folder induk scratch|tmp|temp. Tanpa `task_id` = tidak ada kandidat.
- Kartu memakai kartu izin yang ada (`request_approval`, tanpa "Setujui sesi ini"); eksekusi memeriksa ulang kandidat, checkpoint dulu (`_checkpoint`), baru hapus. Pulih lewat Roll back.
- Tidak ada tampilan kartu baru dan tidak ada migrasi.
- Pemicu "akhir tugas": aturan prompt 6 di `execution_discipline.py` menyuruh agen memanggil tool sekali di akhir tugas.
