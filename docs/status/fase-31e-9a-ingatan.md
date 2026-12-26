# 31e.9a 🔒 — fakta baru tidak hilang dari ingatan

Status: PR terbuka, menunggu pemilik. Cabang `fase-31e-9a-ingatan`. Backend saja, tanpa migrasi.

## Isi
- Dua kalimat dianggap sama hanya bila kata bermaknanya identik **dan berurutan sama** (`agent_memory.same_meaning`; yang diabaikan: huruf besar, tanda baca ujung, `the/an/adalah/ialah/bahwa`). Dipakai `find_similar` dan ekstraksi flush (`memory_extract._near_duplicate`).
- Panduan mode agresif: fakta yang berubah tetap disimpan.
- Hanya `episode` yang diarsipkan karena umur; jenis lain paling jauh `stale`.
- Pemulihan sekali (`memory_curator.repair_age_archive`, ditandai `app_settings.curator_age_archive_repaired`): berjalan pada cek kurator pertama (±15 menit setelah aplikasi menyala), tidak saat automasi dijeda. Tercatat sebagai satu putaran kurator sehingga bisa dibatalkan; putaran mingguan ditunda 7 hari.
- Usulan gabungan mempertahankan isi yang lebih baru.

## Yang dilihat pemilik
- Ingatan lama (fakta, preferensi, prosedur) yang dulu "archived" kembali dipakai. Settings menampilkan putaran "0 marked stale, 0 archived, 0 promoted"; "Undo last run" mengarsipkannya lagi.
- Fakta yang berubah tersimpan sebagai ingatan kedua; yang lama tetap ada sampai dihapus pemilik (penggantian = 31e.9b).
- Parafrase bisa tersimpan ganda.

## Verifikasi
- Tes baru `test_memory_loss_31e9a.py`: gagal 13 assertion pada kode lama, lulus setelah perbaikan.
- 183 tes terkait lulus (env offline). Suite penuh: CI.
- `securitymaxxing:diff`: tanpa temuan.

## Sisa
- Teks kartu di `apps/ui/src/components/settings/memory-upkeep-card.tsx` masih menyebut semua ingatan diarsipkan setelah 30 hari (di luar cakupan backend).
- Usulan gabungan yang sudah menunggu sebelum pembaruan tetap memakai urutan lama.
