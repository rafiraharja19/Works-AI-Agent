# Laporan 14b-L L4.7b: editor workflow + audit terstruktur

Branch `fase-14b-l4-7b-workflow-audit` (base `fase-14b-3c-integrasi`). Keputusan: [keputusan-3c/l4-7b.md](../../keputusan-3c/l4-7b.md). Backend tidak diubah.

## Dikerjakan
- `components/tasks/workflow-steps-editor.tsx` (baru): editor langkah tanpa JSON; `lib/workflow-steps.ts`: konversi langkah ↔ baris editor dan validasi (batas sama dengan `workflows.py`).
- `components/tasks/workflows-tab.tsx`: editor JSON (textarea) diganti editor terstruktur; `EXAMPLE_STEPS` dihapus dari `lib/workflows-api.ts`. Workflow baru dimulai dengan satu langkah kosong.
- `components/tasks/log-tabs.tsx` + `lib/audit-fields.ts`: Details audit sebagai daftar bidang.
- Tes: `workflows-tab.test.tsx` (JSON diganti 3 tes: buat dari langkah terstruktur + validasi, edit/hapus/duplikat id, urut dengan keyboard), `log-tabs.test.tsx` (baru, 3 tes).
- Electron: `apps/desktop/test/l4-7b-workflow-audit-interaksi.mjs` + `l4-7b-workflow-audit-seed.py`.

## Hasil
- vitest `components/tasks` 26/26, `tabs-toolbar`, `reorder-list`, `design-tokens` 117, `motion` 6 hijau; `tsc` bersih; lint 0 galat.
- Electron nyata 1280x800 terang + gelap: **24/24** (editor 3 baris tanpa JSON, tipe langkah, urut dengan keyboard, tambah langkah, simpan ditolak inline, tersimpan di backend dengan urutan baru; Audit Details sebagai bidang, nilai bertingkat sebagai blok kode). PNG: `editor-*`, `editor-galat-*`, `audit-*`.

## Catatan
- Urutan langkah yang membuat referensi `{{steps.<id>.output}}` menunjuk langkah sesudahnya ditolak backend (`unknown_reference`); galatnya tampil sebagai toast.
