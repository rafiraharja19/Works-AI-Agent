# Rencana implementasi: pengaturan Appearance lanjutan dan Notifications (14b.21, P9)

> Salinan dari PR 211 (`rencana-14b-17.md`) ke main sebagai 14b.21 (K7). Hanya rencana, belum ada kode. Sesi pra-eksekusi wajib: `rencana-pra-eksekusi-14b.md` (PR 211, belum di main).
>
> **Penyesuaian dari salinan asli (sub-phase 9.0):**
> - ID `17a…17l` menjadi `14b.21a…l`. Keputusan K-a…K-i tetap, dan "sub-fase 14b.17" di K-a dibaca sebagai 14b.21.
> - **17j dibuang**: duplikat 14b.12f (jalur notifikasi OS lewat Electron dan penghapusan Web Notification). Catatan: 12f belum tentu menyambungkan kategori baru (menunggu jawaban, latar) ke `desktop:notify`; hal ini dicek di 9.13.
> - **`components/code-surface.tsx` diganti nama `components/code-view.tsx`** (komponen `CodeView`). Alasan: `apps/ui/src/lib/code-surface.ts` sudah ada (konstanta `CODE_TEXT_SIZE` untuk blok kode chat), dan istilah "surface" akan membingungkan dengan dua berkas itu. Semua rujukan di dokumen ini sudah diganti.
> - **17k mengikuti K14**: Notifications berisi preferensi saja. Mockup 0.4 menggambar dua hal yang tidak ada di 17: **jam tenang** (K14 menyebutnya sebagai preferensi) dan **saklar Telegram global** (17 menyatakan tidak ada pengaturan global). Lihat §11 **butuh keputusan pemilik**.

Status: **keputusan K-a…K-g disetujui pemilik 2026-11-02; belum ada kode.** Dibuat 2026-11-02 dari permintaan pemilik (tiga tangkapan layar pengaturan Claude: Appearance, daftar tema kode, Notifications) dan audit kode `fase-14b-16-dock` (b1a40df).
Format irisan mengikuti `rencana-14b.md` §7: **ID | perubahan | berkas | tes | selesai bila.** Aturan kerja §2–§3 (termasuk gerbang kesesuaian mockup 4a) berlaku.

## 1. Permintaan pemilik (diurai)
| # | Permintaan | Sumber |
|---|---|---|
| R1 | Pilihan ukuran font. **Transcript text size** empat tingkat: **Very small 12 / Small 14 / Medium 16 / Large 18 px** (keputusan pemilik, menggantikan 'samakan dengan claude.ai') | foto 1 |
| R2 | **Code font size** (default 13 px), berlaku untuk berkas terbuka, diff, blok kode, output perintah, dan terminal | foto 1 |
| R3 | **Transcript width**: Narrow / Medium / Wide | foto 1 |
| R4 | **Tema kode**: 12 tema terang dan 20 tema gelap (daftar pemilik, §4a), bisa dicari, dengan pratinjau diff; berlaku di **semua** permukaan yang menampilkan kode, masing-masing dengan tema terpilih, nomor baris, highlight baris, warna sintaks, dan komponen visual kode lain | foto 1, 2; pesan pemilik 2026-11-03 |
| R5 | "Setelan lainnya di foto": **Interface font**, **Response font**, **Motion**, **Code font**, Theme berupa tiga ikon | foto 1 |
| R6 | Sub-setelan **Push notifications**, isinya disesuaikan dengan kapabilitas Works | foto 3 |

## 2. Audit kode (fakta, bukan asumsi)
**Appearance sekarang** (`components/settings/appearance-section.tsx`, 50 baris): hanya dua kartu.
- Theme (System/Light/Dark) lewat `lib/theme.ts`; disimpan di `localStorage works.theme`, dipasang sebagai `data-theme` di `<html>`; `public/theme-init.js` memasangnya sebelum CSS agar tidak berkedip (setara `applyTheme`, dijaga `theme.test.ts`). Desktop juga diberi tahu lewat `window.works.desktop.setTheme`.
- "Reading text size" Small/Default/Large lewat `lib/text-size.ts` (`works.textSize` → `data-text-size`); `styles.css:821` hanya menimpa `--chat-body-size` (15 / 16 / 18 px). **Heading, composer, kartu, dan UI lain tidak ikut berubah.**
- Tidak ada pengaturan lebar, font, motion, atau tema kode.

**Lebar transkrip:** kolom pesan `max-w-3xl` (768 px) di `routes/chat.tsx:617`, composer `max-w-[768px]` (`chat-composer.tsx:424`; landing `max-w-2xl`), dock dan strip `max-w-3xl` (`chat-dock.tsx`). Ada 12 kemunculan di berkas chat. Belum ada token bersama. Sapuan UI memakai `data-chat-column`.

**Font:** token `--font-sans/-display` (Inter Variable), `--font-mono` (JetBrains Mono Variable), `--font-serif` (Source Serif 4, berkas lokal sudah ada). Jawaban chat sudah serif (keputusan pemilik D-serif di rencana 14b). `font-mono` dipakai di 45 berkas komponen; hanya sebagian adalah kode.

**Kode dan diff:** `components/prism-light.ts` mendaftarkan ±50 bahasa untuk `PrismLight` (react-syntax-highlighter). Tema **satu**: `oneDark` di-import langsung (`chat-code-block.tsx:41`, dipakai di `:823`); latar dari token `--code-bg` (`#0d0d0f` gelap / `#1c1c1e`). Ukuran kode = konstanta `CODE_TEXT_SIZE`/`BODY_TEXT_SIZE` (`chat-code-block.tsx:93`) yang dioper lewat `fontSize` ke highlighter. `chat-diff-view.tsx` memakai `font-mono text-footnote leading-5` dan warna tambah/hapus sendiri. Pratinjau kode di `chat-file-preview-panel.tsx`, `code-run-panel.tsx`, dan `math-code.tsx` punya gaya sendiri. Tidak ada terminal tertanam; "terminal" dan "command output" = blok output shell (kartu Shell 14b.9b akan menambah satu lagi).

**Motion:** CSS `@media (prefers-reduced-motion)` ada di 3 tempat (`styles.css:551,777,893`); framer-motion memakai `useReducedMotion` per komponen. **Tidak ada** `MotionConfig` di akar, jadi tidak ada satu titik untuk menimpa pilihan sistem.

**Dependensi dibekukan** (PLAN §3.3): tema kode baru harus berupa objek gaya milik repo atau gaya Prism yang sudah ada di `react-syntax-highlighter` (tidak ada paket baru). Gaya bawaan paket (`dist/esm/styles/prism`) mencakup antara lain `oneDark`, `oneLight`, `vscDarkPlus`, `dracula`, `nord`, `nightOwl`, `okaidia`, `solarizedlight`, `ghcolors`, `coldarkDark`, `a11yDark`, `materialDark`. GitHub Dark / Dark Dimmed, Catppuccin, dan Pierre **tidak** ada; bila diminta, dibuat sebagai objek token sendiri.

