# Rencana 38.7i–38.7m: Programs di Skills & tools

Status: **draf, menunggu persetujuan pemilik** (2026-12-31). Mockup: [mockup-skills-tools-koneksi.html](mockup-skills-tools-koneksi.html) (tombol "Tambah program" dan "Detail program"). Induk: [rencana-skills-tools-koneksi.md](rencana-skills-tools-koneksi.md).

## 1. Tujuan

Works bisa memakai aplikasi yang terpasang di komputer, misalnya LibreOffice dan FFmpeg, lewat aksi yang jelas dan berizin. Mekanismenya milik Works sendiri, tanpa bergantung pada CLI-Anything.

## 2. Pelajaran dari CLI-Anything

Dibaca pada commit `34f5195` (2026-09-22, Apache-2.0), tanpa menjalankan kodenya.

| Pola | Diambil | Bentuknya di Works |
|---|---|---|
| Siapkan data, panggil aplikasi asli tanpa jendela, periksa hasil | Ya | Pelaksana aksi 38.7i |
| Cari aplikasi di PATH lalu lokasi umum | Ya | Ditambah registry `App Paths` |
| Argumen sebagai daftar, bukan teks shell | Ya, wajib | Tanpa pengecualian |
| Hasil diperiksa: ada, tidak kosong, jenisnya benar | Ya, wajib | Lihat uji coba §3 |
| Profil sementara supaya tidak mengganggu aplikasi yang terbuka | Ya | Khusus aplikasi yang membutuhkannya |
| Batas waktu, galat ringkas, petunjuk pemasangan | Ya | Memakai pengaman proses yang sudah ada |
| Panduan pemakaian untuk agen (`SKILL.md`) | Diganti | Keterangan aksi di katalog tool; tidak menambah prompt tetap |
| Paket Python per aplikasi, REPL, sesi, undo | Tidak | Terlalu besar; Works hanya butuh aksi sekali jalan |
| Skrip dibuat dengan menyisipkan teks model | Tidak | Sumber celah penyisipan kode di proyek itu |
| `cli-hub`, katalog online, statistik | Tidak | Perintah pemasangan datang dari jaringan dan versinya tidak dikunci |

**Tanpa pembaruan dari luar.** Aturan Ponytail dan Caveman disalin dari proyek lain, jadi punya pemeriksa pembaruan (31.3c). Fitur ini tidak: daftar program ditulis dan diuji di repo Works, lalu berubah hanya bersama rilis Works. Tidak ada permintaan jaringan ke CLI-Anything, tidak ada kode yang disalin, dan namanya tidak tampil di aplikasi. Bila nanti ada kode yang disalin, `THIRD_PARTY_NOTICES.md` wajib diisi.

## 3. Uji coba di PC pemilik (2026-12-31)

Di folder sementara, tanpa shell dan dengan profil LibreOffice terpisah:

| Uji | Hasil |
|---|---|
| LibreOffice 26.2.5: CSV ke PDF, nama berkas berisi `&`, spasi, dan kurung | Berhasil; 14,4 detik saat pertama |
| CSV ke XLSX dengan profil yang sama | Berhasil; 2,9 detik |
| Berkas rusak dan berkas yang tidak ada | Kode keluar 1, tanpa hasil |
| FFmpeg 9.0: WAV ke MP3 | Berhasil; 0,3 detik |
| FFmpeg saat berkas tujuan sudah ada, dengan `-n` | **Tidak menulis, tetapi kode keluarnya 0** |

Akibatnya: kode keluar saja tidak cukup. Hasil wajib diperiksa, dan ditulis ke folder sementara dulu sebelum dipindah ke tujuan.

## 4. Rancangan

**Profil program** adalah berkas data (JSON), bukan kode: nama, cara mencari aplikasi, cara membaca versi, dan daftar aksi. Tiap aksi berisi nama, keterangan, argumen tetap, isian, batas waktu, jenis efek, dan pemeriksaan hasil.

Jenis isian: File to open, New file, Choice, Number, Text. Semua yang lain tetap.

**Alur satu aksi:** periksa izin → periksa isian dan folder → jalankan tanpa jendela → periksa hasil → pindahkan ke tujuan → laporkan sebagai berkas chat.

**Tiga sumber profil:**
1. **Siap pakai** dari Works: LibreOffice dan FFmpeg lebih dulu; Inkscape dan Blender menyusul setelah diuji dengan aplikasi aslinya.
2. **Buatan pemilik:** tempel satu contoh perintah. Works menebak isiannya dengan aturan tetap, tanpa model AI, dan pemilik memperbaikinya.
3. **Dibuatkan coding agent** (38.7m, setelah Fase 37): hasilnya tetap profil data dengan contoh uji, ditinjau pemilik sebelum aktif.

**Bila aplikasi diperbarui**, Works menjalankan pemeriksaan versi dan satu contoh aman. Aksi yang gagal dimatikan dan muncul di "Needs you". Lokasi yang berubah meminta persetujuan ulang.

## 5. Keputusan yang diusulkan

