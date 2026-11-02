# Rencana implementasi: pengaturan Appearance lanjutan dan Notifications (usulan 14b.17)

> Salinan ke repo 2026-11-03 (hanya rencana, belum ada kode). Sesi pra-eksekusi wajib: [rencana-pra-eksekusi-14b.md](rencana-pra-eksekusi-14b.md).

Status: **keputusan K-a…K-g disetujui pemilik 2026-11-02; belum ada kode.** Dibuat 2026-11-02 dari permintaan pemilik (tiga tangkapan layar pengaturan Claude: Appearance, daftar tema kode, Notifications) dan audit kode `fase-14b-16-dock` (b1a40df).
Format irisan mengikuti [rencana-14b.md](D:/VSCode/Works-AI-Agent-Uji/wt-14b-b1/docs/design/rencana-14b.md) §7: **ID | perubahan | berkas | tes | selesai bila.** Aturan kerja §2–§3 (termasuk gerbang kesesuaian mockup 4a) berlaku.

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
| K-h | **Mesin penyorot untuk 32 tema.** A (rekomendasi): tambah **Shiki** (bundel tema dan tata bahasa TextMate; hampir seluruh nama di daftar pemilik adalah tema bawaan Shiki, kecuali Claude Light/Dark yang dibuat sendiri). B: tetap **Prism**, 32 palet ditulis tangan ke objek gaya (tanpa dependensi baru, tetapi 32 palet x ±20 warna, kurang akurat, tiap tema perlu diverifikasi) | **Disetujui pemilik 2026-11-03: pilihan A (Shiki).** Pengecualian atas pembekuan dependensi (PLAN §3.3) hanya untuk `shiki`; dicatat di PLAN saat 14b.17 dimulai. Verifikasi nama tema `pierre-*` dan ukuran paket dilakukan di 17f-1 sebelum menulis kode lain |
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

**Komponen bersama `CodeSurface`** (`components/code-surface.tsx`, *baru*): satu-satunya tempat yang merender kode berblok. Props: `code`, `language`, `lineNumbers?`, `highlightLines?` (nomor atau rentang), `diff?` (`add`/`remove` per baris), `wrap?`, `maxHeight?`, `firstLine?` (nomor baris awal untuk potongan berkas), `focusLine?` (gulir dan sorot, untuk chip `path:baris`), `variant` (`block`, `compact`, `output`). Isinya: latar, warna teks, gutter nomor baris, warna sintaks, sorotan baris, tint diff, seleksi, dan scrollbar, **semuanya dari tema aktif**. `CodeBlock` memakai `CodeSurface` di dalam header/toolbar/pencarian yang sudah ada (tidak ditulis ulang). Permukaan Tingkat 1 mengganti `<pre>` dengan `CodeSurface`; sebuah lint **melarang `<pre>` baru di luar `CodeSurface`** (pengecualian terdaftar untuk teks non-kode).

**Yang dimiliki setiap permukaan Tingkat 1:** (1) tema yang dipilih, (2) nomor baris (setelan global baru **Show line numbers**, bawaan menyala; `CodeBlock` mempertahankan toggle per blok), (3) sorotan baris (info string `{2,4-6}` yang sudah ada, baris diff, baris galat di output, hasil pencarian, `focusLine` dari chip jalur), (4) warna sintaks, (5) komponen visual kode lain: gutter, tint diff, sorotan pencarian, scrollbar tipis, seleksi, serta ukuran dan font kode dari setelan 17e. Bahasa dideteksi dari `language`, ekstensi berkas, atau `detail.language` kartu; tidak dikenal → teks polos dengan tema yang sama.

**Isi satu tema:** `lib/code-themes.ts` mendefinisikan `CodeTheme = { id, label, mode, bg, fg, gutterFg, lineHighlightBg, selectionBg, diffAddBg, diffRemoveBg, searchMatchBg, tokens }`. Bila K-h = A, `tokens` dibaca dari tema Shiki dan hanya `bg/fg/diff/gutter` dihitung; bila B, palet ditulis tangan (±20 warna per tema). Tema dimuat malas (satu tema per mode sekaligus) supaya paket awal kecil. Kontras teks utama ≥ 4,5:1 dan gutter ≥ 3:1 diuji untuk setiap tema; tema yang gagal (mis. komentar redup pada beberapa tema asli) ditandai dan komentarnya dipertegas minimal sampai 3:1.

