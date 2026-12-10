# Sapuan temuan rendah audit Fase 25 sampai 30 (31.10b)

Tanggal: 2026-12-10. Basis kode: `origin/main` `e737681e`. Dokumen saja: tidak ada kode produk diubah.
Cakupan: temuan **rendah** (L/R, plus S7–S9 skala 25b) dari audit 25, 25b, 25c, 25d, 26, 26b, 27, 28, 29, 30. Temuan Fase 31 (R1–R19) dikerjakan worker lain: lihat [audit-fase-31.md](audit-fase-31.md); hanya ditautkan bila beririsan. Temuan sedang/tinggi tidak masuk (M-25-1..4, M-25c-1, S1–S3 audit 28/29/30 dan seterusnya).

Status "TERTUTUP" hanya bila saya melihat kodenya di `main` (bukan dari klaim dokumen). Lokasi berkas:baris dari checkout ini.

## 1. Ringkasan

| Status | Jumlah |
|---|---|
| Tertutup (bukti kode) | 21 |
| Masih terbuka (perlu perbaikan) | 18 |
| Diterima / pengecualian terdokumentasi | 10 |
| Menunggu keputusan atau uji manual pemilik | 9 (tumpang tindih dengan kolom di atas, ditandai "Pemilik: ya") |
| Dikerjakan di Fase 31 (ditautkan) | 3 |

Keparahan nyata: semua rendah. Yang paling bernilai: **26 S3** (rute remote menimpa rahasia, keamanan), **27 R3a/R4** (mic di web-remote dan balapan klik ganda, perilaku), **26b R1** (judul Inbox "flagged: clean", membingungkan).

## 2. Tabel temuan

Ukuran: S-s = satu berkas/tes kecil; S-m = beberapa berkas + tes. 🔒 = backend/aman (kontrak backend-db). UI = menyentuh tampilan (mockup/screenshot).

### Fase 25 (`docs/status/audit-fase-25.md`)

| ID | Ringkas | Status terverifikasi + bukti | Ukuran | Pemilik? | Irisan |
|---|---|---|---|---|---|
| L-25-1 | `local_runtime.start` bisa ±22 dtk (timeout `port_alive` 2 dtk tidak dipotong sisa deadline) | TERBUKA: `local_runtime.py:114` (`timeout: float = 2.0`), loop `:198-205` tidak memotong | S-s 🔒 | Tidak | K6 |
| L-25-2 (1) | `setup_status` hanya-lokal | TERTUTUP: PR #761 (dicatat audit 25; tidak dibuka ulang) | - | - | - |
| L-25-2 (2) | `taskkill /T /F` membunuh anak backend | DITERIMA (catatan arsitektur): `apps/desktop/src/backend.mjs:186` masih ada | - | - | - |
| L-25-2 (3) | probe `localhost` ±2 dtk (urutan `127.0.0.1` vs `::1`) | KEMUNGKINAN TERTUTUP: `provider_admin.py:391` kini `["127.0.0.1", "::1"]`; waktu tidak diukur ulang | S-s | Tidak | K6 (cek singkat) |
| L-25-2 (4) | tool fetch agent ke loopback di luar cakupan | DITERIMA (di luar cakupan 25.2) | - | - | - |
| L-25-3 | Aksi `Disable` satu kunci tidak ada | TERBUKA: tidak ada rute selain `POST /api/providers/{id}/keys/reset` dan `/keys/import` (`routers/providers.py:230,238`); menu per kunci hanya `Remove` (`keys-section.tsx:369`) | S-m 🔒+UI | **Ya** (tambah endpoint atau tolak) | K7 |
| L-25-4 | Teks basi `(up to 7)` | TERTUTUP: `providers-section.tsx:113` memuat "up to 49"; tes `models-keys-pane.test.tsx:224-234` | - | - | - |
| L-25-5 | "Show style dashboard" di `localStorage` (tak sinkron lintas perangkat) | TERBUKA/opsional: `style-dashboard.tsx:16` (`works.styleDashboard`) | S-m | **Ya** (nilai sinkron lintas perangkat?) | usulan: tolak sampai ada permintaan |
| L-25-6 | Salinan `~/.orca/bots/*` di luar git; Nous Portal tak dipreset | TIDAK BISA DIVERIFIKASI (di luar repo). Nous: `provider_presets.json` tidak memuat `nous` (sesuai keputusan). | - | Ya (Works Ops) | - |

