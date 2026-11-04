# 14b.19 Kebersihan token desain (menyelesaikan N14b-23)

Rencana implementasi. Asal: temuan **N14b-23** di `docs/status/komparasi/14b-6.md`, diperiksa ulang pada kode `origin/main` setelah PR 229 (2026-11-04). Sub-fase kecil, satu PR, tanpa perubahan backend. Belum ada kode yang diubah.

## 1. Ringkasan dalam bahasa tampilan
Empat perapian pada buku aturan visual Works. Satu di antaranya sudah mengubah tampilan: teks pendukung di composer tampil dengan warna biasa, bukan redup, karena warnanya tidak pernah didefinisikan.

| # | Masalah | Dampak | Prioritas |
|---|---|---|---|
| A | Kelas `text-composer-muted` dipakai tetapi tokennya tidak ada | Teks pendukung tidak redup; hirarki visual composer datar | Tinggi (terlihat pengguna) |
| B | Angka `z-10…z-50` bawaan Tailwind dipakai, bukan skala z Works | Urutan tumpukan menu/dialog/tooltip/lightbox bergantung kebetulan | Sedang (risiko latent) |
| C | Pesan lint radius menyebut 6 px dan 10 px | Pelaksana bisa memakai ukuran yang salah | Rendah |
| D | Komentar `styles.css` menyebut berkas font belum ada | Membingungkan pembaca | Rendah |

## 2. Temuan terverifikasi

### A. `composer-muted`
- `styles.css` hanya mendefinisikan `--color-composer-foreground` (baris 138) dan `--color-composer` (137). **`--color-composer-muted` tidak ada.**
- Bundel CSS hasil build memuat aturan `text-composer-foreground{color:var(--fg)}` tetapi **tidak ada aturan untuk `composer-muted`**; Tailwind tidak menghasilkan CSS untuk kelas yang tokennya tidak ada. Teks mewarisi warna induk.
- Laporan 14b.6 menulis "tes variabel lulus, jadi terdefinisi". **Itu keliru** dan dikoreksi di §4 (E).
- Pemakai: 14 kemunculan di 5 berkas (`chat-composer.tsx`, `chat-mode-picker.tsx`, `chat-side-composer.tsx`, `chat-suggestions.tsx`, dan satu berkas lain; hitung ulang).
- Mengapa tes tidak menangkap: `design-tokens.test.ts:170-182` hanya memeriksa `var(--x)` yang dirujuk tetapi tak terdefinisi, bukan kelas utilitas yang tokennya tak ada.
- Token warna teks redup yang sudah ada: `--color-muted-foreground: var(--muted)` (`styles.css:80`).

### B. Angka z mentah
22 baris di 16 berkas memakai `z-10`, `z-20`, `z-30`, `z-40`, `z-50` (laporan lama menulis 20). Skala resmi `styles.css:148-156`: sticky 10, dropdown 30, sheet 40, modal 50, panel 60, lightbox 90, popover 100, toast 110. Tes `design-tokens.test.ts:206` hanya mencari `z-[…]`.

| Berkas | Sekarang | Peran | Usulan |
|---|---|---|---|
| `app-sidebar.tsx:144` | `z-40` | Backdrop sidebar sempit | `z-(--z-sheet)` |
| `app-sidebar.tsx:151` | `z-50` | Panel sidebar sempit | `z-(--z-sheet)`; urutan di atas backdrop dijaga urutan DOM |
| `chat-image-lightbox.tsx:60` | `z-50` | Lightbox gambar | `z-(--z-lightbox)` |
| `ui/dialog.tsx:25,45` | `z-50` | Overlay dan isi dialog | `z-(--z-modal)` |
| `ui/alert-dialog.tsx:19,37` | `z-50` | Overlay dan isi dialog konfirmasi | `z-(--z-modal)` |
| `ui/dropdown-menu.tsx:49,66` | `z-50` | Menu | `z-(--z-popover)` (sejajar `ui/popover.tsx`) |
| `ui/tooltip.tsx:23` | `z-50` | Tooltip | `z-(--z-popover)` |
| `routes/__root.tsx:63` | `focus:z-50` | Tautan lompat | `focus:z-(--z-toast)` |
| `chat-dropzone.tsx:73` | `z-30` | Lapisan seret-lepas | `z-(--z-dropdown)` |
| `panel-resize-handle.tsx:46` | `z-30` | Pegangan ubah lebar | periksa; usulan `z-(--z-dropdown)` |
| `side-chat-layout.tsx:199` | angka mentah | Pegangan ubah ukuran | periksa; usulan tetap sama dengan di atas |
| `chat-dock.tsx:33` | `z-20` | Dock bawah chat | tidak ada token 20; usulan `z-(--z-sticky)`, **uji** |
| `chat-artifact-diagram.tsx:567` | `z-10` | Tombol melayang di blok | `z-(--z-sticky)` |
| `chat-office-preview.tsx:72` | `z-10` | Header tabel lengket | `z-(--z-sticky)` |
| `chat-response-toc.tsx:86` | `md:z-10` | Daftar isi lengket | `md:z-(--z-sticky)` |
| `routes/chat.tsx:732` | `z-10` | Wadah isi chat | `z-(--z-sticky)` |
| `chat-image-gallery.tsx:48` | angka mentah | Kartu gambar | periksa; usulan `z-(--z-sticky)` atau tanpa z |

