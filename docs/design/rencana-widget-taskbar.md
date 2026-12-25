# Rencana: widget taskbar Works (36.14a–36.14f)

Status: **draf, menunggu persetujuan pemilik**; belum ada kode. Mockup: [mockup-widget-taskbar.html](mockup-widget-taskbar.html).

## 1. Tujuan

Memantau Bot, worker, dan agen dari taskbar Windows, menjawab pertanyaan, dan melakukan aksi ringan tanpa membuka Works. Bisa dinyalakan, dimatikan, dan diatur di Settings › Widget.

## 2. Hasil audit (`origin/main` @ `9ff2e3ecd`)

**PLAN belum memuat widget taskbar.** Hampir semua datanya sudah tersedia:

| Sudah ada | Tempat | Dipakai untuk |
|---|---|---|
| Ikon di sebelah jam, menu, "Pause Automations" | `tray-menu.mjs`, `main.mjs` | Letak cadangan dan aksi |
| Titik merah di ikon taskbar | `applyInboxBadge` | Tetap |
| Semua yang menunggu keputusan | `GET /api/inbox` | "Needs you" |
| Semua pekerjaan dengan enam status baku | `GET /api/activity` | "Working" dan "Finished" |
| Isi pertanyaan | `GET /api/conversations/{id}/pending-question` | Kartu jawaban |
| Kirim jawaban dan keputusan izin | `POST /api/chat/ask-user-response` | Menjawab |
| Hentikan pekerjaan | `/api/tasks/{id}/stop`, `/api/agent-runs/{id}/stop`, `/api/background/{id}/cancel` | Stop |
| Kejadian langsung | `GET /api/notifications/stream` | Pembaruan cepat |

Yang belum ada:
- Data tombol di Inbox hanya untuk kartu izin. Pertanyaan biasa masih perlu permintaan kedua per chat.
- Hitungan di ikon jam diperbarui tiap 30 detik, terlalu lambat untuk widget.
- Semua jendela Works menerima token sesi penuh lewat `preload.cjs`. Widget tidak memerlukannya.

**Orca:** pencarian nama berkas di `stablyai/orca` tidak menemukan widget taskbar, jadi tidak ada pola yang ditiru.

## 3. Riset library

Windows 11 tidak menyediakan cara resmi untuk menaruh isi sendiri di taskbar.