### Fase 25b (`docs/status/fase-25b-13-audit.md`; skala S, rendah = S7–S9)

| ID | Ringkas | Status + bukti | Ukuran | Pemilik? | Irisan |
|---|---|---|---|---|---|
| A11 | `font-display` di judul dialog diagram | TERTUTUP: `chat-artifact-diagram.tsx` tanpa `font-display` | - | - | - |
| A12 | Input target solver buatan sendiri | TERBUKA (perlu cek lanjut): `chat-calc-tools.tsx:206` masih `<input` mentah, bukan komponen `Input` | S-s UI | Tidak | K5 |
| A13 | Opasitas latar lunak di luar token (`bg-accent/10`, `bg-destructive/10/15`, `bg-accent/8`) | TERBUKA: masih dipakai di ≥10 berkas (mis. `chat-attachment-tile.tsx`, `inspector/files-card.tsx`, `chat-notice.tsx`); lint tidak menangkap | S-m UI | Tidak (aturan sudah jelas di `works-design.md` §2) | K5 |
| A14 | Chip kalkulator / tombol skenario selisih px | TIDAK DIPERIKSA (butuh Electron) | S-s UI | Tidak | K5 (bila tetap relevan) |
| A15 | Skrip 25b-11 gagal di 720 | TIDAK DIPERIKSA (butuh Electron) | S-s | Tidak | K5 |
| A16 | `works-design.md` kontradiksi soal fokus | TERTUTUP: baris 390 dan 548 menyebut KC-1 | - | - | - |
| A17 | Status 25b basi | TERTUTUP: semua `docs/status/fase-25b-*.md` berstatus selesai | - | - | - |
| Catatan | Label opsi pertanyaan panjang di Inbox meluber (`Button` `nowrap`) | TIDAK DIPERIKSA; dicatat sebagai kandidat | S-s UI | Tidak | K5 |

### Fase 25c (`docs/status/audit-fase-25c.md`)

| ID | Ringkas | Status + bukti | Ukuran | Pemilik? | Irisan |
|---|---|---|---|---|---|
| L-25c-1 | Kode mati `panel-resize-handle`, `use-panel-width` | TERTUTUP: kedua berkas tidak ada | - | - | - |
| L-25c-2 | Sisa `ring-2` deep-link dan `focus:border-accent` | TERBUKA/opsional: `settings/diagnostics-section.tsx:167` (`ring-2 ring-ring`); `focus:border-accent` 4 kali di `chat-artifact-table.tsx`, `chat-calc.tsx` (2), `chat-history-search-modal.tsx`. Terkait KC-1 | S-s UI | **Ya** (hapus semua border fokus aksen?) | K5 bila disetujui |
| L-25c-3 | Teks `AQ.` di Import keys | TERTUTUP: `key-import-dialog.tsx:182,191` | - | - | - |
| L-25c-4 | Stop proses latar tanpa `audit_log` | TERTUTUP: `routers/background.py:126` (`audit.record_quietly`, `stop {id}`) | - | - | - |
| L-25c-5 | Mockup T6 `done` vs sembunyi saat selesai | DITERIMA (sesuai "Selesai bila" 25c.6) | - | - | - |

### Fase 25d (`docs/status/audit-fase-25d.md`)

| ID | Status + bukti |
|---|---|
| R-1 CSP Picker | TERTUTUP: `drive_picker.py:253-256` host eksplisit, tanpa `*.google.com` |
| R-2 skrip `25d-5b-picker-modal.mjs` | TERTUTUP/MOOT: berkas sudah dihapus (modal 25d.5b dicabut, `audit-fase-25d-pasca.md:59`) |
| R-3 skrip interaksi tak stabil | TERTUTUP: `apps/desktop/test/cdp.mjs` ada |
| R-4 hex di luar token | TERTUTUP: `eslint.config.js` tak lagi menyebut `chat-code-block`/`chat-office-preview`; token `--code-*` di `styles.css`; `Canvas` di `chat-office-preview.tsx` |
| R-5 dokumen status basi | TERTUTUP: semua `fase-25d-*.md` berstatus selesai |

