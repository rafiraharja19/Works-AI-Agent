# 🔒 Fix: celah ejaan alamat pada jalur terlarang
- Status: ditahan
- Diperbarui: 2026-12-26 15:37 WIB (sesi worker 62b410a2, Sonnet 5.6)
- Branch / worktree: `fix-ejaan-alamat` di `D:\Works-AI-Agent\fase-34-19c-simpan` (dari `4e7b52baa`)
- Langkah terakhir selesai: riset, probe pada kode lama, rancangan. Belum ada berkas kode atau tes yang diubah.
- Langkah berikutnya: tes gagal lebih dulu (`services/agent/test_path_spellings.py`), lalu rancangan di bawah.
- Menunggu: main chat/koordinator (sesi ini sudah 2 kali compact; sisa kerja diminta dipecah ke sesi baru).
- Rencana disetujui: pemilik 2026-12-26, penutupan celah ejaan alamat (tugas `task_26eb36e9aaf8`)
- Bahan: berkas ini
- Aturan khusus alur: matriks izin tidak direkam ulang; jangan ubah `docs/PLAN.md`, `stream_response.py`, `resume_response.py`; PR bertanda 🔒; jangan merge; tes pakai folder sementara, bukan data asli.

## Catatan

### Isi tugas (kata per kata)
"Sudah saya buktikan pada main: permissions.forbidden_reason mengembalikan None untuk \\?\C:\Windows\..., \\localhost\C$\Windows\..., dan \\127.0.0.1\C$\Windows\..., padahal C:\Windows\... ditolak. Akibatnya jalur terlarang jatuh menjadi kartu luar folder.
1) Perbaiki di satu tempat, yaitu saat jalur dinormalkan, bukan di tiap pemeriksa: ejaan \\?\ dan \\.\ disamakan dengan bentuk biasa; jalur jaringan yang menunjuk komputer ini sendiri (localhost, 127.x, ::1, nama komputer, share administratif seperti C$) disamakan atau ditolak. Jalur perangkat (\\.\PhysicalDrive0, \\?\GLOBALROOT, \\?\Volume{...}) ditolak. Jalur jaringan ke komputer lain: pertahankan perilaku sekarang dan laporkan. Periksa juga nama pendek 8.3, titik atau spasi di akhir nama, aliran data (berkas::$DATA), huruf besar/kecil, subst, dan junction. Jangan mengakses jaringan saat menormalkan.
2) Periksa semua yang bergantung pada audit.normalize dan resolve_path: larangan jalur, jalur terlindung, kartu berkas rahasia, folder izin, izin per percakapan, aturan izin tersimpan, kebijakan Bot, amplop jadwal, dan pencarian berkas dari perintah shell. Folder izin yang sudah tersimpan harus tetap dikenali.
3) Jawab di laporan dengan bukti tes: di mode Full access, apakah jalur dengan ejaan itu sebelumnya berjalan TANPA kartu? Untuk membaca dan menulis. Gunakan folder sementara sebagai pengganti jalur terlarang, jangan menyentuh data Works asli, kunci, atau profil browser.
4) is_protected sekarang sekitar 7 ms per panggilan dan test_tool_permission_matrix memakan sekitar 6 menit di komputer ini. Simpan sekali hasil resolusi jalur tetap (daftar terlindung dan terlarang) tanpa mengubah keputusan, dan ukur keduanya sebelum dan sesudah. Simpanan tidak boleh basi bila WORKS_DATA_DIR atau folder rumah berubah di tes.
Tes dulu dan harus gagal pada kode lama. Matriks izin tetap sama tanpa direkam ulang. securitymaxxing:diff, security-model.md, dokumen status, PR bertanda 🔒, kawal ci-ok hijau, jangan merge."

### Probe pada kode lama (`audit.normalize` lalu `permissions.forbidden_reason`)
| Ejaan | Hasil |
|---|---|
| `\\?\C:\Windows`, `\??\C:\Windows`, `\\.\C:` | lolos (tidak terlarang) |
| `\\localhost\C$\Windows`, `//localhost/C$/Windows`, `\\?\UNC\localhost\C$\Windows` | lolos |
| `\\?\GLOBALROOT\Device\x` | `OSError [WinError 6]` |
| `\\.\C:\Windows`, `C:\PROGRA~1\x`, titik/spasi di akhir, `::$INDEX_ALLOCATION` | terlarang (benar) |
| `is_secret_filename(".env::$DATA")` | True (benar) |

