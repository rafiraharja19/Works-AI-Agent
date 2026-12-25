# Rencana: resource manager (36.10a–36.10d)

Status: **disetujui pemilik 2026-12-24** dengan posisi tombol A; belum ada kode. **Revisi hari yang sama** (RM-11, RM-12): tampilan "This PC" atas permintaan pemilik; mockup revisi disetujui. Mockup: [mockup-resource-manager.html](mockup-resource-manager.html).

## 1. Tujuan

Satu tempat untuk melihat apa yang dijalankan Works di PC ini, berapa CPU dan memorinya, dan menghentikan yang tidak diperlukan. Perilaku mengikuti Orca, disesuaikan dengan aturan desain Works.

## 2. Hasil audit

**Works (`origin/main` @ `dfe2cec6`): belum ada, PLAN juga belum memuatnya.**

| Sudah ada | Tempat |
|---|---|
| Proses latar `run_shell` dan agen, paling banyak 4, dengan Stop dan pencatatan PID | `process_manager.py` |
| Terminal, paling banyak 6, dengan PID | `terminal-pty.mjs` |
| Sesi mesin CLI, paling banyak 4 | `cli_engine/session_manager.py` |
| PID jendela Works | `app.getAppMetrics()` di `main.mjs` |
| Daftar proses satu chat, tanpa CPU dan memori | kartu "Background tasks" |

**Orca** (`stablyai/orca` @ `db1e2ac8`, dibaca, tidak dijalankan): `src/main/memory/*` dan `src/renderer/src/components/status-bar/resources/*`.

- Semua proses dibaca sekaligus tiap 2 detik, hanya selama panel terbuka. Di Windows lewat PowerShell `Get-CimInstance Win32_Process`, cadangannya `typeperf`.
- Proses ditempelkan ke chat, terminal, dan workspace menurut pohon induk–anak. PID yang dipakai ulang dikenali dari waktu mulai.
- CPU dihitung dari selisih dua pembacaan. Kolom memori adalah *working set*; peringatan memakai memori yang dipesan: kuning mulai 60% RAM, merah mulai 80%.
- Terminal bisa dihentikan dari panel. Agen di chat hanya bisa dihentikan dari chat-nya.
- Tab lain: PTYs (akhiri banyak terminal) dan Cleanup (terminal tanpa tab, workspace lama).

**Biaya cara Orca di PC pemilik** (diukur 3 kali, sekitar 475 proses): 0,42–0,53 detik CPU dan sekitar 1 detik tunggu per pembacaan. Membaca langsung lewat `NtQuerySystemInformation` di PC yang sama (523 proses, rata-rata 100 pembacaan): **sekitar 7 ms CPU**, tanpa hak administrator.

## 3. Keputusan pemilik (2026-12-24)

| # | Keputusan |
|---|---|
| RM-1 | Satu panel tanpa tab (N-3): ringkasan memori, daftar proses, lalu "Not in use" |
| RM-2 | Lima kelompok: Works, Agents, Terminals, Browser, Local models. Daftar: Team › chat › proses |
| RM-3 | Stop hanya untuk proses yang dimulai Works. Yang masih bekerja meminta konfirmasi. Agen di chat juga bisa dihentikan dari panel |
| RM-4 | Ollama dan LM Studio ditampilkan tanpa Stop, karena berjalan sendiri di luar Works |
| RM-5 | Pembacaan tanpa PowerShell, hanya selama panel terbuka |
| RM-6 | Peringatan memori sama dengan Orca (60% dan 80%), dengan kalimat penjelas |
| RM-7 | Ikon pengukur (`gauge`). Garis detak milik Orca sudah dipakai tombol Activity |
| RM-8 | Tidak tersedia di web remote |
| RM-9 | Pembersihan worktree (39.5b) dan hibernasi (39.8b) tetap di Fase 39, lalu tampil di panel ini |
| RM-10 | **Tombol di kaki sidebar** (posisi A), di sebelah Settings dan Usage |
| RM-11 | **Dua tampilan**, dipilih lewat sakelar di kepala panel, logo Works dan ikon desktop berada di dalamnya, dan penggesernya menyorot yang aktif (permintaan pemilik; pengecualian N-3): **Works** (bawaan) hanya Works dan yang dijalankannya; **This PC** semua program di PC seperti Task Manager. Pilihan diingat |
| RM-12 | Kolom memori memakai *private working set*, ukuran yang sama dengan kolom Memory di Task Manager, dan CPU dihitung terhadap seluruh inti. Berlaku di kedua tampilan. Berbeda dari Orca, yang memakai *working set* |

## 4. Posisi tombol

