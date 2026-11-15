# L2.3 ReorderList: laporan

Branch `fase-14b-l2-3-reorder-list`. Belum dipasang ke pane (pemakaian = L3.11).

## Berkas
- `apps/ui/src/components/ui/reorder-list.tsx` (komponen `ReorderList<T>`)
- `apps/ui/src/components/ui/reorder-list.test.tsx` (5 tes)
- laporan ini

## Perilaku
- Pegangan (`GripVertical`, tombol `aria-pressed`, label "Reorder {nama}"): seret pointer (pointer capture, urutan berubah langsung mengikuti titik tengah baris) atau keyboard: Space ambil, ArrowUp/ArrowDown pindah, Space lepas, Esc batal. Blur saat diambil = batal.
- Simpan otomatis: `onReorder(next)` sekali saat dilepas bila urutan berubah. Toast Undo lewat `notify.undo` (Toaster L2.8, 5 dtk); Undo memanggil `onReorder(urutan lama)`.
- Gaya diambil mengikuti mockup `.ro.gb` (bingkai aksen 1,5px, `shadow-popover`, radius kartu, pegangan `bg-accent/12`).
- Motion: `layout="position"` dengan `TWEEN_BASE` (4.7); reduced motion (`useReducedMotion`, juga mengikuti MotionConfig Appearance) = `NO_MOTION`.
- Tanpa dependensi baru, tanpa token baru.

## Teks pengumuman (Inggris, `role="status"` `aria-live="polite"`)
- Awal/petunjuk (dari mockup `liveT`): "Drag the handle, or focus it and press Space to pick up." (juga `sr-only` via `aria-describedby`)
- Ambil: "Picked up {nama}, position N of M. Use the arrow keys to move, Space to drop, Escape to cancel."
- Pindah: "{nama} moved to position N of M."
- Lepas: "{nama} dropped at position N of M." / "{nama} dropped, position unchanged."
- Batal: "Reorder cancelled. {nama} returned to position N of M."
- Undo: "Order restored."
- Toast Undo: "Order updated" + tombol "Undo" (bisa diganti lewat `undoMessage`).

**Teks di luar mockup (perlu keputusan pemilik):** semua teks pengumuman kecuali petunjuk awal, dan "Order updated".

## Hasil
- vitest `reorder-list.test.tsx`: 5/5 hijau (keyboard penuh, Esc batal, aria-live, Undo memulihkan, seret pointer).
- `eslint` pada kedua berkas: tanpa galat.

## Belum / tidak dicek
- Tanpa uji Electron/Chromium nyata: seret pointer hanya diuji dengan rect tiruan di jsdom; jitter saat animasi layout + titik tengah belum dilihat.
- Gelap/terang, kontras `text-accent` pegangan, dan fokus visual belum dilihat.
- `npm run typecheck` dan seluruh suite lint/vitest belum dijalankan penuh (hanya berkas ini).
- Layar sentuh (touch-none diset, belum diuji); tombol Remove/tag di baris = urusan pemakai (L3.11).
