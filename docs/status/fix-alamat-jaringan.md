# 🔒 Fix: alamat jaringan tidak dihubungi sebelum kartu izin
- Status: serah terima (batas 2 kali compact), pekerjaan belum selesai
- Diperbarui: 2026-12-29 (sesi worker `task_814d36a40657`, Sonnet 5.6)
- Branch / worktree: `fix-alamat-jaringan` (dari `origin/main` 37ffa4612) di `D:\Works-AI-Agent\fase-34-19c-simpan`
- Langkah terakhir selesai: tes baru, bagian `store/audit.py` (WIP, belum hijau).
- Langkah berikutnya: pekerjaan (b) sampai (i) di bawah, oleh sesi baru.
- Rencana disetujui: pemilik 2026-12-29, lanjutan PR #1188
- Bahan: `docs/security-model.md` bagian 28, `services/agent/test_network_paths.py`
- Aturan khusus alur: matriks izin tetap sama; jangan ubah `docs/PLAN.md`, `turn/*`, `resume_response.py`, berkas ingatan (31e.9b); PR bertanda 🔒; jangan merge.

## Tugas (dari pemilik)
Works tidak boleh menghubungi alamat jaringan sebelum kartu izin disetujui.

1. `audit.real_path` dan semua pemeriksaan jalur tidak memanggil `realpath`, `stat`, `exists`, `samefile`, atau fungsi lain yang membuka SMB/WebDAV untuk UNC ke komputer lain; samakan dengan olah teks. Periksa juga drive terpetakan, symlink/junction lokal ke UNC, UNC di `run_shell` yang diperiksa Works, `view_image`, `web_extract` (`file://`), `search_files`, `move_files`, `apply_patch`, folder kerja, pratinjau berkas di tab, lampiran, dan rute API.
2. Jalur jaringan tetap kartu luar folder; sesudah disetujui, akses berjalan sekali. Teks ringkasan kartu (dari backend) menyebut komputer lain di jaringan. Full access, jadwal, kanal: tetap ditolak, tanpa kontak.
3. Folder kerja atau drive jaringan milik pemilik yang kini bisa dipakai tidak boleh mati; tanya lewat `ask` bila bentrok. Temuan sejauh ini: tidak ada bentrokan (`folder_gate` dan `_check_work_folder` sudah menolak UNC dan drive non-tetap; baris lama folder jaringan di `allowed_folders` tetap dikenali lewat teks).
4. Perintah shell yang sudah disetujui pemilik tidak bisa dicegah Works: tulis di `security-model.md`.

Tes tidak boleh menyentuh jaringan; tes harus gagal pada kode lama.

## Keadaan
- `store/audit.py`: ditambah `is_network`, `_drive_target` (`QueryDosDeviceW`), `_unmapped`, `_network_path` (baca tautan lokal dari akar); `real_path` tidak memanggil `realpath` untuk hasil jaringan.
- `test_network_paths.py` (8 tes). Pada `audit.py` lama: 33 failures, 2 errors. Pada WIP: 47 failures, 1 error (pemanggil lain masih menghubungi). Angka tidak sebanding langsung karena jumlah subtes yang berjalan berbeda.
- `test_path_spellings.py`: 15 tes OK pada WIP. Tes lain belum dijalankan.
- Kasus tautan lokal memalsukan `islink`/`readlink` (mesin ini tanpa Developer Mode).
- Perlu diperiksa: kasus `.env` di tes kartu mendapat `permission_denied` ("berkas yang tampak berisi rahasia"), bukan kartu. Pastikan perilaku `.env` luar folder yang sekarang berlaku; bila memang ditolak, ubah harapan tes, jangan ubah perilaku.

## Sisa pekerjaan
- (b) `permissions.py`: `_code_parts` memakai `os.path.samefile`; `is_secret_path` memakai `os.path.realpath`. Lewati kontak untuk jalur jaringan yang belum disetujui (`_granted`) dan bukan folder diizinkan; `is_secret_path` cukup periksa nama.
- (c) `tools_files.py`: `_plan_moves` memanggil `is_file`/`is_link_like`/`exists` sebelum kartu; `_prepare_move` memanggil `stat`. Lewati untuk jalur jaringan; `_do_move` sudah merencanakan ulang sesudah disetujui.
- (d) `tools_cards.py` `_outside_card` dan ringkasan `_prepare_move`: tambahkan "another computer on the network".
- (e) `job_envelope.py`: `os.path.isdir` di `_folder` dan `_grant_folder` dilewati untuk jalur jaringan.
- (f) `store/chat_data.check_work_folder_path`: symlink lokal ke UNC masih dihubungi (hitung `real` dulu, periksa, baru `path`). `folder_gate.resolve`: tolak UNC sebelum `_drive_type`/`isdir`.
- (g) `bot_team_drafter.py` sudah menolak UNC.
- (h) Belum diperiksa: `side_chat_busy_folder_guard`, `web_extract` `file://`, `browser_control` `file:`, `routers/files.py`, `chat_files.py`, `routers/checkpoints.py`, `routers/admin.py`, lampiran, pratinjau tab, `send_file`.
- (i) `docs/security-model.md` bagian 28: ganti butir "UNC ke komputer lain: perilaku tidak berubah"; catat shell yang disetujui; catat bahwa symlink/8.3 di sisi server tidak lagi diurai sebelum persetujuan.
- Lalu: tes terfokus (`test_network_paths`, `test_path_spellings`, `test_job_envelope`, `test_full_access`, `test_bot_policy`, `test_cli_permissions`, `test_permissions_executor`, `test_file_save`, `test_work_folder_permissions_3_2`, `test_work_folder`, `test_docs_sync`, `test_repo_hygiene`, `test_tool_permission_matrix` tanpa rekam ulang), `securitymaxxing:diff` inline, PR 🔒, `ci-ok` hijau.

## Menjalankan tes
Setiap proses Python yang mengimpor agen wajib memakai `WORKS_DATA_DIR` sementara. Untuk tes terfokus, set juga `WORKS_CATALOG_FEED_DIR` ke folder sementara.