**Notifikasi sekarang:**
- OS (Electron): `apps/desktop/src/notifications.mjs` membaca `GET /api/notifications/stream` (kanal `desktop`), `main.mjs:349-385` menampilkannya bila `settings.notifications` aktif dan `notifyEvents[event] !== false`. Event yang dikenal hanya empat: **completed, failed, needs_approval, missed**, semuanya milik tugas terjadwal/job (`notifier.py` → tabel `notifications`; kanal `history`, `desktop`, `telegram` dipilih per job).
- UI: toggle ada di **Settings › Desktop** ("Show desktop notifications for scheduled tasks" + empat sub-toggle).
- Jawaban chat selesai: `lib/chat-notifications.ts` memakai Web Notification **hanya bila tab tersembunyi > 5 detik dan izin diberikan**; tidak ada pengaturan, dan ini jalur kedua di samping Electron (sudah dicatat 14b.12f: disatukan lewat Electron).
- Pertanyaan/izin menunggu: hanya lencana (Inbox + `waiting-count.mjs`), **tanpa notifikasi OS**.
- Tidak ada push ke ponsel selain Telegram per job. Works tidak punya akun atau email, jadi bagian "Email notifications" di foto 3 **tidak berlaku**.

## 3. Keputusan (disetujui pemilik 2026-11-02)
| # | Keputusan | Hasil |
|---|---|---|
| K-a | Penempatan: sub-fase **14b.17** setelah 14b.4 dan 14b.10b | **Disetujui** |
| K-b | Transcript text size: **Very small 12 px, Small 14 px, Medium 16 px (bawaan), Large 18 px** | **Ditetapkan pemilik** (angka claude.ai tidak diukur). Migrasi: `works.textSize` lama small(15)→Small, default(16)→Medium, large(18)→Large |
| K-c | Response font: bawaan tetap **Serif**; opsi **Match interface** ditambahkan (bersama Sans dan System) | **Disetujui** |
| K-d | Interface font hanya Default (Inter) / System UI / Serif; **font ramah disleksia ditunda** (butuh berkas font dan izin unduh) | **Disetujui** |
| K-e | Tema kode: **32 tema** sesuai daftar pemilik (12 terang, 20 gelap), semua permukaan kode | **Ditetapkan pemilik 2026-11-03**; cara mewujudkannya = K-h |
| K-h | **Mesin penyorot untuk 32 tema.** A (rekomendasi): tambah **Shiki** (bundel tema dan tata bahasa TextMate; hampir seluruh nama di daftar pemilik adalah tema bawaan Shiki, kecuali Claude Light/Dark yang dibuat sendiri). B: tetap **Prism**, 32 palet ditulis tangan ke objek gaya (tanpa dependensi baru, tetapi 32 palet x ±20 warna, kurang akurat, tiap tema perlu diverifikasi) | **Disetujui pemilik 2026-11-03: pilihan A (Shiki).** Pengecualian atas pembekuan dependensi (PLAN §3.3) hanya untuk `shiki`; dicatat di PLAN saat 14b.17 dimulai. Verifikasi nama tema `pierre-*` dan ukuran paket dilakukan di 14b.21f-1 sebelum menulis kode lain |
| K-f | Preferensi tampilan di `localStorage`; notifikasi OS di `settings.json` desktop | Mengikuti rekomendasi |
| K-g | Kategori notifikasi pada §6; **"Needs your answer or approval" menyala bawaan** | **Disetujui** |
| K-i | **Interface text size** (ukuran teks UI: sidebar, toolbar, menu, Settings, kartu, halaman): tiga tingkat **Small / Default / Large**, bawaan Default. Diterapkan lewat satu atribut `data-ui-size` yang menskalakan token tipografi UI (`--text-*` di `styles.css`) dan token tinggi kontrol; terpisah dari Transcript text size | **Disetujui pemilik 2026-11-03** (usul Opus: tiga tingkat, bukan empat, karena 12 px sudah dekat batas terbaca) |

## 4. Rancangan Appearance
Satu modul **`lib/appearance.ts`** (menggantikan penyebaran `text-size.ts`; `theme.ts` tetap) menyimpan satu objek di `localStorage works.appearance` (JSON, divalidasi, nilai tak dikenal jatuh ke bawaan) dan menerapkannya sebagai **atribut `data-*` di `<html>`** + variabel CSS. `public/theme-init.js` memasang semuanya sebelum CSS (tanpa kilatan; dijaga tes kesetaraan seperti sekarang). Pilihan berlaku langsung tanpa tombol Save (pola 14f: simpan otomatis).

| Setelan | Nilai | Mekanisme | Berlaku untuk |
|---|---|---|---|
| Theme | System / Light / Dark, tampil sebagai tiga ikon (Monitor, Sun, Moon), `aria-label` tiap ikon | `SegmentedControl` varian ikon; logika `theme.ts` tidak berubah | seluruh UI |
| Interface font | Default (Inter) / System UI / Serif | `data-ui-font` → menimpa `--font-sans` dan `--font-display` | UI dan composer |
| Response font | **Serif (bawaan)** / **Match interface** / Sans / System | `data-response-font` → token `--font-response` yang dipakai `chat-markdown.tsx` | isi jawaban |
| Transcript text size | **Very small (12) / Small (14) / Medium (16, bawaan) / Large (18)** | `data-text-size` (`xs`/`sm`/`md`/`lg`) + token `--chat-body-size`; **diperluas:** juga `--chat-body-leading`, ukuran bubble pengguna, dan teks composer mengikuti rasio yang sama (sekarang hanya badan jawaban) | jawaban + bubble + composer |
| Transcript width | Narrow (672) / Medium (768, = sekarang) / Wide (896) | token `--chat-column-max` di `styles.css`; semua `max-w-3xl`/`max-w-[768px]` di kolom pesan, dock, strip, kartu pertanyaan, dan composer diganti `max-w-[var(--chat-column-max)]` (satu-satunya pengecualian lint token: nilai lewat variabel) | kolom chat |
| Motion | System / Reduced / Full | `data-motion`; CSS menyamakan `prefers-reduced-motion` dengan `[data-motion="reduced"]`; `<MotionConfig reducedMotion="user\|always\|never">` di akar (`routes/__root.tsx`) membaca pilihan; loader/animasi memakai token durasi 14b.8 | semua animasi |
| Code theme (terang / gelap) | dropdown bisa dicari (`Combobox` 6c) dengan centang di item aktif, dua kolom: tema dipakai saat UI terang dan saat UI gelap | `lib/code-themes.ts`: peta id → objek gaya Prism + warna latar/gutter/diff; `CodeBlock`, `ChatDiffView`, pratinjau berkas, dan `code-run-panel` membaca tema aktif (menggantikan `oneDark` tetap) | semua blok kode dan diff |
| Code theme preview | dua panel kecil (terang dan gelap) menampilkan potongan `greet()` dengan baris diff hijau/merah seperti foto | komponen `CodePreview` memakai `ChatDiffView` + tema pilihan | pane Appearance |
| Code font | teks bebas (placeholder "JetBrains Mono"), kosong = bawaan | divalidasi (huruf, angka, spasi, `-`, `,`, `"`), dipasang sebagai `--font-code-user` di depan `--font-mono`; tidak ada pemuatan font (hanya yang terpasang di sistem) | blok kode, diff, output perintah |
| Code font size | 11 / 12 / **13 (bawaan)** / 14 / 15 / 16 px | token `--code-font-size` menggantikan `CODE_TEXT_SIZE`/`BODY_TEXT_SIZE` dan `text-footnote` di diff dan output; jalur `fontSize` highlighter membaca token lewat `var()`; deskripsi pane meniru foto ("Applies to open files, diffs, code blocks, command output, and the terminal") | berkas terbuka, diff, blok kode, output perintah, kartu Shell |

