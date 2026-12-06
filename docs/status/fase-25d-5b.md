# Status: Fase 25d.5b Picker Drive di dalam Works

- Status: selesai (sebelumnya: **digantikan oleh `fix-picker-drive-modal` (2026-12-01, keputusan pemilik Opsi A: kembali ke browser sistem ADR §10 D-1 b1)** — riwayat PR #803 (merge 2026-11-28) dipertahankan di bawah; kode modal dan skrip `25d-5b-picker-modal.mjs` telah dihapus bersih. Lihat `docs/status/fix-picker-drive-modal.md`.; ditutup batch hygiene 2026-12-06)
- Branch: `fase-25d-5b-picker-dalam-works` (dari `main` setelah #800). Keputusan pemilik 2026-11-28: opsi A, jendela Picker di dalam Works.

## Perubahan
- `apps/desktop/src/drive-picker.mjs` (baru): `isDrivePickerUrl` (regex tidak dilonggarkan, dipindah dari `main.mjs`), `isPickerNavigationAllowed`, dan `createDrivePickerWindows` (jendela modal anak).
- `apps/desktop/src/main.mjs`: `setWindowOpenHandler` membuka URL Picker lewat jendela modal; tautan `https` lain tetap ke `shell.openExternal`.
- Jendela: `parent` = jendela Works, `modal: true`, tanpa menu, `nodeIntegration: false`, `contextIsolation: true`, `sandbox: true`, tanpa preload, sesi memori sendiri (`partition: works-drive-picker`) dengan semua izin ditolak. `will-navigate`, `will-frame-navigate`, dan `will-redirect` hanya meloloskan origin Picker loopback (`/picker`, `/picker.js`, `/result`, `/session`) dan `https` `*.google.com`, `*.gstatic.com`, `*.googleapis.com`, kecuali `accounts.google.com`.
- Penutupan: jendela menutup sendiri 400 ms setelah `POST /result` selesai; bila pengguna menutupnya lebih dulu, proses utama mengirim `POST /result {"action":"cancel"}` dengan nonce dari URL agar sesi dan poll berhenti. `drive_picker.py`, tanda tangan `openPicker`, sink/sumber Drive, dan SaveMenu tidak diubah (komentar `picker.ts` diperbarui).
- Connect OAuth tidak berubah: tetap di browser sistem.
- Dokumen: ADR §10 (Revisi D-1), `docs/security-model.md`, `docs/design/rencana-fase-25d.md` (baris 25d.5b).

## Bukti
- Unit: `apps/desktop/test/drive-picker.test.mjs` (5 tes: `isDrivePickerUrl`, kebijakan navigasi, nonce, cancel, penolakan URL asing), masuk skrip `npm test` desktop.
- Electron nyata, tiga tema, `apps/desktop/test/25d-5b-picker-modal.mjs`, 19 cek lulus (`docs/status/komparasi/bukti/fase-25d-5b/log.txt`, `hasil.json`): modal anak + `isModal`, `webPreferences` terkunci, klik dan `location.href` ke `accounts.google.com`/domain asing ditolak, tautan `https` luar ke `shell.openExternal`, tutup manual mengirim cancel bernonce, `POST /result` menutup jendela tanpa pembatalan ganda, satu jendela sekaligus, URL non-Picker ditolak.
- Tangkapan `modal-*.png` dan `works-*.png` hanya isi jendela (`capturePage`), bukan layar penuh.
- **Batas bukti:** halaman Picker di uji ini adalah pendengar loopback tiruan; Google Picker asli (iframe `docs.google.com`) belum dimuat di jendela ini karena tanpa konfigurasi Google. Risiko: Google bisa menolak memuat atau meminta masuk di profil Electron tanpa cookie. Perlu uji langsung pemilik (Attach > Google Drive, pilih berkas dan folder). Bila gagal, galat persis dilaporkan sebelum desain diubah.
