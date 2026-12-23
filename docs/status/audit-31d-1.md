# Audit keamanan PR #1079 (Fase 31d.1, backend mode Full access)

Status: selesai. Audit hanya membaca dan menguji; tidak ada kode aplikasi yang diubah, tidak ada commit, push, atau komentar GitHub.

- SHA yang diaudit: `87495f8a5752f1a694677435f8ffd34bbc440454`, lalu SHA akhir `643b1147c1dd0dc499b72df7484ee5b83a4994fe`.
- Pembanding: `origin/main` = `65ede316578cf37e6cc888d4b8394ab81d225753`.
- Cara uji: skrip kecil di folder sementara di luar repo, `WORKS_DATA_DIR` sementara, model dan layanan luar dipalsukan. Hasil uji temuan sama pada kedua SHA.
- Nomor baris mengacu pada `87495f8a`.
- Label bukti: **diuji** (dijalankan), **dibaca** (dari kode), **diduga** (belum dibuktikan).

## Status perbaikan

Disalin dari worktree audit. Kolom terakhir diisi oleh pekerja perbaikan.

| No | Tingkat | Temuan | Status perbaikan |
|---|---|---|---|
| 1 | Tinggi | Penurunan mode tidak berlaku pada lanjutan otomatis, jadwal, subagen | Belum |
| 2 | Tinggi | `open_file` pada lampiran tidak menandai giliran | Belum |
| 3 | Sedang | Perangkat web-remote hanya-lihat mendapat eksekusi penuh | Belum |
| 4 | Sedang | Fork percakapan menghilangkan `origin_channel` | Belum |
| 5 | Sedang | Tool buatan dan skrip skill jalan di giliran tercemar | Belum |
| 6 | Rendah | `schedule_manage` lolos di giliran tercemar | Belum |

## Status perbaikan

| # | Tingkat | Status perbaikan |
|---|---|---|
| 1 | Tinggi | Diperbaiki. `work_mode.live_mode` di kanal `scheduler` tidak lagi memakai salinan mode giliran: mode percakapan (atau Bot) dibaca hidup, dibatasi job yang dicari lewat `route` dan `job_runs`. Job yang sudah dihapus = manual. Proses latar `run_shell` hanya membuat notifikasi (`process_manager._notify`, dibaca); subagen latar membaca mode hidup yang sama. |
| 2 | Tinggi | Diperbaiki. `open_file` menandai giliran (`ext:attachment`); ringkasan isi berkas di daftar STORED FILES pada prompt juga menandai. Sudah menandai sebelumnya: lampiran giliran ini, `view_image`, `read_file` dan `search_files` atas unduhan. `edit`/`apply_patch` tidak mengembalikan isi berkas; pratinjau UI tidak masuk model. Akibat: di Full access, percakapan yang punya lampiran berringkasan menolak shell dan kirim pesan di setiap giliran. |
| 3 | Sedang | Diperbaiki: perangkat hanya-lihat tidak pernah Full access, termasuk lanjutan otomatis, lanjutan kartu, dan subagennya, sampai pihak yang boleh menyetujui mengirim pesan baru |
| 4 | Sedang | Diperbaiki: fork membawa `origin_channel`, `team_id`, `bot_id` (berlaku di semua mode). Fork satu-satunya jalur salin percakapan; side chat tetap di dalam induknya, ekspor/impor percakapan tidak ada |
| 5 | Sedang | Diperbaiki. Di giliran Full access yang tercemar, tool buatan ditolak kecuali manifesnya tanpa `network` dan semua `mounts` `ro`; skrip skill ditolak bila punya host API yang terjangkau (tanpa host = sandbox tanpa jaringan, salinan hanya-baca). Manual, Plan, Auto, dan giliran bersih tidak berubah. |
| 6 | Rendah | Diperbaiki. `schedule_manage` di giliran tercemar hanya meloloskan `pause`; `run_now`, `resume`, `delete` ditolak. |

## Kesimpulan

**Layak merge setelah perbaikan tertentu.** Perbaiki temuan 1 dan 2, dan putuskan temuan 3. Temuan lain boleh menyusul.

## Temuan

### 1. Tinggi: menurunkan mode tidak berlaku pada lanjutan otomatis dan jadwal (baru dari PR ini)

Skenario: pemilik melihat agen bekerja di Full access, lalu memindahkan percakapan ke Manual. Lanjutan otomatis tetap menulis berkas dan menjalankan shell tanpa kartu.

