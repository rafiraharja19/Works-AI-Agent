# Rencana: pemantauan hardware dan halaman Device (36.13a–36.13g)

Status: **draf, menunggu persetujuan pemilik**; belum ada kode. Mockup: [mockup-hardware-monitor.html](mockup-hardware-monitor.html).

## 1. Tujuan

Works bisa membebani PC, misalnya lewat model lokal dan banyak agen paralel. Pengguna perlu melihat suhu dan kondisi hardware tanpa memasang HWiNFO atau Core Temp, dengan tampilan yang lebih sederhana dan penjelasan apa penyebabnya.

## 2. Hasil audit (`origin/main` @ `cddf19c81`)

- Resource manager 36.10a–36.10d sudah merge. Tampilan This PC memuat RAM, CPU total, dan daftar program.
- Belum ada: suhu, GPU, VRAM, clock, daya, kipas, dan kondisi disk. PLAN juga belum memuatnya.
- Settings › Storage (36.12) sudah direncanakan; pemindainya belum ada di `main`.
- Installer dipasang per pengguna, tanpa administrator, dan tanpa tanda tangan kode (`electron-builder.yml`: `perMachine: false`, `allowElevation: false`, `signExecutable: false`).

**Dibaca di PC pemilik pada 2026-12-25 tanpa administrator dan tanpa driver** (i7-13650HX, RTX 4060 Laptop):

| Data | Hasil | Sumber Windows |
|---|---|---|
| Suhu GPU NVIDIA | 65,6 °C; 0,3 ms per baca | `D3DKMTQueryAdapterInfo`, tipe 62 |
| Suhu GPU Intel, kipas dan daya GPU | Tidak dilaporkan (0) | sama |
| Suhu SSD | 70 °C dan 48 °C, dengan batas peringatan dari SSD 83 dan 80 °C | `IOCTL_STORAGE_QUERY_PROPERTY` |
| Daya CPU | 39–75 W | penghitung `Energy Meter` |
| Clock CPU dan tanda dibatasi | 109–137% clock dasar; batas 100% | penghitung `Processor Information` |
| GPU dan VRAM per proses | Penghitungnya terbaca | `GPU Engine`, `GPU Process Memory` |
| **Suhu CPU** | **28 °C saat beban 55–98%: tidak bisa dipercaya** | `Thermal Zone` |

## 3. Riset library

