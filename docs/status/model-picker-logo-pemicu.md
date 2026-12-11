# Logo penyedia di tombol pemicu ModelPicker

- Status: PR terbuka, menunggu persetujuan screenshot pemilik.
- Perubahan: `model-picker.tsx` menampilkan `ProviderLogo` (16 px, `aria-hidden`) di kiri nama model terpilih; penyedia dicari dari `available` lewat id model. Auto/model tak ditemukan: tanpa logo. `provider_id` kosong: cadangan "?" (perilaku `ProviderLogo`). Tinggi tombol tetap 28 (`h-7`), nama panjang tetap `truncate`.
- Mockup: `mockup-works-unified.html` (vault) tidak memuat tombol model di composer (hanya input "Engine & Model" bot, baris 1059); sumber pertama diam, perluasan atas permintaan pemilik. B12 di `cakupan-logo-penyedia.md` diubah ke MASUK.
- Uji: `model-picker.test.tsx` 5/5; Electron `apps/desktop/test/model-picker-logo-pemicu-interaksi.mjs` 67/67 (terang/gelap x 720/1280/1920); screenshot di `docs/design/screenshots/model-picker-logo-pemicu/`.
