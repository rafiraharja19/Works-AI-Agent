# 36.12d — halaman Settings › Storage

- Status: menunggu (PR disetujui pemilik dengan satu perapian, sudah dikerjakan; koordinator yang merge, worker JANGAN merge)
- Diperbarui: 2026-12-30 (sesi 7b797d81, claude-sonnet-5-6 effort high)
- Branch / worktree: halaman-storage di D:/Works-AI-Agent/fase-34-19c-simpan
- Langkah terakhir selesai: kotak centang pohon sejajar di 720 px (bagian `sizes` gagal dulu 4 px, lalu 35/35); tree 9, dialog 9, compact 10, clean 17, states 7; 0 gagal; Vitest components/ui + settings + gerbang 928 lulus; typecheck dan lint bersih; gambar 720 px diambil ulang
- Langkah berikutnya: tunggu `ci-ok`, lalu merge oleh koordinator
- Menunggu: koordinator (task_d2cd41d9b9f5, dispatch ctx_c0abc9447e53)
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

### Perapian kotak centang
`Checkbox bare` mewarisi `max-md:min-h-8 max-md:py-1`, jadi meluap dari baris pemanggil dan kotaknya turun 4 px di bawah 768 px. Tambahan itu sekarang hanya untuk `Checkbox` berlabel sendiri. Pemakai `bare` lain (`ui/tool-list.tsx`, baris 30 px) ikut terbetulkan; tidak diukur di aplikasi. Sasaran tetikus di pohon tetap >= 28x32.

### Belum diverifikasi
- Pemadatan pada basis data besar (diuji pada ~64 MB buatan).
- Pembaca layar sungguhan.