### Fase 26 (`docs/design/audit-fase-26.md`) dan 26b (`audit-fase-26b.md`)

| ID | Ringkas | Status + bukti | Ukuran | Pemilik? | Irisan |
|---|---|---|---|---|---|
| 26 S3 | Perangkat remote terpasang dapat menulis/menimpa rahasia (`overwrite`) | TERBUKA: `remote_access.py:58` mengizinkan `POST /api/secrets/requests/{id}`; `routers/secrets.py:51` meneruskan `overwrite` tanpa cek kanal | S-s 🔒 | **Ya** (tolak `overwrite` dari web-remote, cabut rute, atau terima) | K7 |
| 26 catatan | `approval-rule.ts`: `*` melewati `( ) { }` (PowerShell) | TERBUKA: `lib/approval-rule.ts:7` `SHELL_TAIL` hanya menolak `; & | < > \` $` dan baris baru | S-s (lib + tes) | Tidak | K7 |
| 26 catatan lain | Rule file mencakup edit; rule >2000 karakter bertanya; `args_sha` tanpa kunci; penanda rahasia 2 hari | DITERIMA (terdokumentasi dalam audit) | - | - | - |
| 26b R1 | Judul Inbox "flagged: clean" saat `tainted=True` dari regex | TERBUKA: `routers/inbox.py:165,170` (`label = entry.get("label") or status`) | S-s 🔒 | Tidak | K1 |
| 26b R2 | Pemetaan HTTP 400 safety belum diuji live | TERBUKA: `providers/gemini.py:111-121` dan `status/fase-26b-1-decision.md:2` ("uji live pemilik belum dicatat") | - (uji manual) | **Ya** (uji live) | catatan, tanpa irisan |
| 26b R3 | Pemotongan 4000/2000 karakter menyembunyikan ekor | DITERIMA/risiko sisa: `smart_approval.py:25`, `channel_screening.py:39` (2000 = keputusan pemilik 2026-12-08); regex penuh tetap jalan | - | Ya bila ingin diubah | - |
| 26b R4 | Redaksi heuristik, PII ke Google | DITERIMA (ADR §14.2) | - | - | - |
| 26b efisiensi | Email: saring sebelum cek `active/_starting` | TERBUKA: `email_gateway.py:338-341` (saring) sebelum `:378` (cek sibuk) | S-s 🔒 | Tidak | K1 |

### Fase 27 (`docs/design/audit-fase-27.md`)

| ID | Ringkas | Status + bukti | Ukuran | Pemilik? | Irisan |
|---|---|---|---|---|---|
| R1 | `/pause`, `/new` terhalang saat kartu izin WhatsApp terbuka | TERBUKA: `whatsapp_gateway.py:301-304` (cabang `pending` sebelum `automation_pause.command`) | S-s 🔒 | Tidak | K1 |
| R2 | Parser durasi WebM/Ogg best-effort | DITERIMA/opsional: `routers/stt.py` tidak diubah; dibatasi 5 MB, token lokal, 20/menit | S-m 🔒 | Ya bila mau diperketat | opsional di K1 |
| R3a | Tombol Mic tampil di web-remote (route 403) | TERBUKA: `chat-composer.tsx:559-565` (`showMic = voiceSupported`, tanpa `isRemoteBrowser()`); `/api/stt` tidak di `ALLOWED` | S-s UI | **Ya** (sembunyikan vs izinkan route di Fase 32) | K2 |
| R3b | Auto-stop 120 dtk bisa melewati batas biner | TERBUKA: `chat-composer.tsx:50,621` (stop pada `>= 120`) | S-s | Tidak | K2 |
| R4 | Klik ganda Mic membuka dua `MediaStream` | TERBUKA: `chat-composer.tsx:575-613` tanpa guard sebelum `await getUserMedia` | S-s | Tidak | K2 |
| R5 | `autoSend` + kunci free tier | DITERIMA (risiko sisa terdokumentasi, `autoSend` mati bawaan) | - | - | - |

