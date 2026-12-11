# Audit keamanan & aksesibilitas Fase 28 (28.9)

**Selesai 2026-12-09. Verdict: lulus dengan catatan (menunggu uji live pemilik).** Tidak ada temuan tinggi. Ditemukan **3 temuan sedang (`S1`–`S3`)** dan **8 catatan rendah (`R1`–`R8`)**. Tidak ada kode produk yang diubah pada irisan audit 28.9 ini. Karena tidak ada temuan tinggi, tidak ada `ask` blocking yang dikirim ke pemilik; temuan sedang disarankan masuk satu irisan perbaikan kecil (28.9b) sesuai keputusan pemilik.

**Basis (PR sudah merge, `git diff 3a35b26e..31244858`):**
- #886 (28.0) — dokumen kontras `docs/design/works-design.md` §2.1.
- #887 (28.1) — palet gelap: `apps/ui/src/styles.css`, `apps/ui/src/components/ui/button.tsx`, `apps/desktop/src/theme.mjs`, `apps/ui/src/design-tokens.test.ts`.
- #888 (28.4) — ukuran teks: `apps/ui/src/lib/appearance.ts`, `apps/ui/src/components/settings/appearance-section.tsx`, `apps/ui/public/theme-init.js`.
- #889 (28.2) — paket font: `apps/ui/package.json`, `package-lock.json`, `apps/ui/src/styles.css`, `THIRD_PARTY_NOTICES.md`, `apps/ui/public/fonts/*`.
- #890 (28.3) — font sistem: `apps/desktop/src/main.mjs`, `apps/desktop/src/preload.cjs`, `apps/desktop/src/system-fonts.mjs`, `apps/ui/src/components/settings/font-autocomplete.tsx`, `apps/ui/src/lib/local-fonts.ts`.

**Metode:** pembacaan diff penuh dan kode terhubung; skrip pembanding independen (Node) untuk token palet dan rasio kontras WCAG 2.x; `npm audit --package-lock-only --omit=dev` dan `npm view` untuk paket baru; satu uji Vitest sementara (dihapus, tidak di-commit) untuk membuktikan `R3`. **Tidak dijalankan:** Electron nyata, `npm install`/`vite build` (ukuran bundel `dist` tidak diukur), unduhan ulang arsip Nerd Fonts.

**Catatan metodologi skill:** skill `securitymaxxing` (`diff`, `llm`, `secrets`, `authz`) tidak tersedia pada runtime agen ini; telaah manual setara dilakukan: audit diff penuh (`diff`), pemindaian pola rahasia pada berkas yang disentuh (`secrets`: tidak ada rahasia baru), batas otorisasi IPC Electron (`authz`), dan `llm` tidak relevan (Fase 28 tidak menyentuh jalur prompt/LLM). Graf `graphify` tidak dipakai karena penelusuran terarah pada berkas yang diaudit sudah cukup.

---

## (a) Kesetiaan palet

