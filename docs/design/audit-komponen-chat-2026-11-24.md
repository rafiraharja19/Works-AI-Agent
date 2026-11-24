# Audit 26 komponen chat terhadap works-design.md (2026-11-24)

Permintaan pemilik 2026-11-24 (sebelum merge PR 749): audit komponen di bawah, desain ulang satu per satu sesuai [works-design.md](works-design.md), pemilik menyetujui satu per satu, lalu lebur ke [rencana-fase-25-34.md](rencana-fase-25-34.md).

Cara audit (hanya baca, `main` pada merge PR 750): pindai otomatis per berkas (hex, `text-[Npx]`, `rounded-[`, bayangan, tebal, `<button>` mentah, palet mentah, `transition-all`, kapital) lalu baca kelas dan struktur JSX tiap komponen. Pindai otomatis bersih hampir di semua berkas (token aplikasi sudah dipakai); penyimpangan ada di **struktur, radius, skala huruf, warna turunan, dan tombol buatan sendiri**.

Peta token aplikasi → skala works-design §3: `text-caption` 11 (meta) · `text-footnote` 12 (hint) · `text-callout` 13 (control) · `text-body` 14 (base) · `text-headline` 15 (title) · `text-title` 20 (pane) · `text-large-title` 26 (display). Radius: `rounded-md` / `rounded-control` 8, `rounded-lg` / `rounded-xl` 12, `rounded-2xl` 16.

## 1. Temuan lintas komponen

| ID | Temuan | Aturan | Komponen |
|---|---|---|---|
| S1 | Bingkai `ChatBlock` (`chat-block.tsx`): padding 16 px rata, judul 14/600, isi menempel tanpa garis rambut. Kartu works-design: kepala `10px 14px`, judul 15/600, catatan 12, isi dipisah garis rambut 0,5 px | §4, §8 Card | semua kartu yang memakai `frame()` |
| S2 | Kotak bersarang: isi memakai kotak berbatas atau berlatar di dalam kartu (tile KPI, baris status, kartu opsi, kartu rekomendasi, kartu carousel `rounded-2xl p-5`, hasil kuis, item aksi, catatan resep). Works: kartu datar, baris dipisah garis rambut | §1.1, §8 Row | kpi, status, options, recommendation, carousel, quiz, action, recipe, calc |
| S3 | Radius di luar peran: `rounded-2xl` (16) untuk kartu isi, dialog layar penuh diagram, dan saran; `rounded-xl` (12) untuk tombol dan input di saran; `rounded-md` 6 untuk tombol dan input kalkulator. Works: kontrol 8, kartu/dialog/popover 12, 16 hanya composer | §4 | carousel, diagram, suggestions, calc, calc-tools, quiz |
| S4 | Tombol dibentuk sendiri lewat `UnstyledButton` + kelas (Visit, Copy, navigasi carousel, opsi kuis, tab dokumen kantor, navigasi lightbox, saran, kirim jawaban). Works: komponen `Button` (secondary/primary/plain), maksimal satu primary | §8 Button, §13.11 | featured, image, carousel, recommendation, quiz, office-preview, lightbox, suggestions, calc |
| S5 | Skala huruf: `text-large-title` 26 untuk skor kuis, `text-title` 20 untuk nilai KPI, judul kartu carousel, dan hitungan "+N" galeri; `font-display` di judul isi. Works: judul kartu 15, angka besar perlu keputusan (lihat K-2 di bawah) | §3 | kpi, quiz, carousel, gallery, options, recommendation, diagram |
| S6 | Warna turunan opasitas (`bg-surface-2/50`, `/30`, `/40`, `bg-accent/10`, `border-accent/30`, `bg-destructive/5`, `bg-status-danger-bg/40`, `bg-background/95`). Works: hanya token §2, status tiga serangkai | §2, §13.3 | comparison, recipe, quiz, action, calc, diagram, lightbox, office-preview |
| S7 | Bayangan pada benda tidak melayang: hover galeri `shadow-popover` | §4 Bayangan | gallery |
| S8 | Progress bar 8 px dan indikator titik 6–8 px tanpa ukuran baku. Works: trek 6 px, teks 12 px | §8 Progress | progress, carousel, recommendation, quiz |
| S9 | Input dan slider buatan sendiri (`h-8 rounded-md border-border`, `<input type=range accent-accent>`). Works: input garis `border-emphasis` radius 8 | §8 Input | calc-tools, parametric-chart, action |
| S10 | Hex cadangan di `chat-office-preview.tsx` (gaya iframe) dan ekspor PNG diagram. Dapat diterima: dipakai di luar DOM aplikasi (iframe terisolasi, kanvas ekspor), tetap membaca token dulu | §2 | office-preview, diagram |

