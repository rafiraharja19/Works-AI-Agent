# 11.2f Settings Work + Devices: laporan

Branch `fase-14b-p11-2f-settings-work-devices`. Acuan: foto 3 (Appearance › General), fondasi 11.2d ([laporan](../p11-2d/laporan.md)).

## Perubahan per pane
Semua memakai `PaneCard` + `Row`/`FormRow` dari `@/components/kit` (kartu tanpa latar, radius 12, garis 0,5 px, label 13, deskripsi 12 di bawah). Perilaku (simpan, validasi, toggle, konfirmasi) tidak diubah.

| Pane | Perubahan | PNG (`p11-2f-sesudah-<tema>-<pane>-<lebar>[-bawah].png`) |
|---|---|---|
| Automations (webhooks, proactive, tool hooks) | `PaneCard` + `PaneSwitch`/`Row`; input di `FormRow` (P3); form tambah tanpa grid; Select "When" di baris | `automations` |
| Subagents | Settings: angka pendek di `Row` (input 96 px), Select "Default profile" di baris; `ProfileForm` tanpa bingkai dalam, `FormRow` untuk teks/textarea; usulan dan profil jadi blok bergaris 0,5 px | `subagents` |
| Coding agents | Status (Claude Code, token, limits) jadi `Row` dengan lencana di kanan, bukan `dl` 2 kolom; Runs per blok | `external-agents` |
| Connectors (plugins) | Select "Source" di baris 160 px (P1 pola Interface font); path/URL di `FormRow`; kotak tint di dalam komponen dibuang | `plugins` |
| Browser & vault | Browser, **Allowed sites** (kartu sendiri, dulu H3 14/600), Vault; segmented "Browser to use" tidak terpotong (11.2d) | `browser` |
| Remote (Remote access, Telegram, Email, WhatsApp) | Masing-masing kartu + kartu daftar ("Paired devices", "Allowed accounts", "Paired senders", "Allowed numbers") menggantikan H3; Select "Voice replies" 160 px di baris; kotak peringatan WhatsApp jadi catatan teks `warning-text` tanpa latar | `remote` |
| Data & backups | Data cleanup: 4 angka di `Row`; Backups per `Row`; Archived chats `Row` | `data` |
| Desktop | `PaneSwitch` per setelan; startup memakai `Row` + lencana; Maintenance tombol di blok | `desktop` |
| Diagnostics | Backend status per `Row`; Capabilities dan Connection pakai `PaneCard`/`FormRow`; `SCard`/`SRow` (mockup 11.1n) tidak diubah | `diagnostics` |
| Developer | MCP server pakai `PaneSwitch`; Run code, Import, Tools (filter di baris, daftar tool per `Row`, form Create tool dengan `FormRow`); token 4 karakter (PR 469) dan `SCard` (compression, build) tidak diubah | `developer` |

Berkas baru: `components/settings/pane-form.tsx` (`PaneNote`, `PaneBlock`, `PaneQuery`, `PaneSwitch`, kelas `paneInput`/`paneTextarea`/`paneNumber`/`PANE_SELECT`). Satu perubahan di `kit.tsx`: `Row.description` jadi `ReactNode` (butuh tautan di deskripsi "Subscription token", "Browser tools"). 15 berkas sumber pane + 1 baru + `kit.tsx`; tes pane tidak diubah.

## Catatan untuk main chat
- **`memory-upkeep-card`** (di pane Data) milik 11.2e masih `Card` lama (latar surface). Tes Electron mengecualikannya; hapus pengecualian setelah 11.2e merge.
- **`McpForm`** (`access-section.tsx`, 11.2e) dipakai di Developer › Add MCP server; masih gaya lama, dibungkus `PaneBlock`.
- `PaneCard` hanya menerima `title` string, jadi ikon kanal Telegram/WhatsApp pindah ke slot `badge` (setelah judul, bukan sebelum).
- Tidak ada deskripsi baru yang dikarang. Baris tanpa deskripsi sebelumnya tetap tanpa deskripsi (Items per call, Default profile, Docker, Pair a device, dst.). Pertanyaan: Items per call, Seconds/Steps/Result chars butuh deskripsi? Mohon arahan.
- Tombol primary per pane tidak bertambah (`primary-buttons.test.ts` hijau).

## Uji
- `tsc --noEmit` dan `eslint src` bersih.
- `vitest run` penuh: 170 berkas, 1279 tes; 1 gagal `chat-file-changes.test.tsx` saat beban penuh (waktu habis), lulus 9/9 bila dijalankan sendiri; tidak terkait perubahan ini. Tes pane Settings 29 berkas 195 tes hijau.
- Electron nyata `apps/desktop/test/p11-2f-kartu-interaksi.mjs` (data seed sementara, Developer mode dinyalakan): 320/320 OK, 10 pane × terang/gelap × 1280/1712. Tiap pane diukur: ada kartu, radius 12, garis < 1,5 px, tanpa latar abu/biru, segmented tak terpotong, tanpa judul 15/600 atau H3 600, tanpa input 40 px, tanpa gulir horizontal. PNG atas dan (bila bisa digulir) bawah: 80 berkas.
- `test:ui-sweep -- --scope kontrol-seragam`: 11 rute (termasuk subagents, plugins, desktop), 0 kegagalan baru.
