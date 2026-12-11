# 14b 9.10 Pemilih tema kode dan pratinjau
- Status: selesai (sebelumnya: menunggu pemilik (PR terbuka, menunggu CI dan merge oleh main chat); ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-12 (sesi p9-10-pemilih-tema, Sonnet)
- Branch: fase-14b-p9-10-pemilih-tema
- Langkah terakhir selesai: `code-theme-picker.tsx` (dua `Combobox` terang/gelap + pratinjau `CodeView`), `codeThemeLight/Dark` di `lib/appearance.ts`, `useCodeTheme` memakai pilihan tersimpan, `CodeView` terima `previewTheme`/`rowKinds`/`lineLabels`; atribusi di `apps/ui/public/licenses/`.
- Langkah berikutnya: 9.11 (pane Appearance; kartu "Code theme" di sini sementara, susunan akhir menurut mockup `appearance-kode`).
- Bahan: docs/status/uji-14b/p9-10/ (16 foto, `index.html`), docs/status/penugasan/p9-10-pemilih-tema.md

## Uji
- typecheck bersih; lint 0 error (32 peringatan lama); vitest 175 berkas / 1300 tes lulus (tambah `code-theme-picker.test.tsx` 6 tes, sapuan `CodeView previewTheme` 3 tema × terang/gelap = 6 tes, `appearance.test.ts` +3). Chunk `code-view` 59,5 KB gzip (≤ 70).
- Screenshot berdampingan via `gerbang-mockup.mjs --section settings` (keadaan `appearance-tema-terang/gelap` ditambah ke skrip), 1280/1712 × terang/gelap. Sapuan Electron interaktif tidak dijalankan (pemilihan diuji di vitest).

## Beda tersisa dari mockup
- Pratinjau diff memakai varian diff `CodeView` 9.9a (keputusan main chat/pemilik); tanda arsir di gutter dan sorotan per kata mockup lama tidak ditiru.
- Kolom cari kini sesuai mockup (ikon, "Search themes", latar `surface`). Tanpa cincin fokus sama sekali (Chromium menganggap fokus otomatis sebagai fokus keyboard, jadi tidak bisa dibedakan).
- Kartu berdiri sendiri; mockup menaruhnya di seksi "Code" bersama Show line numbers (susunan akhir di 9.11).
- Foto Works kini jendela penuh 1280×900 dan 1712×900 (sebelumnya terpotong ke dialog 900×600).