## 2. Temuan per komponen

| # | Komponen | Temuan utama | Usulan arah |
|---|---|---|---|
| 1 | `chat-artifact-featured-card.tsx` | Tautan "Visit" tombol buatan (S4) | Kepala bingkai baru (S1); "Visit" = Button secondary kecil + ikon |
| 2 | `chat-artifact-comparison-card.tsx` | Tabel dalam kotak `rounded-xl`; kepala `bg-surface-2/50` (S6); 12 px semua | Tabel menempel di kartu; kepala kolom 12 `muted`, sel 13, garis rambut |
| 3 | `chat-artifact-kpi-card.tsx` | Tile berbatas di dalam kartu (S2); nilai 20 px (S5) | Sel dipisah garis rambut vertikal, tanpa kotak; ukuran nilai = K-2 |
| 4 | `chat-artifact-progress.tsx` | Trek 8 px (S8); jarak 16 | Trek 6 px, baris `9px 14px` dengan garis rambut |
| 5 | `chat-artifact-parametric-chart.tsx` | Slider native `accent-accent` (S9); legenda 12 | Slider bergaya token (trek 6, kenop 16), label 12 + nilai mono |
| 6 | `chat-artifact-recommendation-carousel.tsx` | Kartu `bg-surface-2 p-4` di dalam kartu (S2); tombol buatan (S4); titik 6 px | Satu item per halaman tanpa kotak dalam; navigasi Button ikon + "N of M" |
| 7 | `chat-image-gallery.tsx` | Hover `shadow-popover` (S7); "+N" 20 px (S5) | Hover garis aksen 2 px, "+N" 15/600 di scrim |
| 8 | `chat-office-preview.tsx` | Tab lembar tombol buatan (S4); kotak berbatas di kartu; hex cadangan iframe (S10, diterima) | Tab = segmented; kotak pratinjau menempel kartu |
| 9 | `code-preview-panel.tsx` | Bar 12 px; teks keterangan `opacity-70` | Bar `min-height 36`, judul 13/500, keterangan 11 `muted` tanpa opasitas |
| 10 | `activity/activity-compact.tsx` | Sudah dekat aturan (13 px abu, chevron, mono) | Samakan dengan Activity stream §8 (ikon 14, chevron ▸/▾, garis anak 0,5 px) |
| 11 | `chat-artifact-carousel.tsx` | Kartu isi `rounded-2xl p-5/6` di kartu (S2, S3); judul 20 `font-display` (S5); tombol buatan (S4) | Isi menempel kartu; judul slide 15/600; navigasi Button + "N of M" |
| 12 | `chat-artifact-document.tsx` | Tiga Button secondary di bar (≤2 aturan baris) | Copy + ⋯ (Download, Open in panel) |
| 13 | `chat-artifact-quiz.tsx` | Skor 26 px dalam kotak (S2, S5); opsi tombol buatan (S4); kotak benar/salah `bg-*/40` (S6) | Opsi = baris bernomor seperti kartu pertanyaan; benar/salah = callout status; skor = K-2 |
| 14 | `chat-artifact-recipe.tsx` | Kotak catatan `bg-surface-2/30` (S6); langkah nomor bulat aksen | Bahan dan langkah sebagai daftar dipisah garis rambut; catatan = callout info |
| 15 | `chat-artifact-chart.tsx` | Legenda tombol buatan; tinggi tetap 256 | Legenda = chip; tombol "Show table" plain |
| 16 | `chat-artifact-status.tsx` | Tiap baris kotak berbatas (S2); titik 10 px | Baris `9px 14px` + garis rambut, status dot 8 px + teks status 13 |
| 17 | `chat-artifact-action.tsx` | Bingkai `border-accent/30` (S6); item kotak (S2); banyak tombol buatan (S4) | Bentuk kartu izin §8 (kepala 15/500, baris item, kaki satu primary) |
| 18 | `chat-artifact-diagram.tsx` | Dialog layar penuh `rounded-2xl` (S3); kotak galat `bg-destructive/5` (S6) | Dialog radius 12; galat = callout bad + Button "Try to fix" |
| 19 | `chat-artifact-options-card.tsx` | Kartu opsi `bg-surface-2 p-4` (S2); `font-display` | Opsi sebagai kolom dipisah garis rambut, judul 15/600 |
| 20 | `chat-artifact-image.tsx` | Tombol unduh buatan (S4) | Gambar radius 8 + Button secondary kecil |
| 21 | `chat-artifact-audio.tsx` | `<audio>` bawaan peramban; transkrip `details` | Tetap pemutar bawaan (aksesibel); bingkai dan transkrip "Show transcript ▸" |
| 22 | `chat-calc.tsx` | Chip hasil `bg-accent/10 border-accent/40` (S6); tombol `rounded-md` (S3, S4); kotak `p-2` bersarang (S2) | Chip = pil `on`; kontrol 8; bagian dipisah garis rambut |
| 23 | `chat-calc-tools.tsx` | Input `h-8 rounded-md border-border` (S9); tabel skenario `bg-accent/10` | Input token; kolom aktif `bg-accent` lembut token |
| 24 | `chat-suggestions.tsx` | Radius 16 dan 12 (S3); tombol buatan (S4) | Popover radius 12 di atas composer, baris bernomor (kbd 20 px) seperti kartu pertanyaan |
| 25 | `chat-image-lightbox.tsx` | Tombol 44 px buatan (S4); latar `bg-background/95` (S6) | Scrim token; IconButton secondary; kaki info 12 |
| 26 | `math-code.tsx` | Hanya pembungkus KaTeX | Tidak ada perubahan visual; dicatat selesai |

