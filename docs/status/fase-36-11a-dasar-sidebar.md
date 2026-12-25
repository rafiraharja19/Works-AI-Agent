# 36.11a: dasar sidebar yang bisa diatur

- Status: PR terbuka; menunggu `ci-ok` dan persetujuan pemilik
- Diperbarui: 2026-12-25
- Branch / worktree: `fase-36-11a-sidebar` / `D:\Works-AI-Agent\fase-36-11a-sidebar`
- Langkah terakhir selesai: uji Electron lulus, screenshot disimpan.
- Langkah berikutnya: pemilik meninjau PR UI. Jangan merge tanpa persetujuan.
- Menunggu: persetujuan pemilik.
- Rencana disetujui: ya, 2026-12-25 ([rencana-sidebar-kustom.md](../design/rencana-sidebar-kustom.md)).
- Bahan: [mockup-sidebar-kustom.html](../design/mockup-sidebar-kustom.html).
- Aturan khusus alur: hanya irisan a; Settings, seret, dan klik kanan ada di 36.11b/c.

## Hasil verifikasi

| Pemeriksaan | Hasil |
|---|---|
| Snapshot DOM bawaan, direkam dari kode lama (commit `5079a288`) | 4 lulus |
| Vitest terfokus sesudah merge main (`sidebar app-shell`) | 83 lulus, 0 gagal |
| Typecheck | exit 0 |
| Lint | 0 error; 92 peringatan |
| Uji Electron (terang, gelap, 1280x800, rail, 720x800, 720x600) | LULUS; selisih piksel bawaan 0 pada 8 keadaan; tombol More dan data rusak lulus |

Screenshot: [screenshots/36-11a-dasar-sidebar/](../design/screenshots/36-11a-dasar-sidebar/). Lembar perbandingan: `C:/Users/user/AppData/Roaming/orca/chat-scratch/6adf9154cf29f5f6aac5c6881b928ada/sidebar-36-11a.png`.

Jangan jalankan snapshot DOM dengan `-u`: isinya pembanding dari kode lama.

Skrip Electron: `apps/desktop/test/36-11a-sidebar-dasar-interaksi.mjs <distLama> [dirScreenshot] [lembar.png]`. `<distLama>` = `vite build` dengan `app-sidebar.tsx` dari `5079a288`.

## Permintaan menggantung (juga terlihat di PR #1115)

Tidak terulang: 5 jalan Electron dengan `--log-net-log`, semua `fetch` halaman ke backend 200 (dua pemeriksaan berurutan dan ledakan 10 permintaan, tiga putaran per jalan). Sebabnya **belum diketahui**.

- Paling banyak 2 koneksi aktif ke port backend sesudah tiap jalan, jadi batas 6 koneksi per host tidak tersentuh pada jalan ini.
- `/health` pertama makan 2,2 sampai 15,8 detik (memori bebas 1,5 sampai 3 GB, CPU 7 sampai 34%); sesudahnya sekitar 10 sampai 30 ms. Penyebab jeda pertama tidak diukur.
- Izin akses jaringan lokal dan proses sisa tidak bisa diuji tanpa gantung yang terulang. Tidak ada proses sisa dari worktree ini saat probe.
- Netlog sudah dihapus. Kode produk tidak diubah.
- Bila terulang: jalankan Electron dengan `--log-net-log=<berkas>` dan simpan log itu sebelum prosesnya dimatikan.

## Catatan

- Belum ada tombol kaki Usage/Resources di sidebar, jadi urutan kaki (SB-2) belum dibuat; 37.9f/36.10c mendaftarkannya saat tombolnya ada.
- "Customize sidebar…" di menu More belum ada karena Settings › Sidebar baru datang di 36.11b.
- Item tersembunyi yang punya pekerjaan menunggu memberi titik dan jumlah pada More. Inbox tidak bisa disembunyikan dan tampil lagi selama ada yang menunggu.
- Untuk 36.11b: daftar Team dibatasi tinggi 420 px (rencana §5); dan bila Teams/Recents dipindah ke paling atas, `<nav aria-label="Main">` hanya berisi baris sebelum bagian pertama. Keduanya baru berpengaruh saat urutan bisa diubah pengguna.
