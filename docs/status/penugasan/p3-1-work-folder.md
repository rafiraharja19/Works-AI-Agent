# P3.1 Migrasi folder kerja per percakapan (0070)

- Nama sesi: `p3-1-work-folder`
- Id sesi: `local_580e9774-4683-4dad-97f2-5eda35af2c63`
- Dimulai: 2026-11-06T22:21:10.160Z
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `claude/fase-14b-p3-1-work-folder-3bfe4f`
- PR: [#295](https://github.com/rafiraharja19/Works-AI-Agent/pull/295) (MERGED)
- Aktivitas terakhir: 2026-11-06T22:49:10.464Z
- Diarsipkan: tidak

## Brief

Kerjakan sub-phase **3.1 Migrasi folder kerja** dari `docs/design/rencana-perbaikan-pasca-audit-14b.md` (baca "Aturan kerja tiap sub-phase" dan "### 3.1"; logika di sana mengikat).

Langkah:
1. `git fetch origin && git checkout -B fase-14b-p3-1-work-folder origin/main`.
2. Migrasi `services/agent/store/migrations/0070_conversations_work_folder.sql`: `ALTER TABLE conversations ADD COLUMN work_folder TEXT` (NULL = belum dipilih). Ikuti pola migrasi yang ada dan `test_migration_upgrade.py`.
3. Di modul store percakapan: `get_work_folder(cid)` = nilai kolom; bila NULL, folder izin readwrite pertama (`audit.list_folders()`); bila tidak ada, None. `set_work_folder(cid, path)` memvalidasi berurutan: string tidak kosong tanpa `\x00`; absolut; bukan UNC (`\\server\...`) dan tipe drive lokal (`ctypes.windll.kernel32.GetDriveTypeW` = DRIVE_FIXED atau DRIVE_REMOVABLE; jaringan ditolak; sediakan titik mock untuk tes); folder ada; bukan jalur terlarang (`permissions.forbidden_reason(audit.normalize(path))`); setelah `os.path.realpath` aturan yang sama diperiksa ulang (symlink/junction). Simpan dengan huruf asli (pola `permissions._original_case`). Catat ke audit log seperti perubahan setelan lain.
4. API `GET /api/conversations/{id}/work-folder` → `{work_folder, is_default}` dan `PUT` dengan `{path}` → 200 atau 400 berpesan jelas (Bahasa Inggris untuk UI, ikuti konvensi pesan galat router yang ada). Daftarkan rute di dokumen inventaris rute bila ada tes inventaris (`test_route_inventory`).
5. Tes: migrasi 0069→0070 pada salinan DB sementara; get bawaan; set valid; set ditolak untuk UNC, drive jaringan (mock), jalur terlarang, symlink keluar ke jalur terlarang, folder tidak ada, relatif.
6. `cd services/agent && .venv/Scripts/python.exe run_offline_tests.py` (venv: pakai `D:\VSCode\Works-AI-Agent\services\agent\.venv` bila worktree tidak punya) harus 0 gagal.
7. Perbarui baris 3.1 di `docs/status/perbaikan-pasca-audit-14b.md` (hanya baris itu). Stage path eksplisit, commit `git -c user.name="RAFI RAHARJA" commit`, push, PR ke main, tunggu CI (baca status sekali per cek; merge hanya bila OPEN + MERGEABLE + semua SUCCESS), `gh pr merge --merge`. Konflik berkas status: merge `origin/main`, pertahankan semua baris.

Titik berhenti: keputusan skema atau keamanan di luar yang tertulis di atas → berhenti dan tanya main chat.

## Latar (background)

Proyek Works (Electron + React + FastAPI + SQLite; backend di `services/agent`, migrasi SQL di `services/agent/store/migrations/`, terakhir 0069). Pemilik menyetujui rencana perbaikan pasca-audit demo 14b pada 2026-11-06 (`docs/design/rencana-perbaikan-pasca-audit-14b.md`). K9: folder kerja per percakapan disimpan di kolom baru `conversations.work_folder` lewat migrasi. K10: folder boleh di mana saja di drive lokal; UNC/drive jaringan ditolak. Aturan izin (3.2) dan cwd tool (3.3) menyusul di sub-phase terpisah; sub-phase ini hanya migrasi + store + API + validasi. Jangan pernah menyentuh DB nyata: pakai `WORKS_DATA_DIR` sementara. Sesi boleh merge sendiri setelah CI hijau (K15). Bahasa Indonesia, Python LF.

## Pesan lanjutan dari main chat

### 

P3.1: selesaikan PR 295 sampai merge; jangan akhiri giliran saat CI masih berjalan.
Tunggu CI dengan `gh pr checks 295 --watch` (jalankan di latar dan tunggu notifikasinya), lalu baca statusCheckRollup sekali; merge `gh pr merge 295 --merge` hanya bila OPEN + MERGEABLE + semua SUCCESS. PR 294 (2.1) sudah merge ke main; bila konflik di docs/status/perbaikan-pasca-audit-14b.md, merge origin/main dan pertahankan semua baris. Isi kolom PR/commit merge di baris 3.1 setelah merge (commit kecil boleh langsung lewat PR lanjutan berikutnya, jangan push ke main).

### 

P3.1: selesaikan PR 295 sampai merge; jangan akhiri giliran saat CI masih berjalan.
Tunggu CI dengan `gh pr checks 295 --watch` (jalankan di latar dan tunggu notifikasinya), lalu baca statusCheckRollup sekali; merge `gh pr merge 295 --merge` hanya bila OPEN + MERGEABLE + semua SUCCESS. PR 294 (2.1) sudah merge ke main; bila konflik di docs/status/perbaikan-pasca-audit-14b.md, merge origin/main dan pertahankan semua baris. Isi kolom PR/commit merge di baris 3.1 setelah merge (commit kecil boleh langsung lewat PR lanjutan berikutnya, jangan push ke main).

### 2026-11-06T22:48:03.559Z

P3.1: selesaikan PR 295 sampai merge; jangan akhiri giliran saat CI masih berjalan.
Tunggu CI dengan `gh pr checks 295 --watch` (jalankan di latar dan tunggu notifikasinya), lalu baca statusCheckRollup sekali; merge `gh pr merge 295 --merge` hanya bila OPEN + MERGEABLE + semua SUCCESS. PR 294 (2.1) sudah merge ke main; bila konflik di docs/status/perbaikan-pasca-audit-14b.md, merge origin/main dan pertahankan semua baris. Isi kolom PR/commit merge di baris 3.1 setelah merge (commit kecil boleh langsung lewat PR lanjutan berikutnya, jangan push ke main).

### 2026-11-06T22:48:03.559Z

P3.1: selesaikan PR 295 sampai merge; jangan akhiri giliran saat CI masih berjalan.
Tunggu CI dengan `gh pr checks 295 --watch` (jalankan di latar dan tunggu notifikasinya), lalu baca statusCheckRollup sekali; merge `gh pr merge 295 --merge` hanya bila OPEN + MERGEABLE + semua SUCCESS. PR 294 (2.1) sudah merge ke main; bila konflik di docs/status/perbaikan-pasca-audit-14b.md, merge origin/main dan pertahankan semua baris. Isi kolom PR/commit merge di baris 3.1 setelah merge (commit kecil boleh langsung lewat PR lanjutan berikutnya, jangan push ke main).
