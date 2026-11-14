# Laporan 14b-L L0.7: mockup dialog Export

Seksi baru `export` di [docs/design/mockup-14b.html](../../../design/mockup-14b.html) (tautan di daftar isi). Tanpa kode aplikasi. Render: Google Chrome headless (bukan Electron), 1100×700, terang + gelap. Kerangka (sidebar, toolbar, kolom 768 px, composer radius 20) sama dengan L0.1/L0.4; dialog memakai pola modal Configure L0.2 (radius 16, lebar 480 px, judul 15/600, kalimat 12 px, footer Cancel + Download).

## Keadaan dan berkas (sufiks `-light.png` / `-dark.png`)
| # | Keadaan | Berkas |
|---|---|---|
| 1 | Bawaan: Markdown dipilih, "Use chapters as headings" tercentang, "All messages (12)" | `01-markdown` |
| 2 | PDF dipilih | `02-pdf` |
| 3 | HTML dipilih | `03-html` |
| 4 | Percakapan tanpa chapter: kotak centang nonaktif + "This chat has no pinned chapters yet." | `04-tanpa-chapters` |
| 5 | Rentang pesan: "Selected range" + "From message 3 to 8 of 12" | `05-rentang` |
| 6 | Mengekspor: tombol nonaktif, Download → spinner "Exporting…" | `06-mengekspor` |
| 7 | Gagal: kartu peringatan L0.4 di atas daftar format ("Couldn't create the file. Try again, or pick another format.") | `07-gagal` |

Struktur dialog: judul "Export chat", kalimat "Download “Plan the week” as a file. Nothing leaves your computer."; kelompok **Format** (3 baris radio: ikon, nama, deskripsi 12 px, pil ekstensi); kotak centang **Use chapters as headings** (+ keterangan); kelompok **Messages** (All / Selected range, dua kolom angka muncul hanya pada Selected range); footer Cancel + Download (primer).

## Beda dengan Works sekarang (`apps/ui`)
1. Works (`chat-export-dialog.tsx`, `max-w-md`): hanya **Markdown dan Plain text**; tanpa PDF/HTML, tanpa chapters, tanpa rentang. Mockup: Markdown/PDF/HTML.
2. Works memakai radio polos berbingkai; mockup menambah ikon, deskripsi satu baris, dan pil ekstensi.
3. Mockup menambah kotak centang chapters dan rentang pesan (kebutuhan L3.15, `lib/chat-export.ts`).
4. Mockup menambah keadaan gagal (kartu L0.4) dan keterangan "Nothing leaves your computer."; Works tidak punya keduanya.
5. Lebar: Works `max-w-md` (448 px) pada `DialogContent` p-6 radius lg; mockup 480 px radius 16 (pola Configure L0.2).

## Pertanyaan untuk pemilik (pilihan pertama = rekomendasi)
1. **Plain text** (ada di Works sekarang): (a) dihapus, Markdown cukup (rekomendasi, sesuai rencana L0.7); (b) dipertahankan sebagai opsi keempat.
2. **Chapters tanpa chapter:** (a) kotak centang tampil nonaktif + keterangan (rekomendasi, gambar 04); (b) kotak centang disembunyikan.
3. **Bawaan "Use chapters as headings":** (a) tercentang bila ada chapter (rekomendasi); (b) tidak tercentang.
4. **Rentang pesan:** (a) dua kolom angka "From message … to … of N" (rekomendasi, gambar 05); (b) pilih pesan dengan kotak centang di transkrip (butuh mode pilih di L3.15, lebih besar).
5. **Format bawaan:** (a) Markdown (rekomendasi); (b) ingat pilihan terakhir.
6. **Teks baru** (semua dalam bahasa Inggris, belum disetujui): "Export chat", "Download “Plan the week” as a file. Nothing leaves your computer.", deskripsi tiga format, "Use chapters as headings", "Pinned chapters become headings in the file.", "This chat has no pinned chapters yet.", "All messages (12)", "Selected range", "From message … to … of 12", "Exporting…", "Couldn't create the file. Try again, or pick another format."

## Belum/Tidak dicek
- Interaksi nyata di Electron; lebar selain 1100 px; kontras hanya dinilai visual.
- Gerak (putaran spinner, buka/tutup dialog) tidak direkam: PNG statis (animasi dimatikan).
- Tombol `.ctl` dan penyatuan lewat iframe `srcdoc` diperiksa dengan render berkas mandiri yang identik; seksi tidak dirender di halaman induk utuh.
- Fokus, urutan Tab, dan validasi kolom rentang (mis. dari > sampai, di luar 1–N) tidak digambar.
- Format PDF/HTML nyata (isi, gaya, pustaka pembuat PDF) bukan bagian mockup; keputusan di L3.15.
- Ikon Tabler hanya untuk mockup; padanan Lucide dipilih saat implementasi (apple-design §7).
- `scripts/mockup-spec.mjs` tidak dijalankan (L0.8). Seksi L0.5/L0.6 belum ada di `main` saat dikerjakan; bentrok daftar isi diselesaikan saat rebase.