| # | Keputusan |
|---|---|
| PR-1 | **Programs menjadi kelompok sendiri di halaman Skills & tools**, tepat di bawah Connections (permintaan pemilik 2026-12-31). Isinya program yang sudah diatur dan program siap pakai yang ditemukan di komputer ("Found, not set up"). Rincian dan izinnya sama seperti MCP dan API |
| PR-1b | Halaman Add juga menampilkan program yang ditemukan tetapi belum diatur. Pencarian hanya memeriksa lokasi yang dikenal, tanpa menjalankan aplikasi |
| PR-2 | Mekanisme dan daftar program milik Works; tanpa pembaruan dari CLI-Anything |
| PR-3 | Rilis pertama: LibreOffice dan FFmpeg, karena keduanya bisa diuji di PC pemilik |
| PR-4 | Program sendiri ditambah dari satu contoh perintah |
| PR-5 | Aksi yang membuat atau mengubah berkas tidak punya pilihan "Runs on its own" |
| PR-6 | Works tidak memasang aplikasi. Yang belum ada ditandai "Not installed" |

## 6. Keamanan

- **Tanpa shell.** Program dijalankan langsung dari lokasi yang disetujui, dengan daftar argumen, `minimal_env`, dan pohon proses yang bisa dihentikan. `.bat`, `.cmd`, dan skrip ditolak.
- **Peluncur dan interpreter ditolak** sebagai program sendiri: daftar yang sama dengan aturan izin 26.2 (`cmd`, `powershell`, `python`, `ssh`, dan sejenisnya).
- **Isian tidak bisa menjadi opsi.** Nilai yang diawali `-` atau `/` ditolak untuk teks; berkas selalu memakai alamat lengkap. Awalan protokol seperti `http:` dan `concat:` ditolak untuk FFmpeg, dan `-protocol_whitelist file` dipasang.
- **Folder.** Berkas masuk dan keluar melewati `resolve_path` dan aturan berkas rahasia. Ini membatasi berkas yang diberikan Works, **bukan** kurungan: program tetap berjalan dengan hak akun Windows pemilik. Halaman menjelaskan hal ini dengan peringatan.
- **Tidak menimpa.** Menimpa berkas membutuhkan izin tersendiri.
- **Dokumen tidak tepercaya.** Profil LibreOffice terpisah memakai pengaturan macro bawaan yang ketat; pengujiannya wajib di 38.7j. Keluaran program ditandai tidak tepercaya dan dipotong.
- **Skrip** (Blender, GIMP) hanya templat tetap milik Works; nilai dikirim lewat berkas JSON, tidak pernah disisipkan ke teks skrip.
- Mode Plan, jadwal, kanal luar, Team, dan Bot mengikuti aturan yang sama dengan MCP.

## 7. Irisan

Urutan: `38.7c 🔒 → 38.7i 🔒 → 38.7j`; tampilan 38.7k setelah 38.7g; lalu `38.7l 🔒 → 38.7h` (audit bersama). `38.7m` setelah Fase 37.

| Irisan | Isi | Berkas utama | Selesai bila | Test | Sesi |
|---|---|---|---|---|---|
| 38.7i 🔒 | **Format profil dan pelaksana aksi**: cari aplikasi, isian, jalankan, periksa hasil | `local_programs/` *(baru)*, `tool_registry.py`, `approval_policy.py` | Kode keluar 0 tanpa hasil dilaporkan gagal; Stop menghentikan pohon proses | Program palsu; isian berbahaya; matriks mode | S-h |
| 38.7j | **Profil LibreOffice dan FFmpeg** | `local_programs/profiles/*.json` *(baru)* | Semua aksi lulus dengan aplikasi asli di Windows | Uji nyata; macro; nama berkas sulit | S-m |
| 38.7k | **Tampilan Programs** di daftar, Add, tinjau, dan rincian; logo LibreOffice dan FFmpeg | `skills-tools-*.tsx`, `assets/logos/` | Sesuai mockup | Vitest; Electron terang/gelap, 720/1280 | S-m |
| 38.7l 🔒 | **Program sendiri** dari contoh perintah | `lib/parse-example-command.ts` *(baru)*, rute | Interpreter dan peluncur ditolak; tebakan bisa diperbaiki | Tabel contoh perintah | S-m |
| 38.7m ⏸ 🔒 | **Buatkan profil dengan coding agent**; panduan ringkas milik Works | `agent_context/rules/guides/`, `cli_engine/` | Pemilik menyetujui rancangan, lalu profil baru lulus uji sebelum aktif | Uji live | S-h |

## 8. Batas

- Hanya aplikasi yang bisa bekerja tanpa jendela. Aplikasi lain menunggu Computer Use (Fase 43).
- Microsoft Office tidak termasuk: tidak punya jalur baris perintah untuk konversi. Works sudah punya tampilan dan edit Office sendiri (34.19).
- Inkscape dan Blender belum diuji; aplikasinya tidak ada di PC pemilik.
- Belum ada yang diperiksa di aplikasi Works; mockup hanya simulasi.
