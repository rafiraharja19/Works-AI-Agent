# Laporan 14b-L L0.6: mockup tata letak side chat

Seksi baru `side-chat-tata-letak` di [docs/design/mockup-14b.html](../../../design/mockup-14b.html) (tautan di daftar isi, tepat setelah seksi `keadaan`). Tanpa kode aplikasi. Render: Google Chrome headless (bukan Electron), 1100×700, terang + gelap (`data-theme` dipaksa lewat `?shot&dark`; mode `shot` menyembunyikan tombol `.ctl` dan keterangan). Satu grup `.ctl` dengan 10 tombol, satu per keadaan. Kerangka (sidebar 220, kolom chat, composer radius 20) sama dengan L0.1/L0.4; panel memakai gaya v3 dari seksi `side-chat` (tab 30 px, panel `--surface-2`, hairline `0.5px --border`, composer side radius 14). Keputusan L2 (`rencana-14b-lanjutan.md` §3): **panel kanan 380 px + Expand 640 px bawaan**.

## Keadaan dan berkas (sufiks `-light.png` / `-dark.png`)
| # | Keadaan | Berkas |
|---|---|---|
| 1 | **Menu tata letak terbuka** (`.menu` 250 px): Move (Left/Right/Top/Bottom), Fill and arrange (Fill/Split/Float), pemisah, "Open in window"; centang Right + Split | `01-menu` |
| 2 | **Kanan 380** (bawaan) | `02-kanan-380` |
| 3 | **Kanan · Expand 640** (kolom chat menyempit; ikon berganti ke Collapse) | `03-kanan-expand-640` |
| 4 | **Kiri 380** (hairline di sisi kanan panel) | `04-kiri` |
| 5 | **Atas** (tinggi 300 px, tanpa Expand) | `05-atas` |
| 6 | **Bawah** (tinggi 300 px, tanpa Expand) | `06-bawah` |
| 7 | **Bawah + menu terbuka** (menu membuka ke atas agar tidak terpotong) | `07-bawah-menu` |
| 8 | **Fill** (panel menutupi area chat; ikon tombol tata letak = Minimize) | `08-fill` |
| 9 | **Mengapung** (420×480, radius 14, bayangan, baris tab = pegangan geser, pegangan ubah ukuran di sudut) | `09-mengapung` |
| 10 | **Open in window**: jendela OS (bilah judul, Keep on top, minimize, tutup = kembali ke panel), composer varian side + "Send to main chat" | `10-jendela-os` |

## Beda dengan Works sekarang (`apps/ui`)
1. **Tinggi panel atas/bawah:** mockup 300 px; Works `DEFAULT_LAYOUT.height` = 320 (`lib/side-chat/layout.ts`). Nilai mockup dipilih agar menu masih muat di atas composer; perlu diputuskan (pertanyaan 1).
2. **Indikator menu:** mockup memberi ikon di tiap item + centang di kanan; Works memakai `DropdownMenuRadioItem` (titik `Circle` di kiri, `pl-8`, lalu ikon `icon-md`). Isi item identik (Left/Right/Top/Bottom, Fill/Split/Float).
3. **Item "Open in window":** baru; belum ada di `side-chat-layout-menu.tsx` (L5.5, memakai IPC L1.6).
4. **Expand:** Works sama (hanya kiri/kanan, 380 ↔ 640). Ikon mockup: `arrow-bar-left`/`arrow-bar-right` (padanan Lucide `ArrowLeftToLine`/`ArrowRightToLine`).
5. **Ikon tombol tata letak:** mockup `arrows-maximize` (Fill: `arrows-minimize`) = Lucide `Maximize2`/`Minimize2`, sama dengan Works.
6. **Menu pada panel bawah** membuka ke atas (Works memakai Radix dengan deteksi tabrakan otomatis; sama hasilnya).
7. **Teks:** semua label menu sudah ada di i18n (`bot.sideChat*`); hanya "Open in window" dan Keep on top yang baru.

## Pertanyaan untuk pemilik (pilihan ganda, rekomendasi pertama)
1. **Tinggi panel atas/bawah:** (A) 320 px seperti Works *(rekomendasi: tanpa perubahan perilaku)*; (B) 300 px seperti mockup.
2. **Letak centang menu:** (A) centang di kanan seperti mockup *(rekomendasi: ikon + label tetap rata kiri)*; (B) titik di kiri seperti Works sekarang.
3. **Jendela OS:** (A) satu tab per jendela, tombol Keep on top di bilah judul *(rekomendasi: sesuai rencana L5.5)*; (B) jendela memuat semua tab.
4. **Open in window saat panel Fill atau Mengapung:** (A) item tetap ada *(rekomendasi)*; (B) hanya di posisi Split.

## Belum/Tidak dicek
- Interaksi nyata di Electron dan jendela OS sungguhan (bilah judul native, Keep on top); jendela OS hanya digambar sebagai bingkai di dalam kanvas.
- Lebar selain 1100 px (perilaku overlay lebar sempit 5.8a tetap seperti seksi `side-chat`); tab penuh banyak (batas jumlah tab) dan scrollbar tipis panel.
- Gerak (transisi lebar 250 ms, geser/ubah ukuran jendela mengapung) tidak direkam: PNG statis. Seret/ubah ukuran hanya digambar sebagai pegangan.
- Kontras dinilai visual. Ikon Tabler hanya untuk mockup; padanan Lucide dipilih saat implementasi (apple-design §7).
- Seksi dirender sebagai berkas mandiri identik dengan isi `srcdoc` (diperiksa sama persis); halaman induk utuh tidak dirender. `scripts/mockup-spec.mjs` tidak dijalankan (L0.8).