- Sebab: `work_mode.py:117-118` memakai mode beku `context.work_mode` untuk kanal `scheduler`. `scheduler.py:114-133` mengisi nilai itu dari mode percakapan saat lanjutan dimulai. Mode percakapan tidak dibaca ulang.
- **Diuji** (`resume_loop`): tulis berkas sebelum penurunan, tulis berkas sesudahnya, dan shell semuanya jalan dengan `auto_source=full_access`.
- **Diuji**: jadwal berjalan (kanal `scheduler`) juga tetap tanpa kartu saat percakapannya diturunkan, atau saat baris job-nya tidak ada. Perubahan pada mode job sendiri dihormati.
- **Diuji**: subagen dari induk terjadwal ikut menulis tanpa kartu (`subagents.py` mewarisi `parent.work_mode`).
- **Diuji**: job diturunkan ke Manual antara jeda dan lanjutan otomatis. Job biasa menampilkan kartu, tetapi lanjutannya jalan tanpa kartu. Sebabnya `work_mode.py:121-125` mencari job dengan `route`, padahal `route` lanjutan adalah id tugas lanjutan (`scheduler.py:114`).
- **Dibaca**: jalur `retry_turn` memakai pola yang sama (`scheduler.py:180`).
- Bertentangan dengan ADR dan klaim "menurunkan mode berlaku pada aksi berikutnya".
- Saran: untuk kanal `scheduler`, baca juga mode percakapan yang tersimpan dan ambil yang lebih rendah. Bawa id job ke lanjutan otomatis agar batas job tetap dipakai. Tambahkan tes penurunan untuk kedua jalur.

### 2. Tinggi: membaca ulang lampiran lewat `open_file` tidak menandai giliran (baru relevan karena PR ini)

Skenario: pemilik pernah melampirkan dokumen berisi perintah tersembunyi. Di giliran berikutnya agen membukanya lagi dengan `open_file`, lalu boleh menjalankan shell atau mengirim pesan tanpa kartu.

- Sebab: `chat_file_memory.py:170-192` mengembalikan jawaban dari isi berkas tanpa `mark_external`.
- **Diuji**: setelah `open_file` mengembalikan teks suntikan, `turn_taint()` masih kosong. Shell jalan, dan `send_message` lolos gerbang.
- ADR menyatakan lampiran menandai giliran.
- Saran: panggil `run_context.mark_external("attachment")` di `dispatch_open_file_tool_call`, plus satu tes.

### 3. Sedang: perangkat web-remote "hanya lihat" mendapat eksekusi penuh (baru dari PR ini)

Skenario: pemilik memberi HP orang lain akses hanya-lihat. Percakapan yang Full access bisa dipakai HP itu untuk menyuruh agen menjalankan perintah, tanpa kartu yang bisa menahannya.

- `remote_access.py:45` mengizinkan `POST /api/chat/stream`. Penolakan perangkat hanya-lihat (`remote_access.py:64-85` dan `:238`) hanya mencakup rute persetujuan. `work_mode.py:33` memasukkan `web-remote` ke kanal Full access.
- **Diuji**: `needs_approval` salah dan `is_allowed` benar untuk rute chat. Shell di giliran Full access pada kanal `web-remote` jalan tanpa kartu. Perangkat nyata tidak diuji.
- Di `main`, izin chat untuk perangkat hanya-lihat sudah ada, tetapi aksi berisiko masih tertahan kartu.
- ADR mengizinkan web-remote, tetapi tidak membahas perangkat hanya-lihat. Ini perlu keputusan pemilik.
- Saran: perlakukan permintaan dari perangkat `can_approve = 0` sebagai bukan pemilik (tidak pernah Full access).

### 4. Sedang: salinan (fork) percakapan dari email menghilangkan asal orang lain (bug lama, dampaknya baru)

Skenario: percakapan yang dimulai dari email orang lain ditolak Full access. Setelah disalin, salinannya dianggap buatan pemilik di desktop dan bisa dijalankan tanpa kartu dengan isi email itu di riwayat.

- `conversations.py:229-263` tidak menyalin `origin_channel`, `team_id`, `bot_id`. Rute: `routers/conversation_tree.py:38-39`.
- **Diuji**: percakapan asal email menampilkan kartu walau diset Full access. Salinannya menjalankan shell tanpa kartu.
- Butuh pemilik memasang Full access pada salinan.
- Saran: salin `origin_channel` (serta ikatan Bot/Team) saat fork.

### 5. Sedang: tool buatan dan skrip skill tetap jalan di giliran tercemar (jalur lama, dampaknya baru)

Skenario: halaman web menyuruh agen memanggil tool buatan yang punya akses jaringan. Data bisa terkirim keluar walau kirim pesan dan shell ditolak.

- `tool_runtime.py:221-305` dan `skill_sandbox.py:147` menandai giliran sesudah jalan dan tidak melewati gerbang persetujuan.
- **Diuji**: di giliran tercemar web, `run_tool` dan `run_skill_script` dipanggil (runtime dipalsukan). Pengiriman data nyata tidak diuji.
- Daftar tolak di ADR tidak memuat keduanya.
- Saran: di giliran Full access yang tercemar, tolak tool atau skill yang manifesnya punya akses jaringan.

### 6. Rendah: `schedule_manage` lolos di giliran tercemar (baru relevan karena PR ini)

