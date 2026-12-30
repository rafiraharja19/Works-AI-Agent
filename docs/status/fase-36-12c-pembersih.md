# Status 36.12c bagian 1: pembersih penyimpanan

Branch `pembersih-penyimpanan`. Rencana: `docs/design/rencana-storage.md` §2-§5. Cakupan: backend pembersih saja. Belum: pemadatan basis data (bagian 2), UI (36.12d), pembersihan otomatis (36.12e). PR 🔒: merge hanya oleh pemilik.

## Yang dibuat
- `storage_clean.py`: `POST /api/storage/clean` `{ids, accept_loss}`, `POST /api/storage/clean/cancel`, status di `GET /api/storage` (kunci `clean`). Audit tool `storage_clean`, satu baris per butir, tanpa isi berkas.
- `file_removal.py`: hapus permanen lewat handle Windows, dan Recycle Bin lewat `IFileOperation` (ctypes, tanpa dependensi baru).
- `storage_scan.py`: `Scanner.only` (periksa ulang satu path dengan aturan yang sama), catatan ukuran/mtime/head per path, `Busy` selagi membersihkan.

## Celah waktu periksa-lalu-hapus
Tiap objek dibuka dengan `FILE_FLAG_OPEN_REPARSE_POINT` tanpa `FILE_SHARE_DELETE`, letak akhir handle itu (`GetFinalPathNameByHandleW`) harus sama dengan folder yang dikenal + nama yang diharapkan, lalu objek di handle itu yang dihapus (bukan lewat path). Tautan di dalam folder dilepas sebagai tautan, tidak dimasuki. Salinan tugas: folder `.works-worktrees` dipegang selama `git worktree remove`; junction yang disisipkan tepat sebelum git diuji tidak diikuti.

## Batas yang diketahui
- Recycle Bin: shell menerima path, bukan handle. Folder induknya dipegang dan shell dibatalkan bila hendak menghapus permanen; berkas yang ditukar tautan tepat sebelum itu tidak diuji. Bin yang penuh dapat membuang isi lamanya sendiri (perilaku Windows).
- Cache `desktop` milik jendela Works yang sedang terbuka: berkas yang dipegang dilewati, yang dibuka dengan berbagi-hapus ikut terhapus (cache dibuat ulang).
- Byte bebas salinan tugas dan model memakai ukuran hasil pindai; hard link dihitung penuh.
- Di luar Windows: Recycle Bin dilewati; hapus permanen memakai `shutil.rmtree` dan belum diuji di sana.
- Temuan di luar cakupan, belum diuji: `checkpoints._sweep_blobs` memakai `rglob`, yang diduga mengikuti junction di Windows. Pembersih tidak memakainya.

## Verifikasi
Semua penghapusan di folder buatan (`%TEMP%\pembersih-penyimpanan`), dengan `WORKS_DATA_DIR` ke sana.
- `test_storage_clean`: 30 tes; satu (Recycle Bin sungguhan) hanya jalan dengan `WORKS_TEST_RECYCLE=1`, dijalankan sekali, lulus. Berkas `works-36-12c-recycle-test.txt` (10 byte) ada di Recycle Bin.
- Jalan penuh terakhir sebelum commit: 30 tes, OK, 1 dilewati (yang sungguhan), 248 detik.
- Uji tajam: cek letak akhir dimatikan → tes induk-ditukar gagal; periksa ulang dimatikan → dua tes status gagal. Tes ditulis sebelum kode, tetapi tidak pernah dijalankan merah terhadap kode yang belum ada.
- Tetangga: `test_storage_scan` 36, `test_worktrees` 29, `test_local_models` 55, `test_route_inventory` 3, `test_docs_sync` 4, `test_repo_hygiene` 10 lulus. Suite penuh: CI.

## Audit `securitymaxxing:diff`
Ditinjau oleh pembuatnya sendiri, bukan peninjau kedua. Tidak ada temuan tinggi. Satu celah bukti (sedang): pembatalan shell sebelum hapus permanen belum diuji; ditutup dengan `test_the_shell_is_stopped_before_it_deletes_for_good`. Sisanya rendah dan tercatat di "Batas yang diketahui". Rute baru ada di belakang `LocalAccessMiddleware` (token), tidak di `remote_access.ALLOWED`, bukan tool agen; tidak ada rahasia atau dependensi baru.