## 5. Irisan Appearance
| Irisan | ID | Perubahan | Berkas | Tes | Selesai bila |
|---|---|---|---|---|---|
| 17a | R1, R3, R5 | `lib/appearance.ts` (skema, validasi, `applyAppearance`, `getAppearance`), `theme-init.js` memasang `data-*`, token lebar dan font di `styles.css`; migrasi `works.textSize` lama (default→medium) | `lib/appearance.ts`, `public/theme-init.js`, `styles.css`, `lib/text-size.ts` (dihapus) | vitest: nilai tak dikenal → bawaan; kesetaraan `theme-init.js` ↔ `applyAppearance`; migrasi | Atribut terpasang sebelum render pertama |
| 17b | R1 | Ukuran teks Very small 12 / Small 14 / Medium 16 / Large 18 px memengaruhi badan jawaban, leading, bubble, dan composer; menggantikan 15/16/18 | `styles.css`, `chat-composer.tsx`, `chat-user-message.tsx` | vitest atribut; sapuan skenario `text-size` (tidak ada tombol terpotong di Large dan tidak terbaca di Very small, 600–2400 px) | Sapuan nol kegagalan baru |
| 17b2 | K-i | **Interface text size** Small / Default / Large: `lib/ui-size.ts` (`works.uiSize` → `data-ui-size` di `<html>`, diinisialisasi di `public/theme-init.js`), baris di Appearance › General; `styles.css` menimpa `--text-*` dan tinggi kontrol (Small ≈ 0,93×, Large ≈ 1,12×). Target klik tetap ≥ 24 px di Small; teks terkecil (`caption`) tidak turun di bawah 11 px | `lib/ui-size.ts` *(baru)*, `public/theme-init.js`, `styles.css`, `settings/appearance-section.tsx` | vitest atribut + migrasi nilai tak dikenal; sapuan skenario `ui-size` (Small/Large × 600–2400 px × terang/gelap: tanpa teks terpotong, tanpa gulir mendatar, target klik ≥ 24 px, sidebar dan toolbar tidak meluap) | Sapuan nol kegagalan baru |
| 17c | R3 | Ganti semua lebar kolom ke `--chat-column-max` (kolom pesan, dock, strip, composer, kartu); `data-chat-column` tetap | `routes/chat.tsx`, `chat-composer.tsx`, `chat-dock.tsx`, `question-card/*`, `chat-landing-state.tsx` | sapuan `chat-width` (Narrow/Medium/Wide × 600–2400 px, Session rail terbuka): kolom di dalam viewport, tidak ada tumpang tindih | Sapuan lulus; Medium identik dengan sekarang |
| 17d | R5 | Interface font dan Response font; `MotionConfig` + `data-motion` | `styles.css`, `chat-markdown.tsx`, `routes/__root.tsx` | vitest; sapuan `reduced-motion` (animasi mati di Reduced walau OS Full) | Pilihan menimpa pengaturan OS |
| 17e | R2 | `--code-font-size` dan `--font-code-user` menggantikan konstanta; diff, output perintah, pratinjau berkas, dan `code-run-panel` ikut | `chat-code-block.tsx`, `chat-diff-view.tsx`, `chat-file-preview-panel.tsx`, `code-run-panel.tsx`, `math-code.tsx`, kartu Shell (9b) | vitest nilai token; sapuan `code-size` (blok kode lebar dan panjang tidak meluap pada 16 px) | Satu pengaturan mengubah semua permukaan kode |
| 17f-1 | R4 | `lib/code-themes.ts` (skema `CodeTheme`, 32 entri, Claude Light/Dark buatan sendiri) dan mesin penyorot: (K-h=A) `lib/code-highlight.ts` berbasis Shiki, memakai mesin JS bila memungkinkan; atau (K-h=B) 32 palet Prism. Pemuatan malas per tema; setelan `codeThemeLight`/`codeThemeDark` di `lib/appearance.ts` | `lib/code-themes.ts`, `lib/code-highlight.ts`, `package.json` (hanya bila K-h=A dan disetujui), `prism-light.ts` | vitest: setiap tema lengkap, kontras ≥ 4,5:1 (teks) dan ≥ 3:1 (gutter, komentar); tema tak dikenal → bawaan; ukuran paket awal tidak melebihi batas yang disepakati | 32 tema lolos uji kontras |
| 17f-2 | R4 | `CodeSurface` (nomor baris, sorotan baris, diff, `focusLine`, tema) dan `CodeBlock` memakainya; setelan **Show line numbers** | `components/code-surface.tsx`, `chat-code-block.tsx`, `lib/appearance.ts` | vitest: gutter ada bila diaktifkan, rentang sorotan, `focusLine`; sapuan `code-themes` (3 tema x terang/gelap) | Blok kode chat berfungsi sama, tema berganti |
| 17f-3 | R4 | Migrasi semua permukaan Tingkat 1 ke `CodeSurface` dan Tingkat 2 ke token tema (tabel §4a): kartu pertanyaan/izin (`DetailBlock`, teks lama), `ChatDiffView` (diff dengan sintaks dan nomor baris), pratinjau berkas, output jalankan kode, artifact, skill/katalog/log; lint melarang `<pre>` di luar `CodeSurface` | permukaan di §4a, `eslint.config.js` | vitest per permukaan (tema aktif, gutter, bahasa); `raw-pre.test.tsx`; sapuan `code-surfaces` memeriksa tiap permukaan dengan seed (kartu izin berkode, diff, berkas, output) pada 3 tema | Tidak ada `<pre>` kode di luar `CodeSurface` |
| 17f-4 | R4 | Pemilih tema (`Combobox` bisa dicari) dan pratinjau `CodePreview` (potongan `greet()` + diff) memakai `CodeSurface`; atribusi lisensi tema di `public/` bila diwajibkan | `components/settings/code-theme-picker.tsx`, `public/licenses/` | vitest pemilih; kesesuaian mockup | Pratinjau sama dengan foto 1 dan 2 |
| 17g | R1–R5 | Pane Appearance baru: baris label–kontrol, Theme tiga ikon, dua dropdown tema kode (12 terang, 20 gelap) + `CodePreview`, Show line numbers, ukuran dan lebar, font, motion; pencarian pane (13f) memuat semua label | `appearance-section.tsx`, `components/ui/*` (6c), `lib/settings-index.ts` | `appearance-section.test.tsx` diperluas; kesesuaian mockup (mockup baru `appearance` di `mockup-14b.html`, dibuat lebih dulu sesuai aturan 4a) | Screenshot berdampingan dengan mockup, light dan dark |

