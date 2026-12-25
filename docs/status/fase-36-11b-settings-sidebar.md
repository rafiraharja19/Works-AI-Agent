# 36.11b: Settings › Sidebar

- Status: PR #1148 terbuka; menunggu `ci-ok` dan persetujuan pemilik
- Diperbarui: 2026-12-25
- Branch / worktree: `fase-36-11b-settings-sidebar` / `D:\Works-AI-Agent\fase-36-11a-sidebar` (dipakai ulang)
- Langkah terakhir selesai: sapuan teks diperbaiki (nama "Compact" dipertahankan, satu pengecualian).
- Langkah berikutnya: pemilik meninjau PR UI. Jangan merge tanpa persetujuan.
- Menunggu: persetujuan pemilik.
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
| CI pertama (`0bd324e7c`) | `ui` gagal 1 tes (sapuan teks X-01, "Compact"), 3152 lulus |
| `text-sweep sidebar-section` sesudah pengecualian | 11 lulus |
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

## Catatan

- Logo mati menghilangkan daerah seret di sidebar; bilah tab dan bilah atas masih bisa menyeret jendela (diperiksa lewat gaya `app-region`, bukan dengan menyeret jendela).
- CSS tinggi baris di `styles.css` menempel pada kelas `min-h-*` baris sidebar; bila kelas itu diganti, aturannya ikut diganti.
- Potret Electron kadang lewat batas waktu saat memori sempit; skrip mengulang sekali.
- Satu kali Vitest dijalankan saat memori bebas 479 MB (di bawah batas 900 MB).
