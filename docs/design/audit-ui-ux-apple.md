# Audit UI/UX terhadap Apple HIG

Disusun 2026-10-23 dari pemindaian `apps/ui/src` (224 berkas non-test) dan `apps/desktop/src`. Angka berasal dari grep, jadi anggap perkiraan dekat. Dicek ulang secara acak pada hari yang sama. Nomor baris bisa bergeser: cocokkan di audit mini setiap irisan.

## A0. Tiga fakta yang mengubah cara membaca HIG untuk proyek ini
1. **Works saat ini hanya untuk Windows.** `electron-builder.yml:41-46` hanya punya target `win`/`nsis`. Tidak ada target `mac` dan tidak ada `.icns`. Jadi "Apple Design" di sini berarti **bahasa visual dan prinsip interaksi Apple**, bukan meniru krom macOS. Tombol traffic-light palsu di Windows justru melanggar HIG yang berprinsip "ikuti konvensi platform". Kontrol jendela tetap memakai kontrol bawaan Windows.
2. **SF Pro dan SF Symbols berlisensi hanya untuk aplikasi di platform Apple.** Keduanya tidak boleh dibundel di aplikasi Windows. Penggantinya:
   - Font: **Inter**, lisensi OFL, sangat dekat dengan SF.
   - Ikon: **Lucide**, yang sudah dipakai. Bila nanti ada build Mac, Mac bisa memakai font sistem (`-apple-system`).
3. **App Store Review (area 14) belum relevan.** Bila nanti ada build Mac, Works lebih cocok didistribusikan di luar Mac App Store (Developer ID + notarisasi), karena menjalankan backend Python, shell, dan Docker yang bertentangan dengan App Sandbox.

## A1. Ringkasan skor

| # | Area | Skor (1–5) | Masalah terbesar |
|---|---|---|---|
| 1 | Struktur dan hierarki macOS | 2 | Navigasi utama berupa tautan teks bergaris bawah di header, seperti situs web |
| 2 | Menu aplikasi | 1 | Memakai menu bawaan Electron (ada Toggle DevTools), tanpa About, tanpa Ctrl+, |
| 3 | Jendela | 2 | Ukuran/posisi tidak diingat, `minWidth:360`, warna latar awal tidak sama dengan tema |
| 4 | Sidebar | 3 | Hanya ada di Chat; halaman lain memakai tab web |
| 5 | Toolbar | 1 | Tidak ada toolbar; aksi tersebar di dalam halaman |
| 6 | Keyboard | 3 | Label "Mod+K" tampil harfiah; tidak ada Ctrl+N dan Ctrl+,; tidak ada menu klik kanan |
| 7 | Light/Dark mode | 1 | Light mode tidak bisa dicapai; varian `dark:` tidak pernah aktif |
| 8 | Warna | 2 | Komentar dan nilai tidak cocok, token ganda, 59 kelas warna mentah, kontras gagal |
| 9 | Tipografi | 1 | Inter, Fraunces, dan JetBrains Mono tidak pernah dimuat; heading jatuh ke Georgia |
| 10 | Ikon aplikasi | 3 | `.ico` lengkap 16–256; tanpa master 1024 dan `.icns` |
| 11 | Ikon antarmuka | 4 | Lucide konsisten; lima ukuran ikon tanpa aturan |
| 12 | Aksesibilitas | 3 | Fondasinya baik; composer tanpa cincin fokus, sekitar 8 kontrol tanpa nama |
| 13 | Komponen | 2 | 55% tombol dibuat manual; dua sistem kartu; kartu bertumpuk berbingkai ganda |
| 14 | App Store | n/a | Belum ada build Mac (lihat A0) |
| + | Spacing, motion, state, copy | 2–3 | 18 kombinasi durasi animasi; teks Indonesia muncul di toast |

**Diagnosis inti:** rasa "berantakan" bukan karena desainnya buruk. Penyebabnya, sistem desain yang sudah ditulis di `styles.css` sebagian besar tidak pernah benar-benar berjalan: font tidak dimuat, tema terang tidak bisa diaktifkan, dan varian dark mati. Akibatnya setiap komponen membuat gayanya sendiri.

