# Rencana perbaikan masukan demo 11.2 (11.2b–11.2l)

Turunan [rencana-perbaikan-pasca-audit-14b.md](rencana-perbaikan-pasca-audit-14b.md) P11. Sumber:
- masukan pemilik 2026-11-14: [foto + teks](foto-11-2-pemilik/masukan.md);
- audit 11.2a: [laporan](../status/uji-14b/p11-2a/laporan.md), PR 474.

Aturan kerja tiap sub-phase sama dengan rencana pasca-audit.

## Keputusan pemilik (2026-11-14)
| # | Topik | Keputusan |
|---|---|---|
| P1 | Kotak jawaban AI | Hapus semua tampilan kotak: saat diam, hover, dan terpilih. Klik jawaban tetap memilihnya untuk kartu Sources ("Answer N of M"), tanpa sorotan. Mencabut tampilan `.msel` mockup `#sources` (6.5a) |
| P2 | Code font | Combobox yang bisa dicari: "Default (JetBrains Mono)" + font monospace terpasang dari `queryLocalFonts`. Izin `local-fonts` diberikan di sesi Electron; tanpa IPC baru; monospace disaring di klien. Mencabut "teks bebas" 14b.21 beserta keadaan "Font kode tidak valid" |
| P3 | Form berat di Settings | Kartu gaya acuan foto 3. Textarea/input ditaruh di baris sendiri selebar kartu, di bawah labelnya |
| P4 | Halaman awal | Hanya sapaan + composer. Kartu Can help/Limits, chip saran, dan catatan "No conversation yet…" dihapus. Mengganti chip di L0.1/L4.1 `rencana-14b-lanjutan.md` |
| P5 | Sidebar | Perbaiki wilayah drag saja, tanpa tombol baru (5.6 tetap) |
| P6 | Folder/terminal tanpa environment | Titik awal folder home pengguna, ditentukan proses utama |
| P7 | Arti "environment" | Folder kerja percakapan; bila kosong, folder izin pertama (aturan `get_work_folder` sekarang); selebihnya P6 |
| P8 | Progres update (permintaan pemilik 2026-11-14) | Settings › Desktop menampilkan progres update: satu baris "Updates" di kartu Desktop dengan status teks (Checking… / Downloading <versi> · N% · X of Y MB / Ready to install / Installing…) dan bar progres tipis di bawahnya. Tombol berubah sesuai keadaan (Check for updates / Restart and install). Dialog OS yang ada tetap |
| P9 | Ukuran modal Settings (permintaan pemilik 2026-11-14) | Pilihan Small 760×520 / Medium 900×600 (bawaan, sekarang) / Big 1100×760, tetap menyusut bila jendela lebih kecil (`min(…, 100vw/100vh − 32px)`). Diatur di Appearance › General, baris "Settings size" dengan segmented Small / Medium / Big di bawah "Transcript width" |

Acuan visual Settings adalah foto 3 (Appearance › General), nilai terukur di laporan 11.2a §3 "Acuan". Mockup `.card/.r/.sec` cocok dengan acuan itu. Kartu tanpa latar (`.card` mockup).

