# 34.19: Save a copy saat layanan Works mati

Keputusan pemilik (25 Desember 2026): saat proses backend mati, Save a copy boleh membuat berkas baru di tempat yang dipilih pemilik lewat jendela simpan Windows. Branch `fase-34-19-salinan-darurat`. Rincian penjaga: `docs/security-model.md` §24.

## Verifikasi

- Tes gagal dulu: `file-save.test.mjs` 4 gagal sebelum perbaikan, lalu 35/35. Tes penjaga (backend hidup menolak, penjaga proses utama, Save/Overwrite/Restore ditolak) sudah lulus sebelum perbaikan: itu penjaga regresi.
- `typecheck`, `lint` (0 error, 96 warning), build UI: lulus. Vitest `components/file-preview`: 97/97.
- Electron `apps/desktop/test/34-19-salinan-darurat-interaksi.mjs` (`.docx` dan `.csv`, backend dimatikan skrip): 33/33.
- Screenshot: `docs/design/screenshots/34-19-salinan-darurat/`. Dialog bawaan Windows tetap terang di tema gelap.

## Batas

- Tombol Save a copy hanya ada di spanduk gagal simpan. Sesudah Cancel di dialog, pengguna menekan Save (gagal), lalu Save a copy; teks dialog menyebut urutan itu.
- Perlu persetujuan pemilik atas screenshot sebelum merge.
