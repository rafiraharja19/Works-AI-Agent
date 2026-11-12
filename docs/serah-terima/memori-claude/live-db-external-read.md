---
name: live-db-external-read
description: "KOREKSI 2026-10-28: works.db aplikasi memang rusak (malformed), backend gagal start; cara memulihkan dari backup dan mengambil kunci API dari berkas rusak"
metadata:
  node_type: memory
  type: project
  originSessionId: b68186ee-17d0-4a7c-9f44-4c704fbdb3d5
  modified: 2026-10-28T12:47:26.688Z
---

Catatan lama ("bukan korup, hanya terlihat dari luar") SALAH. Pada 2026-10-28 aplikasi 1.6.2 menampilkan "Something went wrong! Minified React error #185" karena backend tidak bisa start: `PRAGMA journal_mode = WAL` pada `%APPDATA%\Works\works.db` gagal `database disk image is malformed` (terbukti dengan menjalankan backend pada SALINAN data). Berkas utama 251 halaman (snapshot 26 Okt) tidak cocok dengan WAL yang commit-nya merujuk 1071 halaman; WAL 7 MB menyusut jadi 8 KB saat peluncuran 1.6.2 (data di WAL yang hilang tidak bisa dipulihkan). Ada riwayat sama: `works.db.korup-20261026`.

**Why:** Saya salah menyimpulkan karena pemilik hanya menjawab "memori aman" dan saya tidak menjalankan backend pada salinan; padahal gejala malformed saat dibuka tidak pernah hilang.

**How to apply:**
- Jangan pernah menyebut DB aplikasi "sehat" tanpa menjalankan backend pada salinan (`WORKS_DATA_DIR` salinan, probe /api/conversations).
- Pemulihan: backup terbaru di `%APPDATA%\Works\backups` (`works-*-pre-migrate-vN.db`, lulus quick_check, TANPA rahasia). Kunci API diambil dari byte berkas rusak: cari nama rahasia diikuti token Fernet `gAAAA...`, pangkas panjang sampai `secret_store._fernet().decrypt` berhasil, lalu `INSERT OR REPLACE INTO secrets` ke salinan backup (master key tetap di Credential Manager). Jangan cetak nilai. Jangan ubah data asli tanpa izin pemilik; pindahkan berkas rusak menjadi `works.db.korup-<tanggal>` (+ -wal, -shm), jangan hapus.
- Dipulihkan 2026-10-28 (pemilik memastikan 1.6.2 normal setelah database diganti backup 28 Okt + 5 kunci): "React error #185" ternyata akibat DB rusak, bukan bug UI. Data setelah backup 08:51 lokal hilang.
- Tindak lanjut produk (PR #96, T16-19): backend tetap hidup di mode `db_corrupt`, `/api/recovery/restore` melakukan prosedur di atas, dialog pemulihan di desktop. Bila #185 muncul lagi dengan DB sehat, itu bug UI terpisah.