| Pilihan | Lisensi | Penilaian |
|---|---|---|
| **API Windows langsung** | — | **Dipakai** untuk semua kecuali suhu CPU dan kipas. Pola `ctypes` sama dengan `process_table.py`, tanpa paket baru |
| **[LibreHardwareMonitorLib](https://github.com/LibreHardwareMonitor/LibreHardwareMonitor) 0.9.6** | MPL-2.0 | **Dipakai** untuk suhu CPU dan kipas. Aktif dirawat; ada versi .NET Framework 4.7.2, jadi runtime .NET tidak perlu dibawa |
| **[PawnIO](https://github.com/namazso/PawnIO) 2.2.0** (driver) | GPL-2.0 dengan pengecualian; modulnya LGPL-2.1 | **Dipakai**, dibutuhkan library di atas. Installer 3,4 MB |
| WinRing0 (LibreHardwareMonitor 0.9.4 ke bawah) | — | Ditolak: CVE-2020-14979, [ditandai Microsoft Defender](https://support.microsoft.com/en-us/windows/security/threat-malware-protection/microsoft-defender-antivirus-alert-vulnerabledriver-winnt-winring0) |
| HWiNFO | Tertutup | Ditolak: [EULA](https://www.hwinfo.com/files/license.pdf) melarang membundel tanpa izin |
| NVML / `nvidia-smi`, ADLX | — / MIT | Tidak perlu: masing-masing hanya untuk satu merek |
| psutil, systeminformation | BSD-3-Clause / MIT | Tidak perlu: tidak menyelesaikan suhu CPU |

## 4. Keputusan pemilik (2026-12-25)

| # | Keputusan |
|---|---|
| HW-1 | Suhu CPU **tersedia sejak awal**: driver dipasang bersama Works |
| HW-2 | Ringkasan hardware di panel Resources, tampilan This PC |
| HW-3 | Satu **halaman Device** yang memuat RAM, disk, dan hardware sekaligus |
| HW-4 | Titik di tombol Resources dan notifikasi Windows bila panas bertahan; notifikasi bisa dimatikan. Works tidak menghentikan apa pun sendiri |

## 5. ADR: driver sensor (diusulkan, ditetapkan di 36.13a)

**Konteks.** PawnIO hanya bisa dibuka SYSTEM atau administrator (`D:P(A;;GA;;;SY)(A;;GA;;;BA)` di berkas INF-nya), sedangkan Works berjalan sebagai pengguna biasa.

**Usulan.** Layanan Windows kecil, "Works Sensors", membaca suhu CPU dan kipas lalu memberikannya ke Works.

**Akibat.**
1. Windows meminta izin administrator satu kali saat memasang, dan sekali saat pengguna lama memperbarui ke versi ini. Pembaruan berikutnya tidak meminta lagi, kecuali komponen sensornya berubah.
2. Bila izin ditolak, Works tetap terpasang. Suhu CPU menampilkan "Not available" dengan tombol "Install…".
3. Dialog izin menampilkan "Unknown publisher" selama Works tidak bertanda tangan kode.
4. Antivirus atau anti-cheat game mungkin mempermasalahkan driver.
5. Uninstall Works menghapus layanan. PawnIO dihapus hanya bila Works yang memasangnya dan pengguna setuju, karena aplikasi lain bisa memakainya.

**Pagar keamanan.**
- Layanan dipasang di `Program Files`, bukan di `%LOCALAPPDATA%`. Layanan SYSTEM di folder yang bisa ditulis pengguna adalah celah kenaikan hak akses.
- Installer sensor yang berjalan sebagai administrator tidak boleh mengambil berkas dari folder yang bisa diubah pengguna tanpa memeriksa hash-nya.
- Layanan hanya memberikan angka sensor. Ia tidak menerima perintah, path, atau parameter, tidak mengatur kipas atau tegangan, dan hanya bisa diakses dari PC itu.
- Versi dan hash PawnIO serta library dipin. Teks lisensi dan sumbernya disertakan.

## 6. Perilaku

**Panel Resources › This PC:** empat angka (Processor, Graphics, Memory, Storage), satu kalimat status, dan tombol "Open Device".

**Halaman Device** (kolom 720 px, tanpa tab, kartu K1): kalimat status; Processor; Graphics; Memory; Storage; Fans; What is using it; Alerts. Dibuka dari panel. Baris di sidebar tidak ditambahkan.

- Angka diperbarui tiap 2 detik selama panel atau halaman terbuka. Grafik memuat 5 menit terakhir.
- Riwayat hanya di memori: tidak disimpan, tidak masuk log, tidak dikirim ke model. Halaman ini tidak tersedia di web remote dan bukan tool agen.
- Pemeriksaan peringatan di latar sekali per menit; lebih sering bila mendekati batas.
- Batas panas mengikuti batas yang dilaporkan perangkat. Bila tidak ada, batas bawaan ditetapkan di 36.13a. Angka batas di mockup hanya contoh.
- Notifikasi dikirim setelah panas bertahan 2 menit, paling sering sekali per 30 menit per perangkat. VRAM hampir penuh punya sakelar sendiri.
- Titik peringatan di tombol digabung dengan peringatan memori RM-6: yang paling berat yang tampil.
- Sensor yang tidak ada ditulis "Not reported" atau bagiannya disembunyikan, bukan 0. Suhu dari `Thermal Zone` tidak dipakai.
- Suhu SSD memakai suhu utama dari SSD. Sensor tambahannya diabaikan; di PC pemilik salah satunya menunjukkan 103 °C.

## 7. Irisan

Jalur tanpa driver: `36.13b → 36.13e → 36.13f`. Jalur driver: `36.13a 🔒 → 36.13c 🔒 → 36.13d 🔒`. Keduanya bisa paralel, lalu ditutup `36.13g`. Rilis menunggu kedua jalur supaya HW-1 terpenuhi.

| Irisan | Isi | Berkas utama | Selesai bila |
|---|---|---|---|
| 36.13a 🔒 | **Uji coba driver** dan penetapan ADR. **Berhenti untuk keputusan pemilik** | dokumen | Ada angka akurasi dibanding HWiNFO, hasil Defender dan Memory Integrity, biaya CPU, dan daftar kipas yang terbaca |
| 36.13b | **Pembaca Windows**: GPU, VRAM per proses, SSD, clock, daya, ruang disk | `hardware_status.py` *(baru)*, `routers/resources.py` | Cocok dengan Task Manager; sensor kosong tidak menjadi 0; biaya diukur |
| 36.13c 🔒 | **Layanan "Works Sensors"**, hanya baca | proyek C# *(baru)* | Tidak ada masukan yang diterima; akses dari PC lain ditolak |
| 36.13d 🔒 | **Pemasangan**, pembaruan, perbaikan, dan uninstall | `installer/installer.nsh`, `electron-builder.yml` | Pasang, tolak izin, perbarui, dan uninstall lulus di Windows bersih |
| 36.13e | **Halaman Device dan ringkasan panel** | `routes/device.tsx` *(baru)*, `components/resources/*` | Sesuai mockup; gelap, terang, 1280 dan 720 px; keyboard |
| 36.13f | **Titik dan notifikasi** | `resource-button.tsx`, `apps/desktop/src/main.mjs`, `notifications-section.tsx` | Tidak berulang dalam 30 menit; mengikuti sakelar notifikasi yang ada |
| 36.13g | **Audit** | dokumen | Temuan tinggi ditutup; `security-model.md` diperbarui |

- Irisan 🔒 melalui audit `securitymaxxing:diff`.
- Tombol "Open Storage" tampil setelah 36.12d merge.

## 8. Belum terverifikasi

- Suhu CPU lewat PawnIO di PC pemilik, dan apakah kipas Lenovo LOQ terbaca. Driver belum dipasang.
- GPU AMD dan CPU AMD; tidak ada perangkatnya.
- Laporan bahwa anti-cheat menolak PawnIO berasal dari forum dan belum dikonfirmasi.
- Kecocokan lisensi PawnIO dengan cara distribusi Works, dipastikan di 36.13a.
- Penyebab CPU dibatasi (panas atau daya) dari Windows tanpa driver; yang terbukti hanya besar batasnya.
