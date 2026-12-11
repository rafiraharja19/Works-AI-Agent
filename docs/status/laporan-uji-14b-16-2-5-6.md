# Laporan uji end-to-end 14b.16, 14b.2, 14b.5, 14b.6 (2026-11-03)
- Status: selesai (ditutup batch hygiene 2026-12-06)

Untuk ditinjau pemilik. Temuan pada 14b.2, 14b.5, 14b.6 **hanya dicatat** (tidak diperbaiki di fase lama); temuan 14b.16 diperbaiki di PR #209. Setelah tinjauan, temuan dimasukkan ke irisan fase berikutnya (kolom "Usul" di tiap tabel).

## 1. Metode

- Skrip CDP di **Electron nyata** (data dir sementara dari `seed_ui_audit.py`; DB nyata tidak disentuh), berinteraksi: klik, papan ketik, hover, kirim, alur gagal dan retry.
- Tema **terang dan gelap**, dengan verifikasi tema benar-benar terpasang (`data-theme` + warna latar). Ukuran 1280x800, 720x800, 720x600, plus sapuan lebar 600–1920 (termasuk band lama crash #185: 1488, 1536, 1600, 1700).
- Screenshot dibandingkan dengan bagian mockup `docs/design/mockup-14b.html` (`sidebar`, `sidebar-kanal`, `settings`, `explain`, `kartu-inline`).
- Sapuan `test:ui-sweep --tier full` untuk 14b.16 (lihat §2).
- Skrip uji ada di scratchpad sesi (bukan bagian repo); hasil mentah per fase di bawah.

| Fase | Pemeriksaan | Gagal setelah klasifikasi |
|---|---|---|
| 14b.16 | 164 (interaksi kartu) + sapuan penuh | 0 |
| 14b.2 | 81 | 1 temuan nyata (chip 21 px), sisanya lulus |
| 14b.5 | 105 | 1 temuan nyata (Esc popover) |
| 14b.6 | 512 audit DOM (13 pane + 5 halaman × 2 tema × 2 lebar) + 16 interaksi | 6 temuan nyata; ±150 kegagalan mentah adalah positif palsu skrip (lihat §5) |

## 2. 14b.16 Dock bawah chat dan QuestionCard (PR #209)

Sudah diperbaiki di PR #209; dicatat di sini agar laporan lengkap.

| ID | Temuan | Status |
|---|---|---|
| T16-1 | Sapuan "terang" sebelumnya sebenarnya gelap: `ui-sweep.mjs` hanya memanggil `setTheme` native, tema web (`localStorage works.theme` + `data-theme`) tidak ikut. **Semua sapuan terang yang pernah dijalankan (termasuk PR 14b.2/14b.5/14b.6) tidak sah**; itu alasan uji ulang ini. | Diperbaiki (`ui-sweep.mjs` memasang kedua-duanya) |
| T16-2 | Chip "waiting for your answer" tidak muncul pada thread panjang: pengamat dipasang sebelum kartu ada. | Diperbaiki (ref callback `questionHost`) |
| T16-3 | Fokus "Other…" ke composer kalah oleh `requestAnimationFrame` tertunda. | Diperbaiki (fokus langsung + rAF) |
| T16-4 | Jawaban gagal terkirim: kartu hilang tanpa jalan kembali. | Diperbaiki: retry otomatis 3x jeda 3 dtk, lalu kartu kembali dengan tombol Retry (diuji di Electron, ±10 dtk, klik Retry memulai siklus lagi) |
| T16-5 | CI #209 gagal 3 tes idempotensi: stub `run_approval` tanpa argumen `note`. Pelajaran: jalankan suite offline penuh sebelum push. | Diperbaiki; suite lokal 4763 tes hijau, CI `test` hijau |
| T16-6 | Judul izin dobel ("Run command" 2×), `kbd` ikut nama tombol ("Send Ctrl ⏎"). | Diperbaiki (id pada span header, `aria-hidden` pada `kbd`) |

Perubahan kesesuaian mockup (strip "Waiting for your answer" di bawah kartu, baris opsi datar, lencana `rounded-sm`, tombol putih `Ctrl ⏎`, blok kode kartu izin) sudah masuk PR.

## 3. 14b.2 Shell dan sidebar gabungan

**Lulus (interaksi nyata, terang dan gelap):** satu kolom sidebar (tanpa kolom riwayat kedua); urutan New chat, Search, Inbox (badge 11), Knowledge, Tasks, Settings; siklus Ctrl+\ expanded → rail → hidden → expanded dan mode rail diingat; grup kanal (Desktop, WhatsApp, Telegram, Email) dengan hitungan, lipat/buka, filter kanal; tombol ⋯ muncul saat hover; Star → bagian Starred di atas Recents, Unstar menghapus bagian bila kosong; Rename membuka input terfokus berisi judul, Esc membatalkan; Delete meminta konfirmasi (Cancel/Delete), Esc membatalkan; menu New chat memuat incognito dan arsip; Ctrl+K membuka Search modal dengan fokus di input, hasil cocok, Esc menutup; rute aktif; overlay < 900 px (fokus masuk, Esc menutup); 600 px tanpa gulir mendatar; nol galat konsol.

| ID | Temuan | Bukti | Usul |
|---|---|---|---|
| S2-1 | Chip filter kanal setinggi **21 px** (K10: target ≥ 24 px) dan membungkus ke dua baris ("All Desktop" / "WhatsApp Telegram" / "Email"), bukan satu segmented control seperti mockup. Muncul di semua halaman yang memuat sidebar. | `docs/status/uji-14b/s2-channels-light.png` vs mockup `sidebar-kanal` | 14b.12/14b.R: pakai `SegmentedControl` satu baris atau menu filter; tinggi ≥ 28 |
| S2-2 | "No conversations yet." tampil sesaat sebelum daftar termuat (tanpa skeleton). | skrip `explore-sidebar`: `early empty-state: true` | 12e (skeleton riwayat) |
| S2-3 | Kepadatan beda dari mockup: baris riwayat ±44 px (mockup ±24 px), header tanpa logo "W" (teks "Works"), ikon New chat pensil + chevron (mockup plus). | screenshot vs `sidebar-kanal` | Putuskan: samakan mockup atau perbarui mockup |
| S2-4 | Label menu lebih panjang dari rancangan: "Rename conversation", "Export conversation", "Delete conversation", "Unstar"; menu New chat "New incognito chat" / "Archived chats". Hanya penamaan, fungsi benar. | rowmenu-dark | Konfirmasi penamaan (rancangan menulis Star/Rename/Archive/Delete) |
| S2-5 | Seed `seed_ui_audit.py` belum mengisi `origin_channel` non-desktop; grup kanal baru teruji setelah harness mengisi lewat sqlite. | harness | 14b.T: isi di seed |
| S2-6 | Di luar lingkup: ikon like/dislike masih ada (dihapus di 10a-4); tidak ada Collapse all (butuh 9b). | — | sudah terjadwal |

## 4. 14b.5 Session rail, Explain popover, menu toolbar

**Lulus:** ikon pertama bilah kanan atas = toggle Session rail (aria-pressed, label Show/Hide, ≥ 24 px); rail tertutup bawaan, 320 px di kanan, kartu Environment/Context/Connectors/Files tampil, kartu kosong disembunyikan; rail tidak menggeser kolom lewat transform, kolom tetap di dalam viewport dan tidak menimpa rail; header kartu membalik `aria-expanded`; pilihan rail diingat setelah muat ulang; Enter dan Space pada toggle; menu ⋯ memuat Background tasks, Plan mode, Set goal…, Keep computer awake (Electron), Rename…, Fork, Archive, Reading mode, dan Keep awake berubah serta tersimpan; penanda Explain pada teks (≥ 24 px) membuka popover di dalam viewport tanpa menggeser kolom; **sapuan lebar 600, 720, 900, 1280, 1488, 1536, 1600, 1700, 1760, 1920 dengan rail terbuka dan tertutup: nol crash, kolom di dalam viewport** (I9.1 dan M6.1 tertutup di Electron nyata, kedua tema); 720 px rail menjadi overlay (kolom tetap 662 px); nol galat konsol.

| ID | Temuan | Bukti | Usul |
|---|---|---|---|
| R5-1 | **Esc pertama tidak menutup popover Explain** (fokus di tombol Copy di dalam popover); Esc kedua menutup. Akibatnya Enter pada penanda terfokus yang diuji sesudahnya juga tak terverifikasi. Terulang di terang dan gelap. | `dbg-explain` | Perbaiki handler Escape (kemungkinan handler Esc chat menelan yang pertama) |
| R5-2 | Tooltip "Copy explanation" pada popover tampil sebagai **kotak biru solid** (tampak seperti tombol), bukan tooltip gelap. Perlu konfirmasi (hanya dari screenshot). | `s5-explain-dark.png` | Periksa gaya tooltip di dalam popover |
| R5-3 | Kartu Changes, Background tasks, Sources, dan keadaan berisi untuk Files **tidak teruji di Electron**: seed tak punya checkpoint, tugas latar, atau sumber web. Hanya vitest. | — | Tambah data ke seed (14b.T) lalu uji |
| R5-4 | `FeatureBoundary` tidak teruji di Electron (hanya vitest; butuh pemicu galat sengaja). | — | Tambah skenario `boundary` ke sapuan |
| R5-5 | Collapse all / Expand all belum ada di menu ⋯ (butuh 9b). Reading mode hanya terbukti mengunci gulir; perubahan tampilannya tidak jelas dari DOM. | `reading-*.png` | Periksa di 10c |
| R5-6 | Rail mulai di bawah banner setup (y=101) dan bukan di kanan atas penuh; wajar karena banner, tetapi mockup `explain` tidak memuat banner. | `s5-rail-dark.png` | Catatan visual saja |

## 5. 14b.6 Token, tipografi, kontrol dasar

**Lulus (audit DOM semua halaman dan pane, 2 tema, 1280 dan 720 px):** tidak ada berat huruf 500/700; radius hanya 8/12/16/pil/lingkaran; tidak ada `var(--x)` tak terdefinisi (selain `--tw-prose-*` yang didefinisikan per elemen `.prose`, positif palsu skrip); tanpa gulir mendatar; scrollbar tipis global ada di CSS (`scrollbar-width: thin`); fokus keyboard terlihat pada 12 Tab pertama di Appearance (terang dan gelap); nol galat konsol.

| ID | Temuan | Bukti | Usul |
|---|---|---|---|
| T6-1 | **Tombol primer tema terang: teks HITAM di atas biru `#0066D6`, kontras 3,87:1** (< 4,5). Kena: Add provider, Add memory, New profile, Back up now, New scheduled task. Pasangan ini tidak dijaga `design-tokens.test.ts`. | `s6-settings-models-light.png` | Perbaiki token `primary-foreground`/warna teks `Button` primer; tambah pasangan ke tes token |
| T6-2 | Pil destruktif ("exec · asks first", 21 di Developer) kontras 4,04:1 (`text-destructive-text` di atas `destructive/15`). | audit DOM | Gelapkan teks atau kurangi alfa latar |
| T6-3 | **Primitif baru tidak dipakai di mana pun:** 0 `Switch` dan 0 `Select`/`Combobox` di semua pane. `<select>` native masih ada di 8 tempat (Models 4, Developer 2, Approvals, Access, Subagents, Plugins, Knowledge 1 masing-masing). Akibatnya interaksi primitif hanya teruji lewat vitest, bukan di aplikasi. Lint `<select>` mentah (6e) belum menangkap semuanya, atau ada pengecualian. | audit `nativeSelect` + `dbg6b` | Adopsi di 14b.4/14b.14; lalu uji interaksi |
| T6-4 | **Source Serif 4 sudah dibundel dan dideklarasikan, tetapi jawaban chat masih Inter** (font berstatus `unloaded`). Sesuai pembagian rencana (penerapan di 10a-3), tetapi pemilik perlu tahu serif belum terlihat. | `dbg6` fontfaces | 10a-3 |
| T6-5 | Badge berprioritas (6c) belum diterapkan: baris provider menampilkan tiga lencana sekaligus ("Built-in", "On", "No key"). | `s6-settings-models-light.png` | 4g/13d |
| T6-6 | Target klik filter kanal 21 px (sama dengan S2-1). | audit | **Selesai** (PR `fase-14b-qf-kontras-esc`: chip 21 → 28 px, lihat S2-1 di §8) |
| T6-7 | `PromptDialog` tidak teruji: "New profile" di Subagents tidak membuka `[role=dialog]` (form inline). | `phase-14b6` | **Dipindah ke 14b.17 irisan 17f** (uji interaksi `PromptDialog`: Duplicate profile, Rename conversation, Set a goal; catatan "New profile" salah sasaran karena memang form inline) |
| T6-8 | Keterbatasan alat: audit kontras tema gelap tidak dapat diandalkan (warna `oklab()` tidak terurai: rasio 1,13 palsu pada chip chat). Kontras gelap perlu diukur ulang (mis. normalisasi lewat canvas). | audit dark | **Dikerjakan di L8.2** (skenario sapuan `kontras-render`, normalisasi lewat canvas; `docs/status/uji-14b-l/L8.2/laporan.md`) |

## 6. Catatan alat dan batas uji

- Positif palsu yang disaring: `--tw-prose-*` (±72 baris), kontras gelap `oklab` (T6-8). Kegagalan mentah 162 pada audit 14b.6 menyusut ke temuan T6-1…T6-7.
- Yang **tidak** diuji di Electron karena data seed atau fitur belum ada: kartu Changes/Background tasks/Sources berisi, FeatureBoundary, PromptDialog/Switch/Select dalam aplikasi, kartu Sources dua arah, popover Explain via papan ketik penuh.
- Sapuan penuh 14b.16 (`--tier full --scope ask-card,dock-question,dock`, 12 skenario, tema terang dan gelap sungguhan, skala 1 dan 1,25): **0 kegagalan baru**, exit 0, 0 catatan a11y.
- Berkas hasil mentah: `hasil.json` per fase dan screenshot lengkap ada di scratchpad sesi; lima screenshot utama disalin ke `docs/status/uji-14b/`.

## 7. Usulan tindak lanjut (menunggu keputusan pemilik)

1. **Perbaikan cepat lintas fase** (satu PR kecil): T6-1, T6-2 (kontras), R5-1 (Esc popover), R5-2 (tooltip), S2-1/T6-6 (tinggi chip).
2. Masukkan T6-3/T6-5 ke 14b.4 dan 14b.14 (adopsi Switch/Select/Badge), S2-2 ke 12e, T6-4 ke 10a-3.
3. Perbarui seed 14b.T (origin kanal, checkpoint, tugas latar, sumber web) agar R5-3 dan S2-5 teruji.
4. Putuskan S2-3 (kepadatan sidebar: ikuti mockup atau perbarui mockup) dan S2-4 (penamaan menu).

## 8. Perbaikan cepat (PR `fase-14b-qf-kontras-esc`) dan temuan tambahan

| ID | Status |
|---|---|
| T6-1 | **Diperbaiki, akar masalah berbeda dari dugaan:** `tailwind-merge` menganggap `text-footnote` sebagai kelas warna, sehingga `text-primary-foreground` terhapus pada setiap tombol/elemen berukuran `text-footnote` (teks jatuh ke hitam di tema terang). Perbaikan di `cn()` (`extendTailwindMerge` dengan ukuran huruf kustom) + `lib/utils.test.ts`. Terverifikasi di Electron: "Add provider" putih di atas biru, kedua tema. |
| T6-2 | **Diperbaiki:** `--destructive-text` terang `#bc1b11` menjadi `#ab170e` (5,03:1 di atas pil `destructive/15`); pasangan baru di `design-tokens.test.ts`. |
| R5-1, R5-2 | **Diperbaiki:** fokus awal popover Explain jatuh ke tombol Copy, sehingga tooltip-nya terbuka dan Esc pertama hanya menutup tooltip. Fokus awal kini ke kartu popover; Esc pertama menutup popover, tooltip tidak terbuka. Terverifikasi di Electron (terang dan gelap). Kotak biru ternyata tooltip bergaya `bg-primary` (rancangan), teksnya tampak aneh karena bug T6-1. |
| S2-1, T6-6 | **Diperbaiki:** chip filter kanal 21 px menjadi 28 px (`min-h-7`). Tetap membungkus ke beberapa baris (selisih dengan mockup, menunggu keputusan S2-3). |

Temuan baru saat verifikasi (belum diperbaiki):

| ID | Temuan | Usul |
|---|---|---|
| S2-7 | **Daftar riwayat sidebar kadang kosong ("No conversations yet.") walau API mengembalikan 25 percakapan**; tak deterministik (pada build yang sama: 1 dari 3 muat gagal). Permintaan `/api/conversations?limit=30` terkirim 3 kali dan semua 200, tetapi store tetap kosong. Dugaan: `refreshConversationList` membuang hasil karena `requestId`/`ticket` basi (`chat-store.ts` sekitar baris 653), dan tak ada refresh ulang. | Selidiki dan tutup di 12e atau PR khusus; tambahkan tes balapan |
| A-1 | Alat: jendela Electron uji yang tak terlihat memperlambat rAF/animasi (screenshot CDP timeout, animasi keluar popover >1 dtk), membuat beberapa pemeriksaan tata letak setelah toggle rail kadang gagal ("kolom tidak kembali", "kolom menimpa rail"). Perlu dipastikan apakah itu artefak alat (rAF tertahan) atau penundaan padding rail yang nyata. | Ulang uji rail dengan jendela terlihat; pakai `aria-expanded` bukan keberadaan DOM untuk menutup popover |

**S2-7 diperbaiki (PR terpisah):** akar masalah: `refreshConversationList` memakai tiket sesi (tujuan = percakapan aktif). `initChat` memilih percakapan terakhir saat daftar masih dimuat, sehingga tujuan berubah dan hasil daftar dibuang; sidebar kosong sampai polling 4 dtk (yang berhenti saat jendela tersembunyi). Daftar bersifat global: kini hanya permintaan yang lebih baru yang membuatnya basi. Tes balapan `lib/chat-store-list.test.ts` (merah sebelum perbaikan); di Electron 8 dari 8 muat memuat daftar.