Tabel usulan; pelaksana memeriksa baris yang bertanda "periksa" dan **tiap perubahan angka (mis. 20→10, 50→90/100) diuji tampilan tumpukannya** (§5).

### C. Pesan lint radius
`eslint.config.js:37` menyebut "rounded-md 6px kontrol, rounded-lg 10px kartu". Token sebenarnya (`styles.css:63-70`): `rounded-xs` 2, `-sm` 4, `-md` 8, `-lg` 12, `-xl` 12, `-2xl` 16 px.

### D. Komentar basi
`styles.css:21-22` menyebut "sebelum berkas ada, tumpukan `--font-serif` jatuh ke serif sistem". `public/fonts/source-serif-4.woff2` sudah ada (bersama `LICENSE-SourceSerif4.txt`).

## 3. Irisan

### 19a Warna redup composer (A)
| Perubahan | Berkas | Tes |
|---|---|---|
| Definisikan `--color-composer-muted` dan nilainya untuk terang dan gelap. Usulan awal: `var(--muted)` (sama dengan `muted-foreground`). **Keputusan visual** di sapuan terang/gelap: bila kontras terhadap latar composer < 4.5:1 (teks kecil) pakai nilai yang lolos | `styles.css` | `design-tokens.test.ts`: kontras token terhadap `--color-composer` ≥ 4.5:1 di kedua tema |
| Pemeriksa baru: setiap utilitas warna kustom `text-composer-*`, `bg-composer-*`, `border-composer-*` yang dipakai di `src` harus punya `--color-composer-*` di `styles.css`. Bila pola umum terlalu berisik, batasi pada awalan token Works (`composer-`, `send-`, `surface-`) | `design-tokens.test.ts` | **Mutasi tangan:** hapus token `composer-muted`; tes harus merah |

### 19b Skala z (B)
| Perubahan | Berkas | Tes |
|---|---|---|
| Ganti 22 pemakaian dengan `z-(--z-nama)` sesuai tabel | 16 berkas di §2B | Typecheck, tes komponen terkait |
| Perluas tes skala z: `z-<angka>` (juga dengan awalan varian seperti `md:` dan `focus:`) di `src` dilarang selain pengecualian tertulis | `design-tokens.test.ts` | **Mutasi tangan:** sisipkan satu `z-50` lalu `md:z-10`; tes harus merah |
| Lint: tambah aturan `no-restricted-syntax` untuk `\bz-\d+\b` (pola yang sama dengan aturan `rounded-[` di `eslint.config.js:36`) | `eslint.config.js` | `npm run lint` |

### 19c Teks dan dokumen (C, D)
| Perubahan | Berkas |
|---|---|
| Pesan lint radius diubah menjadi: "rounded-md 8px kontrol, rounded-lg 12px kartu, rounded-xl 12px popover, rounded-2xl 16px composer/bubble" | `eslint.config.js:37` |
| Komentar font diperbarui: berkas sudah ada, hapus kalimat "sebelum berkas ada" | `styles.css:21-22` |
| Tes yang menegaskan pesan radius cocok dengan token (bila gerbang ringan memungkinkan), supaya tidak melenceng lagi | `design-tokens.test.ts` |

### 19e Ukur kontras dari warna yang dirender (T6-8)
Asal: `docs/status/laporan-uji-14b-16-2-5-6.md` baris T6-8. Skrip audit kontras tema gelap dari sesi uji tidak terurai warna `oklab()` (rasio palsu 1,13 pada chip chat) dan tidak ada di repo. Penjaga yang ada, `design-tokens.test.ts` (`contrast()` baris 47, `contrastOnTint()` baris 111), menghitung dari **nilai token** di `styles.css`, bukan dari warna yang tampil; ia tidak menangkap kelas tanpa token (kasus A) atau warna hasil transparansi.