Pane memakai kartu bergaya foto: satu daftar baris "label … kontrol di kanan", judul bagian **General** dan **Code**. Semua teks UI Inggris sentence case.

## 4a. Tema kode: daftar, permukaan, dan komponen bersama
**Daftar (dari pemilik).** Terang (12): Claude Light, GitHub Light, GitHub Light High Contrast, Pierre Light, VS Code Light, One Light, Catppuccin Latte, Solarized Light, Vitesse Light, Min Light, Rosé Pine Dawn, Slack Ochin. Gelap (20): Claude Dark, GitHub Dark, GitHub Dark Dimmed, GitHub Dark High Contrast, Pierre Dark, VS Code Dark, One Dark Pro, Dracula, Dracula Soft, Catppuccin Mocha, Nord, Solarized Dark, Vitesse Dark, Min Dark, Monokai, Tokyo Night, Night Owl, Rosé Pine, Ayu Dark, Slack Dark. Dua dropdown terpisah (terang/gelap) seperti foto: tema terang dipakai saat UI terang, tema gelap saat UI gelap. Bawaan: Claude Light dan Claude Dark (**tema buatan Works**, palet dari foto 1; tidak ada di pustaka mana pun). Nama pustaka untuk tema lain bila K-h = A: `github-light`, `github-light-high-contrast`, `pierre-light`, `light-plus`, `one-light`, `catppuccin-latte`, `solarized-light`, `vitesse-light`, `min-light`, `rose-pine-dawn`, `slack-ochin`, `github-dark`, `github-dark-dimmed`, `github-dark-high-contrast`, `pierre-dark`, `dark-plus`, `one-dark-pro`, `dracula`, `dracula-soft`, `catppuccin-mocha`, `nord`, `solarized-dark`, `vitesse-dark`, `min-dark`, `monokai`, `tokyo-night`, `night-owl`, `rose-pine`, `ayu-dark`, `slack-dark`. **Perlu diverifikasi saat implementasi** bahwa versi pustaka yang dipasang memuat `pierre-*` (nama tema belum saya cek di paket; paket belum terpasang).

**Audit permukaan kode** (semua tempat yang menampilkan kode atau teks berformat kode; hasil grep `<pre`, `CodeBlock`, `ChatDiffView` pada `fase-14b-16-dock`):
| Permukaan | Berkas | Keadaan sekarang | Tingkat |
|---|---|---|---|
| Blok kode di chat dan dokumen artifact | `chat-code-block.tsx` (via `chat-markdown.tsx`, `chat-artifact-document.tsx`) | Prism `oneDark` tetap; **sudah punya** nomor baris (toggle per blok), highlight baris (`meta.highlight` dari info string), pencarian, diff sebelum/sesudah, wrap, salin, unduh | 1 |
| Diff | `chat-diff-view.tsx` (kartu izin berdiff, Changes, kartu Edit 9b, `chat-file-changes`) | `font-mono text-footnote`, warna tambah/hapus sendiri, tanpa sintaks, tanpa nomor baris | 1 |
| Detail kartu pertanyaan/izin (kode, perintah, jalur) | `question-card.tsx` `DetailBlock` dan teks kartu lama | `<pre>` polos, tanpa warna sintaks dan nomor baris | 1 |
| Pratinjau berkas (Session rail, chip jalur) | `chat-file-preview-panel.tsx:243` | `<pre>` polos | 1 |
| Output jalankan kode | `code-run-panel.tsx:179` | `<pre>` polos | 1 (bahasa `text`) |
| Output perintah shell dan kartu Shell/Read/Edit | kartu aktivitas 14b.9b *(belum ada)* | direncanakan memakai `<pre>` | 1 (dibangun langsung di atas komponen bersama) |
| Sumber diagram, carousel | `chat-artifact-diagram.tsx:396`, `chat-artifact-carousel.tsx:185` | `<pre>` polos | 1 |
| Skill, katalog, log tugas | `knowledge/skills-tab.tsx`, `catalog-tab.tsx`, `tasks/log-tabs.tsx` | `<pre>` polos | 1 (bahasa `markdown`/`text`) |
| Kode sebaris, `target` satu baris di kartu izin, label monospace di Settings | `chat-markdown.tsx`, `question-card.tsx`, `settings/*` | `font-mono` dan latar sendiri | 2: latar dan warna teks dari tema, tanpa nomor baris |
| Rumus, `explain-rich-text.tsx` | `math-code.tsx`, `explain-rich-text.tsx` | monospace sendiri | 2 |

**Komponen bersama `CodeView`** (`components/code-view.tsx`, *baru*): satu-satunya tempat yang merender kode berblok. Props: `code`, `language`, `lineNumbers?`, `highlightLines?` (nomor atau rentang), `diff?` (`add`/`remove` per baris), `wrap?`, `maxHeight?`, `firstLine?` (nomor baris awal untuk potongan berkas), `focusLine?` (gulir dan sorot, untuk chip `path:baris`), `variant` (`block`, `compact`, `output`). Isinya: latar, warna teks, gutter nomor baris, warna sintaks, sorotan baris, tint diff, seleksi, dan scrollbar, **semuanya dari tema aktif**. `CodeBlock` memakai `CodeView` di dalam header/toolbar/pencarian yang sudah ada (tidak ditulis ulang). Permukaan Tingkat 1 mengganti `<pre>` dengan `CodeView`; sebuah lint **melarang `<pre>` baru di luar `CodeView`** (pengecualian terdaftar untuk teks non-kode).

**Yang dimiliki setiap permukaan Tingkat 1:** (1) tema yang dipilih, (2) nomor baris (setelan global baru **Show line numbers**, bawaan menyala; `CodeBlock` mempertahankan toggle per blok), (3) sorotan baris (info string `{2,4-6}` yang sudah ada, baris diff, baris galat di output, hasil pencarian, `focusLine` dari chip jalur), (4) warna sintaks, (5) komponen visual kode lain: gutter, tint diff, sorotan pencarian, scrollbar tipis, seleksi, serta ukuran dan font kode dari setelan 14b.21e. Bahasa dideteksi dari `language`, ekstensi berkas, atau `detail.language` kartu; tidak dikenal → teks polos dengan tema yang sama.