| Posisi | Kelebihan | Kekurangan |
|---|---|---|
| **A · Kaki sidebar** (dipilih) | Ada di semua halaman, berdampingan dengan Usage (37.9f), tanpa baris baru | Hanya ikon; di bawah 900 px sidebar harus dibuka dulu |
| B · Kanan atas | Dekat Activity | Hanya di halaman chat; kanan atas makin padat |
| C · Bilah bawah | Paling mirip Orca, angka selalu terlihat | Bilah baru di semua halaman; perlu pembacaan terus-menerus, bertentangan dengan RM-5 |
| D · Baris sidebar + halaman | Mudah ditemukan, ruang luas | Meninggalkan chat untuk melihatnya; satu baris menu tambahan |

Titik peringatan di tombol saat panel tertutup memerlukan pembacaan ringan: sekali per menit, dan dimatikan saat jendela Works tersembunyi.

## 5. Perilaku

- Angka diperbarui tiap 2 detik. Urutan baris hanya berubah saat panel dibuka, diurutkan ulang, atau ada proses yang masuk atau hilang, supaya baris tidak berpindah di bawah kursor.
- CPU menampilkan "—" sampai pembacaan kedua.
- Klik terminal atau tab browser membukanya. Baris chat bisa dilipat.
- "Not in use": terminal tanpa tab dan proses latar yang chat-nya sudah dihapus. Tersedia Stop per baris dan Stop all dengan konfirmasi.
- Gagal membaca: pesan dan "Try again"; tidak ada yang dihentikan.
- **This PC:** RAM terpakai, total, persen, dan sisa yang tersedia; dibagi menjadi Works, Other apps, dan Windows. Daftar program dikelompokkan menurut nama aplikasi beserta jumlah prosesnya; program kecil dilipat.
- Baris **Works** di This PC membuka tampilan Works. Program lain tidak punya tombol Stop; panel mengarahkan ke Task Manager.
- "Other Windows memory" adalah selisih RAM terpakai dan jumlah semua program (memori bersama, cache, dan sistem). Nilainya bisa besar: 4,8 dari 10,8 GB saat diukur di PC pemilik.
- Persen RAM di This PC berwarna kuning mulai 80% dan merah mulai 90%. Titik pada tombol tetap mengikuti RM-6.
- Angka bisa sedikit berbeda dari Task Manager karena waktu pembacaannya tidak sama dan pengelompokan aplikasinya disederhanakan.

## 6. Keamanan

- Layar mengirim id baris, bukan PID. Proses yang bisa dihentikan hanya yang tercatat dimulai Works, dan waktu mulainya diperiksa ulang tepat sebelum dihentikan.
- Setiap Stop dicatat di audit. Nama proses mengikuti kartu Background tasks; argumen proses lain tidak dibaca atau ditampilkan.
- This PC hanya membaca nama program, CPU, dan memori. Daftar itu tidak disimpan, tidak masuk log, dan tidak dikirim ke model.
- Endpoint tidak masuk daftar izin remote dan tidak menjadi tool agen.

## 7. Irisan

Urutan: `36.10a 🔒 → 36.10b 🔒 → 36.10c → 36.10d`. Tidak menunggu Fase 37. Bila 37.9f dikerjakan bersamaan, keduanya mengubah kaki sidebar, jadi harus bergantian.

| Irisan | Isi | Selesai bila |
|---|---|---|
| 36.10a 🔒 | **Pembaca.** Baca daftar proses Windows langsung, gabungkan dengan PID milik Works (jendela, layanan latar, terminal, agen, browser, sidecar), susun per Team dan chat | Biaya jauh di bawah cara PowerShell, dengan angka ukur; PID yang dipakai ulang tidak salah tempat; program lain hanya muncul di This PC, tanpa Stop; angka This PC dicocokkan dengan Task Manager |
| 36.10b 🔒 | **Stop dan "Not in use".** Stop per proses dan massal, audit | Hanya proses Works yang bisa berhenti; proses anak ikut berhenti |
| 36.10c | **UI panel dan tombol** sesuai mockup, posisi A | Sesuai mockup; gelap, terang, 1280 dan 720 px; keyboard |
| 36.10d | **Audit dan dokumen** | Temuan tinggi ditutup; `security-model.md` diperbarui |

## 8. Jawaban 36.10a (diukur 2026-12-25)

Diukur di PC pemilik: Windows 11 build 26300, 20 inti, 453–496 proses, sekitar 0,9 GB RAM bebas, worker lain berjalan bersamaan. Python 3.14.6 dari `.venv` backend, `WORKS_DATA_DIR` sementara, aplikasi desktop tidak berjalan (biaya RPC ke Electron belum terukur). Semua pengukuran hanya membaca.

### 8.1 Biaya pembacaan di layanan Python

| Yang diukur (100 kali) | Rata-rata | Median | p95 | Maks |
|---|---|---|---|---|
| `process_table.read()` | 66 ms | 63 ms | 92 ms | 112 ms |
| `snapshot("works")` | 66 ms | 69 ms | 95 ms | 115 ms |
| `snapshot("pc")` | 87 ms | 85 ms | 118 ms | 138 ms |

