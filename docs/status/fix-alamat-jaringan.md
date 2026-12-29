# 🔒 Fix: alamat jaringan tidak dihubungi sebelum kartu izin
- Status: implementasi selesai, menunggu CI dan tinjauan PR
- Diperbarui: 2026-12-29 (sesi worker `task_0ae5691b51a6`, Sonnet 5.6)
- Branch / worktree: `fix-alamat-jaringan` di `D:\Works-AI-Agent\fase-34-19c-simpan`
- Langkah berikutnya: kawal `ci-ok`; pemilik yang menggabung.
- Rencana disetujui: pemilik 2026-12-29, lanjutan PR #1188
- Bahan: `docs/security-model.md` bagian 28, `services/agent/test_network_paths.py`
- Aturan khusus alur: matriks izin tetap sama; jangan ubah `docs/PLAN.md`, `turn/*`, `resume_response.py`, berkas ingatan (31e.9b); PR bertanda 🔒; jangan merge.

## Keadaan
- Aturan yang berlaku dan batas yang diketahui: `docs/security-model.md` bagian 28.
- Butir tugas 3: tidak ada bentrokan, jadi tidak ada `ask`.
- Tinjauan `securitymaxxing:diff` (inline): satu temuan, sudah diperbaiki (alias perangkat `\\?\GLOBALROOT\Device\Mup\...` masih dilihat `is_secret_path` dan `is_protected`).
- Kasus tautan lokal di tes memalsukan `islink`/`readlink` (mesin ini tanpa Developer Mode).

## Menjalankan tes
Tiap proses Python yang mengimpor agen wajib memakai `WORKS_DATA_DIR` sementara. Untuk `unittest` terfokus tiru juga lingkungan `run_offline_tests.py`, terutama `WORKS_DISABLE_LOCAL_ACCESS=1`; tanpa itu tes rute gagal `403 host_not_allowed`.
