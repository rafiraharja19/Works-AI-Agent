# Perbaikan 25c.7 Hardening (TOCTOU & tes jalur resume)
- Status: selesai (sebelumnya: berjalan; ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-27 19:42 WIB (worker Antigravity, Gemini 4 Neon High — Works Backend)
- Branch / worktree: `fix-25c-7-hardening` di `D:\Works-AI-Agent\fix-25c-7-hardening`
- Langkah terakhir selesai: implementasi penutupan TOCTOU + tes TOCTOU + tes jalur resume + sinkronisasi `security-model.md`, semua gerbang uji lokal hijau (terfokus + 2 shard penuh: 5525 tes, 0 gagal), tinjauan pra-PR selesai
- Langkah berikutnya: commit, push `fix-25c-7-hardening`, buka PR, pantau `ci-ok`, lalu kirim `worker_done`
- Menunggu: tidak ada (siap buka PR dan pantau CI)
- Rencana disetujui: `docs/status/audit-fase-25c.md` (temuan **M-25c-1** dan **I-25c-2** butir 3; keputusan pemilik 2026-11-27 "Perbaiki dulu sebelum rilis")
- Bahan: `docs/status/audit-fase-25c.md`, `docs/status/fase-25c-7.md`, `services/agent/docs/security-model.md`
- Aturan khusus alur: hanya backend; jangan ubah `_SHELL_ARTIFACT_EXTENSIONS`, batas 10 MB (`MAX_UPLOAD_FILE_BYTES`), maupun batas 5 kartu (`MAX_SHELL_ARTIFACTS`); jangan sentuh UI atau berkas rilis

## Desain Penutupan TOCTOU (Windows & POSIX)

Pendekatan dipilih memakai pustaka standar Python (`os`, `stat`) tanpa ketergantungan `ctypes`/Win32 khusus agar sederhana, seragam di Windows dan POSIX, serta tidak rapuh pada drive `subst` atau prefix `\\?\`:

1. **Pra-`open` (`root is not None`):** periksa `is_link_like(path)` dan `stays_inside(path, root)`, lalu rekam `before_stat = os.lstat(path)` dan pastikan `_same_regular_file(before_stat, path)` (`stat.S_ISREG` pada `os.lstat(path)` dan `os.stat(os.path.realpath(path))` serta `os.path.samestat` cocok).
2. **Saat `open`:** pada platform POSIX (`hasattr(os, "O_NOFOLLOW")`), `open(path, "rb", opener=_nofollow_opener)` meneruskan `os.O_NOFOLLOW` agar symlink di komponen akhir langsung ditolak kernel dengan `ELOOP`; pada Windows tetap memakai `open(path, "rb")`.
3. **Pasca-`open` pada pegangan terbuka (sebelum `handle.read`):**
   - Ambil `opened = os.fstat(handle.fileno())` dan tolak bila `not stat.S_ISREG(opened.st_mode)` (menolak FIFO/perangkat/direktori, berlaku juga untuk jalur `write_file`).
   - Untuk `root is not None`, verifikasi ulang: `os.path.samestat(opened, before_stat)` (identitas `(st_dev, st_ino)` pegangan yang terbuka persis sama dengan berkas yang diperiksa sebelum `open`), `not is_link_like(path)`, `stays_inside(path, root)`, serta `_same_regular_file(opened, path)` (membandingkan `opened` terhadap `os.lstat(path)` dan `os.stat(os.path.realpath(path))` sesudah `open`).
   - Jika salah satu gagal, catat `WARNING` tanpa nama maupun isi berkas dan kembalikan `None` tanpa membaca pegangan.

Dengan urutan ini, penggantian berkas atau direktori induk menjadi junction/symlink/berkas lain di antara pemeriksaan dan `open` — termasuk skenario *double-swap* di mana jalur dikembalikan segera sesudah `open` — menghasilkan ketidakcocokan `(st_dev, st_ino)` pada `os.fstat(handle.fileno())` atau kegagalan cek pasca-`open`, sehingga kartu tidak pernah dibuat dan isi berkas luar tidak dibaca atau disalin.

## Bukti Reproduksi Sebelum Perbaikan

Sebelum tambalan diterapkan pada `tools_local.py`, keempat tes TOCTOU baru yang berjalan di Windows non-admin gagal (menandakan jendela TOCTOU sebelumnya terbuka dan kartu tetap terbuat tanpa peringatan):
- `test_toctou_parent_swapped_to_outside_junction_before_open_gives_no_card` — FAIL
- `test_toctou_file_replaced_between_check_and_open_gives_no_card` — FAIL
- `test_toctou_handle_redirected_outside_with_intact_path_gives_no_card` — FAIL
- `test_non_regular_open_handle_gives_no_card` — FAIL

## Hasil Pengujian Setelah Perbaikan (`WORKS_DATA_DIR=.tmp-works-data`, `NO_PROXY=127.0.0.1,localhost`)

| Suite | Hasil | Catatan |
|---|---|---|
| `run_offline_tests.py -k test_shell_file_artifact_25c7` | **25 tes (22 OK, 3 skip, 0 gagal)** | 3 skip symlink non-admin Windows; junction swap, file replacement, redirected handle, dan non-regular handle lulus |
| `run_offline_tests.py -k test_resume_parity` | **6/6 OK** | Mencakup tes baru jalur `local_source` dengan `"__artifact__"` di `resume_response.py` |
| `run_offline_tests.py -k test_file_artifact` | **3/3 OK** | Jalur `write_file` tidak berubah |
| `run_offline_tests.py -k test_docs_sync` | **4/4 OK** | Sinkronisasi dokumen lulus |
| `run_offline_tests.py -k test_route_inventory` | **3/3 OK** | Kontrak rute lulus |
| `run_offline_tests.py --shard 1/2` | **2530 tes (0 gagal, 9 skip)** | 190 modul |
| `run_offline_tests.py --shard 2/2` | **2995 tes (0 gagal, 2 skip)** | 189 modul |
| Cek LF `.py` & `rg -i "supabase\|tasku"` | **Lulus** | 0 CRLF, 0 temuan di berkas berubah |