- Ini waktu dinding, sekitar 10 kali angka 7 ms di §2. Pada run terpisah: panggilan `NtQuerySystemInformation` sendiri rata-rata 60 ms (713 KB) dan pengurai Python 34 ms; angka antar-run berubah mengikuti beban, jadi tidak bisa dijumlahkan.
- Pada jeda 2 detik (§5), `pc` memakai sekitar 4% waktu satu inti. Masih jauh di bawah cara PowerShell di §2 (sekitar 1 detik tunggu per pembacaan).
- Letak kolom lolos pemeriksaan pada build 26300 saja; versi Windows lain belum diuji.

### 8.2 PID `claude` bisa dipetakan ke chat

Ya. `SdkClient` di-`connect()` tanpa `query` (tidak ada panggilan model, `CLAUDE_CONFIG_DIR` sementara), lalu ditaruh di `sessions._entries` sebagai chat uji:

- `_cli_processes()` mengembalikan PID dari `client._transport._process`; baris proses itu `claude.exe` dengan induk skrip uji.
- `attribute()` menempelkannya ke `session:<conversation_id>`.
- Sesudah `disconnect()`, daftar kosong dan PID hilang.
- Keturunan CLI (hook, MCP) tidak muncul pada konfigurasi kosong ini; penempelan keturunan diuji dengan tabel tiruan di `test_resources.py`.

Ini memakai bagian privat SDK yang dipin. Bila berubah, prosesnya jatuh ke layanan latar lewat pohon proses.

### 8.3 Terminal tanpa tab

Tab terminal tidak bisa ditinggalkan tanpa terminal dimatikan, menurut pembacaan kode (tidak diuji di Electron):

- Tab ditutup atau dormant: `reap()` di `apps/ui/src/lib/terminal/session.ts` memanggil `stopTerminalSession`; tab yang ditutup selagi membuka dibunuh di `startTerminalPty`.
- Jendela ditutup, dimuat ulang, atau renderer mati: `destroyOwner` di `apps/desktop/src/terminal-pty.mjs`.

Pengecualian: PTY kartu "Run code" hidup di kartu chat, bukan tab, jadi terbaca sebagai terminal tanpa tab walau sedang dipakai. Ada juga balapan di `code-run-card.tsx` yang meninggalkan PTY yatim sampai jendela dimuat ulang. Jadi "Not in use" (36.10b) pada dasarnya berisi proses latar, dan tidak boleh menganggap PTY "Run code" yang hidup sebagai tidak dipakai.

### 8.4 Pencocokan This PC

Satu kali jalan, pembanding `Get-Counter`, CIM `Win32_PerfRawData_PerfProc_Process`, dan `Get-Process` (penghitung per proses `Get-Counter` gagal dengan sampel tidak sah, jadi dipakai CIM).

| Angka | This PC | Pembanding | Selisih |
|---|---|---|---|
| RAM total | 11.996 MB | 11.996 MB | 0 |
| RAM tersedia | 929 MB | 869 MB | 60 MB (waktu baca beda) |
| Jumlah private working set | 5.629 MB | 5.687 MB | 58 MB (1%) |
| Per aplikasi (126 nama cocok) | | | median 0,09 MB; terbesar 235 MB (run pertama), 81 MB (run kedua) |
| Jumlah proses | 477 | 496 | lihat di bawah |
| **CPU total** | **30,6–38,0%** | **47,9–49,4%** | **11–18 poin lebih rendah** |

- Jumlah proses: 100 pembacaan beruntun melihat semua 478 PID `Get-Process` (0 terlewat), jadi selisihnya proses berumur pendek, bukan salah urai.
- CPU: pembanding tiga pasang pertama kali `GetSystemTimes` pada jendela yang sama: 33,4/47,9, 38,0/49,4, 36,1/48,4. DPC dan interupsi hanya sekitar 2,4 poin. Sisanya **diduga** CPU proses yang lahir dan mati di dalam jendela (banyak `git`/`bash` saat itu), yang tidak terlihat oleh jumlah per proses.
- **Selesai (keputusan review PR #1137, mengikuti RM-12):** total CPU di kepala This PC diambil dari `GetSystemTimes` dengan jendela waktu yang sama dengan `CpuSampler`; pembacaan pertama kosong. Baris per program tetap dari jumlah proses, jadi jumlahnya bisa di bawah total. Tabel di atas adalah ukuran sebelum perubahan ini.
- "Other Windows memory" 5.881 MB dari sekitar 11.067 MB terpakai pada saat diukur.

## 9. Verifikasi

- **Mockup:** uji interaksi jsdom 55 lulus, 0 gagal; kontras teks minimal 4,5:1 (dihitung). Belum dilihat di browser atau Electron.
- **Kode (oleh worker):** tabel proses palsu, PID dipakai ulang, proses anak, uji penolakan Stop, ukuran CPU selama panel terbuka, Vitest, Electron.