## 6. Rancangan Notifications (pane baru "Notifications", desktopOnly)
Kategori dipilih dari **apa yang benar-benar dilakukan Works** (bukan salinan foto yang berorientasi akun Claude):

| Grup | Kategori | Sumber di kode | Keadaan | Bawaan |
|---|---|---|---|---|
| Chat | **Finished responses** (jawaban panjang selesai) | `notifyResponseReady` (Web Notification) / `run_manager` | ada tapi tanpa pengaturan; dipindah ke jalur Electron | menyala, hanya saat jendela tidak aktif |
| Chat | **Needs your answer or approval** (kartu pertanyaan/izin menunggu) | `ask_user_question`, pending tool call; `waiting-count.mjs` | **baru** (hanya lencana sekarang) | menyala |
| Chat | **Background tasks** (`/bg`, delegasi subagen selesai atau gagal) | frame `background_update` (B4d), `subagents.py` | **baru** | menyala |
| Scheduled work | **Task finished / failed / needs approval / missed** | `notifier.py` (empat event yang sudah ada) | ada di Settings › Desktop; **dipindah ke sini** | menyala (sama dengan sekarang) |
| Scheduled work | **Reminders due** | pengingat di Tasks; verifikasi dulu apakah sudah memicu notifikasi desktop | verifikasi di 17h | menyala |
| Inbox | **New items in Inbox** (usulan skill, ringkasan supervisor) | `inbox-page.tsx`, `learning_proposals` | **baru** | mati |
| App | **Update ready** | pembaruan otomatis (`electron-updater`) | verifikasi di 17h | menyala |

Opsi umum di atas daftar: **Show desktop notifications** (induk, = `settings.notifications` sekarang), **Only when Works is in the background** (bawaan menyala; tidak muncul bila jendela sedang fokus), **Play sound** (`silent` pada `Notification`). Teks "Email notifications" dan "Code session" pada foto **tidak dibuat**. Telegram: tetap dipilih per job (kanal `telegram`), tanpa pengaturan global baru; dicatat sebagai calon lanjutan.

**Penyimpanan dan jalur:** `apps/desktop/src/settings.mjs` (`NOTIFY_EVENTS` diperluas dari 4 menjadi: `completed, failed, needs_approval, missed, response_done, needs_answer, background_done, reminder, inbox, update`; kunci baru `notifyOnlyUnfocused`, `notifySound`; `BOOLEAN_KEYS` ikut). Notifikasi dari UI (jawaban selesai, menunggu jawaban, latar) dikirim lewat **satu IPC `desktop:notify`** dari renderer ke proses utama, yang menerapkan aturan yang sama (`notifications`, `notifyEvents`, fokus jendela) lalu memanggil `osNotify`; Web Notification dihapus. Klik notifikasi membuka rute yang sesuai (`showWindow(hash)`: chat dengan `?c=`, Inbox, Tasks).