- **30 token = §2.1.2: lulus.** Skrip membaca kolom "Nilai usulan (target 28.1)" dan membandingkan dengan blok `:root, :root[data-theme="dark"]` (`styles.css:254-324`): seluruh baris token (termasuk `--bg`, `--bg-elev`, `--bg-elev-2`, `--card`, `--pop`, `--pop-hl`, `--fg`, `--muted`, `--tertiary`, `--border*`, `--switch-*`, `--accent*`, `--primary*`, `--destructive*`, `--disabled-*`, `--code-*`, `--overlay`) identik; token "Dipertahankan" (`--status-*`, `--chart-*`) tidak berubah. Keputusan K28-1 A (`#e5e5e5` / `#171717`), K28-2 B (`#ff6568` / `#450a0a`), K28-4 A (`#737373`), K28-5 C (`rgba(240, 240, 240, 0.67)`) tercermin persis.
- **Tema terang dan `tasku-light` tidak berubah: lulus.** `git diff 3a35b26e..HEAD -U0 -- apps/ui/src/styles.css` hanya menyentuh hunk lama L203–274 (blok gelap), L422–430 (`data-contrast="more"` gelap), L456–463 (`prefers-contrast` gelap), plus tambahan `@font-face`/variabel font dan aturan garis bawah tautan. Blok `light` dan `tasku-light` (termasuk varian kontras) tidak ada di hunk.
- **Kontras dihitung ulang independen** (rumus WCAG 2.x, skrip sendiri): `#450a0a` di `#ff6568` **5.62**; `destructive/90` di `#0a0a0a` / `#171717` **4.67 / 4.74** (lulus 4.5); `destructive/80` **3.83 / 3.96** (gagal, sehingga perbaikan `active:bg-destructive/90` memang perlu); `--destructive-text` `#ff7a72` di `#0a0a0a`/`#171717`/`#262626`/`#353535` **7.80 / 7.07 / 5.97 / 4.84**; `--tertiary` **7.95 / 7.57 / 6.77 / 5.80**; `--muted` `#acacac` **8.72 / 7.90 / 6.67 / 5.40**; `--destructive` sebagai border **6.89 / 6.24 / 5.27 / 4.27**; `--disabled-fg` di `#171717` **6.69**; teks status di atas tint `.18` terendah **4.86** (danger di `#262626`); `--border-emphasis` di `#0a0a0a`/`#171717`/`#262626` **4.18 / 3.78 / 3.19**; knob `#171717` di `#737373` **3.78**. Semua cocok dengan angka di §2.1.3, kecuali catatan `R2`/`S1`.
- **Matriks §2.1.3 diuji `design-tokens.test.ts`:** suite `Orca Dark (Fase 28.1)` menguji nilai token, pasangan teks/non-teks, `destructive/90`, tint `/15` dan `/10`, pagar `active:bg-destructive/80` dan `text-destructive` mentah (L500–533), serta paritas blok kontras tinggi. Celah: `S1`, `R2`.

## (b) Aksesibilitas yang tersisa

- Pasangan gagal AA yang tercatat **tertutup**: `active:bg-destructive/90` (`button.tsx`, 4.67–4.74:1) dan `--destructive-text` di atas `#353535` (4.84:1).
- Tautan bergaris bawah: hanya sebagian, lihat `R1`.
- Fokus terlihat: **tidak terpenuhi**, lihat `S2`.

## Temuan sedang

### S1 — K28-3 (`#353535` untuk permukaan `selected`) tidak diwujudkan di produk **[DITUTUP 28.9b: `--selected: #353535` di blok gelap, `--color-selected: var(--selected)`, terang/tasku-light `--selected: var(--bg-elev-2)`, dipakai baris aktif sidebar dan baris aktif pencarian riwayat; uji memakai token nyata]**
- **Lokasi:** `apps/ui/src/styles.css:261` (hanya komentar), `apps/ui/src/design-tokens.test.ts:440` (`darkWithSelected = { ...dark, "--selected": "#353535" }`, token sintetis).
- **Fakta:** tidak ada token `--selected` atau nilai `#353535` di `styles.css` maupun komponen (`grep -rn "353535\|--selected" apps/ui/src` di luar tes: nol hasil kode). Pasangan "teks destructive di atas selected" lulus **di tes** karena tes menyuntikkan nilai sintetis, bukan karena produk memakainya.
- **Jalur penyalahgunaan/risiko:** keputusan pemilik K28-3 A tampak terpenuhi (status 28.1 dan §2.1.2 menyebutnya), tetapi permukaan terpilih nyata (`bg-accent-soft`, `bg-pop-hl`, dll.) tidak dijamin ≥ 4.5:1 oleh matriks. Regresi kontras pada baris terpilih tidak akan tertangkap tes.
- **Saran:** irisan 28.9b: definisikan `--selected: #353535` di blok gelap, pakai di komponen daftar terpilih, dan ganti token sintetis tes dengan token nyata; atau revisi §2.1.2/§2.1.3 agar jujur bahwa K28-3 hanya batas kontras.

