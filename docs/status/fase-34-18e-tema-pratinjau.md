# Fase 34.18e: pilihan tema pratinjau berkas

Acuan: `docs/design/rencana-pratinjau-berkas-tab.md`. Disetujui pemilik 24 Desember 2026.
Branch `fase-34-18e-tema-pratinjau`. Sesi 1 berhenti karena batas 2 kali compact. Kode dan tes selesai; Electron, screenshot, dokumen, PR, dan CI belum.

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
- Electron, screenshot, CI: **tidak dijalankan**.

## Sisa pekerjaan

1. Jalankan `node test/34-18e-tema-pratinjau-interaksi.mjs` dari `apps/desktop` (`FP_OUT` = folder tangkapan layar). Skrip ini **belum pernah dijalankan**; hanya lolos `node --check`. Build ulang UI dulu, tunggu memori bebas minimal 700 MB, satu Electron saja. Butuh `python-docx` di venv agen untuk contoh Word.
2. Periksa sendiri kontras dan batas antara wadah dan bar, submenu tidak terpotong (`DropdownMenuSubContent` tidak di-portal), lebar 720.
3. Lembar PNG berlabel bahasa Indonesia: `C:/Users/user/AppData/Roaming/orca/chat-scratch/6adf9154cf29f5f6aac5c6881b928ada/tema-pratinjau.png` (contoh perakit `lembar.py` di folder itu, Python dari `services/agent/.venv` checkout utama, hanya baca). Gambar jangan di-commit.
4. `docs/design/works-design.md` Lampiran A: catat keputusan. `docs/design/rencana-pratinjau-berkas-tab.md`: ubah PB-7 (warna mengikuti tema aktif kecuali pemilik memilih lain), tambah baris 34.18e di §5, tulis batas PDF.
5. PR ke `main` (checklist §13), kawal `ci-ok` sampai hijau. JANGAN merge.

## Batas yang diketahui

- PDF memakai penampil bawaan Chromium dan tidak mengikuti "Preview theme" (dari pembacaan kode, belum diperiksa di Electron).
