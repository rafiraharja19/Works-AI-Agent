# 34.19: menu "Previous versions" (temuan T2 audit 34.19f)

Branch `fase-34-19-versi-lama`.

## Selesai

- Butir "Previous versions…" di menu More actions untuk `.docx` dan `.csv` (`versions-dialog.tsx`). Memakai IPC 34.19c (`edit`, `versions`, `restore`); tanpa penyimpanan baru, tidak jadi tool agen, dan hanya ada di aplikasi desktop.
- Restore: konfirmasi (bawaan Cancel); proses utama mencadangkan isi sekarang dulu, jadi bisa diurungkan.
- Suntingan belum disimpan: dialog Save / Don't save / Cancel yang sudah ada muncul sebelum konfirmasi.
- Berkas berubah sesudah daftar dimuat, versi kedaluwarsa, hanya-baca: tidak ditimpa, ada pesan, daftar dimuat ulang.

## Verifikasi (2026-12-25)

- Vitest `file-tab-versions.test.tsx`: 5 gagal sebelum menu dipasang, 5 lulus sesudahnya. Folder `file-preview`: 92 lulus.
- `typecheck` lulus; `lint` 0 error.
- `node apps/desktop/test/34-19-versi-lama-interaksi.mjs`: 54/54. Tangkapan: `docs/design/screenshots/34-19-versi-lama/`.

## Batas

- Daftar meminta izin tulis (`file:edit`): berkas di luar folder baca-tulis memunculkan dialog Windows lebih dulu.
- `file:edit` memeriksa isi berkas sekarang, jadi berkas yang rusak atau menjadi bermakro di luar Works tidak bisa dipulihkan lewat menu ini.
- Berkas yang sudah dihapus tidak punya butir menu.
- Menunggu persetujuan visual pemilik sebelum merge.
