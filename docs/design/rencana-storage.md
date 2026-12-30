# Rencana: Settings › Storage, membersihkan penyimpanan (36.12a–36.12f)

Status: **disetujui pemilik 2026-12-25**; belum ada kode. Mockup: [mockup-storage.html](mockup-storage.html).

## 1. Hasil audit

Kode: `origin/main` @ `7a2af131`. Ukuran: PC pemilik, 2026-12-25; `works.db` tidak dibaca.

| Tempat | Ukuran | Batas sekarang | Menumpuk? |
|---|---|---|---|
| Profil browser agen (`browser-profile`) | **528 MB** | Tidak ada | **Ya.** Sekitar 430 MB di antaranya cache dan laporan Edge; data login hanya 21 MB |
| Folder sementara (`%TEMP%\works-*`) | **2.218 folder**; 1,29 GB dari 141 folder yang sempat diukur | Hanya 4 awalan nama yang disapu setelah sehari | **Ya.** Sebagian besar tampaknya sisa pengujian, tetapi beberapa awalan milik aplikasi (`works-code-`, `works-export-`) juga tidak disapu |
| Salinan tugas koding (`.works-worktrees` di proyek) | Belum diukur | 8 per proyek, tanpa batas umur | **Ya, dan ada bug** (di bawah) |
| Cache jendela Works (`desktop`) | 128 MB | Sebagian oleh Chromium | Perlahan |
| WhatsApp | 79 MB | Tetap | Tidak |
| Salinan berkas sebelum diubah (`checkpoints`) | 56 MB | 30 hari atau 2 GB | Terbatas |
| Backup | 42 MB, 14 berkas | 10 terbaru | Terbatas |
| Lampiran chat | — | 50 MB, 7 hari | Terbatas |
| Gambar, audio, dan berkas buatan di chat | ~0 | Ikut terhapus bersama chat-nya | Ya, bila banyak membuat media |
| Basis data | Tidak dibaca | Log 90 hari, audit 365 hari | **Ya.** Ruang kosong setelah data dihapus tidak pernah dipadatkan |
| Model Ollama | 0 di PC ini | Tidak ada | Bisa beberapa GB per model |

**Bug salinan tugas koding.** Catatan tugas dihapus setelah 90 hari (`store/retention.py`), tetapi folder dan cabangnya tidak. Tombol hapus memakai id catatan itu (`DELETE /api/agent-runs/{id}/worktree`), jadi folder yang tertinggal tidak bisa lagi dihapus dari Works. Setelah 8 folder, tugas baru di proyek itu ditolak.

**PLAN:** 39.5, 39.5b, dan 39.8b memuat pembersihan worktree, tanpa ukuran dan tanpa penyimpanan lain. Settings › Data & backups punya "Data cleanup" berdasarkan umur, tanpa ukuran.

**Orca** (`src/shared/workspace-cleanup/*`, dibaca, tidak dijalankan): membersihkan workspace git. Alasannya antara lain sudah merge, tidak ada perubahan, atau tidak aktif 30 hari. Penghalangnya antara lain perubahan belum di-commit, commit belum di-push, PR terbuka, agen berjalan, dan disematkan. Keadaan yang tidak bisa dipastikan dianggap tidak boleh dihapus.

## 2. Keputusan pemilik (2026-12-25)

| # | Keputusan |
|---|---|
| ST-1 | Halaman baru **Settings › Storage** setelah Data & backups, berupa pohon folder dengan nama, ukuran, dan status |
| ST-2 | Tiga status: **Safe to clean** (bisa dibuat ulang, tidak ada yang hilang), **Check first** (ada yang hilang, akibatnya ditulis), **Keep** (terkunci) |
| ST-3 | Mencentang folder hanya memilih isi yang aman. "Check first" dicentang satu per satu |
| ST-4 | Berkas dari chat dan backup dipindah ke Recycle Bin. Pekerjaan yang hilang permanen, misalnya commit yang belum merge, perlu persetujuan tambahan |
| ST-5 | `works.db` tidak bisa dihapus, tetapi bisa dipadatkan |
| ST-6 | Pembersihan otomatis mati bawaan dan hanya untuk yang aman |
| ST-7 | Lingkupnya hanya yang dibuat Works dan model lokal. Folder dan cabang lain di proyek pengguna tidak dipindai |
| ST-8 | Tidak tersedia di web remote dan tidak menjadi tool agen |