## 7. Irisan Notifications
| Irisan | ID | Perubahan | Berkas | Tes | Selesai bila |
|---|---|---|---|---|---|
| 17h | R6 | Verifikasi: apakah pengingat dan pembaruan sudah menghasilkan notifikasi; catat hasilnya di status. Perluas `NOTIFY_EVENTS`, kunci baru, dan normalisasi | `apps/desktop/src/settings.mjs`, `units.test.mjs` | `units.test.mjs`: normalisasi menolak kunci asing, bawaan benar, kompatibel dengan `settings.json` lama | Pengaturan lama tetap terbaca |
| 17i | R6 | IPC `desktop:notify` (hanya renderer tepercaya, `assertTrusted`; teks lewat `notificationText`; tidak menerima argumen bebas selain judul, isi, kategori, dan rute dari daftar putih) | `main.mjs`, `preload.cjs`, `lib/desktop-notify.ts` *(baru)* | `units.test.mjs`: kategori mati → tidak tampil; jendela fokus + `notifyOnlyUnfocused` → tidak tampil; rute di luar daftar ditolak. Tinjauan keamanan singkat (IPC baru) | Notifikasi mengikuti pengaturan |
| 17j | R6 | Sambungkan UI: jawaban selesai, menunggu jawaban/izin, dan latar memanggil `desktop-notify`; `chat-notifications.ts` (Web Notification) dihapus | `chat-store.ts`, `routes/chat.tsx`, `lib/chat-notifications.ts` (hapus) | vitest dengan jembatan palsu; tidak ada notifikasi ganda saat Electron | Satu jalur notifikasi |
| 17k | R6 | Pane **Notifications** (daftar kategori dengan switch + opsi umum); empat toggle job dipindah dari Settings › Desktop (deep link lama `?section=desktop` tetap ada) | `components/settings/notifications-section.tsx` *(baru)*, `desktop-section.tsx`, `routes/settings.tsx` | `notifications-section.test.tsx`; kesesuaian mockup (mockup baru `notifications`) | Toggle menyimpan otomatis dengan toast |
| 17l | — | Uji manual Electron: notifikasi OS nyata untuk setiap kategori (jawaban selesai saat jendela di tray, izin menunggu, job terjadwal), klik membuka rute benar, Do-not-disturb Windows | — | catatan di PR | Semua kategori teruji |

## 8. Risiko dan batasan
- **Lebar dan ukuran memengaruhi banyak tata letak.** Sapuan UI wajib diperluas dengan matriks pengaturan (K3/K11), kalau tidak regresi tak terlihat. Skenario sapuan `chat-width`, `text-size`, `code-size`, `reduced-motion` ditambahkan di irisan masing-masing, sekaligus **memperbaiki alat**: sapuan harus memasang tema lewat `localStorage` (sudah dikerjakan di 14b.16, commit 7946803; sebelumnya "light" di sapuan sebenarnya gelap).
- **32 tema** adalah risiko terbesar. Dengan Shiki (K-h=A): paket awal dan ukuran per tema (dimuat malas), tata bahasa TextMate lebih besar dari Prism sekarang (±43 KB gzip untuk ±50 bahasa), penyorotan harus tetap sinkron saat streaming (muat tema dan bahasa lebih dulu, sorot ulang dengan debounce), dan CSP aplikasi (`script-src` sudah mengizinkan `wasm-unsafe-eval`, tetapi mesin JS lebih aman). Dengan B (Prism): 32 palet manual, akurasi lebih rendah, sulit dijaga.
- **Banyak permukaan sekaligus.** Migrasi 17f-3 menyentuh ±12 berkas; dikerjakan bertahap dengan lint `<pre>` agar tidak ada yang terlewat, dan sapuan memakai seed yang memuat setiap permukaan.
- **Code font bebas** bisa jatuh ke font proporsional bila nama salah; tampilkan pratinjau langsung di pane dan kembali ke bawaan bila kosong.
- **Font disleksia** dan **tema Catppuccin/Pierre** butuh aset atau pekerjaan tambahan; ditunda sampai diminta.
- **Telegram sebagai push ke ponsel** tetap per job; kategori chat (jawaban selesai, menunggu izin) ke Telegram membutuhkan perubahan gateway dan di luar rencana ini.

## 9. Dokumen yang diperbarui bersama kode (PLAN §0.4)
`docs/PLAN.md` (baris 14b dan tabel sub-fase: tambah 14b.17 setelah 14b.14), `docs/design/rencana-14b.md` (§5, §7, matriks §12, log §8), `docs/design/apple-design.md` (§2 token ukuran/lebar kode, §4 pola pengaturan baris-label), `docs/design/mockup-14b.html` (bagian `appearance`, `notifications`), `docs/status/fase-14b.md`, dan `apps/desktop/README.md` (IPC `desktop:notify`).

## 10. Langkah berikutnya
1. ~~Pemilik menjawab K-a … K-g~~ selesai 2026-11-02.
2. Rencana ini disalin ke repo sebagai bagian 14b.17 di `docs/design/rencana-14b.md` (Opus), di cabang dokumen tersendiri agar tidak bentrok dengan PR 14b.16 dan cabang audit kesesuaian mockup; tidak ada kode sebelum 14b.4 dan 14b.10b selesai.
3. Pengerjaan sesuai urutan: 14b.4 → 14b.10b → **14b.17**.
