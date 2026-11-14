# 11.2v Settings Big di bawah strip tombol jendela

Branch `fase-14b-p11-2v-settings-big`. Masukan P17 pemilik.

## Perubahan
- `apps/ui/src/styles.css` (blok ukuran Settings): token `--window-controls-h: 48px` (= `TOOLBAR_HEIGHT` di `apps/desktop/src/theme.mjs`), `--settings-top`, `--settings-shift`, `--settings-room`. Bawaan dan Small/Medium: di tengah, jarak 16 px (tidak berubah). Big: tepi atas = 48 + 8 = 56 px, tinggi = min(760, tinggi jendela − 64).
- `apps/ui/src/routes/settings.tsx`: kelas modal memakai token tersebut (`top-(--settings-top)`, `translate-y-(--settings-shift)`, tinggi memakai `--settings-room`).
- Tes: `settings-panes.test.tsx` (token Big, Small/Medium tanpa override), 16/16 lulus. Skrip Electron: `apps/desktop/test/p11-2v-settings-big-interaksi.mjs`.

## Hasil uji Electron (CDP, data seed sementara), 90/90 lulus
Terang + gelap; jendela 1600×1020, 1280×800, 1100×560; Small/Medium/Big.
- Big: tepi atas 56 px di semua ukuran; tinggi 760 / 736 / 496; tepi bawah ≥ 8 px dari dasar jendela; tombol × (top 68) di bawah strip 48 px; bertahan setelah reload.
- Small/Medium: ukuran dan posisi tengah sama seperti sebelumnya.
- PNG: `p11-2v-sesudah-<tema>-<ukuran>-<lebar>.png` di folder ini.

## Belum/Tidak dicek
- Strip minimize/maximize/close asli tidak tampil di tangkapan CDP (overlay native); posisi dibuktikan lewat ukuran piksel (tepi atas modal 56 ≥ 48), bukan lewat foto strip.
- Ukuran jendela disimulasikan (`Emulation.setDeviceMetricsOverride`), bukan mengubah ukuran jendela OS.
- Di luar Electron (tanpa strip) Big ikut mulai di 56 px; sesuai brief boleh sama.
- Big kini rata atas, bukan di tengah, di jendela tinggi (konsekuensi "tepi atas = strip + 8").
- Tidak dicek: macOS/Linux, vitest penuh (hanya settings-panes + appearance), pytest.
