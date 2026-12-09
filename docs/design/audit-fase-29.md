# Audit kesetiaan, aksesibilitas, keamanan, dan rantai pasok Fase 29 (29.9)

**Selesai 2026-12-09. Verdict: lulus dengan catatan (menunggu uji manual pemilik di Electron nyata).** Tidak ada temuan tinggi pada kode Fase 29. Ditemukan **3 temuan sedang (`S1`–`S3`)** dan **7 catatan rendah (`R1`–`R7`)**. Tidak ada kode produk yang diubah. Karena tidak ada temuan tinggi, tidak ada `ask` blocking ke pemilik; temuan sedang disarankan masuk satu irisan perbaikan kecil (29.9b).

**Basis (PR sudah merge, `git diff 6e2dbaf3..56b628eb`, 226 berkas, +2606/−667):** #893 (29.1 tombol), #894 (29.2 kontrol pilihan), #895 (29.3 menu/ContextMenu/popover/tooltip), #896 (29.4 dialog dan toast). `ci-ok` hijau pada keempat PR (`gh pr view`).

**Hierarki sumber desain:** mockup (`docs/design`) dan `docs/PLAN.md` = sumber pertama; repo Orca = sumber kedua hanya bila keduanya diam. Penyimpangan dicatat bersama sumbernya di bawah.

**Metode:** pembacaan diff dan kode terhubung (`dialog.tsx`, `alert-dialog.tsx`, `app-toaster.tsx`, `context-menu.tsx`, `tooltip.tsx`, `button.tsx`, `switch.tsx`, `icon-button.tsx`, `notify.ts`); `rg` pola (`dangerouslySetInnerHTML`, `innerHTML`, `window.open`, `<button`, `type="checkbox"`, `<select`, `role="dialog"`, ukuran arbitrer, hex/rgb); `git diff` pada berkas `*.test.*`; `npm audit --package-lock-only --omit=dev`, `npm view` untuk paket baru; Vitest `src/components/ui` + `design-tokens.test.ts` (`--maxWorkers=2`). **Tidak dijalankan:** Electron nyata, `vite build` (ukuran bundel tidak terukur), Vitest penuh (diserahkan ke CI sesuai kontrak), pengamatan visual 138 berkas #893 satu per satu.

**Catatan skill:** skill `securitymaxxing` (`diff`, `llm`, `secrets`, `authz`) tidak tersedia pada runtime agen ini; telaah manual setara: `diff` (diff penuh primitif + pemakai), `secrets` (tidak ada rahasia baru pada berkas yang disentuh), `llm` (jalur konten server/LLM ke toast/dialog), `authz` (batas `window.open` dan IPC). Graf `graphify` tidak dipakai (`graphify-out` tidak tersedia di worktree); penelusuran terarah dengan `rg` cukup.

---

## (a) Kesetiaan keputusan pemilik

| Keputusan | Bukti | Hasil |
|---|---|---|
| Skala 24/28/32/36, bawaan 32 | `button.tsx:15-20` (`h-6/7/8/9`), `:34-39` (`"24"`, `"28"`, `"32"`, `"36"`) | Lulus |
| Button `sm`→24, `page`→28, `icon`→32 `square` | `button.tsx:34-38`, `square` `px-0`; alias lama dihapus | Lulus |
| ToolbarButton 28 | `toolbar-button.tsx` | Lulus |
| Switch 32×18 | `switch.tsx:20` `h-[18px] w-8`, knob `h-3.5 w-3.5` | Lulus (varian `sm` 28×16 di `:21` tidak ada di keputusan; lihat `R5`) |
| Radius dialog 16 | `dialog-styles.ts:20` `rounded-2xl`; sumber: mockup `.dlg` | Lulus |
| Tooltip terbalik | `tooltip.tsx` (latar `foreground`, teks `background`); **sumber: Orca** (komentar kode: "mockup/PLAN diam") | Lulus; penyimpangan sumber dicatat |
| Toast kanan bawah 330 px, radius 12, offset 16 | `app-toaster.tsx:19-24`; sumber: mockup `.toast.ta` | Lulus |
| Offset bawah toast 120 px bila composer ada | `app-toaster.tsx:23`; **keputusan irisan, bukan mockup/PLAN/Orca** | Penyimpangan tercatat; terukur oleh 29.4, pemilik perlu menyetujui (`R6`) |
| 36 hanya eksplisit | `rg size={36}`/`size-9` pada pemakai: hanya `icon-button.test.tsx` dan `app-sidebar.tsx:178` (`className="size-9"`, lihat `R2`) | Lulus dengan catatan |
| Tema terang dan `tasku-light` tidak berubah | `git diff 6e2dbaf3..56b628eb -- apps/ui/src/styles.css` kosong (tidak ada perubahan token tema) | Lulus |
| Tanpa warna/hex/ukuran lokal baru | `rg` pada baris tambahan: tidak ada hex/rgb baru pada kode produk. Ukuran arbitrer baru: `w-[min(380px,calc(100vw-2rem))] max-h-[460px]` (`style-dashboard.tsx:316`), `border-[0.5px]` (`button.tsx`, varian 24), `max-w-[400px]`/`max-w-[480px]` (`dialog-styles.ts`), `py-[5px]`, `h-[30px]`, `p-[3px]`, `my-[3px]`, `h-[0.5px]` (`menu-styles.ts`), `w-[210px]` (`dropdown-menu.tsx`) | Lulus untuk warna; ukuran arbitrer lolos lint (lihat `R1`) |