### S2 — Cincin fokus dihapus global (WCAG 2.4.7) **[DITERIMA 28.9b: risiko sisa KC-1, tidak diubah (saran audit pertama); tidak ada penanda fokus pengganti]**
- **Lokasi:** `apps/ui/src/styles.css:1009-1013` (`:focus, :focus-visible { outline: none; }`).
- **Fakta:** keputusan pemilik `KC-1` (2026-11-27) disengaja dan tercatat di `works-design.md` §14; tidak diubah Fase 28. Matriks §2.1.3 sendiri mencatat "cincin fokus global tetap nonaktif". Konsekuensi: di kedua tema, pengguna keyboard tidak melihat elemen fokus kecuali komponen menggambar indikator sendiri.
- **Risiko:** kegagalan aksesibilitas yang diketahui; fokus keyboard tak terlihat pada tombol, tab, dan tautan. Bukan kerentanan keamanan.
- **Saran:** tetap sebagai risiko sisa yang diterima pemilik, atau pertimbangkan `:focus-visible` saja (bukan `:focus`) dengan token `--accent` ≥ 3:1. Keputusan pemilik.

### S3 — Atribusi lisensi `Symbols Nerd Font Mono` mungkin tidak lengkap **[DITUTUP 28.9b: tabel set ikon + atribusi CC BY 4.0/Apache/OFL di THIRD_PARTY_NOTICES.md dari README arsip v3.5.1]**
- **Lokasi:** `THIRD_PARTY_NOTICES.md` (baris Symbols Nerd Font Mono), `apps/ui/public/fonts/LICENSE-NerdFonts.txt`.
- **Fakta:** hanya lisensi MIT milik repo `ryanoasis/nerd-fonts` yang disalin. Font "Symbols Only" menggabungkan glyph dari banyak set ikon (mis. Font Awesome, Codicons, Material Design Icons, Powerline, Weather Icons, Octicons) yang tiap set punya lisensi sendiri (sebagian CC-BY 4.0 yang mensyaratkan atribusi). **Belum diverifikasi** terhadap arsip `NerdFontsSymbolsOnly.zip` (tidak diunduh pada audit ini).
- **Risiko:** kewajiban atribusi lisensi pihak ketiga pada distribusi aplikasi.
- **Saran:** periksa berkas lisensi di dalam arsip v3.5.1 dan salin atribusi yang diwajibkan ke `THIRD_PARTY_NOTICES.md`.

## Temuan rendah