## 3. Aturan status

| Isi | Status |
|---|---|
| Cache browser dan jendela, folder sementara lebih dari sehari yang tidak dipakai, sisa versi tool | Safe |
| Backup sebelum pembaruan, bila ada backup lebih baru | Safe |
| Salinan tugas: sudah merge atau tanpa perubahan, tidak berjalan | Safe |
| Salinan tugas: ada perubahan belum di-commit, commit belum merge, atau berkas terabaikan seperti `.env` | Check |
| Backup lain, berkas buatan di chat, `checkpoints`, model lokal yang tidak dipakai 30 hari | Check |
| Basis data, sesi login browser dan WhatsApp, backup terbaru, skill, yang sedang berjalan, model yang dipakai di Roles | Keep |
| **Tidak dikenal atau gagal diperiksa** | **Keep** |

## 4. Aturan keamanan

- Status diperiksa ulang tepat sebelum dihapus. Bila berubah, item dilewati dan dilaporkan.
- Layar mengirim id hasil pemindaian, bukan path. Path dihitung ulang di backend dan harus berada di bawah folder yang dikenal.
- Tautan dan junction tidak pernah diikuti, saat mengukur maupun menghapus.
- Salinan tugas dihapus lewat `git worktree remove`, hanya untuk cabang `works/agent-*`.
- Browser agen harus tertutup sebelum cache-nya dibersihkan. Setiap pembersihan dicatat di audit.

## 5. Irisan

Urutan: `36.12a 🔒 → 36.12b → 36.12c 🔒 (bagian 1, lalu bagian 2) → 36.12d → 36.12e → 36.12f`. Boleh kapan saja.

| Irisan | Isi | Selesai bila |
|---|---|---|
| 36.12a 🔒 | **Perbaikan bug.** Catatan tugas tidak dihapus selama salinannya ada; salinan yatim bisa dihapus; semua awalan folder sementara milik aplikasi disapu | Tugas baru tidak lagi tertolak karena salinan yatim |
| 36.12b | **Pemindai dan status**, hanya membaca, berjalan di latar | Setiap aturan di bagian 3 punya tes; yang tidak dikenal = Keep |
| 36.12c 🔒 bagian 1 | **Pembersih**: pemeriksaan ulang, Recycle Bin, audit ([status](../status/fase-36-12c-pembersih.md)) | Junction ke luar folder tidak pernah ikut terhapus |
| 36.12c 🔒 bagian 2 | **Pemadatan basis data** ([status](../status/fase-36-12c2-pemadatan.md)) | Isi basis data utuh setelah dipadatkan |
| 36.12d | **UI** sesuai mockup | Gelap, terang, 1280 dan 720 px; bisa dipakai penuh dengan keyboard |
| 36.12e | **Pembersihan otomatis** | Tidak pernah menyentuh "Check first" |
| 36.12f | **Audit** | Temuan tinggi ditutup |

- 36.12a adalah perbaikan bug dan sebaiknya didahulukan.
- 39.5, 39.5b, dan 39.8b memakai pemindai yang sama untuk worktree sesi anak dan Bot. "Data cleanup" tetap di Data & backups.
- Folder akun agen (37.9c) ditambahkan ke pohon ini sebagai Keep.

## 6. Belum terverifikasi

1. Folder Edge mana saja yang aman dihapus. `component_crx_cache`, `ProvenanceData`, dan `BrowserMetrics` dinilai dari namanya; 36.12b mengujinya dengan memeriksa bahwa login tetap ada.
2. Berapa ruang yang kembali dari pemadatan basis data milik pemilik (lama proses sudah diukur pada data buatan, lihat status 36.12c2).
3. Apakah Ollama melaporkan kapan sebuah model terakhir dipakai. Bila tidak, dipakai catatan pemakaian Works.
4. Berapa bagian dari 2.218 folder sementara yang dibuat aplikasi, bukan pengujian.

## 7. Verifikasi

- **Mockup:** uji interaksi jsdom 26 lulus, 0 gagal; kontras teks minimal 4,5:1 (dihitung). Belum dilihat di browser atau Electron.
- **Kode (oleh worker):** repo git sementara per status, junction, berkas terkunci, status berubah di tengah jalan, Vitest, Electron.