## (b) Migrasi pemakai

- `<button>` mentah di `apps/ui/src`: hanya `components/icon-button.tsx:50`, `components/toolbar-button.tsx:21`, `components/ui/unstyled.tsx:11` (pembungkus resmi). **Lulus.**
- `<input type="checkbox">`: hanya di `components/ui/checkbox.tsx:24` (primitif, `sr-only`). `<select>` mentah: tidak ada. `type="radio"` mentah: tidak ada. **Lulus.**
- Dialog/modal ad hoc yang tersisa (bukan Radix `Dialog`/`AlertDialog`), risiko:
  | Berkas | Peran | Fokus/Esc/aria | Risiko |
  |---|---|---|---|
  | `app-sidebar.tsx:135-150` | drawer navigasi sempit | `useModalPanelFocus` (jebak, Esc, kembali), `aria-modal` | Rendah |
  | `chat-artifact-diagram.tsx:619-640` | diagram layar penuh | `useModalPanelFocus`, `aria-modal` | Rendah |
  | `chat-file-preview-panel.tsx:222-259` | pratinjau berkas | `useModalPanelFocus`, `aria-modal` | Rendah |
  | `chat-image-lightbox.tsx:56-89` | lightbox gambar | `useModalPanelFocus` + `keydown` panah | Rendah |
  | `style-dashboard.tsx:310`, `chat-suggestions.tsx:62`, `chat-explain-markers.tsx:86` | popover non-modal `role="dialog"` | tanpa `aria-modal` (sengaja non-modal); jebak fokus tidak ada | Rendah |
  Overlay, `z-(--z-modal)`, dan radius ditulis sendiri sehingga tidak otomatis mengikuti `dialog-styles.ts` (radius 16, ukuran) (`R3`).
- `lib/confirm.tsx:13` masih jatuh ke `window.confirm` bila `<ConfirmHost />` tidak dipasang (hanya jalur test; produk memasang host). Rendah.
- **Primitif `ContextMenu` tidak dipakai di kode produk.** `rg "ui/context-menu"` di luar `menus-29-3.test.tsx` kosong; `inspector/files-card.tsx:89` memakai `onContextMenu` sendiri. Dependensi baru + 169 baris tanpa pemakai (`S2`).

## (c) Aksesibilitas

