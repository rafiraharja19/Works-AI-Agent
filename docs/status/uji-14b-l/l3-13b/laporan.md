# Laporan 14b-L L3.13b — simpan otomatis + PathPicker (Plugins, Skills, Developer)

Branch `fase-14b-l3-13b-autosave`. Keputusan: [keputusan-3c/l3-13b.md](../../keputusan-3c/l3-13b.md). Tanpa teks UI baru; backend tidak disentuh.

## Perubahan
- `PathPicker`: prop `onCommit` (komponen bersama; dicatat di keputusan).
- Sources › Manifest folder: PathPicker + simpan otomatis, tanpa "Save folder".
- Install a skill dan Add a plugin: PathPicker untuk Folder/Zip.
- Developer dan tab Installed Skills: tidak ada perubahan (lihat keputusan).

## Uji (bertahap, `--maxWorkers=2`)
- `components/ui` 112, `components/knowledge` 28, `components/settings` 260, `routes` 46: lulus (tes baru: onCommit, autosave folder, picker di form install). `tsc` bersih, `eslint` 0 galat.
- Electron nyata terang + gelap 1280: 16/16 (`apps/desktop/test/l3-13b-simpan-otomatis-interaksi.mjs`): ketik jalur + blur menyimpan (muncul di baris "Folder:"), Browse… tampil di tiga isian. PNG `l3-13b-{light,dark}-{sources-folder,waiting-install-picker}.png`. Dialog sistem Browse tidak diuji di Electron (tidak bisa dikendalikan CDP); diuji di vitest lewat jembatan palsu.
- Suite penuh: CI.