## Sub-phase
| Id | Isi | Berkas utama | Setelah | Model |
|---|---|---|---|---|
| 11.2b | Kotak jawaban (P1) | `chat-message-item.tsx`, tes `sources`/`chat-bubble`, seksi gerbang `sources` | – | Sonnet medium |
| 11.2d | Fondasi kartu Settings: `PaneHeading`/`PaneCard`/`PaneRow` bersama (deskripsi di bawah, 0,5 px, 9×14, tanpa latar); `Card` pane diganti/dibatasi; `rounded-card` didefinisikan atau dihapus (+ `chat-chapters.tsx`); `SegmentedControl` default tidak memotong teks; tes pengunci token radius | `styles.css`, `design-tokens.test.ts`, `ui/segmented-control.tsx`, `settings/kit.tsx`, `usage-section.tsx`, `appearance-section.tsx`, `chat-chapters.tsx` | – | Sonnet high |
| 11.2g | Landing (P4) | `chat-landing-state.tsx`, `lib/i18n.tsx` | – | Sonnet medium |
| 11.2c | Code font Combobox (P2) | `appearance-section.tsx`, `lib/appearance.ts`, `apps/desktop/src/main.mjs` (izin `local-fonts`) | 11.2d | Sonnet medium |
| 11.2e | Settings General + Models + Safety (P3) | notifications, personal, learning, remembers, memory-upkeep, providers, keys, usage, approvals, access, project-instructions | 11.2d | Sonnet high |
| 11.2f | Settings Work + Devices (P3) | automations, webhooks, proactive, tool-hooks, subagents, external-agents, plugins, browser, remote, email, whatsapp, data, desktop, diagnostics, developer | 11.2d; paralel 11.2e | Sonnet high |
| 11.2h | Sidebar no-drag (P5) | `styles.css`, `app-sidebar.tsx`, uji Electron (klik OS nyata, jendela terlihat) | 11.2d | Sonnet medium |
| 11.2i | Folder/terminal (P6, P7) | `chat-toolbar-actions.tsx`, `path-ipc.mjs`, `main.mjs`, `preload.cjs`, `i18n.tsx` | 11.2g, 11.2c (`main.mjs`) | Sonnet high |
| 11.2j | Progres update di Settings › Desktop (P8): status `onStatus` (`updates.mjs`) dikirim ke renderer lewat IPC push (`desktop:update-status`, hanya ke jendela tepercaya; tanpa argumen dari renderer), ditambah fase `checking`/`installing` dan byte (`transferred`/`total`); baris Updates + bar progres di `desktop-section.tsx` memakai `Row` kit | `updates.mjs`, `main.mjs` (kirim status), `preload.cjs` (langganan), `desktop-section.tsx`, `lib/api.ts`, `i18n.tsx`, tes | 11.2i (`main.mjs`, `preload.cjs`) | Sonnet high |
| 11.2l | Ukuran modal Settings (P9): field `settingsSize` di `APPEARANCE_FIELDS` (`data-settings-size`), setara di `public/theme-init.js`; token `--settings-w/h` di `styles.css`; `routes/settings.tsx` memakai token; baris segmented di `appearance-section.tsx` | `lib/appearance.ts`, `public/theme-init.js`, `styles.css`, `routes/settings.tsx`, `appearance-section.tsx`, tes | – (berkas terpisah dari 11.2j; boleh paralel) | Sonnet medium |

- Gelombang 1: 11.2b ∥ 11.2d ∥ 11.2g. Berkas terpisah, maksimal 3 sesi Electron.
- Gelombang 2: 11.2c, 11.2e ∥ 11.2f, 11.2h.
- Gelombang 3: 11.2i, lalu 11.2j (berkas desktop sama).
- 11.2j diuji dengan server feed lokal tiruan (`WORKS_UPDATE_FEED` ke folder berisi `latest.yml` + installer uji) di build terpasang `win-unpacked`/installer, bukan feed R2 nyata; uji tiap keadaan terang+gelap 1280/1712. Bila uji unduhan nyata tidak bisa diotomasi, tulis langkah uji manual untuk pemilik.
- Tiap sub-phase UI:
  - PNG terang+gelap 1280/1712;
  - vitest;
  - `test:ui-sweep` seksi terkait;
  - gerbang mockup bila seksinya ada.
- Mockup diperbarui agar mengikuti P1, P2, P4 di sub-phase masing-masing (`docs/design/mockup-14b.html` + `scripts/mockup-spec.mjs`). Sub-phase yang menyentuh mockup berjalan berurutan.

## Setelah 11.2j dan 11.2l
11.2k demo ulang 11.2 dengan daftar uji yang diperbarui ([brief](../status/penugasan/p11-2k-demo-ulang.md)), lalu 11.3 laporan akhir.
