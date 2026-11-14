# Laporan 11.2h — tombol lipat sidebar (wilayah drag)

## Akar
Tombol "Collapse sidebar" ada di `.app-toolbar-drag` (`app-sidebar.tsx`), yang `-webkit-app-region: drag`. Aturan no-drag di `styles.css` hanya mencakup `.app-toolbar :is(...)`, jadi tombol (walau ber-`data-no-drag`) terukur `drag` dan klik mouse nyata ditelan Windows. Tes lama memakai `.click()`/CDP yang melewati hit-test OS.

## Perbaikan (keputusan P5: wilayah drag saja, tanpa tombol baru)
`apps/ui/src/styles.css`: aturan no-drag sekarang juga berlaku untuk kontrol interaktif di `.app-toolbar-drag` dan untuk `[data-no-drag]` di mana pun. Wilayah drag lain: hanya `.app-toolbar` dan `.app-toolbar-drag` (tidak ada lagi di `apps/`; sisanya `onDrag*` HTML5, tidak terkait).

## Tes
- Unit: `app-toolbar.test.tsx` menegaskan dua aturan baru (17/17 lulus).
- Electron + input OS nyata: `apps/desktop/test/p11-2h-sidebar-no-drag-interaksi.mjs` (`npm run test:p11-2h-sidebar-no-drag`). Jendela dibawa ke depan (topmost), klik lewat `SetCursorPos`+`mouse_event` dengan pengaman: klik dibatalkan bila jendela Works bukan yang ada di titik klik. Kalibrasi asal layar lewat satu klik nyata.
- Hasil: **20/20 lulus**.

| Lebar | Tema | Gaya terhitung | Klik nyata Collapse → 56 px | Klik nyata Expand → 280 px | Ctrl+\ nyata (expanded→rail→hidden→expanded) |
|---|---|---|---|---|---|
| 1280 | terang | header `drag`, kontrol `no-drag` | OK | OK | OK |
| 1280 | gelap | sama | OK | OK | OK |
| 1712 | terang | sama | dilewati | dilewati | dilewati |
| 1712 | gelap | sama | dilewati | dilewati | dilewati |

- **Kontrol negatif**: dengan `styles.css` lama, tes gagal 3/8 (tombol terukur `drag`, klik nyata Collapse tidak mengubah lebar 280). Jadi tes memang menangkap bug.
- **Batas**: layar mesin ini 1536 CSS px (1920 px fisik, DPR 1.25), jendela 1712 tidak muat. Di 1712 hanya gaya terhitung yang diperiksa (lewat emulasi); klik OS nyata di 1712 tidak teruji.
- **Uji manual untuk pemilik** (1712): buka Works di layar ≥1712 px, klik tombol lipat di header sidebar → rail 56 px; klik Expand → 280 px; `Ctrl+\` tiga kali bersiklus. Cek terang dan gelap.

Screenshot: `p11-2h-{terang|gelap}-1280-*.png` di folder ini.

## Catatan
node_modules worktree = junction ke worktree lain (main stale, tanpa shiki). Tidak ikut commit.
