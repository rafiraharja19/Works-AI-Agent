# Audit Fase 30 (30.9): polish permukaan, logo pihak ketiga, batas lampiran

**Selesai 2026-12-09. Verdict: lulus dengan catatan (menunggu uji manual pemilik di Electron nyata).** Tidak ada temuan kritis atau tinggi. Ditemukan **0 kritis, 0 tinggi, 4 sedang (`S1`–`S4`), 9 rendah (`R1`–`R9`)**. Tidak ada kode produk yang diubah; hanya `docs/design/audit-fase-30.md`, `docs/status/fase-30-9-audit.md`, dan baris Fase 30 di `docs/PLAN.md` (sudah usang, diperbarui). Karena tidak ada temuan tinggi, tidak ada `ask` blocking ke pemilik; hal yang perlu keputusan pemilik ada di bagian "Hal terbuka".

**Basis (PR sudah merge, `origin/main` c829e4d7):** #901 (30.1), #900 (30.2 + inspector mati di New Chat), #906 (30.3), #904 (30.4), #903 (30.6), #905 (30.7), #907 dan #909 (30.5/30.5b logo, 17 logo baru), #908 (lampiran 20), #912 (logo tombol pemicu), #911 dan #902 (aturan logo, penunjuk mockup), #899 (tombol arsip). `ci-ok` **SUCCESS** pada ke-11 PR (`gh pr view`). **30.8 (Margin Explain) belum dikerjakan (berhenti di mockup): di luar audit.**

**Hierarki sumber desain:** (1) mockup vault `D:\Obsidian-Vaults` + `docs/PLAN.md`/rencana; (2) repo Orca hanya bila (1) diam; bentrok: tanya pemilik. Penyimpangan dicatat bersama sumbernya.

**Metode:** `gh pr diff` tiap PR (disimpan sementara, tidak di repo); `rg`/`grep` pola (hex/rgb, `focus-visible`/`ring-`, `outline-`, `eslint-disable`, `.skip/.only`, `<button`, ukuran arbitrer, `dangerouslySetInnerHTML`); pemindaian semua `assets/logos/*` (24 berkas: 20 SVG, 4 PNG); pembacaan `provider-logo.tsx`, `chat-dropzone.tsx`, `upload-limits.ts`, `upload_limits.py`, `tools_local.py`, `app-sidebar.tsx`, `chat-attachment-tile.tsx`, `chat-calc.tsx`, `styles.css`; `npm audit --package-lock-only --omit=dev`; `npm pack @radix-ui/react-context-menu@2.4.4` ke folder kosong; `gh api repos/stablyai/orca/license`. **Tidak dijalankan:** Vitest/tsc/lint/Electron lokal (worktree ini tanpa `node_modules`; junction ke checkout utama kosong, `vite` tidak ada; tidak dipasang karena audit read-only), pengamatan visual screenshot. Bukti uji = `ci-ok` hijau + pembacaan berkas tes.

---

## 1. Kesetiaan pada rencana §5 Fase 30, mockup, dan keputusan pemilik

| Irisan | Sumber/diff | Hasil |
|---|---|---|
| 30.1 B1/B5/B7 (B3 tanpa ubah) | #901; `fase-30-1-settings.md` | Sesuai; B3 tidak diubah atas keputusan pemilik (kartu sudah `border-hairline`), tercatat. `PaneNav` dibiarkan (keputusan pemilik) |
| 30.2 B2/B4/B6/B12 + `inspectorOff` | #900; `routes/chat.tsx:428,939,945` | Sesuai. B12 menyimpang dari mockup (`-8px`) demi rencana: tercatat di status. `inspectorOff = isLanding && !openingConversation` satu gerbang; ada dua tes penjaga |
| 30.3 B10/B11 + revisi dark tombol izin | #906 | Sesuai; revisi dark tercatat dan dijaga `dark-surface.test.ts` |
| 30.4 B8/B9 tile | #904 | Tile `h-8`, `bg-surface-2` di atas `bg-composer`; keputusan pemilik tercatat di status. Mockup vault diam, sumber = rencana §3 |
| 30.5/30.5b logo | #907, #909, #912 | 17 logo baru (Orca 12, simple-icons 4, lobe-icons 1) sesuai provenance; perluasan pemilik 2026-12-09 tercatat |
| 30.6 sidebar | #903 | 245 px, 190–360, tersimpan, klik ganda reset; KP-5 diubah di `rencana-fase-27-36.md:24` (tercatat konsisten) |
| 30.7 ChatCalc | #905 | Chip tersembunyi; angka `--fg`; variabel hijau di dark. Tercatat di status 30.7 |
| Tombol arsip | #899 | 32 px (status `fase-29-9c-arsip-36.md` benar 32; judul PR dan slug masih "36", `R8`) |