- **R1 — Tautan bergaris bawah tidak mencakup tombol bergaya tautan.** `styles.css:1372-1376` hanya menargetkan `.chat-prose a, a.text-accent-link`. Elemen `UnstyledButton ... text-accent-link hover:underline` (`chat-file-changes.tsx:207,214`, `chat-artifact-webapp.tsx:481`) di tema gelap tidak bergaris bawah kecuali saat hover, sementara `--accent-link` `#e5e5e5` nyaris sama dengan `--fg` `#f0f0f0` (WCAG 1.4.1 bila berada di dalam kalimat). Perlu cek manual konteks tiap pemakaian. **[DITUTUP 28.9b: garis bawah tema gelap untuk `button.text-accent-link.hover:underline`]**
- **R2 — Klaim "≥ 3:1 di semua permukaan" untuk `--border-emphasis` terlalu luas.** `works-design.md:108`; `#737373` di `#353535` = **2.59:1** (< 3). Tes (`design-tokens.test.ts:510`) hanya mencakup `--bg`, `--bg-elev`, `--bg-elev-2`. Dampak kecil karena `#353535` belum dipakai (`S1`). Sempitkan klaim atau tambah uji. **[DITUTUP 28.9b: klaim disempitkan, uji 2.59:1 di `--selected`]**
- **R3 — `parseTextSize` menerima kunci prototipe.** `apps/ui/src/lib/appearance.ts:90`: `trimmed in LEGACY_TEXT_SIZE_MAP` bernilai `true` untuk `"constructor"` dan `"__proto__"`; terbukti lewat uji sementara: `parseTextSize("constructor")` mengembalikan `function`, `parseTextSize("__proto__")` mengembalikan `object`. `theme-init.js` memakai `hasOwnProperty` (benar), jadi dua jalur tidak setara. Jalur: nilai `works.appearance.textSize` atau `works.textSize` = `"constructor"` di localStorage memasang `--chat-body-size: function Object() { [native code] }px` dan `data-text-size` aneh (ukuran teks rusak, bukan injeksi). Perlu akses tulis localStorage same-origin (sudah setara kompromi renderer). Perbaikan: `Object.hasOwn` atau `Object.create(null)`. **[DITUTUP 28.9b: `Object.hasOwn`]**
- **R4 — `CODE_FONT_PATTERN` mengizinkan tanda kutip, `codeFontCss` tidak meng-escape.** `appearance.ts:70,109-115`, `theme-init.js:71,86`. Nilai seperti `a"b` menghasilkan `"a"b"`, yang merusak nilai `font-family` (jatuh ke fallback). **Tidak ada injeksi CSS**: pola menolak `; { } ( ) \ : /` sehingga tidak bisa keluar dari satu properti kustom atau memuat `url(...)`. Dampak kosmetik. Perbaikan: tolak `"` di dalam nama atau escape.
- **R5 — Reset diam-diam font tersimpan.** `appearance-section.tsx:161-170`: saat Settings dibuka, font tersimpan yang tidak ada di daftar OS/heuristik monospace (canvas) langsung ditimpa ke bawaan dan disebarkan ke jendela lain lewat `storage`. Heuristik monospace bisa salah buang font valid; pola ASCII (`system-fonts.mjs:10`) membuang nama berhuruf non-ASCII/titik/kurung dari OS berlokal CJK. Tanpa kehilangan data berbahaya, tetapi mengejutkan.
- **R6 — Ctrl+Wheel tanpa throttle.** `appearance.ts:240-244`: tiap event `wheel` ber-`ctrlKey` (juga pinch trackpad Chromium) memanggil `setAppearance` (tulis localStorage + `storage` ke semua jendela). Scroll biasa tidak terganggu (pemeriksaan `ctrlKey`/`altKey`/`metaKey`/`defaultPrevented` benar), batas 10–28 px ditegakkan `clampTextSize`; hanya biaya kinerja.
- **R7 — Jalur `powershell.exe` bergantung `env.SystemRoot`.** `system-fonts.mjs:45-47`; nilai berasal dari lingkungan proses (bukan renderer), jadi tidak terjangkau dari renderer. Tanpa shell (`execFile`), tanpa `-ExecutionPolicy`, `-NoProfile -NonInteractive`, timeout 5 dtk, `maxBuffer` 2 MiB. Risiko sisa sangat kecil.
- **R8 — Ukuran dan kerentanan dependensi di luar lingkup.** `symbols-nerd-font-mono.woff2` 1,17 MiB masuk instalasi untuk fallback glyph PUA. `npm audit --omit=dev` melaporkan 8 kerentanan (2 tinggi: `dompurify <=3.4.18`, `ws 8.0.0–8.22.2`) **bukan dari paket Fase 28** (4 paket `@fontsource*` bersih); catat untuk irisan pemeliharaan dependensi.

## (c) Paket font 28.2

| Paket | Versi | Lisensi (lockfile) | `hasInstallScript` | Dependensi |
|---|---|---|---|---|
| `@fontsource-variable/geist` | 5.3.1 | OFL-1.1 | tidak | 0 |
| `@fontsource-variable/geist-mono` | 5.3.1 | OFL-1.1 | tidak | 0 |
| `@fontsource-variable/fira-code` | 5.3.1 | OFL-1.1 | tidak | 0 |
| `@fontsource/noto-sans-symbols-2` | 5.3.1 | OFL-1.1 | tidak | 0 |