- **IconButton/ToolbarButton:** `label` wajib oleh tipe (`icon-button.tsx:10-11`, `aria-label={label}` `:53`). Lulus. 
- **Dialog:** Radix `Dialog` memberi fokus terjebak/kembali, `Esc`, `role="dialog"`; `aria-modal="true"` eksplisit (`dialog.tsx:46`); tombol Close berlabel (`:53`). `AlertDialog` (`alert-dialog.tsx:49`): `role=alertdialog`, tanpa tutup lewat klik latar, tanpa tombol Close. Catatan: `aria-labelledby`/`aria-describedby` diturunkan Radix dari `Title`/`Description`; pemakai yang tidak merender `Description` memicu peringatan Radix dan tanpa `aria-describedby` (`R4`). Uji `dialog-toast-29-4.test.tsx` (11 tes) mencakup aria, Esc + fokus kembali, jebakan fokus.
- **Toast:** Sonner `aria-live="polite"`, jeda saat hover, `closeButton`. Lulus.
- **Menu:** Radix `role=menu/menuitem`, panah, Home/End, Enter/Space, `Esc`; `menus-29-3.test.tsx` mencakup tetapi **gagal dimuat di worktree ini** karena `@radix-ui/react-context-menu` tidak ada di `node_modules` bersama (junction ke checkout utama); CI memasangnya (hijau).
- **Target sentuh:** 24/28 px di bawah 44 (HIG) tetapi sesuai keputusan pemilik; `styles.css:1301-1362` memberi 40 px di layar ≤720 px. Checkbox `max-md:min-h-8`. Catat sebagai risiko sisa (`R7`).
- **KC-1 / §14 (tanpa cincin fokus global):** tidak dilanggar: `button.tsx`, `switch.tsx`, `checkbox.tsx` tidak menambah `focus-visible`/`ring`; item menu memakai `outline-none` dengan penanda `focus:bg-pop-hl` (`menu-styles.ts:33,38`). **Dampak (risiko sisa):** `Button`, `IconButton`, `Switch`, `Checkbox`, `Radio`, dan tombol Close dialog tidak punya penanda fokus apa pun; pengguna papan ketik tidak melihat posisi fokus (WCAG 2.4.7 disengaja menyimpang). Menu dan Select punya sorotan item, jadi dampak terbesar ada pada tombol dan kontrol pilihan di form.

## (d) Keamanan

- **Toast/dialog/menu tidak merender HTML mentah:** `rg dangerouslySetInnerHTML|innerHTML|outerHTML|insertAdjacentHTML` pada berkas Fase 29 (`ui/*`, `app-toaster.tsx`, `notify.ts`): **nol**. Pesan toast, judul, dan deskripsi dirender sebagai string React/Sonner (di-escape). `notify.error` menambah `code` dan `hint` dari `describeError` (string tetap per kode galat), bukan HTML. **Lulus.**
- `dangerouslySetInnerHTML` yang ada di produk (bukan bagian Fase 29, tidak disentuh diff): `math-code.tsx:17,19` dan `chat-calc.tsx:352,359` (keluaran KaTeX), `chat-artifact-diagram.tsx:562` (SVG Mermaid, `securityLevel: "strict"` `:153`), `settings/remote-section.tsx:43` dan `whatsapp-card.tsx:51` (SVG QR dari backend). Di luar lingkup; dicatat sebagai permukaan yang perlu audit tersendiri bila konten LLM bisa mencapainya (lihat risiko sisa 2).
- **`window.open`:** semua memakai `noopener` (`use-save-file.ts:32`, `git-row.tsx:130`, `composer-editor.tsx:388`, `chat-file-preview-panel.tsx:477`, `google-section.tsx:405`, `email-card.tsx:65` hanya `noopener`, `picker.ts:61`). Gerbang sebenarnya ada di proses utama: `main.mjs:156-159` `setWindowOpenHandler` → `shouldOpenExternally(url)` lalu `{ action: "deny" }` (jendela baru tidak pernah dibuat). `git-row.tsx:130` meneruskan `prData.url` dari backend tanpa pemeriksaan skema di renderer; aman karena gerbang `shouldOpenExternally` (rendah; pertahanan berlapis dipertahankan). Tidak ada navigasi dari konten toast/dialog.
- **ContextMenu tidak membocorkan data:** tidak ada pemakai produk (lihat `S2`); primitif tidak membaca/menyimpan data apa pun. Proses utama punya `context-menu` native (`main.mjs:163-168`) untuk ejaan; Radix memanggil `preventDefault` pada `contextmenu` sehingga tidak tumpang tindih.
- **Rahasia:** tidak ada rahasia baru pada berkas yang disentuh.

## (e) Rantai pasok: `@radix-ui/react-context-menu ^2.4.4`