### Fase 28 (`docs/design/audit-fase-28.md`)

| ID | Ringkas | Status + bukti | Ukuran | Pemilik? | Irisan |
|---|---|---|---|---|---|
| R1 | Tautan-tombol tanpa garis bawah (gelap) | TERTUTUP di 28.9b (klaim dokumen; kode `styles.css` tidak saya buka ulang) | - | - | - |
| R2 | Klaim kontras `--border-emphasis` | TERTUTUP di 28.9b (klaim dokumen; tidak dibuka ulang) | - | - | - |
| R3 | `parseTextSize` kunci prototipe | TERTUTUP: `appearance.ts:90` `Object.hasOwn` | - | - | - |
| R4 | `CODE_FONT_PATTERN` mengizinkan `"` tanpa escape | TERBUKA: `appearance.ts:70,109-116` (hanya kutip tepi dibuang); `theme-init.js` serupa | S-s | Tidak | K3 |
| R5 | Reset diam-diam font tersimpan | TERBUKA: `settings/appearance-section.tsx:150-175` menimpa saat Settings dibuka | S-s UI | Ya (ubah perilaku: biarkan font tak dikenal?) | K3 |
| R6 | Ctrl+Wheel tanpa throttle | TERBUKA: `appearance.ts:240-244` | S-s | Tidak | K3 |
| R7 | `powershell.exe` bergantung `SystemRoot` | DITERIMA: `system-fonts.mjs:45` bernilai bawaan `C:\Windows`, tidak terjangkau renderer | - | - | - |
| R8 | Font Nerd 1,17 MiB; `npm audit` (`dompurify`, `ws`) | TERBUKA (belum dicek ulang): audit `npm` tidak dijalankan di sini | S-m | Tidak | K8 |

### Fase 29 (`docs/design/audit-fase-29.md`)

| ID | Ringkas | Status + bukti | Ukuran | Pemilik? | Irisan |
|---|---|---|---|---|---|
| R1 | Ukuran arbitrer lolos lint | TERBUKA: mis. `style-dashboard.tsx:326`, `ui/menu-styles.ts:21,23,27`, `ui/dropdown-menu.tsx:87`; masih banyak `py-[7px]`/`h-[30px]`/`p-[3px]` lain. Beririsan dengan Fase 31.9h | S-m UI (tanpa perubahan visual bila token setara) | Ya (token baru atau izinkan eksplisit di lint) | K4 / 31.9h |
| R2 | `size-9` pada IconButton sidebar | TERTUTUP: `app-sidebar.tsx:321` `size={36}` (29.9b) | - | - | - |
| R3 | Empat modal ad hoc tanpa `dialog-styles.ts` | TERBUKA (tidak dibuka satu per satu): `dialog-styles` hanya dipakai `ui/dialog.tsx`, `ui/alert-dialog.tsx` | S-m UI | Ya (radius 16 untuk semua?) | K4 |
| R4 | `Dialog`/`AlertDialog` tanpa `Description` | TIDAK DIPERIKSA per pemakai; belum ada tes pemaksa | S-s (tes) | Tidak | K4 |
| R5 | Switch `sm` 28×16 tak ada di keputusan | TERTUTUP per dokumen: `audit-fase-31.md:82` mencatat "Switch sm diputuskan"; kode `ui/switch.tsx:21` ada | - | - | - |
| R6 | Offset toast 120 px | TERBUKA/butuh persetujuan: `ui/app-toaster.tsx:23` | - | **Ya** | - |
| R7 | Target sentuh 24/28 px < 44 | DITERIMA (pengecualian tercatat; sama R3 audit 30) | - | - | - |
| R8 | `confirm.tsx` jatuh ke `window.confirm` tanpa host | DITERIMA (hanya tes): `lib/confirm.tsx:13` | S-s bila mau dihapus | Tidak | K4 (opsional) |
| R9 | `size-buttons.test.ts` meloloskan `square` tanpa `size` | TERBUKA: `settings/size-buttons.test.ts:32` regex `size={24}|square` | S-s (tes) | Tidak | K4 |