## A2. Temuan per area
Tingkat keparahan: 🔴 kritis · 🟠 tinggi · 🟡 sedang · ⚪ rendah.

### 1. Struktur dan hierarki (HIG: Designing for macOS)
- 🔴 Navigasi utama `routes/__root.tsx:9,18-45` berupa wordmark "Works" ditambah tautan teks Chat · Inbox · Knowledge · Tasks · Settings. Tautan aktif hanya ditandai `font-semibold`, tanpa ikon. Pola ini khas situs web. HIG macOS meletakkan navigasi tingkat atas di **sidebar kiri (source list)**.
- 🟠 Knowledge, Tasks, dan Settings memakai pola yang sama: strip tab bergaris bawah di atas kolom `max-w-3xl` di tengah. Kodenya hampir identik di `tasks.tsx`, `knowledge.tsx`, `settings.tsx`. Di layar lebar kolom sempit itu terlihat mengambang, tanpa hierarki.
- 🟠 Skala teks berat di 12–14px: `text-xs` 318, `text-sm` 200, `text-base` 10. Hampir tidak ada level judul, jadi semua tampak sama penting.

### 2. Menu aplikasi (HIG: Menus)
- 🔴 `Menu.setApplicationMenu` tidak pernah dipanggil (`apps/desktop/src/main.mjs`). Electron memasang menu bawaannya: Reload, Force Reload, dan **Toggle Developer Tools ikut terbawa ke produksi**. Menu itu juga disembunyikan `autoHideMenuBar:true`.
- 🟠 Tidak ada menu File khusus aplikasi (New Chat, Settings…), tidak ada About Works, dan tidak ada Check for Updates di menu. Saat ini Check for Updates hanya ada di tray.
- 🔴 **Tidak ada menu klik kanan** sama sekali, karena tidak ada handler `context-menu` di webContents. Di kolom teks, Cut/Copy/Paste hanya bisa lewat keyboard, dan `spellcheck:false` (`main.mjs:110`).

### 3. Jendela (HIG: Windows)
- 🟠 Ukuran, posisi, dan status maximize tidak disimpan. Setiap kali dibuka, jendela kembali ke 1280×860 di tengah layar. `desktop-state.json` hanya menyimpan `trayHintShown` dan `lastNotifiedId`.
- 🟡 `minWidth:360` (`main.mjs:100-111`) adalah lebar ponsel. Untuk desktop, sekitar 720 lebih wajar; tata letak di bawah itu ditangani sidebar overlay.
- 🟡 `backgroundColor:"#1f1b18"` dan splash `#1f1b18`/`#f3e9dc` (`main.mjs:89-106`) berbeda dari `--bg #212121`, sehingga terlihat kilatan warna saat start.
- ⚪ Title bar memakai bingkai OS polos dengan header web di bawahnya, jadi ada dua "bar". HIG menyukai toolbar terpadu. Di Windows 11 ini bisa dicapai dengan `titleBarStyle:'hidden'` + `titleBarOverlay`, tetap dengan tombol min/max/close asli, dan `backgroundMaterial:'mica'` untuk sidebar.
- ⚪ Tidak ada handler `activate`. Ini baru relevan bila ada build Mac.

### 4. Sidebar (HIG: Sidebars)
- ✅ Sidebar Chat (`chat-history-sidebar.tsx`) sudah baik: bisa dilipat, lebarnya bisa diubah (256–416px, tersimpan), ada `role="separator"` dengan tombol panah, mode overlay di bawah 1280px, dan `row-classes.ts` yang konsisten.
- 🟠 Isinya berlebih: ada dua tombol "New conversation" (ikon di header `:338-370` dan tombol putus-putus `:373`).
- 🟠 Sidebar hanya hidup di Chat. Bagian lain aplikasi tidak punya sidebar, sehingga struktur aplikasi tidak terbaca.

