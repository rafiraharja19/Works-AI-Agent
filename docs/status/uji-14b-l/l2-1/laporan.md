# L2.1 ListToolbar — laporan

- Komponen: `apps/ui/src/components/ui/list-toolbar.tsx` (baru, belum dipasang; pemakaian di L3/L4).
- Isi: input Search (role searchbox, nama aksesibel dari prop), tombol **Kind** dan **Sort** terpisah (keputusan pemilik L0.3) berupa menu radio DropdownMenu, hitungan 12px muted (`role="status"`), slot `trailing`. Filter/Sort/hitungan opsional. Tombol filter bertanda centang + nama "(filter active)" saat ada grup bukan nilai `all`.
- Tes: `list-toolbar.test.tsx` (4 lulus: cari, menu Kind/Sort, penanda aktif, bagian opsional). `tsc --noEmit` bersih.
- Tanpa uji Electron dan tanpa `styles.css` sesuai brief; ukuran/warna piksel diverifikasi di sub-phase pemakai.
- Catatan: ikon `ListFilter`/`ArrowUpDown` (lucide) dipilih sendiri; mockup tidak menggambar menu Sort (laporan L0.3). Bila pemilik ingin ikon/teks lain, ubah di berkas ini.
