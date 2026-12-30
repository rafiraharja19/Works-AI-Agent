# 36.12d — halaman Settings › Storage

- Status: menunggu (PR terbuka; pemilik menyetujui gambar dulu, JANGAN merge)
- Diperbarui: 2026-12-30 (sesi 7b797d81, claude-sonnet-5-6 effort high)
- Branch / worktree: halaman-storage di D:/Works-AI-Agent/fase-34-19c-simpan
- Langkah terakhir selesai: enam bagian skrip Electron hijau (tree 9, dialog 9, compact 10, clean 17, states 7, sizes 14; 0 gagal); Vitest settings + design-tokens 753 lulus; typecheck dan lint bersih
- Langkah berikutnya: tunggu `ci-ok`, persetujuan gambar oleh pemilik, lalu merge oleh yang berwenang
- Menunggu: koordinator (task_560a318d28a0, dispatch ctx_46f23e6ebb09)
- Rencana disetujui: docs/design/rencana-storage.md §2-§5
- Bahan: docs/design/mockup-storage.html; apps/desktop/test/36-12d-storage-interaksi.mjs + 36-12d-storage-seed.py; gambar di docs/design/screenshots/36-12d-storage/
- Aturan khusus alur: jangan pernah memindai atau membersihkan `%APPDATA%\Works`, `%TEMP%` asli, atau proyek asli.

## Catatan

### Cara menjalankan skrip
Sesudah `npm run build -w @works/ui`, memori bebas >= 900 MB, satu Electron saja, satu bagian per jalan:

    node apps/desktop/test/36-12d-storage-interaksi.mjs <tree|dialog|clean|compact|states|sizes>

Skrip membuat `<tmpdir>/halaman-storage/e2e-<ts>` (data dan TEMP buatan) dan berhenti bila ada lokasi di luar folder itu. Butir buatan yang "masuk Recycle Bin" benar-benar masuk Recycle Bin Windows.

### Beda dari mockup
- Tidak ada bagian pembersihan otomatis (36.12e).
- Tambahan: batal pindai, kartu hasil per butir, dialog dibagi "Deleted right away" / "Moved to the Recycle Bin".
- Tambahan (fakta backend #1260): konfirmasi sebelum Compact, pesan "Works is paused until this finishes." dan galatnya di atas halaman.
- Checkpoint dihapus permanen dengan teks kehilangan tanpa centang tambahan; centang tambahan hanya untuk salinan tugas Coding (sama dengan mockup).
- Pohon berupa satu `role="tree"`.

### Temuan di luar cakupan (belum diperbaiki)
- **Pemindai (36.12b):** pada data yang baru ditulis, mtime terbaru sebuah cache bisa bergeser ~1 ms antara pindaian dan pemeriksaan ulang tanpa ada yang menulis (`Default/Code Cache`, ukuran sama). Diduga NTFS telat menyegarkan mtime di daftar folder. Pembersih lalu melewati butir itu dengan "This changed after the scan". Aman (tidak menghapus), hilang sesudah pindai ulang. Terlihat pada 2 dari 3 run; bagian `clean` sekarang memindai dua kali.
- **Cache milik aplikasi yang sedang berjalan** (`desktop/GPUCache`, `Dawn*`) dilewati ("in use" / "changed"). Wajar.
- Selama memadatkan, halaman lain ikut tertahan; hanya Storage yang menampilkan pesannya.

### Belum diverifikasi
- Pemadatan pada basis data besar (diuji pada ~64 MB buatan).
- Pembaca layar sungguhan.
