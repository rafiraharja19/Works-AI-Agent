# Audit palet Tasku light (P27, langkah 1)

Sumber (baca saja): `D:\VSCode\TaskuBuddyWebDevelopment\tasku-buddy-frontend\src\styles.css` (blok `:root[data-theme="light"]`, baris 197–267; kontras tinggi baris 283–319) dan `components.json`. Tidak ada yang ditulis, dijalankan, atau dibuka selain berkas tema. Pratinjau: [pratinjau.html](pratinjau.html), [pratinjau.png](pratinjau.png) (Chrome headless, bukan Electron). Rasio WCAG dihitung dengan skrip lokal.

## 1. Inventaris mode light TasKU ("Warm Beige & Terracotta")
| Peran | Variabel Tasku | Nilai |
|---|---|---|
| Latar halaman | `--bg` | `#f3ecdc` |
| Permukaan / sidebar riwayat (`bg-card`) | `--bg-elev`, `--card`, `--bg-elev-2` | `#faf3e1`, `#fffaee`, `#fffaee` |
| Teks utama / dim / sekunder | `--fg`, `--fg-dim`, `--muted` | `#1a1610`, `#3d362b`, `#6b6358` |
| Garis | `--border`, `--border-strong`, `--border-emphasis` | `rgba(26,22,16,.12)`, `rgba(26,22,16,.24)`, `#857e71` |
| Aksen / link / tombol | `--accent`, `--accent-link`, `--accent-foreground` | `#c2410c`, `#c2410c`, `#ffffff` |
| Aksen kedua (teal) | `--accent-2` | `#0e7490` (Works melarang aksen kedua, §1) |
| Fokus / seleksi | `:focus-visible` outline 2px `--accent`; `::selection` aksen 30% | `--accent-glow` `rgba(194,65,12,.2)` |
| Sukses | `--status-success(-text)`, bg | `#15803d`, `#166534`, 12% |
| Peringatan | `--status-warning(-text)` | `#a16207`, `#854d0e`, 12% |
| Bahaya | `--status-danger`, `--destructive(-text)` | `#b91c1c`, 12% |
| Info | `--status-info(-text)` | `#0e7490`, `#155e75`, 12% |
| Kode | `--code-bg` / `--code-fg` | `#1a1610` / `#f3ecdc` |
| Grafik 1–5 | `--chart-*` | `#2a78d6 #eb6834 #1baf7a #eda100 #e87ba4` |
| Nonaktif | `--disabled-fg/bg` | `#6b6358` / `#efe6d2` |
| Kategori (tugas, ujian, dst.) | `--cat-*` | 5 warna khusus domain TasKU, tidak relevan untuk Works |
| Font | `--font-sans/display/mono` | Inter / **Fraunces** (heading, serif) / JetBrains Mono; tombol dan tag mono huruf kapital |
| Radius | `--radius-*` | 2/4/6/8/12/16 px; tombol, kartu, tag 4 px |
| Bayangan | tidak ada token; kartu hover `0 20px 40px -20px rgba(0,0,0,.45)`, tombol hover `0 8px 24px rgba(0,0,0,.25)` | efek angkat (Works melarang) |
| Dekorasi | grid, titik melayang, glow mouse, kilap tombol, kursor kedip | Works melarang (§1); **tidak** diimpor |

## 2. Peta token Works (`apps/ui/src/styles.css`) → Tasku
Usulan blok `:root[data-theme="tasku-light"]`, struktur sama dengan blok light.
| Token Works | Nilai usulan | Sumber / catatan |
|---|---|---|
| `--bg` | `#f3ecdc` | Tasku `--bg` |
| `--bg-elev` (sidebar, composer) | `#faf3e1` | Tasku `--bg-elev` |
| `--bg-elev-2` | `#fffaee` | Tasku `--bg-elev-2` (hover/kontrol) |
| `--card` | `#fffaee` | Tasku `--card` |
| `--grouped-bg` / `--grouped-card` | `#f3ecdc` / `#fffaee` | Tasku tak punya grouped; turunan dari `--bg`/`--card` (kartu lebih terang dari latar, seperti Light Apple) |
| `--fg` | `#1a1610` | Tasku |
| `--muted` | `#6b6358` | Tasku (Works pakai alpha; di sini hex) |
| `--tertiary` | `rgba(26,22,16,.3)` | **tanpa padanan**, turunan dari `--fg` 30% (dekorasi saja) |
| `--border` / `--border-strong` / `--border-emphasis` | `rgba(26,22,16,.12)` / `.24` / `#857e71` | Tasku |
| `--accent` | `#c2410c` | Tasku (fokus, seleksi, ikon aktif) |
| `--accent-link` | **`#a8360a`** (usulan) | Tasku `#c2410c` gagal AA di latar (lihat §3) |
| `--accent-foreground` | `#ffffff` | Tasku |
| `--accent-rgb` | `194, 65, 12` | Tasku |
| `--primary` / `--primary-foreground` | `#c2410c` / `#ffffff` | Tasku `--accent`; putih 5,18:1 |
| `--destructive` / `-text` | `#b91c1c` / `#b91c1c` | Tasku |
| `--status-success/-text/-bg` | `#15803d` / `#166534` / `rgba(21,128,61,.12)` | Tasku |
| `--status-warning/-text/-bg` | `#a16207` / `#854d0e` / `rgba(161,98,7,.12)` | Tasku |
| `--status-danger/-text/-bg` | `#b91c1c` / `#b91c1c` / `rgba(185,28,28,.12)` | Tasku |
| `--status-info/-text/-bg` | `#0e7490` / `#155e75` / `rgba(14,116,144,.12)` | Tasku |
| `--status-pro-*` | `rgba(126,34,206,.12)` / `#7e22ce` / `#7e22ce` | Tasku `--cat-seminar-*` (ungu) |
| `--switch-on` / `--switch-off` / `--switch-knob` | `var(--accent)` / `#86868b` / `#ffffff` | off tanpa padanan, pakai nilai Works (3,08:1 di `--bg`) |
| `--chart-1…5` | `#2a78d6 #eb6834 #1baf7a #eda100 #e87ba4` | Tasku |
| `--disabled-fg/bg` | `#6b6358` / `#efe6d2` | Tasku |
| `--code-bg` / `--code-fg` | `#1a1610` / `#f3ecdc` | Tasku |
| `--overlay` | `rgba(0,0,0,.5)` | Tasku |
| `--paper`, `--scrim` | `#ffffff`, `#000000` | tetap (QR, video) |
| Kontras tinggi (`data-contrast="more"`) | `--muted #3d362b`, `--accent #8f2f09`, `--accent-link #8f2f09`, `--border #665e52`, `--border-strong #4e473c`, `--border-emphasis #2d281f` | Tasku baris 283–293 |