### 5. Toolbar (HIG: Toolbars)
- 🔴 Tidak ada toolbar aplikasi. Aksi yang sering dipakai (New chat, Search, toggle sidebar, panel file/artifact) tersebar di sidebar dan panel. `PanelHeader` hanya dipakai tiga panel kanan.

### 6. Keyboard dan shortcut (HIG: Keyboards)
- 🟠 Tooltip menampilkan teks harfiah **"Mod+K"** dan **"Mod+Shift+O"** (`lib/i18n.tsx:681,683`).
- 🟠 New chat memakai Mod+Shift+O (`chat.tsx:443`), padahal konvensi standarnya **Ctrl/⌘+N**. Belum ada Ctrl/⌘+, untuk Settings, Ctrl/⌘+1…4 untuk berpindah bagian, dan shortcut untuk melipat sidebar.
- 🟡 `use-shortcut.ts:66`: setiap shortcut memasang listener `window` sendiri, tanpa prioritas dan cakupan, sehingga shortcut dengan `preventDefault` bisa saling menimpa. Deteksi Mac memakai `navigator.platform`, yang sudah usang.
- 🟡 Dialog bantuan shortcut hanya dipasang di Chat. Ia mencetak "Shift", bukan ⇧, dan urutan modifier tidak mengikuti urutan Apple (⌃⌥⇧⌘).
- ✅ Ada skip link, Escape pada dialog Radix, dan shortcut diabaikan di dalam input.

### 7. Light dan Dark Mode (HIG: Dark Mode)
- 🔴 **Light mode tidak bisa dicapai.** Tidak ada kode yang menyetel `data-theme`. Hanya ada pembaca di `chat-artifact-diagram.tsx:114,268`, `chat-artifact-webapp.tsx:106`, `chat-office-preview.tsx:139`. Palet terang (`styles.css:168-222`) dan CSS `.theme-toggle` (`:915-969`) tidak pernah dipakai.
- 🔴 **Varian `dark:` tidak pernah aktif**, karena `@custom-variant dark (&:is(.dark *))` (`styles.css:6`) bergantung pada kelas `.dark` yang tidak pernah dipasang. Akibatnya warna versi terang tampil di atas latar #212121, misalnya `text-amber-700` (`knowledge/tools-section.tsx:34,38`, `skills-tab.tsx:46`, `settings/subagents-section.tsx:197`) dan `text-emerald-600` (`kit.tsx:49`, `setup-page.tsx:79`, `settings/keys-section.tsx:81`). Kontrasnya kemungkinan besar gagal WCAG.
- 🔴 Tidak ada `prefers-color-scheme`, tidak ada `nativeTheme`, dan tidak ada pengaturan Appearance di Settings. Komentar `styles.css:22-26` menjanjikan tema "System" yang tidak ada.

### 8. Warna (HIG: Color)
- 🟠 Identitas warna tidak jelas. Komentar menyebut "Warm Brownish-Black & Amber" (`styles.css:23`), nilai dark berupa abu netral dengan aksen hijau #10a37f (mirip ChatGPT), dan nilai light berupa krem dengan terakota #c2410c. Jadi ada tiga identitas berbeda.
- 🟡 Token ganda: `success/warning/info` sama dengan `status-*-text`. `--chart-*` tidak dipetakan ke utilitas. `var(--muted-foreground)` dipakai di `styles.css:1287,1292` padahal tidak pernah didefinisikan.
- 🟡 Ada sekitar 59 kelas palet Tailwind mentah (amber 24, white 13, emerald 11), 61 hex mentah di TSX (42 di `file-type-icon.tsx`, yang wajar untuk warna merek file), 48 kelas `[var(--…)]` tanpa pemetaan utilitas, dan 32 `style={{}}` inline.
- 🟡 Ada 13 tingkat alpha warna (`/5`…`/95`, `bg-accent/10` ×39) dan 10 tingkat `opacity-*`. HIG memakai sedikit tingkat semantik: label, secondaryLabel, tertiaryLabel, quaternaryLabel.
- 🟡 Efek dekoratif yang bertentangan dengan prinsip *deference* Apple: `.float-dot` (blur 60px), `.mouse-glow`, `.bg-grid`, dan kilap pada `.btn-primary`.
- ✅ Status tidak hanya bergantung pada warna. Ada ikon dan teks, dan dukungan `prefers-contrast` serta forced-colors (`styles.css:226-274, 1030-1067`) sudah ada.

