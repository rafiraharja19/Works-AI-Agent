# Laporan 14b-L L3.11 Urutan model + Combobox

- Branch: `fase-14b-l3-11-urutan-model`. Berkas: `providers-section.tsx` (RoleEditor, RoleRow, RolesCard, ModelsCards), tes. `ReorderList` (L2.3) dan Combobox tidak diubah; backend tidak diubah.
- **Urutan model**: editor Fallbacks per role memakai `ReorderList` (seret, Space/panah/Space, Esc). Tiap perubahan urutan disimpan otomatis lewat `PUT /api/roles/{role}` dengan toast Undo dari `ReorderList`; gagal simpan = kembali ke urutan terakhir tersimpan. Tombol Move up/down, Add, dan Save order dihapus.
- **Tambah model**: Combobox "Add a model…" langsung menambahkan (di akhir) dan menyimpan. Hapus dari daftar = tombol X (menyimpan).
- **"No price set"**: lencana menjadi tombol (`aria-label` "Set a price for <model>") di editor role dan di kartu model; klik membuka form model (Edit) tempat harga diisi. State `editing` diangkat ke `ProvidersSection`. Teks lencana tetap "No price set".
- **Order by cost**: item di menu ⋯ (`More actions for <role>`) di bawah daftar, bukan tombol; menyimpan urutan termurah-dulu (simpan langsung, tanpa toast Undo). Nonaktif bila sudah berurutan, < 2 model, atau daftar model belum dimuat.
- **Keputusan di luar mockup (mockup diam), dicatat untuk pemilik**: (1) simpan otomatis menggantikan "Save order" (sesuai rencana L2.3/14d); (2) teks bantu baru "Changes are saved as you go."; (3) ikon ⋯ polos di baris Add dan `aria-label` baru ("Set a price for …", "More actions for …", "Models for …"); (4) Order by cost tanpa toast Undo.
- Tes: vitest `providers-cost.test.tsx` (9: orderByCost, Order by cost di menu + nonaktif, reorder keyboard tersimpan, Combobox tambah, No price set membuka form), `settings-controls-17b.test.tsx` diperbarui; `src/components/settings` 249 lulus; `design-tokens` + `motion` hijau; `tsc` bersih; lint 0 galat.
- Electron nyata (`apps/desktop/test/l3-11-urutan-model-interaksi.mjs`, data sementara): 22/22 lulus terang + gelap 1280 (keyboard, seret, Combobox, menu ⋯, No price set → form).
- Tangkapan: `light|dark-urutan.png`, `light|dark-menu.png`, `light|dark-harga.png`.
