# Laporan 14b-L L0.8: tint ungu + lembar spesifikasi mockup

Branch `fase-14b-l0-8-spec`, dari `origin/main` (d6fb86d6). Tanpa kode aplikasi, DB, atau kunci API.

## Perubahan
1. **Tint pemilih ikon subagen (permukaan 9):** tint merah → ungu di [docs/design/mockup-14b.html](../../../design/mockup-14b.html) (seksi `settings-lanjutan`). Token `--t-pro` → `--border-pro` (#af52de terang / #bf5af2 gelap). Token `--bg-pro` / `--text-pro` ditambahkan ke palet iframe pemilih karena palet iframe itu belum memuatnya. Tidak ada token ungu baru di luar palet yang sudah ada di mockup.
2. **PNG permukaan 9:** [09-ikon-subagen-light.png](../../uji-14b-l/l0-2/09-ikon-subagen-light.png) dan [09-ikon-subagen-dark.png](../../uji-14b-l/l0-2/09-ikon-subagen-dark.png) dirender ulang (Microsoft Edge headless, 1100×880, tombol `.ctl` disembunyikan, keadaan "9 Ikon subagen" dipilih lewat klik skrip).
3. **Laporan L0.2:** baris 9 tabel kini "netral, biru, hijau, oranye, ungu". Koreksi dicatat di bagian Keputusan pemilik (2026-11-15).
4. **Spec:** `node scripts/mockup-spec.mjs` dijalankan ulang. Keluaran: 19 seksi, 20 berkas. Berkas baru: `export`, `halaman`, `keadaan`, `landing`, `settings-lanjutan`, `side-chat-tata-letak`, `splash`. Berkas berubah: `side-chat` (tata letak `--push`). `scripts/mockup-spec.mjs` tidak diubah.

## Belum/Tidak dicek
- **Tes `apps/desktop/test/mockup-spec.test.mjs` GAGAL (sudah gagal sebelum L0.8):** tes memakai `assert.equal(sectionCount, 12)` dan `files.size, 13`, sedangkan `origin/main` sudah berisi 19 seksi (`grep -c '<section id='` pada HEAD = 19). Keluaran skrip sendiri tidak galat. Tes tidak diubah karena berkasnya di luar batas brief; perlu keputusan main chat: perbarui angka tes atau ubah tes agar tidak bergantung pada jumlah seksi.
- Dark mode dicek hanya dari PNG; interaksi nyata di Electron tidak dicek.
- Render memakai CDN Tabler (jsDelivr); ikon tampil hanya bila jaringan tersedia saat render.
- Cara render L0.2 tidak tersimpan di repo; render ulang ini memakai cara di atas.
