# 🔒 Fix: celah ejaan alamat pada jalur terlarang
- Status: menunggu review PR
- Diperbarui: 2026-12-29 (sesi worker `task_54383d52403e`, Sonnet 5.6)
- Branch / worktree: `fix-ejaan-alamat` di `D:\Works-AI-Agent\fase-34-19c-simpan`
- Langkah terakhir selesai: perbaikan, simpanan jalur tetap, tes, tinjauan keamanan, merge `origin/main`.
- Langkah berikutnya: PR hijau (`ci-ok`), lalu keputusan merge oleh pemilik/koordinator. Worker tidak merge.
- Rencana disetujui: pemilik 2026-12-26, penutupan celah ejaan alamat
- Bahan: `docs/security-model.md` bagian 28, `services/agent/test_path_spellings.py`
- Aturan khusus alur: matriks izin tidak direkam ulang; jangan ubah `docs/PLAN.md`, `stream_response.py`, `resume_response.py`; PR bertanda 🔒; jangan merge.

## Catatan

### Jawaban: apakah dulu berjalan tanpa kartu di Full access?
Tidak. Dibuktikan pada `4e7b52baa` dengan folder sementara sebagai folder terlarang, untuk `read_file`, `write_file`, `edit`, `apply_patch`, `move_files`: `\\?\`, `\??\`, `//?/`, `\\?\UNC\localhost`, `\\localhost\C$` berakhir `denied_in_full_access`; `\\.\` berakhir `permission_denied`. Tidak ada berkas terbaca, tertulis, atau berpindah. Di luar Full access, ejaan itu memunculkan kartu "di luar folder" alih-alih ditolak. (Probe `edit`/`apply_patch` memakai nama argumen salah; tes baru di `test_path_spellings.py` memakai argumen benar pada kode baru.)

### Hasil
| Ukuran | Sebelum (`4e7b52baa`) | Sesudah |
|---|---|---|
| `is_protected`, komputer sibuk, diukur berurutan | 111,95 ms | 9,82 ms |
| `forbidden_reason`, komputer sibuk, diukur berurutan | 45,08 ms | 3,41 ms |
| `is_protected`, beban lebih ringan (dua waktu berbeda) | 27,09 ms | 4,84 ms |
| `test_tool_permission_matrix` | 313 s | 84 s |

### Perilaku yang tetap, perlu diketahui
- UNC ke komputer lain: tidak berubah. `realpath` menghubungi server sebelum kartu muncul, sehingga server jahat bisa menerima autentikasi NTLM. Temuan lama, belum ditutup.
- Alias DNS/`hosts` ke komputer ini tidak dikenali.
- Junction yang dibuat tepat pada jalur tetap sesudah pemakaian pertama baru terlihat sesudah restart.
- `run_shell` tidak punya pagar jalur.