**Isi satu tema:** `lib/code-themes.ts` mendefinisikan `CodeTheme = { id, label, mode, bg, fg, gutterFg, lineHighlightBg, selectionBg, diffAddBg, diffRemoveBg, searchMatchBg, tokens }`. Bila K-h = A, `tokens` dibaca dari tema Shiki dan hanya `bg/fg/diff/gutter` dihitung; bila B, palet ditulis tangan (±20 warna per tema). Tema dimuat malas (satu tema per mode sekaligus) supaya paket awal kecil. Kontras teks utama ≥ 4,5:1 dan gutter ≥ 3:1 diuji untuk setiap tema; tema yang gagal (mis. komentar redup pada beberapa tema asli) ditandai dan komentarnya dipertegas minimal sampai 3:1.

## 5. Irisan Appearance
| Irisan | ID | Perubahan | Berkas | Tes | Selesai bila |
|---|---|---|---|---|---|
| 14b.21a | R1, R3, R5 | `lib/appearance.ts` (skema, validasi, `applyAppearance`, `getAppearance`), `theme-init.js` memasang `data-*`, token lebar dan font di `styles.css`; migrasi `works.textSize` lama (default→medium) | `lib/appearance.ts`, `public/theme-init.js`, `styles.css`, `lib/text-size.ts` (dihapus) | vitest: nilai tak dikenal → bawaan; kesetaraan `theme-init.js` ↔ `applyAppearance`; migrasi | Atribut terpasang sebelum render pertama |
| 14b.21b | R1 | Ukuran teks Very small 12 / Small 14 / Medium 16 / Large 18 px memengaruhi badan jawaban, leading, bubble, dan composer; menggantikan 15/16/18 | `styles.css`, `chat-composer.tsx`, `chat-user-message.tsx` | vitest atribut; sapuan skenario `text-size` (tidak ada tombol terpotong di Large dan tidak terbaca di Very small, 600–2400 px) | Sapuan nol kegagalan baru |
| 14b.21b2 | K-i | **Interface text size** Small / Default / Large: `lib/ui-size.ts` (`works.uiSize` → `data-ui-size` di `<html>`, diinisialisasi di `public/theme-init.js`), baris di Appearance › General; `styles.css` menimpa `--text-*` dan tinggi kontrol (Small ≈ 0,93×, Large ≈ 1,12×). Target klik tetap ≥ 24 px di Small; teks terkecil (`caption`) tidak turun di bawah 11 px | `lib/ui-size.ts` *(baru)*, `public/theme-init.js`, `styles.css`, `settings/appearance-section.tsx` | vitest atribut + migrasi nilai tak dikenal; sapuan skenario `ui-size` (Small/Large × 600–2400 px × terang/gelap: tanpa teks terpotong, tanpa gulir mendatar, target klik ≥ 24 px, sidebar dan toolbar tidak meluap) | Sapuan nol kegagalan baru |
| 14b.21c | R3 | Ganti semua lebar kolom ke `--chat-column-max` (kolom pesan, dock, strip, composer, kartu); `data-chat-column` tetap | `routes/chat.tsx`, `chat-composer.tsx`, `chat-dock.tsx`, `question-card/*`, `chat-landing-state.tsx` | sapuan `chat-width` (Narrow/Medium/Wide × 600–2400 px, Session rail terbuka): kolom di dalam viewport, tidak ada tumpang tindih | Sapuan lulus; Medium identik dengan sekarang |
| 14b.21d | R5 | Interface font dan Response font; `MotionConfig` + `data-motion` | `styles.css`, `chat-markdown.tsx`, `routes/__root.tsx` | vitest; sapuan `reduced-motion` (animasi mati di Reduced walau OS Full) | Pilihan menimpa pengaturan OS |
| 14b.21e | R2 | `--code-font-size` dan `--font-code-user` menggantikan konstanta; diff, output perintah, pratinjau berkas, dan `code-run-panel` ikut | `chat-code-block.tsx`, `chat-diff-view.tsx`, `chat-file-preview-panel.tsx`, `code-run-panel.tsx`, `math-code.tsx`, kartu Shell (9b) | vitest nilai token; sapuan `code-size` (blok kode lebar dan panjang tidak meluap pada 16 px) | Satu pengaturan mengubah semua permukaan kode |
| 14b.21f-1 | R4 | `lib/code-themes.ts` (skema `CodeTheme`, 32 entri, Claude Light/Dark buatan sendiri) dan mesin penyorot: (K-h=A) `lib/code-highlight.ts` berbasis Shiki, memakai mesin JS bila memungkinkan; atau (K-h=B) 32 palet Prism. Pemuatan malas per tema; setelan `codeThemeLight`/`codeThemeDark` di `lib/appearance.ts` | `lib/code-themes.ts`, `lib/code-highlight.ts`, `package.json` (hanya bila K-h=A dan disetujui), `prism-light.ts` | vitest: setiap tema lengkap, kontras ≥ 4,5:1 (teks) dan ≥ 3:1 (gutter, komentar); tema tak dikenal → bawaan; ukuran paket awal tidak melebihi batas yang disepakati | 32 tema lolos uji kontras |
| 14b.21f-2 | R4 | `CodeView` (nomor baris, sorotan baris, diff, `focusLine`, tema) dan `CodeBlock` memakainya; setelan **Show line numbers** | `components/code-view.tsx`, `chat-code-block.tsx`, `lib/appearance.ts` | vitest: gutter ada bila diaktifkan, rentang sorotan, `focusLine`; sapuan `code-themes` (3 tema x terang/gelap) | Blok kode chat berfungsi sama, tema berganti |
| 14b.21f-3 | R4 | Migrasi semua permukaan Tingkat 1 ke `CodeView` dan Tingkat 2 ke token tema (tabel §4a): kartu pertanyaan/izin (`DetailBlock`, teks lama), `ChatDiffView` (diff dengan sintaks dan nomor baris), pratinjau berkas, output jalankan kode, artifact, skill/katalog/log; lint melarang `<pre>` di luar `CodeView` | permukaan di §4a, `eslint.config.js` | vitest per permukaan (tema aktif, gutter, bahasa); `raw-pre.test.tsx`; sapuan `code-views` memeriksa tiap permukaan dengan seed (kartu izin berkode, diff, berkas, output) pada 3 tema | Tidak ada `<pre>` kode di luar `CodeView` |
| 14b.21f-4 | R4 | Pemilih tema (`Combobox` bisa dicari) dan pratinjau `CodePreview` (potongan `greet()` + diff) memakai `CodeView`; atribusi lisensi tema di `public/` bila diwajibkan | `components/settings/code-theme-picker.tsx`, `public/licenses/` | vitest pemilih; kesesuaian mockup | Pratinjau sama dengan foto 1 dan 2 |
| 14b.21g | R1–R5 | Pane Appearance baru: baris label–kontrol, Theme tiga ikon, dua dropdown tema kode (12 terang, 20 gelap) + `CodePreview`, Show line numbers, ukuran dan lebar, font, motion; pencarian pane (13f) memuat semua label | `appearance-section.tsx`, `components/ui/*` (6c), `lib/settings-index.ts` | `appearance-section.test.tsx` diperluas; kesesuaian mockup (mockup baru `appearance` di `mockup-14b.html`, dibuat lebih dulu sesuai aturan 4a) | Screenshot berdampingan dengan mockup, light dan dark |