| Pemeriksaan | Hasil |
|---|---|
| Versi terkunci | `2.4.4` (`package-lock.json`, `node_modules/@radix-ui/react-context-menu`), rentang `^2.4.4` di `apps/ui/package.json` |
| Asal | `https://registry.npmjs.org/@radix-ui/react-context-menu/-/react-context-menu-2.4.4.tgz` |
| Integritas | lockfile `sha512-g89OmEzR7sEvpgXPnqiKOVUOcvOIop4ch6xiW1NUnlVblvL4wtZgM1IPyunFY2d9Li/k6dYp5345eOyONuK8iA==` **identik** dengan `npm view … dist.integrity`; tanda tangan registri (`dist.signatures`) ada |
| Maintainer | `hadihallak`, `chancestrickland`, `mark-workos`, `npm-workos` (WorkOS); repo `github.com/radix-ui/primitives`; paket sejak 2020-12-15 |
| Lisensi | MIT (paket dan seluruh transitif baru: `react-arrow 1.1.20`, `react-collection 1.2.3`, `react-compose-refs 1.1.7`, `react-context 1.3.2`, `react-use-layout-effect`, `react-use-size 1.1.7`, `@radix-ui/utils 0.0.5`) |
| Skrip instalasi | tidak ada `hasInstallScript` pada entri baru; `scripts` paket hanya `lint`/`build`/`clean`/`reset`/`types:*` (tidak berjalan saat pasang) |
| Ukuran | tarball paket: 17 berkas, 150.089 B terbongkar (termasuk `.d.ts`/peta sumber). Ukuran bundel `dist` **tidak diukur** (tanpa `vite build`); karena `react-menu` dan sebagian besar dependensi sudah dipakai `dropdown-menu`, tambahan nyata diperkirakan kecil (tidak terverifikasi) |
| `npm audit --omit=dev` | 8 kerentanan total (4 rendah, 2 sedang, 2 tinggi), **tidak ada yang menyangkut `@radix-ui/*`**: `dompurify` (tinggi), `ws` (tinggi), `@tailwindcss/typography` + `postcss-selector-parser` (sedang), `katex`, `micromark-extension-math`, `rehype-katex`, `remark-math` (rendah). Semua sudah ada sebelum Fase 29 dan di luar lingkup ini; perlu ditindaklanjuti terpisah (`dompurify`/`ws` bertingkat tinggi) |
| Kesegaran rilis | `2.4.4` terbit 2026-12-07 20:11 UTC, dua hari sebelum audit, bersama `react-arrow 1.1.20` (2026-12-07 20:10) dan `2.4.3` (2026-12-06). Pola rilis kandidat (`-rc.*`) normal bagi Radix, tetapi versi sangat baru belum teruji waktu (`S3`) |
| `THIRD_PARTY_NOTICES.md` | `@radix-ui/react-context-menu` **belum tercatat** (daftar `:122-128` hanya `alert-dialog`, `dialog`, `dropdown-menu`, `popover`, `radio-group`, `slot`, `tooltip`); ditambahkan pada PR ini (dokumen) |

## (f) Regresi

- **Suite uji:** `ci-ok` hijau pada #893–#896. Lokal: `src/components/ui` + `design-tokens.test.ts` = 71 suite, 284 tes lulus; 1 suite (`menus-29-3.test.tsx`) tidak dapat dimuat (modul context-menu tak terpasang di `node_modules` bersama; bukan galat kode). Status 29.4 mencatat `src/components` 181 berkas / 1555 tes lulus.
- **Tes dilemahkan/dihapus (`git diff -- *.test.*`):** tidak ada tes dihapus, tidak ada `.skip/.only/.todo` baru; 3 berkas tes baru (`controls-29-2`, `dialog-toast-29-4`, `menus-29-3`). Perubahan pada 12 tes lama adalah migrasi nilai (`size="sm"`→`size={24}`, `size-8`→`size-8` via `square`, dll.). Dua catatan:
  - `settings/size-buttons.test.ts`: aturan dilonggarkan dari `size="(sm|icon)"` menjadi `size={24}|square` — `square` tanpa `size` lolos walau berukuran 32 (bawaan), jadi tombol persegi 32 di Settings tidak lagi ditangkap (`R9`).
  - `chat-composer-side.test.tsx`: pernyataan `buttonVariants({variant:"plain", size:"icon"})` diganti nilai baru; tetap menegaskan tidak ada transform/bayangan hover.
- **Perubahan perilaku tak sengaja (sampel risiko tinggi):** `IconButton` bawaan kini 28 (`icon-button.tsx:20`), sebelumnya `md` (30 px). Pemetaan keputusan memetakan `md`→32, jadi pemakai tanpa `size` (hingga 33 dari 72 pemakai, hitungan `rg` satu baris, perlu verifikasi) menjadi lebih kecil, bukan sama (`S1`). Penimpaan ukuran lokal pada IconButton: `app-sidebar.tsx:178` (`size-9`), `chat-explain-markers.tsx:196,200` (`size={28}` + `className="size-6"`), `subagents-card.tsx:162` (`size={28}` + `size-[22px]`) (`S1`/`R2`).
- Sampel composer/sidebar/settings/inbox: lulus uji Electron 29.1 (`29-1-tombol-interaksi.mjs`: inbox, settings, chat + sidebar, terang/gelap, 720/1280/1920). Tidak diulang pada audit ini.

