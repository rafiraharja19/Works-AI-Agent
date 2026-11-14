# Rencana perbaikan masukan demo 11.2 (11.2b–11.2i)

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

- Gelombang 1: 11.2b ∥ 11.2d ∥ 11.2g. Berkas terpisah, maksimal 3 sesi Electron.
- Gelombang 2: 11.2c, 11.2e ∥ 11.2f, 11.2h.
- Gelombang 3: 11.2i.
- Tiap sub-phase UI:
  - PNG terang+gelap 1280/1712;
  - vitest;
  - `test:ui-sweep` seksi terkait;
  - gerbang mockup bila seksinya ada.
- Mockup diperbarui agar mengikuti P1, P2, P4 di sub-phase masing-masing (`docs/design/mockup-14b.html` + `scripts/mockup-spec.mjs`). Sub-phase yang menyentuh mockup berjalan berurutan.

## Setelah 11.2i
Demo ulang 11.2 dengan daftar uji yang diperbarui, lalu 11.3 laporan akhir.