**Catatan konsistensi:**
- Keputusan pemilik **tercatat di `docs/status/*` dan `rencana` (hanya KP-5)**, tetapi **tidak masuk `works-design.md` Lampiran A §11** padahal `ui-design.md` §1 mewajibkannya (`S3`).
- Baris Fase 30 di `docs/PLAN.md:72` usang ("30.1 PR terbuka", "30.5 PR terbuka", "30.3 PR terbuka", tanpa 30.2/30.4/#908/#909/#912): **diperbarui pada PR ini.**
- Mockup vault memuat sidebar, bukan ChatCalc, kartu izin, tile lampiran, atau logo: untuk irisan itu sumber = rencana (sah menurut hierarki), dicatat tiap status.

## 2. Token dan penjaga

- **Hex/warna lokal baru di komponen:** `rg` pada baris tambahan 11 PR: nol hex/rgb di `.ts/.tsx/.css` produk. Satu `rgb(48, 209, 88)` ada hanya di skrip Electron `apps/desktop/test/30-7-chatcalc-interaksi.mjs:135` (pembanding uji, bukan produk). Hex lain hanya di `assets/logos/*.svg` dan dokumen. **Lulus.**
- **Ukuran arbitrer baru** (lolos lint, pola `R1` audit 29): `chat-composer.tsx` `max-h-[120px]` (#904), `right-[5px] top-[5px]` titik aktivitas (#900), `after:h-[52px]` pegangan sidebar (#903, mengikuti mockup `.resizer-v`), `py-[7px]` sel tabel ChatCalc (#905). Rendah (`R7`).
- **Penjaga tanpa pengecualian liar:** tidak ada perubahan pada `eslint.config.js` maupun `design-tokens.test.ts` di 11 PR; tidak ada `eslint-disable` baru; tidak ada `.skip/.only/.todo` baru. Satu pengecualian terdokumentasi: `data-archive-action` (#899) mengecualikan tombol arsip dari aturan 40 px layar ≤ 720 px di `styles.css` (`[data-chat-archive] button:not([data-archive-action])`). Sesuai keputusan pemilik; tercatat di status 29.9c.
- **KC-1/§14 (tanpa cincin fokus global):** tidak dilanggar. Tidak ada `ring-*`/`outline-*` baru; satu-satunya `focus-visible:` baru adalah penanda lokal: pegangan sidebar (`focus-visible:after:h-[52px] after:bg-primary`, #903) dan `focus-visible:opacity-100` pada tombol X tile (#904). Kontrol lain mengikuti keputusan global.
- **`raw <button>`:** tidak ada `<button` mentah baru; tile memakai `UnstyledButton` (`chat-attachment-tile.tsx:76`). Lulus. Catatan: tile yang bisa dibuka adalah `div role="button"` (`:43-55`), bukan `<button>`; lolos lint tetapi lihat `R2`.

## 3. Aksesibilitas

| Butir | Bukti | Hasil |
|---|---|---|
| Toggle ChatCalc | `chat-calc.tsx:369` `Button` 24, `aria-expanded`, `aria-controls` hanya saat terbuka | Lulus; label berubah ("Show/Hide variables") **dan** `aria-expanded` berubah sekaligus: pembaca layar membaca keadaan ganda (`R4`) |
| Pemisah sidebar | `app-sidebar.tsx:327-335` `role="separator"`, `aria-orientation`, `aria-label`, `aria-valuemin/max/now`, `tabIndex=0`; panah 16 px, Home/End; nilai dijepit saat baca/tulis storage (`:37-44,272`) | Lulus. Tanpa `aria-valuetext` (nilai px sebagai angka polos), rendah (`R6`) |
| Logo `aria-hidden` | `provider-logo.tsx:118,125,193,202` semua `aria-hidden="true"`, PNG `alt=""` | Lulus (nama selalu terbaca di samping) |
| Kontras angka ChatCalc | `--fg` di atas `--bg`/`--bg-elev` dijaga `design-tokens.test.ts` (≥ 4.5:1) | Lulus |
| Variabel hijau dark | `styles.css:1467-1471` `--status-success-text` #30d158, 7.29:1 di atas `--bg` dark (works-design §2.1); selektor `:root:not([data-theme="light"], [data-theme="tasku-light"])`; penanda non-warna dipertahankan (garis titik, kursor, hover) | Lulus kontras. Terang memakai `--accent-link` (biru) untuk simbol dan `--muted` untuk label chip (`styles.css:1465`): kontras `--muted` di atas latar kartu ChatCalc tidak dijaga tes khusus (`R5`) |
| Target sentuh | Tile `h-8` = 32 px (skala tombol 32, di bawah 44 HIG; sama dengan R7 audit 29); tombol X tile `size-5` = 20 px dan menimpa ujung nama (`chat-attachment-tile.tsx:83`); tombol arsip 32 px mengecualikan aturan 40 px ≤ 720 px | Pengecualian tercatat, rendah (`R3`) |
| Fokus keyboard tile | Tile composer tanpa `onOpen` (tidak fokus), X bisa difokus dan tampil saat `focus-visible` (`:83`); tile pesan bisa fokus (`tabIndex=0`, Enter/Spasi) | Lulus; urutan DOM = urutan tile (dicek Electron 30.4) |
| Tile `role="button"` | `chat-attachment-tile.tsx:43-67` nama aksesibel dari isi: `img alt={name}` **dan** `<span>` nama, jadi nama terbaca ganda; X di dalam `role="button"` akan melanggar nested-interactive bila `onOpen` dan `onRemove` pernah dipasang bersamaan (saat ini tidak: composer tanpa `onOpen`, bubble tanpa `onRemove`) | Rendah, laten (`R2`) |

## 4. Keamanan dan rantai pasok

### 4.1 Logo SVG
- **Pemindaian 20 SVG** (`grep` pola `<script`, `on*=`, `foreignObject`, `href`/`xlink:href`, `<image`, `data:`, `<!--`, `<style`, `<!DOCTYPE`, `<!ENTITY`, `url(http`, `<use`, `<animate`, `<set`, `javascript:`, `<a`, `<iframe`, `<embed`, `<object`, `<?xml`): **nol hit**. Satu-satunya `http` adalah `xmlns="http://www.w3.org/2000/svg"`. Empat PNG (gemini, mistral, hermes, openclaw: 64x64, 8-bit, berkas biasa) tanpa konten aktif.
- **Cara pakai:** `?raw` lalu `dangerouslySetInnerHTML` inline (`provider-logo.tsx`), sumber aset = berkas di repo saat build, bukan input pengguna atau LLM. Penjaga Vitest `provider-logo-provenance.test.ts` memeriksa `<script|\son*=|foreignObject|href\s*=|<image|<!ENTITY|<!DOCTYPE|<!--|<style|<metadata|sodipodi|inkscape` dan `viewBox`. **Cukup untuk ancaman saat ini**, tetapi daftar tidak mencakup `<use`, `<animate`/`<set` (SMIL), `javascript:`, `url(http`, `<a`, `<iframe`/`<embed`/`<object`, dan `data:` (`R9`). `id` duplikat saat inline berulang: `notion.svg` (`clip0_913_11`) dan `supabase.svg` (gradien); isi identik sehingga tidak berbahaya, tetapi kerapuhan bila dua logo berbeda berbagi id.
- **`PROVENANCE.md` lengkap:** tiap dari 24 berkas logo dan tiap id `KNOWN_PROVIDER_LOGOS` punya baris (dijaga tes; diverifikasi manual): sumber, URL (SHA Orca dipin `7189ec2b…`), lisensi, tanggal 2026-12-09, perubahan. Hash berkas tidak dicatat (`R9`). Catatan **WAJIB TINJAU ULANG sebelum rilis publik** ada (`PROVENANCE.md` "Dasar keputusan" dan `THIRD_PARTY_NOTICES.md:296`, `ui-design.md` §6). Lisensi Orca terverifikasi: MIT, "Copyright (c) 2026 Lovecast Inc." (`gh api …/license`).
- **`THIRD_PARTY_NOTICES.md:294-296`** hanya satu paragraf ringkasan; **teks lisensi MIT penuh dan pemberitahuan hak cipta untuk Orca dan lobe-icons tidak dimuat** (MIT mewajibkan pemberitahuan dan teks lisensi ikut disertakan saat didistribusikan); simple-icons CC0 tidak mewajibkan. Ollama (MIT, kode saja) tidak disebut. Belum wajib selama pemakaian pribadi, wajib sebelum distribusi (`S2`).

### 4.2 Batas lampiran 20 (#908)
| Pemeriksaan | Bukti | Hasil |
|---|---|---|
| Konstanta UI dan backend sama | `upload-limits.ts` `MAX_FILES_PER_MESSAGE = 20`, total `60 * MB`; `upload_limits.py` default 20 dan `MAX_UPLOAD_REQUEST_MB` 60 | Konsisten; komentar menandai "HARUS sama". **Tidak ada tes silang UI↔backend** (hanya komentar) |
| Jalur UI | Picker, paste, drop, dan kamera semua lewat `attachChatFile` (`chat-composer.tsx:542`, `chat-dropzone.tsx:11,63`); `camera.ts:18` memakai `maxFiles`; gerbang kirim `chat-store.ts:1954` menolak bila `issue`/`compressing`/total > 60 MB; peringatan composer `chat-composer.tsx:372,914` | Lulus |
| Jalur yang melewati | **Side Chat**: `chat-side-chat.tsx:24,312` `MAX_FILES = 3` konstanta lokal, `onAttachFiles` melewati `attachChatFile` tanpa cek ukuran/total di UI; hanya backend yang menegakkan | Backend menolak, tetapi tidak ada gerbang UI (`S4`) |
| Gambar/PDF (dapat dikompres) | `chat-dropzone.tsx:20-25` total 60 MB tidak dicek saat dilampirkan, hanya setelah kompresi (composer + kirim); batas mentah 50 MB per berkas | Disengaja, terdokumentasi di komentar; **tanpa tes** untuk jalur ini (`S4`) |
| Backend | `validate_uploads` per berkas (`too_many_files`, `file_empty`, `file_too_large`) + `UploadSizeLimitMiddleware` (`request_too_large`, ASGI) hanya pada `/api/chat/stream`; `test_upload_limits.py:168` (20 diterima, 21 ditolak), `request_too_large` diuji dengan batas override kecil (5 000 B) | Lulus. 20 × 10 MB = 200 MB > 60 MB: total yang menang, sesuai komentar kode |
| IPC | `rg` di `apps/desktop/src` tidak menemukan jalur lampiran terpisah; lampiran lewat renderer ke `/api/chat/stream` | Tidak ada jalur lain ditemukan (hanya dibaca, tidak diuji dinamis) |
| `MAX_SHELL_ARTIFACTS` | `tools_local.py:1086` `= upload_limits.MAX_FILES_PER_MESSAGE`; `_shell_artifacts` `:1158`; `_file_artifact` membaca penuh tiap berkas (≤ `MAX_UPLOAD_FILE_BYTES` 10 MB) dan menyimpannya | **#908 tidak menyentuh `tools_local.py`, namun kartu per panggilan `run_shell` naik dari 5 menjadi 20 secara implisit**; batas ikut berubah bila `MAX_FILES_PER_MESSAGE` di-env; tidak ada batas total byte (sampai 200 MB dibaca/disimpan per panggilan); `test_shell_file_artifact_25c7.py:116-118` memakai `tl.MAX_SHELL_ARTIFACTS` sehingga tidak mengunci angkanya (`S1`) |

### 4.3 Dependensi
- **Fase 30 tidak mengubah dependensi:** `git diff 56b628eb..HEAD --stat -- package-lock.json apps/ui/package.json apps/desktop/package.json services/agent/requirements*.txt` kosong.
- **`npm audit --package-lock-only --omit=dev`:** 8 kerentanan (4 rendah, 2 sedang, 2 tinggi): `dompurify`, `ws` (tinggi, dikenal), `katex` + `micromark-extension-math` + `rehype-katex` + `remark-math` (rendah), `@tailwindcss/typography` + `postcss-selector-parser` (sedang). **Identik dengan audit 29; tidak ada kerentanan baru.**
- **`@radix-ui/react-context-menu` 2.4.4 (item S3 audit 29), tinjau tarball sekali:** `npm pack` ke folder kosong; isi `LICENSE`, `README.md`, `dist/`, `package.json`, `src/`; lisensi MIT; tanpa skrip `install`/`preinstall`/`postinstall`; `dist` tanpa `child_process`, `eval`, `new Function`, `fetch`/`XMLHttpRequest`, `process.env`, atau URL; `dist.integrity` registri **identik** dengan `package-lock.json`; terbit 2026-12-07. **Tidak ada temuan; item S3 audit 29 ditutup.** Catatan: `S2` audit 29 (primitif tanpa pemakai) masih berlaku: `rg "ui/context-menu"` di luar tes tidak menemukan pemakai produk.

## 5. Tes

- **Bermakna (bukan tautologi):** `chat-dropzone-limit.test.ts` memakai literal 20 dan pesan galat persis (bukan hanya konstanta); `provider-logo-provenance.test.ts` memindai berkas nyata; `question-card/dark-surface.test.ts` membandingkan kelas latar; `chat-inspector-gating*.test.tsx` merender rute nyata (dipisah per berkas karena state bocor); `chat-calc.test.tsx` 8 tes; skrip Electron memeriksa warna terhitung (bukan kelas).
- **Celah:** (a) `chat-dropzone-limit.test.ts` memalsukan `chat-store`, jadi gerbang total di composer (`chat-composer.tsx:372`) dan kirim (`chat-store.ts:1954`) tidak diuji; (b) tidak ada tes silang UI↔backend untuk 20/60 MB; (c) `MAX_SHELL_ARTIFACTS` tidak dikunci angkanya; (d) pemetaan logo diuji per id, tetapi `BRAND_ALIASES` dan id tak dikenal → tanpa logo hanya sebagian (`provider-logo.test.tsx`); (e) Side Chat tanpa tes batas.
- **Flake:** `apps/desktop/test/30-7-chatcalc-interaksi.mjs:103-104` memakai `Page.reload` lalu `await sleep(2500)` buta (komentar: tanpa jeda, `waitFor` lulus di DOM lama). Melanggar `ui-design.md` ("never blind `sleep`") dan rapuh pada mesin lambat; perbaikan: tunggu penanda muat ulang (mis. `performance.timeOrigin` berubah atau `Page.loadEventFired`) (`R1`). Skrip lain Fase 30 tidak diperiksa baris demi baris.
- **Dilemahkan/dihapus:** `remembers-card.test.tsx` dihapus bersama `RemembersCard` (keputusan pemilik, #901); tidak ada tes lain dihapus atau di-skip.

## 6. Dokumen

- **`cakupan-logo-penyedia.md` (acak 5 butir terhadap kode `origin/main`):** (1) A1 `model-picker.tsx:120` → kode di `:122` (juga ada pemakaian baru `:91` untuk tombol pemicu; B12 sudah tercatat); (2) B2 `keys-section.tsx:263` → `:268`; (3) B3 `:415` → `:423`; (4) C3 `connectors-card.tsx` memuat `BrandLogo`/`ProviderLogo` (OK); (5) C6/C7 `git-row.tsx`, `remote-section.tsx` memakai komponen logo pusat (OK). **Substansi akurat; nomor baris melenceng** (dokumen menyatakan acuan `d95a79d1`) dan teks B7/B8 masih berbunyi "memasang logo berarti mengubah API" meski klasifikasinya sudah MASUK dan terpasang; C16 berklasifikasi MASUK tetapi Edge/Chrome tidak dipasang (dijelaskan hanya di Ringkasan) (`R5` dokumen, lihat `S3`/`R7`).
- **`mockup-acuan.md` selisih terbuka:** radius dialog 10 (mockup) vs 16 (keputusan pemilik), Switch 34×18 vs 32×18: **masih MENUNGGU keputusan pemilik; tidak diputuskan di audit ini** (lihat "Hal terbuka"). Lebar sidebar dan tinggi tombol footer dialog sudah tercatat diputuskan.
- **Penunjuk usang:** `docs/design/works-design.md:285` ("logo hanya bila ... tercatat di `docs/PROVENANCE.md`") menunjuk berkas yang berisi asal salinan TasKU, bukan logo; yang benar `apps/ui/src/assets/logos/PROVENANCE.md` (`S3`).

## 7. Regresi lintas irisan

- **Tumpang tindih berkas non-dokumen antar 11 PR:** `chat-composer.tsx` (#904 strip `flex-wrap max-h-[120px]`, #908 peringatan total), `provider-logo.tsx`/`providers-section.tsx`/`usage-section.tsx`/`provider-logo*.test` (#907, #909), `model-picker.test.tsx` (#907, #912), `styles.css` (#899, #900, #905). Tidak ada konflik logis ditemukan: kedua perubahan composer saling melengkapi (20 tile membungkus dalam 120 px dan gulir internal; peringatan total memakai `MAX_UPLOAD_REQUEST_BYTES`). `model-picker.tsx` hanya disentuh #912 (kode); `PaneCard` kit hanya menerima prop `icon` aditif (#909).
- **Kartu `PaneCard`:** default tak berubah sehingga pane lain tidak terpengaruh.
- **Keadaan Fase 28-29:** token tema tidak berubah (`styles.css` hanya ditambah blok ChatCalc/arsip); skala tombol 24/28/32/36 dipakai (`Button size={24}` pada toggle ChatCalc); KC-1 utuh; `AlertDialog`/`Dialog` tidak disentuh. Tombol arsip kembali ke bawaan IconButton 32 (sejalan keputusan 29.9b/c).
- **Risiko sisa dari audit 29 (tidak berubah):** tanpa cincin fokus global; `dangerouslySetInnerHTML` KaTeX/Mermaid/QR; `dompurify`/`ws`.

---

## Temuan

### Kritis
Tidak ada.

### Tinggi
Tidak ada.

### Sedang
- **S1 — Kartu berkas `run_shell` naik 5 → 20 secara implisit, tanpa batas total byte.** `services/agent/tools_local.py:1086` (`MAX_SHELL_ARTIFACTS = upload_limits.MAX_FILES_PER_MESSAGE`), `:1158`; PR #908 tidak menyentuh berkas ini. *Jalur:* satu panggilan `run_shell` yang membuat 20 berkas ≤ 10 MB membaca dan menyimpan hingga 200 MB (sebelumnya 50 MB) dan memperbesar muatan kartu; angka juga ikut berubah bila `MAX_FILES_PER_MESSAGE` di-env. Tes memakai `tl.MAX_SHELL_ARTIFACTS` sehingga tidak mengunci angkanya. *Rekomendasi:* konstanta tersendiri (nilai diputuskan pemilik: 5 atau 20), batas total byte per panggilan (mis. `MAX_UPLOAD_REQUEST_BYTES`), tes yang mengunci angka dan total.
- **S2 — `THIRD_PARTY_NOTICES.md` belum memuat teks lisensi MIT penuh dan hak cipta Orca/lobe-icons.** `THIRD_PARTY_NOTICES.md:294-296` (juga PROVENANCE tabel `tavily`, baris Orca). *Jalur:* aman selama pemakaian pribadi; sebelum distribusi, MIT mewajibkan pemberitahuan dan teks lisensi ikut serta; Ollama (MIT, kode) tidak disebut. *Rekomendasi:* tambah blok lisensi MIT (Lovecast Inc. 2026, LobeHub 2023, Ollama) dan ringkasan CC0 simple-icons; tandai sebagai prasyarat rilis publik di checklist rilis (selaras "WAJIB TINJAU ULANG").
- **S3 — Keputusan pemilik Fase 30 tidak tercatat di `works-design.md` §A11, `PLAN.md` usang, penunjuk provenance salah.** `docs/design/works-design.md:285` (menunjuk `docs/PROVENANCE.md`), tidak ada entri A11 untuk: sidebar 245/190–360, tile `h-8` + `bg-surface-2`, kontras angka ChatCalc + variabel hijau dark, latar tombol izin dark, tombol arsip 32 (pengecualian 40 px), B12 rencana mengalahkan mockup; `docs/PLAN.md:72` usang (diperbaiki di PR ini). *Jalur:* `ui-design.md` §1 menyebut `works-design.md` satu-satunya kebenaran desain; pembaca berikutnya (atau agen) tidak menemukan keputusan itu dan bisa membalikkannya. *Rekomendasi:* satu PR dokumen menambah entri A11 bertanggal dan memperbaiki penunjuk di baris 285.
- **S4 — Gerbang batas lampiran punya celah uji dan satu jalur tanpa gerbang UI.** `chat-side-chat.tsx:24,312` (`MAX_FILES = 3` lokal, tanpa cek ukuran/total di UI; hanya backend), `chat-composer.tsx:372` dan `chat-store.ts:1954` (total 60 MB untuk gambar/PDF dicek hanya pascakompresi) tanpa tes; `chat-dropzone-limit.test.ts` memalsukan `chat-store`. *Jalur:* Side Chat dapat mengirim berkas besar dan baru ditolak backend (pesan galat backend, bukan UI); regresi pada gerbang total tidak tertangkap CI. *Rekomendasi:* tes gerbang total (composer dan kirim) dan tes paritas konstanta UI↔backend; Side Chat memakai `upload-limits.ts` (atau dicatat sebagai pengecualian).

### Rendah
- **R1** Flake: `30-7-chatcalc-interaksi.mjs:103-104` `sleep(2500)` buta sesudah `Page.reload`. Ganti dengan sinyal muat ulang.
- **R2** Tile lampiran `role="button"` `div`: nama ganda (`img alt` + teks) dan potensi nested-interactive bila `onOpen` + `onRemove` dipasang bersamaan (`chat-attachment-tile.tsx:43-67,76-86`). Pakai `alt=""` untuk gambar dan `aria-label` tunggal, atau pisahkan tombol buka dan hapus.
- **R3** Target sentuh: tile 32 px dan tombol X 20 px menimpa ujung nama (`chat-attachment-tile.tsx:83`); tombol arsip 32 px mengecualikan aturan 40 px ≤ 720 px. Pengecualian tercatat; sama dengan `R7` audit 29.
- **R4** Toggle ChatCalc mengubah label dan `aria-expanded` sekaligus (`chat-calc.tsx:369`): pilih salah satu (label tetap "Variables" + `aria-expanded`).
- **R5** Warna variabel: dark memakai token semantik "sukses" (hijau) untuk penanda "bisa diklik", terang memakai biru `--accent-link`; kontras `--muted` label chip di terang tidak dijaga tes khusus (`styles.css:1465-1471`). Konfirmasi pemilik, tambah kasus ke `design-tokens.test.ts`.
- **R6** Pemisah sidebar tanpa `aria-valuetext` ("245 pixels") dan tanpa `aria-controls` (`app-sidebar.tsx:327-335`).
- **R7** Ukuran arbitrer baru lolos lint: `max-h-[120px]`, `right-[5px] top-[5px]`, `py-[7px]`, `after:h-[52px]` (lihat §2).
- **R8** #899 berjudul/ber-slug "36 px" padahal hasilnya 32 px (`fase-29-9c-arsip-36.md` benar 32): rujukan menyesatkan; tidak ada perubahan kode perlu.
- **R9** Rantai pasok logo: penjaga SVG tidak mencakup `<use`, `<animate`/`<set`, `javascript:`, `url(http`, `<a`, `<iframe|embed|object`, `data:`; id duplikat (`notion.svg`, `supabase.svg`); tanpa hash berkas di `PROVENANCE.md`; dokumen `cakupan-logo-penyedia.md` nomor baris melenceng (A1 `:120`→`:122`, B2 `:263`→`:268`, B3 `:415`→`:423`) dan teks B7/B8/C16 tidak sinkron dengan klasifikasi MASUK. Perbaiki bersama (satu irisan kecil).

## Rekomendasi irisan perbaikan (usulan nomor)

| Nomor | Isi | Temuan | Ukuran |
|---|---|---|---|
| **30.9b** | Backend: konstanta `MAX_SHELL_ARTIFACTS` tersendiri + batas total byte + tes angka | S1 | S-s |
| **30.9c** | Dokumen: entri A11 `works-design.md`, penunjuk baris 285, perbaiki `cakupan-logo-penyedia.md`; blok lisensi MIT/CC0 di `THIRD_PARTY_NOTICES.md` | S2, S3, R9 (dokumen) | S-s |
| **30.9d** | Tes: gerbang total composer/kirim, paritas konstanta UI↔backend, Side Chat memakai `upload-limits.ts`, ganti `sleep` buta di skrip 30-7 | S4, R1 | S-m |
| **30.9e** | Aksesibilitas kecil: tile (`R2`), toggle ChatCalc (`R4`), `aria-valuetext` (`R6`), perketat penjaga SVG + hash PROVENANCE (`R9`) | R2, R4, R6, R9 | S-m |

(30.8 Margin Explain tetap ⏸ menunggu mockup; tidak termasuk.)

## Hal terbuka untuk pemilik (tidak diputuskan di audit ini)

1. **Radius dialog:** mockup vault 10 px vs keputusan 16 px (`mockup-acuan.md`). Mana yang berlaku?
2. **Lebar Switch:** mockup 34×18 vs 32×18. Mana yang berlaku?
3. **`MAX_SHELL_ARTIFACTS`:** tetap 20 (mengikuti lampiran) atau kembali 5? Perlu batas total byte? (`S1`)
4. **Side Chat:** tetap 3 berkas dengan konstanta lokal, atau mengikuti `upload-limits.ts`? (`S4`)
5. **Variabel ChatCalc dark:** hijau token "sukses" sebagai penanda "bisa diklik" disetujui, atau biru `--accent-link` seperti terang? (`R5`)
6. **Edge/Chrome (C16)** dan `style-dashboard` Claude Code/Codex: tetap tanpa logo karena hanya di kalimat, atau dipasang? Klasifikasi MASUK di dokumen belum terwujud.
7. **Tile lampiran `h-8` (32 px)** dan tombol X 20 px: diterima sebagai pengecualian target sentuh?

## Checklist uji manual pemilik (Electron nyata, terang dan gelap, lebar 1280 dan 720)

Jalankan di `WORKS_DATA_DIR` terisolasi (`NO_PROXY=127.0.0.1,localhost`).
1. **Logo, halaman demi halaman:** Chat → menu model (logo per penyedia di grup dan di **tombol pemicu**, Auto tanpa logo); Settings → Models & keys (kartu penyedia, grup model, daftar Add provider, judul "Connect …", "Get Ollama models"), API keys (Gemini/Groq/Anthropic, Tavily, Brave, Claude Code), Import keys, Usage (tabel harian + By model), Access (daftar MCP + dialog Configure), Plugins, Developer (openclaw/hermes), Browser (Playwright), Notifications/Remote/WhatsApp/Email/Google (Telegram, WhatsApp, Gmail, Google, Drive); Inspector → Environment, Connectors, Git row (GitHub); Knowledge → katalog. Logo monokrom terbaca di terang dan gelap; id tak dikenal tanpa logo (tidak ada ikon rusak); logo `aria-hidden`.
2. **New Chat tanpa inspector:** buka New Chat: tidak ada rail/inspector, tidak ada toggle rail, toolbar tersembunyi; "Background tasks" nonaktif; kirim pesan pertama → rail dan toggle muncul; incognito tanpa pesan = aturan New Chat.
3. **Sidebar:** tarik pegangan tepi kanan (190–360, bawaan 245), klik ganda reset ke 245, Tab ke pemisah lalu panah kiri/kanan (16 px) dan Home/End, muat ulang → lebar tersimpan; Bots dan Recents terbuka bawaan, accordion buka/tutup (`aria-expanded`); lebar ≤ 900 px memakai drawer.
4. **20 lampiran:** lampirkan 20 berkas (picker, paste, drop): ke-21 ditolak dengan toast "At most 20 files per message."; strip composer membungkus dan menggulir di dalam 120 px; X tiap tile bisa difokus; total > 60 MB: berkas non-kompresi ditolak, gambar/PDF memunculkan peringatan "N MB of 60 MB per message" dan kirim terblokir; tile di bubble terbuka ke pratinjau; kirim: backend menerima 20, menolak 21 dan > 60 MB. Side Chat: 3 berkas.
5. **ChatCalc:** chip variabel tersembunyi bawaan; tombol "Show variables" (Enter/Spasi) membuka; klik simbol rumus membuka chip + penyunting; hasil hitung sama; angka dinamis jelas terbaca; dark: simbol bisa diklik hijau dengan garis titik, hasil turunan netral; terang tidak berubah.
6. **Kartu chat dan berkas:** kartu izin/pertanyaan ramping (dark: tombol menyatu dengan latar kartu, hover terlihat), latar `chat-artifact-*` terpisah dari transkrip; `ChatFileResult` berikon jenis berkas.
7. **Settings (30.1):** tanpa bar `PaneNav` di Access/Subagents; judul + cari sticky saat nav digulir; tanpa kartu "What Works remembers".
8. **Tombol arsip:** dialog arsip, tombol Restore/Delete 32×32 di 1280 dan 720.
9. **Tema dan tata letak:** ganti terang/gelap/`tasku-light`; tanpa scroll horizontal di 720x800 dan 720x600; keyboard saja: Tab melintasi chat → sidebar → Settings (catat fokus tak terlihat, risiko sisa KC-1).
10. **Bandingkan dengan mockup vault** (`D:\Obsidian-Vaults\mockup-works-unified.html`) untuk sidebar; untuk ChatCalc/kartu izin/tile mockup vault diam (sumber = rencana).