---

## Temuan

### Tinggi
Tidak ada.

### Sedang
- **S1 — DITUTUP di 29.9b (sebagian tidak berlaku).** Klaim "bawaan IconButton bergeser ke 28" salah baca: `size = 28` di baris 20 adalah `toolbar-button.tsx` (benar 28); bawaan `IconButton` sudah 32 sejak 29.1 (`icon-button.tsx:33`), jadi pemakai tanpa `size` tidak mengecil. Sisanya: `app-sidebar.tsx:178` kini `size={36}`; `chat-explain-markers.tsx:196,200` kini `size={24}` tanpa kelas lokal; tes penjaga di `icon-button.test.tsx` melarang kelas `size-*`/`h-*`/`w-*` pada IconButton. Pengecualian terdokumentasi (keputusan pemilik): Stop subagen `subagents-card.tsx:162` tetap 22 px (baris padat sejajar avatar 22 px); `chat-archive-dialog.tsx:206,215` tetap 40 px (sejajar baris `min-h-10`, ditemukan tes penjaga, menunggu keputusan pemilik). Teks asli temuan: **Bawaan `IconButton` bergeser dan ukuran dipaksa lokal.** `apps/ui/src/components/icon-button.tsx:20` (`size = 28`); penimpaan: `app-sidebar.tsx:178`, `chat-explain-markers.tsx:196,200`, `subagents-card.tsx:162`. *Jalur:* pemakai yang mengandalkan bawaan lama `md` (30→32) kini 28 sehingga target klik mengecil; penimpaan `size-6`/`size-[22px]` menghasilkan target 24/22 px, di bawah skala dan target sentuh, sementara prop `size={28}` menyesatkan pembaca dan tes. *Saran:* tetapkan bawaan (pemilik memilih 28 atau 32), hapus penimpaan atau pakai `size={24}`.
- **S2 — `ContextMenu` + dependensi baru tanpa pemakai.** `apps/ui/src/components/ui/context-menu.tsx`, `apps/ui/package.json` (`@radix-ui/react-context-menu`), `inspector/files-card.tsx:89` (`onContextMenu` buatan sendiri). *Jalur:* menambah permukaan rantai pasok (7 paket, ~530 baris lockfile) tanpa fitur yang memakainya; menu klik kanan tetap manual sehingga keputusan "ContextMenu primitif" belum terwujud di produk. *Saran:* migrasikan `files-card.tsx` ke `ContextMenu` pada irisan berikut, atau tunda dependensi sampai ada pemakai.
- **S3 — Versi dependensi baru berumur dua hari.** `package-lock.json` (`react-context-menu 2.4.4`, `react-arrow 1.1.20`, terbit 2026-12-07). *Jalur:* paket publik yang baru dirilis adalah vektor serangan rantai pasok klasik (akun maintainer diambil alih); integritas cocok registri dan tanpa skrip pasang, jadi risiko rendah, tetapi belum melewati masa tunggu. *Saran:* biarkan lockfile menahan versi (sudah), jangan `npm update` otomatis; tinjau diff tarball sekali sebelum rilis 1.13.0.

