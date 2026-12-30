# 36.12d — halaman Settings › Storage
- Status: ditahan (batas 3 kali compact tercapai; menunggu koordinator membagi sisa)
- Diperbarui: 2026-12-30 21:51 WIB (sesi 3133d351, claude-sonnet-5-6 effort high)
- Branch / worktree: halaman-storage di D:/Works-AI-Agent/fase-34-19c-simpan
- Langkah terakhir selesai: kode halaman + tes Vitest di-commit dan di-push; perbaikan lebar menu saring; skrip bukti Electron ditulis (belum hijau)
- Langkah berikutnya: jalankan skrip Electron sampai hijau, buat ulang screenshot, ulang gerbang lokal, buka PR, tunggu `ci-ok`, `worker_done`
- Menunggu: koordinator (task_aa726f8170d0, dispatch ctx_bbd15265f4cf)
- Rencana disetujui: docs/design/rencana-storage.md §2-§5
- Bahan: docs/design/mockup-storage.html; apps/desktop/test/36-12d-storage-interaksi.mjs + 36-12d-storage-seed.py
- Aturan khusus alur: JANGAN merge (pemilik menyetujui gambar dulu). Jangan pernah memindai atau membersihkan `%APPDATA%\Works`, `%TEMP%` asli, atau proyek asli.

## Catatan

### Yang sudah ada
- Produksi (6 berkas): `lib/storage.ts`, `components/settings/storage-{section,tree,dialogs}.tsx`, `routes/settings.tsx`, `lib/settings-index.ts`. Belum ada PR.
- `node_modules` sudah junction ke `fase-34-19b-tampilan-asli/node_modules`; tidak perlu diganti.

### Verifikasi, apa adanya
- Vitest `storage-section.test.tsx` + `design-tokens.test.ts`: 180 lulus. Typecheck bersih, ESLint berkas baru bersih. **Ketiganya dijalankan sebelum** perubahan satu baris `w-auto` pada menu saring; belum diulang. Build UI sesudah perubahan itu berhasil.
- Tes TIDAK dijalankan merah sebelum implementasi. Bukti merah dibuat belakangan lewat mutasi (folder memilih semua daun + `accept_loss` mengirim semua id: 4 lulus, 3 gagal). Tes hasil sebagian dan Compact belum pernah terbukti merah. Tes ukuran basi memang merah dulu.
- Electron, run terbaik (6 OK): batal pindai, semua lokasi ada di folder buatan, 3018 baris lancar (10 panah 804 ms), End, panah ke proyek, salinan tugas tampil. Lalu gagal di `openRow` (salah klik di skrip, sudah diperbaiki).
- Run terakhir: 0 OK, 1 gagal, `timeout CDP Emulation.setDeviceMetricsOverride` di langkah pertama (diduga memori/Electron lambat, belum diulang).
- **Belum pernah diverifikasi di aplikasi asli:** rincian, Compact tersembunyi, "Select safe items", dialog, **pembersihan sungguhan dan pencocokan disk**, hasil sebagian, pindai ulang, keadaan tiruan (sedang membersihkan, kosong, gagal pindai, Compact), 720x600 tanpa scroll datar, pergantian tema.

### Cara menjalankan skrip
Tunggu memori bebas >= 900 MB, hanya satu Electron:

    timeout 540 node apps/desktop/test/36-12d-storage-interaksi.mjs > <temp>/halaman-storage/e2e.log 2>&1

- Skrip membuat `<tmpdir>/halaman-storage/e2e-<ts>` (data dan TEMP buatan) dan berhenti sebelum membersihkan bila ada lokasi di luar folder itu.
- Butir buatan yang "masuk Recycle Bin" benar-benar masuk Recycle Bin Windows.
- Screenshot ditulis ke `docs/design/screenshots/36-12d-storage/`. Belum ada yang di-commit (yang lama basi, dibuat sebelum perbaikan lebar menu, sudah dihapus).

### Beda dari mockup (untuk isi PR, cek ulang pada screenshot akhir)
- Tidak ada bagian pembersihan otomatis (36.12e).
- Tambahan: batal pindai, kartu hasil per butir, dialog dibagi "Deleted right away" / "Moved to the Recycle Bin", baris status Compact di atas.
- Checkpoint dihapus permanen dengan teks kehilangan tanpa centang tambahan; centang tambahan hanya untuk salinan tugas Coding.
- Pohon berupa satu `role="tree"`.

### Sisa sesudah Electron hijau
Lihat sendiri gambar (maks 2, skala 0,5), ulang typecheck/lint/Vitest (`--maxWorkers=2`), PR ke `main` dengan checklist `works-design.md` §13 dan perbandingan mockup, tunggu `ci-ok`, `worker_done`.