## 6. Rancangan Notifications (pane baru "Notifications", desktopOnly)
Kategori dipilih dari **apa yang benar-benar dilakukan Works** (bukan salinan foto yang berorientasi akun Claude):

| Grup | Kategori | Sumber di kode | Keadaan | Bawaan |
|---|---|---|---|---|
| Chat | **Finished responses** (jawaban panjang selesai) | `notifyResponseReady` (Web Notification) / `run_manager` | ada tapi tanpa pengaturan; dipindah ke jalur Electron | menyala, hanya saat jendela tidak aktif |
| Chat | **Needs your answer or approval** (kartu pertanyaan/izin menunggu) | `ask_user_question`, pending tool call; `waiting-count.mjs` | **baru** (hanya lencana sekarang) | menyala |
| Chat | **Background tasks** (`/bg`, delegasi subagen selesai atau gagal) | frame `background_update` (B4d), `subagents.py` | **baru** | menyala |
| Scheduled work | **Task finished / failed / needs approval / missed** | `notifier.py` (empat event yang sudah ada) | ada di Settings › Desktop; **dipindah ke sini** | menyala (sama dengan sekarang) |
| Scheduled work | **Reminders due** | pengingat di Tasks; verifikasi dulu apakah sudah memicu notifikasi desktop | verifikasi di 14b.21h | menyala |
| Inbox | **New items in Inbox** (usulan skill, ringkasan supervisor) | `inbox-page.tsx`, `learning_proposals` | **baru** | mati |
| App | **Update ready** | pembaruan otomatis (`electron-updater`) | verifikasi di 14b.21h | menyala |

Opsi umum di atas daftar: **Show desktop notifications** (induk, = `settings.notifications` sekarang), **Only when Works is in the background** (bawaan menyala; tidak muncul bila jendela sedang fokus), **Play sound** (`silent` pada `Notification`). Teks "Email notifications" dan "Code session" pada foto **tidak dibuat**. Telegram: tetap dipilih per job (kanal `telegram`), tanpa pengaturan global baru; dicatat sebagai calon lanjutan.

**Penyimpanan dan jalur:** `apps/desktop/src/settings.mjs` (`NOTIFY_EVENTS` diperluas dari 4 menjadi: `completed, failed, needs_approval, missed, response_done, needs_answer, background_done, reminder, inbox, update`; kunci baru `notifyOnlyUnfocused`, `notifySound`; `BOOLEAN_KEYS` ikut). Notifikasi dari UI (jawaban selesai, menunggu jawaban, latar) dikirim lewat **satu IPC `desktop:notify`** dari renderer ke proses utama, yang menerapkan aturan yang sama (`notifications`, `notifyEvents`, fokus jendela) lalu memanggil `osNotify`; Web Notification dihapus. Klik notifikasi membuka rute yang sesuai (`showWindow(hash)`: chat dengan `?c=`, Inbox, Tasks).

## 7. Irisan Notifications
| Irisan | ID | Perubahan | Berkas | Tes | Selesai bila |
|---|---|---|---|---|---|
| 14b.21h | R6 | Verifikasi: apakah pengingat dan pembaruan sudah menghasilkan notifikasi; catat hasilnya di status. Perluas `NOTIFY_EVENTS`, kunci baru, dan normalisasi | `apps/desktop/src/settings.mjs`, `units.test.mjs` | `units.test.mjs`: normalisasi menolak kunci asing, bawaan benar, kompatibel dengan `settings.json` lama | Pengaturan lama tetap terbaca |
| 14b.21i | R6 | IPC `desktop:notify` (hanya renderer tepercaya, `assertTrusted`; teks lewat `notificationText`; tidak menerima argumen bebas selain judul, isi, kategori, dan rute dari daftar putih) | `main.mjs`, `preload.cjs`, `lib/desktop-notify.ts` *(baru)* | `units.test.mjs`: kategori mati → tidak tampil; jendela fokus + `notifyOnlyUnfocused` → tidak tampil; rute di luar daftar ditolak. Tinjauan keamanan singkat (IPC baru) | Notifikasi mengikuti pengaturan |
| 14b.21k | R6 | Pane **Notifications** (daftar kategori dengan switch + opsi umum); empat toggle job dipindah dari Settings › Desktop (deep link lama `?section=desktop` tetap ada) | `components/settings/notifications-section.tsx` *(baru)*, `desktop-section.tsx`, `routes/settings.tsx` | `notifications-section.test.tsx`; kesesuaian mockup (mockup baru `notifications`) | Toggle menyimpan otomatis dengan toast |
| 14b.21l | — | Uji manual Electron: notifikasi OS nyata untuk setiap kategori (jawaban selesai saat jendela di tray, izin menunggu, job terjadwal), klik membuka rute benar, Do-not-disturb Windows | — | catatan di PR | Semua kategori teruji |

## 8. Risiko dan batasan
- **Lebar dan ukuran memengaruhi banyak tata letak.** Sapuan UI wajib diperluas dengan matriks pengaturan (K3/K11), kalau tidak regresi tak terlihat. Skenario sapuan `chat-width`, `text-size`, `code-size`, `reduced-motion` ditambahkan di irisan masing-masing, sekaligus **memperbaiki alat**: sapuan harus memasang tema lewat `localStorage` (sudah dikerjakan di 14b.16, commit 7946803; sebelumnya "light" di sapuan sebenarnya gelap).
- **32 tema** adalah risiko terbesar. Dengan Shiki (K-h=A): paket awal dan ukuran per tema (dimuat malas), tata bahasa TextMate lebih besar dari Prism sekarang (±43 KB gzip untuk ±50 bahasa), penyorotan harus tetap sinkron saat streaming (muat tema dan bahasa lebih dulu, sorot ulang dengan debounce), dan CSP aplikasi (`script-src` sudah mengizinkan `wasm-unsafe-eval`, tetapi mesin JS lebih aman). Dengan B (Prism): 32 palet manual, akurasi lebih rendah, sulit dijaga.
- **Banyak permukaan sekaligus.** Migrasi 14b.21f-3 menyentuh ±12 berkas; dikerjakan bertahap dengan lint `<pre>` agar tidak ada yang terlewat, dan sapuan memakai seed yang memuat setiap permukaan.
- **Code font bebas** bisa jatuh ke font proporsional bila nama salah; tampilkan pratinjau langsung di pane dan kembali ke bawaan bila kosong.
- **Font disleksia** dan **tema Catppuccin/Pierre** butuh aset atau pekerjaan tambahan; ditunda sampai diminta.
- **Telegram sebagai push ke ponsel** tetap per job; kategori chat (jawaban selesai, menunggu izin) ke Telegram membutuhkan perubahan gateway dan di luar rencana ini.