## 3. Keputusan yang dibutuhkan

- **K-1 bingkai:** kepala kartu chat mengikuti Card works-design (kepala `10px 14px`, judul 15/600 + jenis 12, isi dipisah garis rambut) untuk semua artefak. Diusulkan.
- **K-2 angka besar:** nilai KPI dan skor kuis. Pilihan: 20/600 (token `pane`, diusulkan) atau 15/600 (`title`).
- **K-3 urutan kerja:** komponen digambar dan disetujui per kelompok kecil; kelompok 1 = bingkai + kartu data sederhana.

## 4. Persetujuan pemilik

| Tanggal | Kelompok | Komponen | Keputusan |
|---|---|---|---|
| 2026-11-24 | 1 | Bingkai semua artefak (K-1), #1 Featured, #2 Comparison, #3 KPI, #4 Progress, #16 Status | Setuju seperti mockup; K-2 = nilai **20/600** (juga skor kuis) |
| 2026-11-24 | 2 | #11 Carousel, #6 Recommendation, #13 Quiz, #12 Document | Setuju seperti mockup |
| 2026-11-24 | 2 | #14 Recipe | Setuju seperti mockup |
| 2026-11-24 | 2 | #19 Options | Disetujui sesudah revisi: poin = kotak centang kosong saat kartu dibuat, bisa dicentang pengguna (juga checklist Carousel default kosong) |
| 2026-11-24 | 3 | #15 Chart, #5 Parametric, #18 Diagram, #17 Action, #20 Image, #8 Office preview | Setuju seperti mockup |
| 2026-11-24 | 3 | #21 Audio, #7 Gallery, #25 Lightbox | **Tetap seperti sekarang** (keputusan pemilik; pengecualian dari temuan S6/S7 untuk lightbox dan galeri, tanpa irisan desain ulang) |
| 2026-11-24 | 4 | #22 Calc, #23 Calc tools, #24 Suggestions, #9 Code preview, #10 Activity compact | Setuju seperti mockup; #26 Math tanpa perubahan |

Dilebur ke [rencana-fase-25-34.md](rencana-fase-25-34.md) sebagai **Fase 25b** (rilis 1.12.1, keputusan pemilik 2026-11-24).