Skenario: isi luar menyuruh agen menghapus jadwal, atau menjalankan job Full access sekarang. Job itu berjalan dengan tanda tercemar kosong.

- `tools_local.py:703-718` tidak memuat `schedule_manage`.
- **Diuji**: `delete`, `run_now`, `resume` melewati gerbang (hasil `not_found`, artinya dieksekusi). Job nyata yang berjalan sesudah `run_now` **diduga**.
- Saran: tolak `run_now`, `resume`, dan `delete` di giliran tercemar.

## Catatan rendah, bukan penghalang (dibaca)

- `run_context.py`, `untrusted.py`, `run_manager.py`, `subagents.py`, `tool_hooks.py` menentukan gerbang tetapi tidak masuk `PROTECTED_RELATIVE` (`permissions.py:73`). Hanya berarti bila agen punya izin tulis ke sumber Works.
- Workflow menjalankan langkah sebagai giliran terpisah, sehingga isi luar di `<step_output>` tidak menandai langkah berikutnya (`workflows.py:370-382`). Ini masuk celah "tanda per giliran" yang sudah dinyatakan.

## Commit `643b1147` (`browser_manage`)

Benar. **Diuji**: di giliran bersih, `enable`, `allow_site`, `set_mode` personal/tab menampilkan kartu, juga di kanal `scheduler`. Di giliran tercemar ketiganya `denied_in_full_access`. `set_mode` ke mode yang sedang aktif tidak mengubah apa pun. `disable` dan `forget_site` tetap jalan. Varian `ENABLE ` ditolak `invalid_arguments`.

## Yang dicoba dan tidak tembus

- **Diuji**: audit gagal (database terkunci) membatalkan aksi; berkas tidak tertulis.
- **Diuji**: berkas terproteksi ditolak untuk huruf besar, titik atau spasi di ujung, `::$DATA`, `..`, nama 8.3. Bentuk `\\?\` dan UNC ditolak karena di luar folder yang diizinkan.
- **Dibaca**: tidak ditemukan cara menyalakan Full access tanpa pemilik di desktop lewat API mode, Bot, Team, impor, draf AI, `propose_bot_config`, pewarisan chat baru, Telegram, atau WhatsApp.
- **Diuji**: `test_full_access` dan `test_subagent_bot_policy` lulus (29 pada `87495f8a`, 31 pada `643b1147`).
- **Dibaca**: perilaku Manual, Plan, Auto untuk tanda tercemar kuat tidak berubah; tidak ditemukan kartu yang hilang.

## Perbandingan dengan klaim PR

Isi PR dan berkas status penulis baru dibaca sesudah daftar temuan di atas selesai.

| Klaim PR | Hasil |
|---|---|
| Menurunkan mode berlaku pada aksi berikutnya | **Tidak terbukti** untuk lanjutan otomatis, jadwal, dan subagennya (temuan 1) |
| Giliran yang sudah membaca isi luar menolak kirim, shell, dan seterusnya | **Sebagian**: berlaku bila tanda terpasang; `open_file` tidak memasangnya (temuan 2) |
| Percakapan asal email atau webhook tidak pernah Full access, juga sesudah dilanjutkan | **Sebagian**: berlaku untuk percakapan aslinya; salinan (fork) lolos (temuan 4) |
| Subagen mewarisi batas Bot induk, mode giliran, dan tanda tercemar | Terbukti (tes lulus), tetapi mode beku di temuan 1 ikut diwarisi |
| Hanya desktop yang bisa menyalakan; chat baru tidak mewarisi | Tidak ditemukan bantahan (dibaca, tes penulis lulus) |
| Audit ditulis lebih dulu; gagal menulis membatalkan aksi | Terbukti untuk aksi lewat `request_approval` (diuji) |
| `request_approval` satu-satunya pemakai verdict `full_access` | Terbukti (dibaca) |
| `allow_site`, `enable`, `set_mode` selalu berkartu | Terbukti (diuji) |

Tidak satu pun dari temuan 1 sampai 6 tercantum di daftar celah PR. Temuan 2 berdekatan dengan celah "tanda per giliran", tetapi berbeda: isi berkas dibaca ulang di giliran yang sedang berjalan. PR juga tidak menyebut perangkat hanya-lihat (temuan 3).

## Yang tidak sempat diperiksa

- Klaim "proses latar yang selesai hanya membuat notifikasi".
- Seluruh suite offline, Electron/UI, dan uji ujung-ke-ujung dengan model atau kanal nyata.
- Stop dan anggaran di tengah sekumpulan tool.
- Uji tulis lewat junction atau symlink (hanya dibaca: jalur dinormalisasi dengan `realpath`).
- Ringkasan riwayat dan pindah model (hanya dibaca: tanda disimpan di `run.outcome`).
- Kartu pembuatan atau aktivasi tool di luar `request_approval`, tool paralel, dan jalur pasang plugin.
