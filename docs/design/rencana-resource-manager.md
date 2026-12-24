# Rencana: resource manager (36.10a–36.10d)

Status: **draf, menunggu persetujuan pemilik (2026-12-24)**; belum ada kode dan PLAN belum diubah. Mockup: [mockup-resource-manager.html](mockup-resource-manager.html).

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

**Biaya cara Orca di PC pemilik** (diukur 3 kali, sekitar 475 proses): 0,42–0,53 detik CPU dan sekitar 1 detik tunggu per pembacaan.

## 3. Keputusan yang diusulkan

| # | Usulan |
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
| RM-10 | **Posisi tombol, menunggu pilihan pemilik** (bagian 4) |

## 4. Posisi tombol

| Posisi | Kelebihan | Kekurangan |
|---|---|---|
| **A · Kaki sidebar** (disarankan) | Ada di semua halaman, berdampingan dengan Usage (37.9f), tanpa baris baru | Hanya ikon; di bawah 900 px sidebar harus dibuka dulu |
| B · Kanan atas | Dekat Activity | Hanya di halaman chat; kanan atas makin padat |
| C · Bilah bawah | Paling mirip Orca, angka selalu terlihat | Bilah baru di semua halaman; perlu pembacaan terus-menerus, bertentangan dengan RM-5 |
| D · Baris sidebar + halaman | Mudah ditemukan, ruang luas | Meninggalkan chat untuk melihatnya; satu baris menu tambahan |

Pada A, B, dan D, titik peringatan di tombol saat panel tertutup memerlukan pembacaan ringan. Usulan: sekali per menit, dan dimatikan saat jendela Works tersembunyi.

## 5. Perilaku

- Angka diperbarui tiap 2 detik. Urutan baris hanya berubah saat panel dibuka, diurutkan ulang, atau ada proses yang masuk atau hilang, supaya baris tidak berpindah di bawah kursor.
- CPU menampilkan "—" sampai pembacaan kedua.
- Klik terminal atau tab browser membukanya. Baris chat bisa dilipat.
- "Not in use": terminal tanpa tab dan proses latar yang chat-nya sudah dihapus. Tersedia Stop per baris dan Stop all dengan konfirmasi.
- Gagal membaca: pesan dan "Try again"; tidak ada yang dihentikan.
- Memori tiap proses bisa memuat bagian yang dipakai bersama, jadi jumlahnya perkiraan.

## 6. Keamanan

- Layar mengirim id baris, bukan PID. Proses yang bisa dihentikan hanya yang tercatat dimulai Works, dan waktu mulainya diperiksa ulang tepat sebelum dihentikan.
- Setiap Stop dicatat di audit. Nama proses mengikuti kartu Background tasks; argumen proses lain tidak dibaca atau ditampilkan.
- Endpoint tidak masuk daftar izin remote dan tidak menjadi tool agen.

## 7. Irisan

Urutan: `36.10a 🔒 → 36.10b 🔒 → 36.10c → 36.10d`. Tidak menunggu Fase 37. Bila 37.9f dikerjakan bersamaan, keduanya mengubah kaki sidebar, jadi harus bergantian.

| Irisan | Isi | Selesai bila |
|---|---|---|
| 36.10a 🔒 | **Pembaca.** Baca daftar proses Windows langsung, gabungkan dengan PID milik Works (jendela, layanan latar, terminal, agen, browser, sidecar), susun per Team dan chat | Biaya jauh di bawah cara PowerShell, dengan angka ukur; PID yang dipakai ulang tidak salah tempat; proses milik orang lain tidak muncul |
| 36.10b 🔒 | **Stop dan "Not in use".** Stop per proses dan massal, audit | Hanya proses Works yang bisa berhenti; proses anak ikut berhenti |
| 36.10c | **UI panel dan tombol** sesuai mockup dan posisi yang dipilih | Sesuai mockup; gelap, terang, 1280 dan 720 px; keyboard |
| 36.10d | **Audit dan dokumen** | Temuan tinggi ditutup; `security-model.md` diperbarui |

## 8. Belum terverifikasi (dijawab 36.10a)

1. Apakah satu panggilan Windows memberi semua angka yang perlu dengan biaya kecil. Belum diukur.
2. Apakah PID proses `claude` dari Agent SDK bisa dipetakan ke chat; kalau tidak, dipakai pohon proses.
3. Apakah terminal Works bisa tertinggal tanpa tab. Bila tidak pernah terjadi, bagian itu hanya memuat proses latar.

## 9. Verifikasi

- **Mockup:** uji interaksi jsdom 42 lulus, 0 gagal; kontras teks minimal 4,5:1 (dihitung). Belum dilihat di browser atau Electron.
- **Kode (oleh worker):** tabel proses palsu, PID dipakai ulang, proses anak, uji penolakan Stop, ukuran CPU selama panel terbuka, Vitest, Electron.