### 9. Tipografi (HIG: Typography)
- 🔴 **Tidak satu pun dari ketiga font dimuat.** `--font-sans: "Inter"`, `--font-display: "Fraunces"`, `--font-mono: "JetBrains Mono"` (`styles.css:29-32`) tidak punya `@font-face` atau paket `@fontsource`. Hasilnya di Windows: body memakai Segoe UI, **heading memakai Georgia** (`styles.css:295-303`, dengan `letter-spacing:-0.03em`), dan kode memakai monospace generik. Inilah sumber terbesar kesan "tidak rapi".
- 🟠 Font serif untuk heading bertentangan dengan bahasa Apple, yang memakai satu keluarga sans (SF) untuk semua level dan membedakan level lewat ukuran dan bobot.
- 🟡 Ukuran arbitrer: `[11px]`, `[10px]`, `[13px]`, `[0.8em]`, `[0.7em]`, `[0.6rem]`. Kelas CSS juga menambah 10/11/12/13px. Empat bobot dipakai (medium 82, semibold 76, bold 9, normal 3). Tidak ada `antialiased` dan tidak ada `font-feature-settings`.
- ✅ Token `--chat-*` (body 16px/1.65, h1/h2/h3 30/24/20) sudah baik untuk mode baca.

### 10. Ikon aplikasi (HIG: App Icons)
- 🟡 `apps/desktop/assets/icon.ico` (16–256) dan `icon.png` 256. Tidak ada master 1024×1024 dan tidak ada `.icns`.
- 🟡 Ikon tray adalah PNG 256 yang diperkecil ke 16×16, bukan aset khusus ukuran kecil. Hasilnya buram, dan di Mac seharusnya berupa template image.
- Gaya Apple: bentuk squircle pada grid 1024, satu simbol sederhana, tanpa teks, dengan bayangan atau gradien halus. Bentuk ini juga cocok di Windows.

### 11. Ikon antarmuka (SF Symbols → Lucide)
- ✅ Hanya Lucide yang dipakai (60 file), dengan stroke 2 yang seragam.
- 🟡 Ada lima ukuran ikon (12/14/16/20/24) tanpa aturan kapan memakai yang mana. SF Symbols mengikat ukuran ikon ke ukuran teks di sebelahnya. Stroke 2 terasa lebih berat dibanding SF Regular; 1.75 lebih mendekati.

### 12. Aksesibilitas (HIG: Accessibility)
- 🔴 Composer utama tidak punya indikator fokus. `.composer-input` menghapus outline dan box-shadow dengan `!important` (`styles.css:839-846`), dan tidak ada `focus-within`.
- 🟠 Sekitar 8 kontrol tanpa nama aksesibel: `chat-artifact-action.tsx:200,212,235,242`, `chat-ask-user-question.tsx:293,556` (hanya placeholder), `chat-history-sidebar.tsx:211` (input ganti nama), `chat-artifact-parametric-chart.tsx:404` (slider).
- 🟠 Layar penuh diagram (`chat-artifact-diagram.tsx:684-690`) memakai `aria-modal` tanpa focus trap, tanpa fokus awal, dan tanpa mengembalikan fokus.
- 🟡 Ada id ganda `artifact-table-search` (`chat-artifact-table.tsx:86`). Empat `outline-none` tanpa pengganti (`chat-code-block.tsx:916,1459`, `chat-suggestions.tsx:95`, `ui/popover.tsx:22`).
- 🟡 Target klik 24px pada tombol hapus lampiran (`chat-attachment-tile.tsx:113,170`). Ini lolos WCAG 2.5.8, tapi kecil untuk desktop modern.
- ✅ Fondasi yang sudah baik: fallback `:focus-visible` global, `prefers-reduced-motion` global plus `useReducedMotion`, semua `<img>` punya alt, `IconButton` mewajibkan label, dan 26 `role=status`.

