# 14b 9.10 Pemilih tema kode dan pratinjau
- Status: menunggu pemilik (PR terbuka, menunggu CI dan merge oleh main chat)
- Diperbarui: 2026-11-12 (sesi p9-10-pemilih-tema, Sonnet)
- Branch: fase-14b-p9-10-pemilih-tema
- Langkah terakhir selesai: `code-theme-picker.tsx` (dua `Combobox` terang/gelap + pratinjau `CodeView`), `codeThemeLight/Dark` di `lib/appearance.ts`, `useCodeTheme` memakai pilihan tersimpan, `CodeView` terima `previewTheme`/`rowKinds`/`lineLabels`; atribusi di `apps/ui/public/licenses/`.
- Langkah berikutnya: 9.11 (pane Appearance; kartu "Code theme" di sini sementara, susunan akhir menurut mockup `appearance-kode`).
- Bahan: docs/status/uji-14b/p9-10/ (16 foto, `index.html`), docs/status/penugasan/p9-10-pemilih-tema.md

## Uji
- typecheck bersih; lint 0 error (32 peringatan lama); vitest 175 berkas / 1299 tes lulus (tambah `code-theme-picker.test.tsx` 5 tes, sapuan `CodeView previewTheme` 3 tema × terang/gelap = 6 tes, `appearance.test.ts` +3). Chunk `code-view` 59,5 KB gzip (≤ 70).
- Screenshot berdampingan via `gerbang-mockup.mjs --section settings` (keadaan `appearance-tema-terang/gelap` ditambah ke skrip), 1280/1712 × terang/gelap. Sapuan Electron interaktif tidak dijalankan (pemilihan diuji di vitest).

## Beda tersisa dari mockup
- Kolom pencarian "Search…" tanpa ikon (komponen `Combobox` 6c); mockup "Search themes" dengan ikon.
- Pop selebar pemicu (mockup 250px); tanda diff tanpa garis-garis pada nomor baris.
- Mockup menaruh kartu di seksi "Code" bersama Show line numbers; di sini kartu sendiri sampai 9.11.