## 9. Dokumen yang diperbarui bersama kode (PLAN §0.4)
`docs/PLAN.md` (baris 14b dan tabel sub-fase: tambah 14b.17 setelah 14b.14), `docs/design/rencana-14b.md` (§5, §7, matriks §12, log §8), `docs/design/apple-design.md` (§2 token ukuran/lebar kode, §4 pola pengaturan baris-label), `docs/design/mockup-14b.html` (bagian `appearance`, `notifications`), `docs/status/fase-14b.md`, dan `apps/desktop/README.md` (IPC `desktop:notify`).

## 10. Langkah berikutnya
1. ~~Pemilik menjawab K-a … K-g~~ selesai 2026-11-02.
2. Rencana ini disalin ke repo sebagai bagian 14b.17 di `docs/design/rencana-14b.md` (Opus), di cabang dokumen tersendiri agar tidak bentrok dengan PR 14b.16 dan cabang audit kesesuaian mockup; tidak ada kode sebelum 14b.4 dan 14b.10b selesai.
3. Pengerjaan sesuai urutan: 14b.4 → 14b.10b → **14b.17**.

## 11. Pecahan sub-phase 9.1 … 9.15 (usulan, ditinjau main chat dan pemilik)

Format per sub-phase mengikuti brief: berkas, acuan mockup (keadaan `data-st` di `mockup-14b-spec/settings.md`), logika, uji, selesai bila, titik berhenti, model, urutan. Gerbang kesesuaian 1.2 (1280 dan 1712 px, terang dan gelap) berlaku untuk tiap sub-phase UI. Uji Electron terang dan gelap untuk tiap sub-phase yang menyentuh UI.

Catatan model: butir bertanda "Sonnet high" dijalankan Sonnet medium (effort sesi tidak boleh melebihi main chat). Bila terlalu berat, sesi berhenti dan main chat memecahnya lagi.

### Jalur A: Appearance (berurutan, karena banyak berkas yang sama, terutama `styles.css`)

**9.1 — 14b.21a: fondasi `appearance.ts`.** Model: Sonnet medium.
- Berkas: `apps/ui/src/lib/appearance.ts` (baru), `public/theme-init.js`, `styles.css`, `lib/text-size.ts` (dihapus), `settings/appearance-section.tsx` (ganti pemakai `text-size`).
- Mockup: tidak ada keadaan khusus; fondasi untuk semua baris.
- Logika: skema `works.appearance`, nilai tak dikenal → bawaan, migrasi `works.textSize` lama.
- Uji: vitest (nilai tak dikenal, kesetaraan `theme-init.js` ↔ `applyAppearance`, migrasi).
- Selesai bila: atribut `data-*` terpasang sebelum render pertama; sapuan nol kegagalan baru.
- Urutan: pertama. Titik berhenti: bila `text-size` punya pemakai di luar daftar, berhenti dan tanya.

**9.2 — 14b.21b: Transcript text size (12/14/16/18).** Model: Sonnet medium.
- Berkas: `styles.css`, `chat-composer.tsx`, `chat-user-message.tsx`.
- Mockup: `appearance-awal` (baris "Transcript text size": Very small / Small / Medium / Large).
- Uji: vitest atribut; sapuan `text-size` (600–2400 px, tanpa tombol terpotong di Large).
- Urutan: setelah 9.1.

**9.3 — 14b.21b2: Interface text size (Small / Default / Large, K-i).** Model: Sonnet medium.
- Berkas: `lib/ui-size.ts` (baru), `public/theme-init.js`, `styles.css`, `settings/appearance-section.tsx`.
- Mockup: `appearance-awal` (baris "Interface text size"). Teks bantu di mockup: "Sidebar, toolbar, menus and cards."
- Uji: vitest; sapuan `ui-size` (Small/Large × 600–2400 px × terang/gelap; target klik ≥ 24 px).
- Urutan: setelah 9.2 (`styles.css`).
- Titik berhenti: bila token `--text-*` tidak cukup dan tiap komponen perlu diubah, sub-phase ini terlalu besar: pecah lagi.

**9.4 — 14b.21c: Transcript width (Narrow 672 / Medium 768 / Wide 896).** Model: Sonnet medium.
- Berkas: `routes/chat.tsx`, `chat-composer.tsx`, `chat-dock.tsx`, `question-card/*`, `chat-landing-state.tsx`.
- Mockup: `appearance-awal` (baris "Transcript width").
- Uji: sapuan `chat-width` (Narrow/Medium/Wide × 600–2400 px, Session rail terbuka): kolom tidak keluar viewport; Medium identik dengan sekarang.
- Urutan: setelah 9.2 (composer) dan 9.3.

**9.5a — mockup sisipan: dropdown Interface font, Response font, dan Code font size.** Model: Sonnet medium.
- Berkas: `docs/design/mockup-14b.html` (keadaan baru di seksi `settings`), `docs/design/mockup-14b-spec/settings.md` (lembar spesifikasi), gambar keadaan ke `docs/status/uji-14b/p0-4/`.
- Pola: sama dengan 6.1a–6.6a (tambah keadaan, bukan mengubah keadaan lama).
- Isi: pop terbuka untuk Interface font (Default/System UI/Serif), Response font (Serif bawaan/Match interface/Sans/System), dan Code font size (11, 12, 13 bawaan, 14, 15, 16 px), memakai pola pop Code theme.
- Selesai bila: pemilik menyetujui tampilan (gambar dikirim ke pemilik). Tidak ada kode Works.
- Urutan: setelah 9.4, sebelum 9.5 dan 9.6. Berkas mockup disentuh sesi ini saja.
- Titik berhenti: pemilik belum menyetujui tampilan, sesi menunggu.

**9.5 — 14b.21d: Interface font, Response font, Motion.** Model: Sonnet medium.
- Berkas: `styles.css`, `chat-markdown.tsx`, `routes/__root.tsx` (`MotionConfig`).
- Mockup: `appearance-awal` (baris "Interface font", "Response font", "Motion").
- Uji: vitest; sapuan `reduced-motion` (Reduced mematikan animasi walau OS Full).
- Urutan: setelah 9.5a (dropdown sudah disetujui) dan 9.3 (`styles.css`).
- Titik berhenti: dropdown belum disetujui di 9.5a; sesi menunggu.