### 13. Komponen
- 🟠 Ada 181 `<button>` mentah dibanding 110 `<Button>` dan 37 `<IconButton>`, jadi sekitar 55% tombol dibuat manual. Yang terparah: `chat-code-block.tsx` 17, `chat-artifact-diagram.tsx` 14. Kelas tombol toolbar kode disalin tiga kali (`chat-code-block.tsx:103`, `code-preview-panel.tsx:8`, `code-run-panel.tsx:9`).
- 🟡 `Button` punya 8 varian, tetapi 4 tidak pernah dipakai dan 2 duplikat (`accent`=`default`, `outline_accent`=`outline`).
- 🟠 Radius tidak konsisten: `Button` `rounded-[4px]`, `IconButton` `rounded-lg`, Card `rounded-xl`. Total sekitar 12 nilai radius. Shadow sekitar 9 varian tanpa token. Z-index memakai `[60]`, `[90]`, `[9999]`.
- 🟠 Ada dua sistem kartu, `kit.tsx` Card (settings) dan `ChatArtifactFrame` (chat). Selain itu sekitar 12 artifact menggambar ulang `rounded-xl border bg-card` di dalam frame, sehingga **bingkainya ganda** (`chat-artifact-chart.tsx:101`, `-table.tsx:201`, `-quiz.tsx:220`, `-options-card.tsx:34`, …).
- 🟡 Menu buatan sendiri tanpa navigasi panah: `chat-artifact-document.tsx:117`.

### + Aspek umum lain
- **Spacing** 🟡: grid 4px sebagian besar sudah dipatuhi (sekitar 87%). Langkah 1.5 (6px) dipakai 100 kali. Kelas CSS memakai padding di luar grid: `.btn-*` 11px 20px, `.code-header` 9px 14px, `.tag` 3px 8px.
- **Motion** 🟡: 18 kombinasi durasi/easing di CSS (120ms–0.5s), termasuk kurva overshoot `cubic-bezier(0.34,1.56,0.64,1)` dan `transition: all 0.3s` dengan efek angkat pada `.btn-primary`. Tidak ada token motion. Apple memakai gerak singkat dan tenang, sekitar 150–250ms, tanpa pantulan pada kontrol.
- **State** 🟡: 209 `hover:` dibanding 23 `active:`, jadi sebagian besar kontrol tidak punya state tekan. Ada 5 nilai opacity disabled. 76 dari 110 `<Button>` tidak punya `type`, dengan risiko submit form tak sengaja.
- **Loading/empty/error** 🟡: tidak ada skeleton. "Loading…" tanpa `role="status"` (`kit.tsx:115`). Empty state berupa teks putus-putus saja. Penulisan elipsis campur ("..." 7, "…" 30).
- **Konfirmasi destruktif** 🟠: menghapus API key (`settings/keys-section.tsx:70`) dan mencabut akses folder (`settings/access-section.tsx:30`) **tanpa konfirmasi**. Judul `ConfirmDialog` bawaan "Are you sure?" dengan tombol "Delete", meski aksinya "Remove" (`lib/confirm.tsx:11-17`).
- **Copy** 🟠: teks Indonesia tampil ke pengguna, padahal keputusan pemilik 2026-10-20 adalah UI berbahasa Inggris. Contoh: `PREFERENCE_TOAST_LABELS` "Preferensi disimpan"/"Urungkan" (`lib/chat-store.ts:1252`, dipakai `:1464,2371`) dan sekitar 40 pesan error di `lib/calc/*`, `lib/compress.ts`, dan lainnya. Ada 10 string Title Case di tengah gaya sentence case (`i18n.tsx:354,383-389,522,530,669,670`). 22 dari 29 file settings/knowledge/tasks melewati `useI18n`.
- **Ukuran file** ⚪: `chat-code-block.tsx` 1511 baris dan `routes/chat.tsx` 970 baris, sulit dirapikan secara visual tanpa dipecah.