### Fase 30 (`docs/design/audit-fase-30.md`)

| ID | Ringkas | Status + bukti | Ukuran | Pemilik? | Irisan |
|---|---|---|---|---|---|
| R1 | `sleep(2500)` buta di skrip 30-7 | TERBUKA, dikerjakan **31.9h** (`audit-fase-31.md:112`); tautan saja | S-s | - | 31.9h |
| R2 | Tile lampiran nama ganda | TERTUTUP: `chat-attachment-tile.tsx:62` `alt=""` |
| R3 | Target sentuh tile 32 / X 20 | DITERIMA (pengecualian tercatat) | - | - | - |
| R4 | Toggle ChatCalc label+`aria-expanded` | TERTUTUP: `chat-calc.tsx:369-370` label tetap "Variables" |
| R5 | Warna variabel dark hijau vs biru; kontras `--muted` tak dites | TERBUKA/keputusan: butuh jawaban pemilik (Hal terbuka 5 audit 30) | S-s | **Ya** | K5 setelah jawaban |
| R6 | Pemisah sidebar tanpa `aria-valuetext` | TERTUTUP: `app-sidebar.tsx:334-335` |
| R7 | Ukuran arbitrer baru lolos lint | TERBUKA: gabung R1 audit 29 (`chat-composer.tsx:878`, `chat-toolbar-actions.tsx:104`, `chat-calc-tools.tsx:79-101`, `app-sidebar.tsx:342-343`) | lihat K4 | Ya | K4 / 31.9h |
| R8 | #899 berjudul "36 px" padahal 32 | DITERIMA (tanpa perubahan kode) | - | - | - |
| R9 | Rantai pasok logo (penjaga SVG, hash, nomor baris) | TERTUTUP per `audit-fase-31.md:80` ("R9 penjaga SVG + hash") dan `fase-30-9c.md` (dokumen); kode penjaga tidak dibuka ulang oleh saya |

## 3. Irisan perbaikan (berkas-terpisah, aman paralel, urut prioritas)

| # | Irisan | Isi | Berkas utama | Ukuran | Pemilik? | UI? | 🔒? | Gabung |
|---|---|---|---|---|---|---|---|---|
| 1 | **K7 Keamanan remote + aturan** | 26 S3, 26 `approval-rule.ts` `( ) { }`; L-25-3 bila diputuskan | `routers/secrets.py`, `remote_access.py`, `lib/approval-rule.ts` (+ `keys-section.tsx`, `routers/providers.py` untuk L-25-3) | S-m | **Ya**: S3 dan L-25-3 | L-25-3 saja (menu per kunci, perlu mockup) | Ya | Pisah dua PR: K7a keamanan (S3 + regex, tanpa UI), K7b L-25-3 |
| 2 | **K1 Backend kanal** | 26b R1, email efisiensi, 27 R1 (+R2 opsional) | `routers/inbox.py` (+`channel_screening.py`), `email_gateway.py`, `whatsapp_gateway.py` + tes | S-m | Tidak | Tidak | Ya | Satu PR |
| 3 | **K2 Mic composer** | 27 R3a, R3b, R4 | `chat-composer.tsx` + tes | S-s | R3a: ya | Ringan (tombol hilang di remote; screenshot remote) | Tidak | Satu PR |
| 4 | **K3 Appearance** | 28 R4, R5, R6 | `lib/appearance.ts`, `public/theme-init.js`, `settings/appearance-section.tsx` + tes | S-s | R5: ya | Tidak | Tidak | Satu PR |
| 5 | **K6 Runtime lokal** | L-25-1 (+ukur ulang L-25-2 (3)) | `local_runtime.py` + `test_local_runtime.py` | S-s | Tidak | Tidak | Ya | Bisa digabung ke K1 (berkas terpisah, tema backend) |
| 6 | **K4 Pagar token/ukuran** | 29 R1, 30 R7, 29 R9, R4 (tes Description), R8 opsional, R3 bila disetujui | `eslint.config.js`, `ui/menu-styles.ts`, `ui/dropdown-menu.tsx`, `style-dashboard.tsx`, dll., `size-buttons.test.ts` | S-m | Ya (token baru vs izinkan) | Ya bila nilai berubah | Tidak | Koordinasikan dengan **31.9h** (ukuran arbitrer) agar tak bentrok |
| 7 | **K5 UI kecil** | 25b A12, A13, A14/A15 (cek Electron), 25c L-25c-2, 30 R5, catatan Inbox meluber | `chat-calc-tools.tsx`, `chat-calc.tsx`, `kit.tsx`, `icon-button.tsx`, dll. | S-m | L-25c-2, R5: ya | Ya (screenshot terang+gelap) | Tidak | Satu PR; A13 menyentuh banyak berkas, bisa dipisah |
| 8 | **K8 Dependensi** | 28 R8 (`npm audit`: `dompurify`, `ws`; ukuran font) | `package.json`, `package-lock.json` | S-m | Tidak (naikkan versi) | Tidak | Tidak | Terpisah (lockfile) |