### Rendah
- **R1** Ukuran arbitrer lolos lint: `style-dashboard.tsx:316` (`w-[min(380px,…)] max-h-[460px]`), `menu-styles.ts` (`py-[5px]`, `h-[30px]`, `p-[3px]`), `dropdown-menu.tsx` (`w-[210px]`). Tambahkan ke token atau izinkan eksplisit di `eslint.config.js`.
- **R2** `app-sidebar.tsx:178` `className="size-9"` pada IconButton bawaan: 36 implisit, tidak lewat `size={36}` (keputusan: 36 hanya eksplisit).
- **R3** Empat modal ad hoc (`app-sidebar`, `chat-artifact-diagram`, `chat-file-preview-panel`, `chat-image-lightbox`) menulis overlay dan radius sendiri, tidak memakai `dialog-styles.ts`; radius 16 tidak dijamin.
- **R4** `AlertDialog`/`Dialog` tanpa `Description` tidak punya `aria-describedby`; tak ada uji yang memaksa `Description` pada tiap pemakai.
- **R5** Switch varian `sm` 28×16 (`switch.tsx:21`) tidak tercantum di keputusan pemilik (32×18 saja). Konfirmasi atau hapus.
- **R6** Offset toast bawah 120 px (`app-toaster.tsx:23`) adalah keputusan irisan di luar mockup/PLAN/Orca; minta persetujuan pemilik.
- **R7** Target sentuh 24/28 px di bawah 44 (HIG) di layar lebar; hanya ≤720 px memakai 40 px (`styles.css:1301`).
- **R8** `lib/confirm.tsx:13` jatuh ke `window.confirm` tanpa host (hanya test). Tidak berdampak produk.
- **R9** `size-buttons.test.ts`: `square` lolos tanpa `size={24}`, penjaga melemah.

## Risiko sisa
1. Tanpa cincin fokus (KC-1/§14): pengguna papan ketik tidak melihat fokus pada Button/IconButton/Switch/Checkbox/Radio/Close dialog. Keputusan pemilik; risiko aksesibilitas (WCAG 2.4.7) tetap.
2. `dangerouslySetInnerHTML` pada KaTeX, SVG Mermaid, dan SVG QR di luar Fase 29; belum diaudit pada irisan ini. Disarankan audit tersendiri, terutama jalur konten LLM ke `math-code`/`chat-calc`.
3. `npm audit`: `dompurify` dan `ws` bertingkat tinggi (di luar Fase 29).
4. Ukuran bundel tidak diukur; uji Electron nyata pasca-audit belum dilakukan (lihat checklist).
5. Cakupan 138 berkas #893 tidak ditinjau satu per satu; mengandalkan CI, uji Electron 29.1, dan sampel.

## Checklist uji manual pemilik (Electron nyata, terang dan gelap)

Jalankan di `WORKS_DATA_DIR` terisolasi; ulangi tiap butir pada tema terang dan gelap, lebar 1280 dan 720.
1. **Tombol di halaman utama:** chat (composer: kirim, mik, lampiran), sidebar (Expand/Close navigation), Inbox, Settings, Tasks, Knowledge. Periksa tinggi 24/28/32 sesuai kolom (bandingkan mockup), tombol utama maks. satu per tampilan, `loading` menonaktifkan tombol. Cek tombol Stop di kartu subagent (22 px, `S1`) dan panah versi di penanda Explain (24 px).
2. **Switch/Checkbox/Radio/Select/Segmented:** Switch 32×18 dan kenop bergeser; Checkbox indeterminate; Radio panah antaritem; Select/Combobox buka dengan Enter/Space/panah, `Esc` menutup dan fokus kembali; Segmented panah + Home/End; keadaan disabled.
3. **Menu dan context menu:** DropdownMenu: panah, Home/End, huruf pertama, Enter/Space, `Esc`; submenu panah kanan. Klik kanan pada berkas di panel Files (masih menu lama, `S2`) dan pada teks (menu ejaan bawaan Electron).
4. **Tooltip:** terbalik (gelap di tema terang, terang di tema gelap), muncul saat hover dan fokus papan ketik, tidak tertutup tombol jendela.
5. **Dialog dan toast:** buka dialog bantuan (Ctrl+/): radius 16, ukuran, `Tab` terjebak, `Esc` menutup dan fokus kembali ke pemicu, tombol Close berlabel. AlertDialog (hapus): tidak tertutup klik latar, tombol default Cancel. Toast: kanan bawah, tidak menutup tombol mik/kirim composer (offset 120), aksi/Undo, tutup, jeda saat hover; pembaca layar mengumumkan (polite). Modal sisa: drawer sidebar ≤900 px, layar penuh diagram, pratinjau berkas, lightbox gambar: `Esc` dan fokus kembali.
6. **Keyboard menyeluruh:** lintasi chat → sidebar → Settings hanya dengan Tab/Shift+Tab, catat bagian yang fokusnya tidak terlihat (risiko sisa 1); Ctrl+N, Ctrl+, , Ctrl+1..4, Ctrl+\.
7. **Tema:** ganti terang/gelap/`tasku-light`; terang tidak berubah selain ukuran yang diputuskan; kontras teks tombol/menu/tooltip terbaca.