Tanpa padanan / di luar peta: Fraunces, radius 4 px, `--accent-2`, `--cat-*`, efek dekoratif. Tema ini hanya mengubah nilai token, bukan komponen; `design-tokens.test.ts` perlu pasangan tema baru.

## 3. Kontras (WCAG AA: teks 4,5:1; komponen 3:1)
| Pasangan | Rasio | Hasil |
|---|---|---|
| fg / bg, card, bg-elev | 15,30 / 17,29 / 16,27 | lolos |
| muted / bg, bg-elev, card | 5,02 / 5,34 / 5,68 | lolos |
| **accent-link Tasku `#c2410c` / bg** | **4,40** | **gagal** (lolos di card 4,97) |
| **accent `#c2410c` teks di tint 12% (`bg-accent/12`)** | **3,73** | **gagal** |
| putih / `#c2410c` (tombol primary) | 5,18 | lolos |
| accent `#c2410c` / bg (cincin fokus, komponen) | 4,40 | lolos (≥3) |
| status text di bg: success / warning / danger / info | 6,06 / 5,82 / 5,50 / 6,17 | lolos |
| status text di badge tint 12%: success / warning / **danger** / info | 5,20 / 5,02 / 4,53 / 5,30 | lolos (danger tipis) |
| putih / destructive `#b91c1c` | 6,47 | lolos |
| border-emphasis `#857e71` / bg, card | 3,42 / 3,86 | lolos (≥3) |
| switch-off `#86868b` / bg; putih / switch-off | 3,08; 3,62 | lolos |
| disabled-fg / disabled-bg | 4,76 | lolos |
| tertiary (30%) / bg | 1,70 | dekorasi saja (aturan Works sama) |
| **Usulan `--accent-link #a8360a`** / bg, card, tint 12% | 5,58 / 6,31 / 4,66 | lolos semua; putih di atasnya 6,57 |

Kesimpulan: hanya teks/link aksen yang gagal. Solusi: `--accent-link` lebih gelap (`#a8360a`), sementara `--accent` dan `--primary` tetap `#c2410c`. Selisih visual kecil (tetap terakota).

## 4. Pertanyaan visual untuk pemilik (rekomendasi pertama)
1. **Warna teks link/aksen.** (a) `#a8360a`, lolos AA di semua latar (rekomendasi); (b) `#c2410c` persis Tasku, gagal AA di latar halaman (4,40:1) dan di tint (3,73:1); (c) `#9a3412`, lebih gelap lagi (6,21:1).
2. **Latar sidebar.** (a) `#faf3e1`, sidebar lebih terang dari latar (rekomendasi); (b) `#fffaee` seperti Tasku (`bg-card`, paling terang); (c) sama dengan latar `#f3ecdc` dengan garis pemisah.
3. **Kartu Settings/Tasks (grouped).** (a) kartu `#fffaee` di latar `#f3ecdc` (rekomendasi, mirip Light Apple); (b) kartu `#faf3e1`; (c) kartu rata tanpa beda latar, hanya garis.
4. **Font.** (a) tetap Inter + Source Serif untuk jawaban (rekomendasi, konsisten Works); (b) heading Fraunces seperti Tasku (tambah aset font; serif di heading melanggar §2.3); (c) Fraunces juga untuk jawaban.
5. **Radius.** (a) tetap 8/12/16 Works (rekomendasi); (b) 4 px seperti Tasku.
6. **Aksen kedua teal `#0e7490`.** (a) tidak dipakai (aksen tunggal, rekomendasi; status info tetap teal lewat `--status-info`); (b) dipakai juga sebagai aksen sekunder.
7. **Kontras tinggi.** (a) ikut turunan Tasku (rekomendasi); (b) tanpa varian untuk tema ini.
8. **Perilaku System.** (a) System tetap memilih Light atau Dark Apple; Tasku light hanya bila dipilih manual (rekomendasi); (b) System memilih Tasku light bila OS terang.
9. **Nama di UI.** (a) "Tasku light" (rekomendasi); (b) "Warm light".

## 5. Catatan implementasi (setelah jawaban)
- Atribut `data-theme="tasku-light"`; semua selektor `:not([data-theme="light"])`, `@custom-variant dark`, dan blok kontras tinggi di `styles.css` perlu diperiksa agar tema ini diperlakukan sebagai terang.
- Tambah pasangan §3 ke `design-tokens.test.ts`; uji Electron terang + gelap + Tasku light sesuai aturan pemilik.