| Pilihan | Lisensi | Penilaian |
|---|---|---|
| **[Deskband11Lib](https://github.com/airtaxi/Deskband11Lib) 1.6.2** | MIT | **Calon utama, wajib diuji dulu.** Satu-satunya yang ditemukan dengan paket khusus Electron. Mencari ruang kosong sendiri, menangani Explorer restart, ganti DPI, monitor kedua, dan taskbar di sisi lain (26H2). Membawa DLL sekitar 4,8 MB dan `koffi` |
| **Jendela biasa di atas taskbar** | — | **Calon kedua.** Tidak menempel ke Explorer, jadi tidak bisa membuat taskbar macet. Posisi dan urutan jendelanya harus dijaga sendiri |
| **Tray + panel Electron** | — | **Dipakai sebagai dasar dan cadangan.** Stabil, tanpa paket baru |
| Papan Widgets Windows (Adaptive Cards) | — | Ditolak: butuh identitas paket MSIX, dan tempatnya di papan terpisah, bukan di taskbar |
| Deskband lama | — | Ditolak: tidak didukung lagi di Windows 11 |
| `setThumbarButtons`, `setProgressBar` | — | Tidak cukup: hanya tombol ikon dan bilah kemajuan |

**Bukti yang bertentangan.** [taskbar-weather](https://github.com/laurentiu021/taskbar-weather) mengukur bahwa jendela yang ditempelkan ke taskbar **tidak tergambar sama sekali** di Windows 11 25H2 (26200). Deskband11Lib menyatakan bekerja, termasuk di 26H2. PC pemilik memakai 26H2 (26300), jadi hanya uji coba di sana yang bisa memutuskan.

**Risiko Deskband11Lib:**
- Jendela yang ditempelkan berbagi antrean masukan dengan Explorer. Bila Works macet, **taskbar bisa ikut macet**.
- Dirawat satu orang, 59 bintang, dibuat Juni 2026. Pembaruan Windows bisa merusaknya.
- `koffi` memuat kode native ke proses utama Works.

## 4. Informasi dan aksi

**Layak di strip taskbar** (terbaca sekilas): jumlah minta izin, bertanya, gagal, dan bekerja; satu kalimat, misalnya "Narrator is waiting"; persen Usage bila tidak ada yang menunggu. Ikonnya sama dengan sidebar (36.0g).

**Layak di panel:**

| Bagian | Isi | Aksi |
|---|---|---|
| Needs you | Pertanyaan dan izin, asal Bot atau worker, umur | Pilih jawaban, pilih beberapa, tulis jawaban, Allow once, Deny |
| Working | Bot, worker, subagen, tugas terjadwal, lama berjalan | Stop dengan konfirmasi, buka di Works |
| Finished | Gagal dan selesai yang belum dibaca | Buka, Mark all as read |
| Usage *(setelah 37.9f)* | Batas akun agen | — |
| Device *(setelah 36.13e)* | CPU, GPU, RAM | — |
| Kaki panel | — | Open Works, New chat, Pause jobs |

**Tidak dimasukkan:**

| Hal | Alasan |
|---|---|
| Menyetujui berkas rahasia dan izin peka lain (`desktop_only`) | Perlu dialog konfirmasi di Works; widget hanya bisa Deny |
| Diff dan rencana panjang | Tidak terbaca di 372 px; tombol "Review in Works" |
| "Always allow" dan mode Full access | Mengubah aturan izin, perlu konteks penuh |
| Mengobrol penuh | Menduplikasi composer; "New chat" membuka Works |
| Menghapus, kunci API, dan pengaturan | Berisiko dan jarang dipakai |

## 5. Settings › Widget

| Kelompok | Isi | Bawaan usulan |
|---|---|---|
| General | Show the widget; Place (Taskbar, Floating, Icon next to the clock); Side; Style | **Mati**; Taskbar, kiri, ikon dan teks |
| Content | Tampilkan dan urutkan lima bagian dengan menyeret, tanpa tombol naik/turun (keputusan pemilik 2026-12-25); pegangan seret juga menerima tombol panah keyboard | Device tidak tampil |
| Answers | Questions and approvals, Questions only, atau view only; buka panel otomatis | Semua; otomatis mati |
| Privacy | Nama dan pertanyaan; sembunyi saat berbagi layar; sembunyi saat aplikasi layar penuh | Tampil; mati; nyala |

Widget mati bawaan karena mengubah taskbar pengguna. Pengaturan disimpan per perangkat.

## 6. Perilaku

- Klik strip membuka panel di atasnya. `Esc` atau klik di luar menutupnya.
- Saat widget menyala, klik ikon di sebelah jam membuka panel yang sama. Saat mati, klik itu tetap membuka Works seperti sekarang.
- Widget tetap ada saat jendela Works ditutup ke tray, dan hilang saat Works keluar.
- Bila gagal menempel atau tidak ada ruang kosong, Works memakai ikon di sebelah jam dan menuliskannya di Settings › Widget. Tidak ada percobaan ulang terus-menerus.
- Kartu yang sudah dijawab di chat atau dari ponsel langsung hilang. Jawaban yang terlambat ditolak dengan pesan.
- Kartu baru tidak menggeser kartu di bawah kursor, dan tombol izin pada kartu yang baru muncul aktif setelah jeda singkat, supaya tidak salah klik.
- Taskbar di sisi kiri atau kanan: hanya ikon dan angka.
- Logo Works selalu biru (`apps/desktop/assets/icon.svg`), pada mode terang maupun gelap (keputusan pemilik 2026-12-25).
- Mengikuti warna taskbar Windows, yang bisa berbeda dari tema Works. Gerak ikon mengikuti 36.0g dan `reduced motion`.

## 7. Keamanan

- Widget memakai preload sendiri tanpa token sesi. Proses utama mengambil data yang sudah diringkas dan menjalankan aksi dari daftar tetap: jawab, tolak, izinkan sekali, stop, tandai dibaca, jeda, buka.
- Layar mengirim id kartu, bukan isi perintah. Backend tetap memeriksa status, kedaluwarsa, dan `desktop_only`.
- Keputusan dari widget dicatat di audit dengan sumber "widget".
- Teks dari model ditampilkan sebagai teks biasa. Perintah yang terpotong tidak bisa disetujui; tombolnya menjadi "Review in Works".
- Tidak tersedia di web remote.

## 8. Irisan

Urutan: `36.14a 🔒 → 36.14b 🔒 → 36.14c → 36.14e → 36.14d → 36.14f`. Panel (36.14c) berguna tanpa strip taskbar, jadi 36.14b, 36.14c, dan 36.14e tetap bisa dirilis bila 36.14a gagal.

| Irisan | Isi | Berkas utama | Selesai bila |
|---|---|---|---|
| 36.14a 🔒 | **Uji coba taskbar** dan ADR: Deskband11Lib dibanding jendela di atas taskbar. **Berhenti untuk keputusan pemilik** | dokumen | Di 26H2 terbukti: tergambar, taskbar tidak macet saat Works sengaja dibuat macet, pulih setelah Explorer restart, memori diukur |
| 36.14b 🔒 | **Data dan aksi widget**: ringkasan, isi pertanyaan di Inbox, preload terpisah | `routers/inbox.py`, `widget-ipc.mjs` *(baru)*, `widget-preload.cjs` *(baru)* | Token tidak pernah sampai ke widget; `desktop_only` ditolak |
| 36.14c | **Panel**, dibuka dari ikon di sebelah jam | `routes/widget.tsx` *(baru)*, `widget-window.mjs` *(baru)* | Sesuai mockup; keyboard; gelap dan terang |
| 36.14d | **Strip taskbar dan mode melayang** sesuai ADR | `widget-window.mjs`, `package.json` | Cadangan bekerja bila gagal menempel |
| 36.14e | **Settings › Widget** | `components/settings/widget-section.tsx` *(baru)*, `routes/settings.tsx`, `settings.mjs` | Perubahan langsung terlihat; Reset |
| 36.14f | **Audit** | dokumen | Temuan tinggi ditutup; `security-model.md` diperbarui |

- Irisan 🔒 melalui audit `securitymaxxing:diff`.
- 36.14c tidak bersamaan dengan 36.13f, karena keduanya mengubah `main.mjs`.

## 9. Belum terverifikasi

- Apakah strip tergambar di taskbar PC pemilik. Belum ada yang dipasang atau dijalankan.
- Pemakaian memori jendela tambahan.
- Apakah "sembunyi saat berbagi layar" berlaku untuk strip yang menempel; di Electron itu diketahui untuk jendela biasa.
- Pemakaian bersama widget taskbar aplikasi lain.