### Jawaban awal pertanyaan 3 (dari baca kode, BELUM dibuktikan tes)
Full access tidak menjalankan jalur luar folder tanpa kartu: `tools_local._full_access_refusal` menolak `outside_access` dan `move_files` yang menyentuh luar folder; mesin CLI (`cli_engine/permissions.py` `_judge`) juga lewat gate yang sama. Wajib dibuktikan tes pada kode lama untuk baca dan tulis (read_file, write_file, edit, apply_patch, move_files). Harness siap pakai: `test_full_access.Base`. Catatan terpisah: `run_shell` tidak punya pagar jalur sama sekali (bukan soal ejaan).

### Rancangan
1. `store/audit.py`: `_plain(path)` olah teks saja (hanya `os.name == "nt"`): `/` jadi `\`; awalan `\\?\`, `\\.\`, `\??\` dibuang bila diikuti `X:\`, atau jadi `\\...` bila diikuti `UNC\`; selain itu dibiarkan (perangkat). UNC ke komputer ini: `X$` jadi `X:\`, `admin$` jadi SystemRoot, share lain dibiarkan (ditolak). `\\wsl$\...\mnt\<x>\` jadi `X:\`. Terapkan `_plain` sebelum `abspath`, sesudahnya, dan sesudah `realpath` (drive terpetakan). Jangan `realpath` jalur perangkat (GLOBALROOT melempar OSError). Fungsi baru `real_path()` (huruf asli); `normalize = normcase(real_path())`.
2. "Komputer ini" tanpa kueri jaringan: `localhost`, `*.localhost` (bukan `wsl.localhost`), `COMPUTERNAME`, `socket.gethostname()`, FQDN lewat ctypes `GetComputerNameExW` (jangan `socket.getfqdn`), IP via `ipaddress`/`socket.inet_aton` (loopback, unspecified, v4-mapped, `.ipv6-literal.net`), dan alamat sendiri dari `getaddrinfo(gethostname())` (lokal). Host `localhost@port` (WebDAV): potong di `@`.
3. `refused_spelling(canonical)` (masih berawalan `\\?\`, `\\.\`, `\??\`, atau UNC ke komputer ini) dipakai di `permissions.forbidden_reason` dan `audit.add_folder`. Folder izin tersimpan tetap diperiksa lebih dulu daripada larangan.
4. Folder tersimpan: `audit.list_folders()` mengembalikan `path` yang sudah `_plain`; `remove_folder` harus tetap bisa menghapus baris ejaan lama; `job_envelope.load_for_run` menyamakan folder amplop. Query SQL langsung ke `allowed_folders`: `folder_gate.py:127,152-158`. Pembanding mentah: `project_instructions.py:98-99`, `folder_gate.py:85`.
5. Ganti `realpath(abspath(expanduser()))` dengan `audit.real_path` di `permissions._original_case` dan `BotPolicy.resolve_path`.
6. Kecepatan: `lru_cache` untuk resolusi jalur tetap saja, kuncinya string mentah absolut (WORKS_DATA_DIR/rumah berubah = kunci baru), dipakai `protected_paths()`, loop `is_protected`, `forbidden_prefixes()`. Tes yang mem-mock `protected_paths`: `test_cli_permissions.py:380`, `test_file_save.py:136`, `test_work_folder_permissions_3_2.py:74`. Sisa risiko: junction yang dibuat pada jalur tetap sesudah pemakaian pertama tidak terlihat sampai restart. Cek juga biaya `db.data_dir()` dan `catalog_feed.folder()` (baca DB per panggilan).

### Harus dilaporkan
- UNC ke komputer lain: perilaku tetap. `realpath` sudah menghubungi server sebelum kartu (bisa membocorkan kredensial NTLM ke server jahat); temuan lama, di luar cakupan.
- Alias lewat DNS/hosts yang menunjuk komputer ini tidak bisa dikenali tanpa kueri jaringan.

### Ukuran waktu "sebelum"
`is_protected` sekitar 7,2 ms per panggilan (diukur saat komputer senggang, tugas sebelumnya). Waktu `test_tool_permission_matrix` sebelum perubahan BELUM tercatat: ukur ulang pada `4e7b52baa`.

### Tes yang perlu ditulis
Ejaan di atas terhadap folder sementara yang dijadikan terlarang (env `ProgramData` atau `WORKS_DATA_DIR`), 8.3, titik/spasi, `::$DATA`, huruf besar/kecil, `subst`, junction (`_winapi.CreateJunction`), host lain tidak berubah, folder tersimpan lama tetap dikenali dan bisa dihapus, kartu berkas rahasia, amplop jadwal, kebijakan Bot, token jalur dari perintah shell, bukti Full access baca/tulis, simpanan tidak basi saat env berubah.
