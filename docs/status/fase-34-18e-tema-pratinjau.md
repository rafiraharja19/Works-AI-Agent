# Fase 34.18e: pilihan tema pratinjau berkas

Acuan: `docs/design/rencana-pratinjau-berkas-tab.md`. Disetujui pemilik 24 Desember 2026.
Branch `fase-34-18e-tema-pratinjau`, PR #1122. Kode, tes, Electron, screenshot, dan dokumen selesai. Menunggu `ci-ok` dan persetujuan pemilik; jangan merge.

## Yang selesai (commit `9a4d9c1e`)

- Menu titik tiga tab berkas: submenu radio "Preview theme" ("Same as Works" bawaan, "Light", "Dark"). Disimpan di `localStorage` `works.filePreviewTheme`, berlaku untuk semua tab berkas termasuk dua tab yang tampil berdampingan.
- Hanya area isi (termasuk Outline dan kotak cari) yang mendapat `data-theme`. Bar tab, bar jalur, banner, bar zoom gambar, menu, dan sidebar tetap mengikuti Works. Modal pratinjau di chat tidak berubah.
- `styles.css`: selektor wadah ditambahkan pada blok token yang ada (tanpa salinan), termasuk kontras tinggi; varian `dark:` tidak aktif di wadah terang dalam root gelap.
- `PreviewThemeContext` dan `readThemedStyle` di `lib/use-code-theme.ts` dipakai tema kode, Mermaid, dan iframe Word. Warna sorotan memang tetap, jadi tidak diubah.
- Satu regex di `design-tokens.test.ts` disesuaikan karena selektor tambahan pada blok `prefers-contrast`.

## Verifikasi sesi 1

- Tes ditulis lebih dulu dan gagal sebelum implementasi.
- Vitest `components/file-preview`, `chat-artifact-diagram`, `design-tokens`, `text-sweep`: 247/247.
- Vitest `lib/text-sweep`, `styles-4-1`, `lib/theme`, `chat-code-block`, `components/workspace`: 102/102.
- Sesudah perbaikan lint: file-preview dan diagram 75/75.
- `npm run typecheck` di `apps/ui`: lulus. ESLint berkas sumber yang diubah: bersih. `npm run build` di `apps/ui`: berhasil.
- CI: lihat PR #1122.

## Verifikasi sesi 2

- `test/34-18e-tema-pratinjau-interaksi.mjs`: 38/38. Perbaikan skrip saja (klik menunggu menu diam, pilih sesudah tangkapan layar lewat `choose()`, `#fff` setara `#ffffff`); kode produk tidak berubah.
- Probe sementara (kode, Markdown, CSV, Changes; isi terang dan gelap; dengan hasil cari): teks ≥ 4,5:1 kecuali tampilan Changes, yaitu penanda `+` 4,09 (terang) serta `+` 4,22 dan nomor baris 4,31 (gelap). Warna itu berasal dari token yang dipakai tema Works sendiri, tidak diubah di irisan ini. Iframe Word tidak ikut probe.

## Batas yang diketahui

- PDF memakai penampil bawaan Chromium dan tidak mengikuti "Preview theme" (dari pembacaan kode, belum diperiksa di Electron).