**9.6 — 14b.21e: Code font dan Code font size.** Model: Sonnet medium.
- Berkas: `chat-code-block.tsx`, `chat-diff-view.tsx`, `chat-file-preview-panel.tsx`, `code-run-panel.tsx`, `math-code.tsx`.
- Mockup: `appearance-kode` (baris "Code font", "Code font size" 13 px), `appearance-font-salah` (pesan galat, fallback ke bawaan).
- Logika: `--code-font-size` dan `--font-code-user` menggantikan konstanta `CODE_TEXT_SIZE`/`BODY_TEXT_SIZE`. Kartu Shell (14b.9b) belum ada: ikut nanti, dicatat di PR.
- Uji: vitest nilai token; sapuan `code-size` (blok kode lebar tidak meluap pada 16 px).
- Urutan: setelah 9.5a (dropdown Code font size sudah disetujui) dan 9.1. Sebelum 9.8 (berkas yang sama).

**9.7 — 14b.21f-1: data tema kode dan mesin penyorot (Shiki, K-h = A).** Model: Sonnet high (dependensi baru, kontras, ukuran paket).
- Berkas: `lib/code-themes.ts` (baru), `lib/code-highlight.ts` (baru), `package.json` (`shiki`, pengecualian dependensi yang sudah disetujui K-h), `components/prism-light.ts`.
- Mockup: `appearance-kode` (daftar tema di pop), `appearance-tema-terang`, `appearance-tema-gelap`.
- Logika: 32 entri `CodeTheme`; pemuatan malas satu tema per mode; verifikasi nama `pierre-*` dan ukuran paket di awal sesi.
- Uji: vitest setiap tema lengkap; kontras teks ≥ 4,5:1 dan gutter/komentar ≥ 3:1; tema tak dikenal → bawaan.
- Selesai bila: 32 tema lolos uji kontras.
- Urutan: setelah 9.1 (`lib/appearance.ts`).
- Pengukuran (keputusan pemilik 2026-11-11): ukur ukuran gzip mesin Shiki dan tiap tema secara terpisah, dan catat di PR. Tema dimuat malas per mode. Lalu **berhenti dan lapor angka**. Batas diputuskan pemilik setelah melihat angka; sesi tidak melanjutkan ke 32 tema bila batas belum disetujui.
- Titik berhenti: nama `pierre-*` tidak ada di Shiki versi yang dipasang, atau angka ukuran belum disetujui pemilik (§12 nomor 3).

**9.8 — 14b.21f-2: `CodeView` dan Show line numbers.** Model: Sonnet high (komponen bersama, dipakai semua permukaan).
- Berkas: `components/code-view.tsx` (baru), `chat-code-block.tsx`, `lib/appearance.ts`.
- Mockup: `appearance-kode` (baris "Show line numbers", bawaan menyala).
- Logika: props `code`, `language`, `lineNumbers`, `highlightLines`, `diff`, `wrap`, `maxHeight`, `firstLine`, `focusLine`, `variant`. `CodeBlock` mempertahankan toggle per blok.
- Uji: vitest (gutter, rentang sorotan, `focusLine`); sapuan `code-themes` (3 tema × terang/gelap).
- Urutan: setelah 9.6 dan 9.7.

**9.9a — 14b.21f-3 (bagian 1): permukaan chat.** Model: Sonnet medium.
- Berkas: `question-card` (`DetailBlock`), `chat-diff-view.tsx`.
- Mockup: `appearance-kode` dan keadaan tema (terang/gelap) pada kartu izin berdiff.
- Uji: vitest per permukaan; sapuan `code-surfaces` (kartu izin berkode, diff, 3 tema).
- Urutan: setelah 9.4 (`question-card/*`) dan 9.8.

**9.9b — 14b.21f-3 (bagian 2): pratinjau, output, artifact, skill, katalog, log.** Model: Sonnet medium.
- Berkas: `chat-file-preview-panel.tsx`, `code-run-panel.tsx`, `chat-artifact-diagram.tsx`, `chat-artifact-carousel.tsx`, `knowledge/skills-tab.tsx`, `catalog-tab.tsx`, `tasks/log-tabs.tsx`.
- Uji: vitest per permukaan (tema aktif, gutter, bahasa); sapuan `code-surfaces` dengan seed.
- Urutan: setelah 9.6 (`code-run-panel.tsx`) dan 9.9a.

**9.9c — 14b.21f-3 (bagian 3): Tingkat 2 dan lint.** Model: Sonnet high (lint, banyak berkas).
- Berkas: `chat-markdown.tsx` (kode sebaris), sisa `chat-code-block.tsx`, `settings/*` (label monospace), `math-code.tsx`, `explain-rich-text.tsx`, `eslint.config.js`, `raw-pre.test.tsx`.
- Logika: lint melarang `<pre>` di luar `CodeView`; pengecualian terdaftar untuk teks non-kode.
- Uji: `raw-pre.test.tsx`; lint lulus; sapuan `code-surfaces` pada 3 tema.
- Urutan: terakhir dalam 9.9.

**9.10 — 14b.21f-4: pemilih tema dan pratinjau.** Model: Sonnet medium.
- Berkas: `components/settings/code-theme-picker.tsx` (baru), `public/licenses/` (atribusi bila diwajibkan).
- Mockup: `appearance-tema-terang` dan `appearance-tema-gelap` (pop dengan pencarian, centang, pratinjau `greet()` + diff).
- Dependensi: `Combobox` dari 6c harus sudah di-merge. Verifikasi di awal sesi.
- Uji: vitest pemilih; kesesuaian mockup.
- Urutan: setelah 9.8 dan 9.9b.

**9.11 — 14b.21g: pane Appearance.** Model: Sonnet high (gerbang visual, banyak kontrol).
- Berkas: `settings/appearance-section.tsx`, `components/ui/*` (6c), `lib/settings-index.ts` (13f).
- Mockup: `appearance-awal`, `appearance-kode`, `appearance-tema-terang`, `appearance-tema-gelap`, `appearance-font-salah`, `appearance-penuh`. Lembar: `settings.md`.
- Uji: `appearance-section.test.tsx` diperluas; gerbang 1.2 terang dan gelap, 1280 dan 1712 px.
- Urutan: setelah 9.1–9.10.
- Titik berhenti: keadaan visual yang tidak digambar mockup (dropdown sudah dibuat di 9.5a).

### Jalur B: Notifications (bisa paralel dengan Jalur A sampai 9.13)

**9.12 — 14b.21h: verifikasi dan normalisasi `NOTIFY_EVENTS`.** Model: Sonnet medium.
- Berkas: `apps/desktop/src/settings.mjs`, `apps/desktop/src/units.test.mjs`.
- Mockup: `notif-awal` (grup Chat, Scheduled work, Inbox and app, Delivery) dan `notif-jenis`.
- Logika: `NOTIFY_EVENTS` dari 4 menjadi 10 jenis (`completed, failed, needs_approval, missed, response_done, needs_answer, background_done, reminder, inbox, update`); kunci baru `notifyOnlyUnfocused`, `notifySound`, `notifyTelegram` (saklar Telegram global, keputusan pemilik: ikut mockup), dan `quietHours` (`{enabled, from, to}`, jam lokal, bawaan mati, `from` 22:00 dan `to` 07:00). Verifikasi di awal sesi: apakah pengingat dan pembaruan sudah memicu notifikasi (catat hasilnya di PR).
- Uji: `units.test.mjs` (kunci asing ditolak, bawaan benar, `settings.json` lama tetap terbaca, `quietHours` tanpa `from`/`to` valid jatuh ke bawaan).
- Urutan: bisa paralel dengan Jalur A.
- Titik berhenti: pengingat atau pembaruan belum memicu notifikasi. Penambahan pemicu butuh keputusan pemilik.