| Perubahan | Berkas | Tes |
|---|---|---|
| Skenario sapuan `kontras-render`: tiap elemen teks yang terlihat dibaca `color` dan latar efektifnya dari DOM, **dinormalkan ke sRGB lewat canvas** (menangani `oklab()`, `color-mix()`, `rgb()` beralfa), lalu rasio kontras dihitung. Elemen bertransparansi: latar efektif dikomposisikan dari leluhur sampai warna solid | `apps/desktop/test/ui-sweep-scenarios.mjs` | Dijalankan di terang dan gelap pada layar utama (chat, Settings, Tasks, Knowledge); ambang 4.5:1 teks normal, 3:1 teks besar dan ikon |
| Daftar pengecualian tertulis dan beralasan (`--tw-prose-*`, teks nonaktif, dekoratif) di `ui-sweep-known.json` | `apps/desktop/test/ui-sweep-known.json` | Pengecualian baru harus disertai alasan |
| Uji alat sendiri: elemen uji dengan warna `oklab()` yang rasionya diketahui menghasilkan rasio benar; kasus `composer-muted` tanpa token menghasilkan temuan | skrip sapuan | **Mutasi tangan:** cabut token `composer-muted`; skenario harus melaporkan kontras rendah |

Batas: alat ini mengukur, bukan gerbang CI, sampai dua kali jalan berturut-turut stabil di mesin pemilik (memperhitungkan A-1 di laporan uji: jendela Electron tak terlihat memperlambat rAF). Setelah stabil, jadikan bagian `npm run test:ui-sweep`.

### 19d Penutup dokumen
Koreksi daftar temuan lama dari laporan uji 2026-11-03: **T6-6 sudah selesai** (chip filter kanal 21 → 28 px, PR `fase-14b-qf-kontras-esc`), tinggal dicoret; T6-7 dipindah ke 14b.17 (irisan 17f); T6-8 dikerjakan di 19e.

Koreksi laporan `komparasi/14b-6.md`: baris (d) "terdefinisi" → "tidak terdefinisi, kelas tidak berefek"; angka 20 → 22 baris di 16 berkas. Tutup N14b-23 di laporan, `rencana-14b.md`, dan `status/fase-14b.md`; tutup N14b-23 (baris 14b.19 di `rencana-14b.md` dan PLAN sudah ada).

## 4. Pengerjaan
Satu cabang `fase-14b-19-kebersihan-token` dari `origin/main`, satu PR. Tidak menyentuh backend, jadi `run_offline_tests.py` tidak wajib kecuali ada kontrak yang berubah. Commit memakai `git -c user.name="RAFI RAHARJA" commit`. Dikerjakan di Sonnet. Berhenti di PR untuk tinjauan pemilik; merge hanya dengan izin dan CI hijau.

(E) Koreksi laporan: lihat 19d.

## 5. Verifikasi
1. `cd apps/ui && npm run typecheck && npm run lint && npm test && npm run build`.
2. **Bukti A:** sebelum dan sesudah, ukur `getComputedStyle(...).color` pada teks `text-composer-muted` di Electron nyata, terang dan gelap, dan tampilkan tangkapan layar berdampingan (composer, label mode, ikon ↵, saran). Warna sesudah harus berbeda dari warna teks utama.
3. **Bukti B (tumpukan):** uji interaksi di Electron nyata, terang dan gelap, skala 125%:
   - buka dialog Settings lalu menu dropdown dan tooltip di dalamnya: menu di atas dialog, tidak terpotong;
   - lightbox gambar di atas dock dan panel;
   - sidebar sempit (< 900 px): backdrop di bawah panel, panel di atas isi;
   - seret berkas ke chat: lapisan dropzone di atas isi tetapi di bawah dialog;
   - ubah lebar side chat: pegangan tetap bisa diraih dan tidak tertimpa dock.
4. Sapuan `ui-sweep-scenarios.mjs`: tidak ada kegagalan baru.
5. `rg '\bz-\d+\b' apps/ui/src` tidak menemukan apa pun (kecuali pengecualian tertulis).

## 6. Risiko
- Mengubah angka z (mis. 20→10, 50→90/100) dapat mengubah urutan tumpuk pada kasus yang tidak tercakup uji; karena itu uji interaksi §5.3 wajib dan tiap baris "periksa" diselesaikan sebelum diubah.
- Warna `composer-muted` mengubah tampilan yang sekarang sudah terbiasa dilihat pemilik (teks pendukung jadi lebih redup). Tangkapan sebelum/sesudah disertakan di PR untuk persetujuan visual.
- Pemeriksa token yang terlalu luas menghasilkan positif palsu; mulai dari awalan token Works dan perluas bertahap.

## 7. Selesai bila
- `--color-composer-muted` terdefinisi; kontrasnya lolos; pemeriksa token merah bila token dicabut.
- Tidak ada `z-<angka>` di `src`; tes dan lint menjaganya.
- Pesan lint radius dan komentar font benar.
- Tangkapan layar sebelum dan sesudah untuk A dan hasil uji tumpukan untuk B terlampir.
- N14b-23 ditutup di laporan 14b.6, `rencana-14b.md`, dan `status/fase-14b.md`.