- Versi dipin persis di `apps/ui/package.json`; `package-lock.json` memuat `resolved` registry npm dan `integrity` sha512 untuk keempatnya; `npm view` tidak menampilkan `scripts`; repositori `fontsource/font-files`. Tidak ada skrip `postinstall` dan tidak ada dependensi transitif baru.
- **Tanpa permintaan jaringan saat runtime:** seluruh `@font-face` (`styles.css:32-82`) memakai `url()` lokal (paket npm di-bundel Vite atau `/fonts/...`), tanpa `@import` eksternal; CSP dokumen UI `font-src 'self' data:` (`apps/desktop/src/csp.mjs:57`, selaras `services/agent/remote_access.py:106`) memblokir font jarak jauh. Lulus.
- Lisensi di `THIRD_PARTY_NOTICES.md` cocok untuk keempat paket OFL; untuk Nerd Font lihat `S3`. Ukuran: aset terbesar `symbols-nerd-font-mono.woff2` 1.229.388 B; ukuran `dist` total tidak diukur (tanpa build).

## (d) IPC font sistem 28.3

- `desktop:list-system-fonts` (`main.mjs`): `assertTrusted(event)` lalu `validateListSystemFontsArgs(args)` menolak argumen apa pun; renderer tidak dapat memengaruhi perintah. **Lulus.**
- Preload sempit (`preload.cjs`): satu fungsi `listSystemFonts: () => ipcRenderer.invoke("desktop:list-system-fonts")` tanpa meneruskan argumen, lewat `contextBridge`. **Lulus.**
- Hanya nama keluarga: `sanitizeFontFamilies` (`system-fonts.mjs:26-40`) menolak ekstensi berkas (`FILE_EXT_PATTERN`), mewajibkan `FONT_FAMILY_PATTERN` (`^[A-Za-z0-9][A-Za-z0-9 '-]{0,79}$`, tanpa `\ / : . " ; ( ) { }`), unik, maksimum 1500. **Lulus.**
- Fallback aman: kegagalan perintah/timeout menghasilkan `[]` (`.catch(() => [])`), cache TTL 60 dtk, satu `inflight`. UI memakai fallback font CSS.
- Tidak ada injeksi CSS lewat nama font: renderer memfilter ulang dengan `CODE_FONT_PATTERN` (`local-fonts.ts:62-75`), `codeFontCss` mengutip tiap nama, nilai masuk lewat `style.setProperty` (bukan string stylesheet). Apostrof diizinkan oleh pola main tetapi nama dikutip dengan `"`, jadi tidak memecah string. Catatan sisa: `R4`, `R5`, `R7`.

## (e) Ukuran teks 28.4

- Ctrl+Scroll: handler `wheel` pasif=false hanya bertindak bila `ctrlKey`, tanpa `altKey`/`metaKey`, belum `defaultPrevented`, `deltaY !== 0`; scroll biasa lolos (`appearance.ts:240-244`). Lulus (lihat `R6`).
- Batas 10–28 px: `clampTextSize`, `parseTextSize`, dan `theme-init.js` (`Math.min(28, Math.max(10, ...))`) konsisten. Migrasi `works.textSize` lama (`small/default/large/xs/sm/md/lg`) aman, kecuali `R3`.
- `theme-init.js`: dimuat sebagai berkas (`index.html:7`, `<script src="./theme-init.js">`), tanpa `eval`/`Function`/`innerHTML`/sumber jaringan, sesuai CSP `script-src 'self'` (tanpa `'unsafe-inline'`). Nilai localStorage divalidasi per kolom (daftar nilai tetap, angka dijepit, font lewat regex dan batas 120 karakter) di dalam `try/catch`. Lulus.