**9.13 — 14b.21i: IPC `desktop:notify`.** Model: Sonnet high (IPC baru, keamanan).
- Berkas: `apps/desktop/src/main.mjs`, `apps/desktop/preload.cjs`, `apps/ui/src/lib/desktop-notify.ts` (baru).
- Logika: hanya renderer tepercaya (`assertTrusted`); teks lewat `notificationText`; argumen dibatasi judul, isi, kategori, dan rute dari daftar putih. Aturan: kategori mati tidak tampil; jendela fokus + `notifyOnlyUnfocused` tidak tampil; rute di luar daftar ditolak.
- Uji: `units.test.mjs`; tinjauan keamanan singkat di PR.
- Kategori chat disambungkan di sini (keputusan pemilik): menunggu jawaban (`needs_answer`), izin (`needs_approval` untuk kartu izin), dan latar selesai (`background_done`) memanggil `desktop-notify`. Tidak ada jalur kedua (Web Notification dihapus, sesuai 12f).
- Urutan: setelah 9.12.
- Uji tambahan: tidak ada notifikasi ganda; kategori mati tidak memanggil IPC.
- Titik berhenti: kategori chat butuh pemicu backend baru (mis. frame yang belum ada), atau IPC perlu argumen di luar daftar putih, atau tinjauan keamanan menemukan celah. Berhenti dan lapor ke main chat.

**9.14 — 14b.21k: pane Notifications.** Model: Sonnet high (gerbang visual, deep link).
- Berkas: `settings/notifications-section.tsx` (baru), `settings/desktop-section.tsx`, `routes/settings.tsx`.
- Mockup: `notif-awal`, `notif-jenis`, `notif-mati`, `notif-jam-tenang`, `notif-tersimpan`, `notif-penuh`, `notif-mati-penuh`, `notif-jam-tenang-penuh`.
- Logika: daftar kategori dengan switch dan opsi umum; empat toggle job dipindah dari Settings › Desktop; deep link `?section=desktop` tetap berfungsi. Toggle menyimpan otomatis dengan toast.
- Jam tenang (keputusan pemilik): selama rentang `quietHours` (zona waktu lokal, mis. 22:00–07:00), notifikasi OS tidak tampil. Item tetap masuk Inbox. Logika di `settings.mjs` / jalur `desktop:notify` (cek jam saat notifikasi akan tampil); baris From/To dan switch di pane.
- Saklar Telegram global (`notifyTelegram`) ada di grup Channels, sesuai mockup. Mematikannya mematikan semua notifikasi Telegram; pilihan per job di Tasks tetap ada.
- Uji tambahan: vitest jam tenang (dalam rentang, melewati tengah malam, di luar rentang); `notifications-section.test.tsx` untuk switch Telegram dan jam tenang.
- Uji: `notifications-section.test.tsx`; gerbang 1.2 terang dan gelap (keadaan `notif-jam-tenang`, `notif-jam-tenang-penuh`, `notif-mati`).
- Urutan: setelah 9.11 (`routes/settings.tsx`, `settings-index`) dan 9.13.
- Titik berhenti: pemicu backend baru diperlukan untuk jam tenang (mis. zona waktu tidak tersedia di settings), berhenti dan lapor.

**9.15 — 14b.21l: uji manual Electron.** Model: Sonnet high (Electron berat).
- Berkas: tidak ada perubahan kode, hanya catatan di PR.
- Uji: notifikasi OS nyata untuk tiap kategori (jawaban selesai saat jendela di tray, izin menunggu, job terjadwal), klik membuka rute yang benar, Do-not-disturb Windows.
- Urutan: setelah 9.13 dan 9.14. Satu sesi Electron pada satu waktu.
- Titik berhenti: notifikasi OS yang tampil di layar hanya bisa dinilai pemilik. Sesi merekam bukti dan pemilik menilai.

## 12. Keputusan pemilik (2026-11-11)

Keputusan pemilik atas butir yang sebelumnya terbuka. Dicatat di sini, lalu diterapkan di sub-phase yang disebut.

1. **Jam tenang (quiet hours): dipertahankan** (sudah di 0.4, PR 307). Perilaku: selama rentang (zona waktu lokal, mis. 22:00–07:00) notifikasi OS tidak tampil, item tetap masuk Inbox. Masuk **9.14** (logika dan uji); kunci `quietHours` di **9.12**.
2. **Saklar Telegram global: ikut mockup** (tambah kunci `notifyTelegram`). Masuk **9.12** (kunci) dan **9.14** (saklar di pane).
3. **Batas ukuran Shiki: diputuskan 2026-11-11 setelah 9.7a (PR 417).** Chunk awal ≤ 70 KB gzip (engine JS tanpa wasm, satu tema terang + satu gelap); grammar dan tema lain dimuat malas per bahasa/tema; Prism dihapus setelah 9.9. Tema `pierre-*` tidak ada di Shiki 4.6.0: dihapus dari daftar (30 tema). Riwayat: **Batas ukuran Shiki: belum diputuskan.** **9.7** mengukur ukuran gzip mesin dan tiap tema (tema dimuat malas per mode), lalu melapor. Batas ditetapkan pemilik setelah melihat angka. Bila belum disetujui, 9.7 berhenti setelah mengukur.
4. **Dropdown Interface font, Response font, dan Code font size: buat mockup sisipan 9.5a.** Pola 6.1a–6.6a: tambah keadaan di `mockup-14b.html` dan lembar spesifikasi, pemilik menyetujui tampilan, sebelum 9.5 dan 9.6.
5. **Kategori chat (menunggu jawaban, izin, latar selesai): disambungkan di 9.13.** Berhenti dan lapor bila butuh pemicu backend baru.

## 13. Urutan dan bergantungan (ringkas)

- Jalur A berurutan: 9.1 → 9.2 → 9.3 → 9.4 → 9.5a (mockup, menunggu persetujuan pemilik) → 9.5 → 9.6 → 9.7 → 9.8 → 9.9a → 9.9b → 9.9c → 9.10 → 9.11. Alasan: berkas yang sama (`styles.css`, `chat-code-block.tsx`, `question-card/*`, `routes/settings.tsx`).
- Jalur B: 9.12 → 9.13 (bisa paralel dengan Jalur A sampai 9.13).
- 9.14 setelah 9.11 dan 9.13. 9.15 terakhir.
- Electron: paling banyak tiga sesi bersamaan (aturan kerja tiap sub-phase, butir 10).
- 9.0 (dokumen ini) tidak mengubah kode.
