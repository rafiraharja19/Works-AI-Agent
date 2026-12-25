# 36.11b: Settings › Sidebar

- Status: PR #1148 terbuka; CI `ui` GAGAL (1 tes), sesi berhenti karena batas 2 compact
- Diperbarui: 2026-12-25
- Branch / worktree: `fase-36-11b-settings-sidebar` / `D:\Works-AI-Agent\fase-36-11a-sidebar` (dipakai ulang)
- Langkah terakhir selesai: PR dibuka; penyebab CI merah ditemukan, belum diperbaiki.
- Langkah berikutnya: perbaiki sapuan teks (lihat "Sisa pekerjaan"), kawal `ci-ok`, lalu pemilik meninjau PR. Jangan merge tanpa persetujuan.
- Menunggu: koordinator memecah sisa pekerjaan.
- Rencana disetujui: ya, 2026-12-25 ([rencana-sidebar-kustom.md](../design/rencana-sidebar-kustom.md)).
- Bahan: [mockup-sidebar-kustom.html](../design/mockup-sidebar-kustom.html); dasar [36.11a](fase-36-11a-dasar-sidebar.md).
- Aturan khusus alur: hanya irisan b; Teams, pilihan Recents, klik kanan, dan menyeret di sidebar ada di 36.11c.

## Isi

- Halaman Settings › Sidebar (`components/settings/sidebar-section.tsx`): pratinjau, empat titik awal, urutan dan tampil/sembunyi item, bentuk, lebar, tinggi baris, logo, angka, Reset, dan Urungkan.
- Butir "Customize sidebar…" di menu More. More tetap hanya muncul saat ada item tersembunyi (SB-5).
- Penyimpanan tetap `works.sidebarLayout`; bertambah `row`, `logo`, `counts`, hanya bila bukan bawaan.

## Hasil verifikasi

| Pemeriksaan | Hasil |
|---|---|
| Tes ditulis dulu | 9 gagal dan 1 berkas tidak termuat sebelum kode ada |
| Vitest terfokus (`sidebar settings reorder-list app-shell providers-section workflow-steps`) | 669 lulus, 3 gagal (urutan kelas overlay, jumlah pane 19 jadi 20, ukuran tombol Reset); sesudah diperbaiki `app-sidebar settings-panes size-buttons sidebar-section` 133 lulus |
| Vitest sesudah perubahan terakhir (`app-sidebar sidebar-section`) | 51 lulus |
| Snapshot DOM bawaan 36.11a | lulus, berkas snapshot tidak berubah |
| Typecheck | exit 0 |
| Lint | 0 error |
| Uji Electron (terang, gelap, 1280 dan 720 px, lewat keyboard) | LULUS pada jalan terakhir |

Screenshot: [screenshots/36-11b-settings-sidebar/](../design/screenshots/36-11b-settings-sidebar/).

Skrip Electron: `apps/desktop/test/36-11b-settings-sidebar-interaksi.mjs [dirScreenshot]`, sesudah `npm run build -w @works/ui`.

## Beda dari mockup

- Titik awal "Teams first" dan "Compact" belum mengatur pilihan Teams (urut, garis); menyusul di 36.11c.
- Kartu "Bottom buttons" tidak dibuat: tombol Usage/Resources belum ada.
- Kalimat pengantar di bawah judul dibuang: pane Settings tidak memakai blurb (22U).
- Baris bot di Teams dua baris teks, jadi tingginya mengikuti mockup (tinggi baris + 6 px).

## Sisa pekerjaan

- CI SHA `0bd324e7c`: `src/lib/text-sweep.test.ts` gagal, 3152 tes lain lulus. Temuan: `X-01 components/settings/sidebar-section.tsx:30: Compact`.
- Aturan X-01 melarang kata "Compact" di teks tampil, sedangkan mockup memakai nama itu untuk titik awal. Pilihan: ganti nama preset (usul: "Dense"), atau beri pengecualian di aturan sapuan.
- Bila nama diganti, sesuaikan `sidebar-section.test.tsx` (baris 29 dan 32) dan periksa skrip Electron serta screenshot yang memuat nama itu.
- Sebab lolos lokal: `text-sweep.test.ts` tidak ikut Vitest terfokus.
- Satu kali Vitest dijalankan saat memori bebas 479 MB (di bawah batas 900 MB).

## Catatan

- Logo mati menghilangkan daerah seret di sidebar; bilah tab dan bilah atas masih bisa menyeret jendela (diperiksa lewat gaya `app-region`, bukan dengan menyeret jendela).
- CSS tinggi baris di `styles.css` menempel pada kelas `min-h-*` baris sidebar; bila kelas itu diganti, aturannya ikut diganti.
- Potret Electron kadang lewat batas waktu saat memori sempit; skrip mengulang sekali.