## (f) Sinkron lintas jendela

`handleAppearanceStorage` (`appearance.ts:248-257`) tidak memakai `event.newValue`; ia membaca ulang localStorage lewat `getAppearance()` → `normalizeAppearance()` (whitelist + regex) sebelum `applyAppearance`, dan memeriksa `storageArea`. Tidak ada vektor injeksi baru; satu-satunya kelemahan adalah `R3`/`R4` yang berasal dari penulis localStorage same-origin.

## Risiko sisa

- `KC-1` (tanpa cincin fokus) tetap berlaku (`S2`).
- Tema gelap monokrom bergantung ke garis bawah dan bentuk, bukan warna, untuk membedakan tautan (`R1`).
- Verifikasi di Electron nyata, ukuran bundel, dan atribusi Nerd Font belum dilakukan oleh audit ini.

## CHECKLIST UJI MANUAL PEMILIK (Electron nyata)

Siapkan `WORKS_DATA_DIR` terisolasi dan `NO_PROXY=127.0.0.1,localhost`. Ulangi pada tema **Terang** dan **Gelap**.

- [ ] **1. Palet gelap:** Settings > Appearance > Dark. Latar `#0a0a0a`, kartu `#171717`; tombol primer abu terang berteks gelap; tombol Delete merah `#ff6568` berteks gelap, tahan klik (state `active`) tetap terbaca.
- [ ] **2. Tema terang tidak berubah:** bandingkan layar utama, Settings, dialog dengan rilis sebelumnya; tidak ada perubahan warna.
- [ ] **3. Tautan di tema gelap:** tautan di jawaban chat dan di Settings bergaris bawah; catat tombol-teks bergaya tautan tanpa garis bawah (`R1`).
- [ ] **4. Fokus keyboard:** tekan `Tab` melintasi Settings; catat apakah posisi fokus terlihat (`S2`).
- [ ] **5. Pilih font OS:** Settings > Appearance > UI font dan Code font; kotak pencarian menampilkan font OS; pilih satu, UI berubah langsung; ketik nama font tidak ada, hasil kosong tanpa galat.
- [ ] **6. Font hilang:** pilih font, tutup app, hapus/nonaktifkan font itu dari OS, buka lagi; Settings kembali ke bawaan tanpa galat (`R5`).
- [ ] **7. Paket font:** pilih Geist, Geist Mono, Fira Code; teks berubah; karakter simbol/ikon Nerd Font tampil.
- [ ] **8. Ctrl+Scroll:** di chat, `Ctrl+Scroll` naik/turun mengubah ukuran teks 1 px (10–28); scroll biasa tetap menggulir transkrip; pinch trackpad tidak membuat UI lambat (`R6`).
- [ ] **9. Custom size:** isi 9 dan 29 di Custom; terjepit ke 10 dan 28; tutup dan buka app, ukuran bertahan tanpa kedip.
- [ ] **10. Full Screen Settings:** pilih Settings size Full Screen; panel menutup layar tepat di bawah strip kontrol, tanpa scroll horizontal pada 720x600.
- [ ] **11. Offline:** putuskan jaringan, mulai ulang app; semua font tetap tampil (tanpa permintaan jaringan font).
- [ ] **12. Side chat ikut berubah:** buka side chat di jendela terpisah; ubah tema, ukuran teks, dan font di jendela utama; side chat ikut berubah live.
- [ ] **13. Tahan banting localStorage (opsional, DevTools):** set `works.appearance` ke `{"textSize":"constructor"}`; muat ulang. Hasil yang diharapkan sesudah perbaikan `R3`: ukuran teks 16.

## Batas audit

Tidak ada eksploit atau jalankan Electron pada sesi ini. Tidak ada `npm install` atau build; angka kontras dihitung, bukan diukur di layar. Atribusi lisensi komponen Nerd Font belum dicocokkan dengan isi arsip.