Urutan: K7a, K1(+K6), K2, K3, K8, K4, K5, K7b. Dua yang boleh paralel penuh karena berkas tak beririsan: K1/K6 (backend), K3, K2, K8. K4 dan K5 hanya satu pada satu waktu bila keduanya menyentuh berkas komponen yang sama (`chat-composer.tsx`, `chat-calc-tools.tsx`): K2 menyentuh `chat-composer.tsx`; K4 menyentuh `chat-composer.tsx:878` (satu baris): jalankan K4 setelah K2.

Tidak diusulkan (tanpa irisan): L-25-5, L-25-6, 26b R2/R3/R4, 27 R2/R5, semua "diterima".

## 4. Hal untuk pemilik

1. 26 S3: tolak `overwrite` dari `web-remote`, cabut rute dari `ALLOWED`, atau terima? (K7a)
2. L-25-3: tambah endpoint nonaktif satu kunci, atau cukup `Remove` + `Reset cooldowns`? (K7b)
3. 27 R3a: sembunyikan Mic di web-remote, atau izinkan `POST /api/stt` remote di Fase 32? (K2)
4. 28 R5: font tersimpan tak dikenal dibiarkan atau tetap direset? (K3)
5. 29 R1/30 R7: token ukuran baru atau izinkan eksplisit? 29 R3: radius 16 untuk semua modal ad hoc? 29 R6: offset toast 120 px disetujui? (K4)
6. 25c L-25c-2 dan 30 R5 (K5).
7. 26b R2: uji live Gemini Decision (manual pemilik).

## 5. Batas pemeriksaan (jujur)

- Tidak menjalankan tes, lint, Electron, `npm audit`, atau backend; verifikasi = baca kode/`grep` di `origin/main` `e737681e`.
- Dipercaya dari dokumen tanpa membuka kodenya: 28 R1, R2 (ditutup 28.9b); 25 L-25-2 (1) (#761); 30 R9 sisi kode penjaga SVG (dilaporkan oleh audit 31).
- Tidak diperiksa: 25b A14, A15 dan catatan Inbox meluber (perlu Electron); 29 R3 per modal, R4 per pemakai; 28 R8 jumlah kerentanan saat ini; waktu probe `localhost` L-25-2 (3).
- Skala S7–S9 audit 25b saya samakan dengan "rendah"; sedang/tinggi semua laporan dikecualikan. Audit "25b" hanya satu laporan (`fase-25b-13-audit.md`) yang ada; tidak ada berkas `audit-fase-25b*.md` terpisah.
- Hitungan di §1 dibuat dari tabel §2 per butir (sub-butir L-25-2 dihitung terpisah); bila ada selisih satu dua, tabel §2 yang benar.
