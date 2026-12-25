# 36.11a: dasar sidebar yang bisa diatur

- Status: berjalan (serah terima; sesi worker berhenti setelah 2 kali compact)
- Diperbarui: 2026-12-25
- Branch / worktree: `fase-36-11a-sidebar` / `D:\Works-AI-Agent\fase-36-11a-sidebar`
- Langkah terakhir selesai: kode (`lib/sidebar-layout.ts`, `app-sidebar.tsx`, tombol More), Vitest terfokus, typecheck, lint.
- Langkah berikutnya: loloskan uji Electron, simpan screenshot, buka PR, kawal `ci-ok`.
- Menunggu: koordinator menugaskan sisa pekerjaan.
- Rencana disetujui: ya, 2026-12-25 ([rencana-sidebar-kustom.md](../design/rencana-sidebar-kustom.md)).
- Bahan: [mockup-sidebar-kustom.html](../design/mockup-sidebar-kustom.html).
- Aturan khusus alur: hanya irisan a; Settings, seret, dan klik kanan ada di 36.11b/c. PR UI menunggu persetujuan pemilik.

## Hasil verifikasi

| Pemeriksaan | Hasil |
|---|---|
| Snapshot DOM bawaan, direkam dari kode lama (commit `5079a288`) | 4 lulus |
| Vitest baru sebelum implementasi | gagal sesuai harapan (modul belum ada) |
| Vitest terfokus sesudah implementasi | 143 lulus, 0 gagal; snapshot DOM lama tidak berubah |
| Typecheck | exit 0 |
| Lint | 0 error; 2 peringatan `react-refresh` lama di `app-shell.tsx` |
| CRLF pada berkas yang diubah | 0 |
| Uji Electron | **belum lulus**: 5 percobaan gagal karena timeout, belum satu pun pemeriksaan tercatat lulus |
| Screenshot, lembar perbandingan, PR, CI | belum ada |

Jangan jalankan snapshot DOM dengan `-u`: isinya pembanding dari kode lama.

## Uji Electron

Skrip: `apps/desktop/test/36-11a-sidebar-dasar-interaksi.mjs <distLama> [dirScreenshot] [lembar.png]`. Skrip belum pernah berjalan sampai ujung, jadi bisa juga masih punya bug sendiri.

- Kegagalan: `timeout CDP Runtime.enable` atau `timeout CDP Runtime.evaluate`. Percobaan terakhir gagal setelah `langkah: halaman tersambung`.
- Sebuah probe melihat `fetch` dari halaman ke backend menggantung (juga dengan UI baru), sementara Node bisa menjangkau backend yang sama. Probe berikutnya berhasil (`fetch` 200). Dugaan penyebab: beban mesin dan memori sempit. Dugaan ini belum terbukti.
- UI lama untuk pembanding dibuat begini (folder scratchpad sesi lama bisa sudah hilang):
  1. `git checkout 5079a288 -- apps/ui/src/components/app-sidebar.tsx`
  2. `vite build` di `apps/ui`, salin `apps/ui/dist` ke folder sementara.
  3. `git checkout HEAD -- apps/ui/src/components/app-sidebar.tsx`
  4. `vite build` lagi supaya `apps/ui/dist` berisi UI baru.
- Jalankan saat tidak ada Electron lain dan memori bebas cukup.

## Sisa pekerjaan

1. Uji Electron lulus (terang, gelap, 1280x800, 720x800, 720x600; selisih piksel bawaan = 0).
2. Screenshot di `docs/design/screenshots/36-11a-dasar-sidebar/`, lembar perbandingan (lebar paling banyak 1600 px) di `C:/Users/user/AppData/Roaming/orca/chat-scratch/6adf9154cf29f5f6aac5c6881b928ada/sidebar-36-11a.png`.
3. PR ke `main` (jangan merge; menunggu persetujuan pemilik), `ci-ok` hijau pada SHA terakhir.

## Catatan

- Belum ada tombol kaki Usage/Resources di sidebar, jadi urutan kaki (SB-2) belum dibuat; 37.9f/36.10c mendaftarkannya saat tombolnya ada.
- "Customize sidebar…" di menu More belum ada karena Settings › Sidebar baru datang di 36.11b.
- Item tersembunyi yang punya pekerjaan menunggu memberi titik dan jumlah pada More. Inbox tidak bisa disembunyikan dan tampil lagi selama ada yang menunggu.
- Untuk 36.11b: daftar Team dibatasi tinggi 420 px (rencana §5); dan bila Teams/Recents dipindah ke paling atas, `<nav aria-label="Main">` hanya berisi baris sebelum bagian pertama. Keduanya baru berpengaruh saat urutan bisa diubah pengguna.
