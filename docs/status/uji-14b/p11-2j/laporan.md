# Laporan 11.2j: progres update di Settings › Desktop

Keputusan pemilik P8 di [rencana-p11-2-perbaikan.md](../../../design/rencana-p11-2-perbaikan.md); brief di `docs/status/penugasan/p11-2j-progres-update.md` (branch `fase-14b-brief-p11-2j`).

## Perubahan
- `apps/desktop/src/updates.mjs`: `onStatus` kini mengirim `{ phase, percent, transferred, total, version }` dengan fase `idle | checking | downloading | ready | installing`. Controller menyimpan status terakhir (`getStatus()`) dan punya `installReady()` (tombol "Restart and install": hanya jalan bila status `ready`; bila pemeriksaan tugas berjalan dibatalkan pemilik, status kembali `ready`). `requestQuit` di `main.mjs` kini mengembalikan `true`/`false` (batal) untuk itu.
- **Perbaikan sekaligus (ditemukan saat uji Electron):** `check()` kini menolak (`"busy"`) selama status `ready`/`installing`. Sebelumnya pemeriksaan otomatis 6 jam sekali sesudah unduhan selesai menanyakan "Download?" lagi dan (dengan status baru) menimpa `ready` jadi `idle`. Ada tes unit.
- `apps/desktop/src/main.mjs`: `showUpdateStatus` ikut mengirim status ke renderer lewat `webContents.send("desktop:update-status", status)`, hanya ke jendela utama yang URL-nya lolos `isTrustedUrl`. Dua handler baru, keduanya `assertTrusted` dan **tanpa argumen**: `desktop:update-status` (status sekarang) dan `desktop:install-update` (memasang hanya bila `ready`).
- `apps/desktop/src/preload.cjs`: `getUpdateStatus()`, `installUpdate()`, `onUpdateStatus(listener)` (mengembalikan fungsi berhenti mendengarkan, pola sama dengan `onCommand`).
- `apps/ui/src/lib/api.ts`: tipe `UpdateStatus` dan tiga anggota `DesktopBridge`.
- `apps/ui/src/components/settings/desktop-section.tsx`: baris **Updates** (`Row` kit) di kartu "Desktop app": status teks, bar tipis (4 px, `role=progressbar`, `motion-reduce:transition-none`), satu tombol ("Check for updates" / "Restart and install"). Tombol "Check for updates" lama di kartu Maintenance dipindah ke sini. Status terakhir disimpan di variabel modul agar tidak berkedip ke `idle` saat kartu dimuat ulang.

## Teks (usulan di luar P8: tanya main chat)
- Sesuai P8: `Checking…`, `Downloading <versi> · N% · X of Y MB`, `Ready to install`, `Installing…`, tombol `Check for updates` / `Restart and install`.
- **Keputusan pemilik (via main chat) untuk teks diam:** cek terakhir tanpa versi baru → `Works <versi> is up to date`; belum pernah dicek pada sesi itu → `Works <versi>`. Diimplementasikan lewat penanda `upToDate` pada status `idle` (hanya diset saat cek menyatakan tidak ada versi baru). Label baris `Updates` dan penghilangan `X of Y MB` bila total belum diketahui tetap. Teks literal di `desktop-section.tsx` disetujui karena repo tanpa `i18n.tsx`.
- Tidak ada `i18n.tsx` di repo (seluruh UI memakai teks literal), jadi teks ada di `desktop-section.tsx` (fungsi `updateText`).
- Dialog OS yang ada tidak diubah (sesuai brief).

## Uji
- Unit desktop `npm test`: 69 lulus (4 baru: transisi checking → downloading dengan byte → ready → installing; `installReady` ditolak bila belum ready, batal = kembali ready, gagal/versi sama = kembali idle; pemeriksaan berkala sesudah ready tidak bertanya lagi).
- Vitest `desktop-section.test.tsx`: 3 lulus (teks tiap fase, alur check → progres → install, status awal + berhenti langganan + dev build nonaktif); `settings-panes.test.tsx` dan seluruh `components/settings` (31 berkas, 214 tes) lulus.
- **Electron nyata, aplikasi terpaket** (`apps/desktop/test/p11-2j-update-interaksi.mjs`): hasil `stage-app` (Works.exe berganti nama, `isPackaged` true) dengan feed **lokal tiruan** di 127.0.0.1 (`WORKS_UPDATE_FEED`), bukan R2. Server melayani `latest.yml` versi 99.0.0 dan "installer" 12 MB berisi data acak (bukan program: "Restart and install" tidak memasang apa pun). Server menahan `latest.yml` (agar "Checking…" terlihat) dan menahan unduhan di ±40%. Data sementara (`WORKS_DATA_DIR`). Dialog OS "Download" dan "Install when I quit" diklik dengan mouse nyata setelah UI Automation menemukan tombolnya **hanya di jendela milik Works.exe uji** (klik dibatalkan bila jendela di titik itu milik proses lain; terbukti: saat jendela Edge pengguna menutupi dialog, klik ditolak, lalu dialog dibawa ke depan). Hasil: lihat berkas `hasil-uji.txt`.
- PNG tiap keadaan terang+gelap di 1280 dan 1712: `p11-2j-{1-idle,2-checking,3-downloading,4-ready}-{light,dark}-{1280,1712}.png` (16 berkas) di folder ini. Keadaan `Installing…` tampil beberapa ratus milidetik lalu jendela menutup (aplikasi keluar untuk memasang), sehingga hanya dibuktikan lewat teks DOM; **PNG keadaan ini tidak berhasil ditangkap** (tangkapan gagal karena jendela keburu menutup). Tampilannya sama dengan "Ready to install": bar penuh dan tombol "Restart and install" nonaktif (dicakup vitest).

## Uji manual untuk pemilik (unduhan nyata)
Otomasi memakai feed tiruan; unduhan dari R2 sebenarnya tidak diuji (sesuai brief). Langkah:
1. Terbitkan rilis uji dengan versi lebih tinggi seperti biasa (R2 diterbitkan pemilik/agen sesuai izin tetap), jalankan Works terpasang versi lama.
2. Settings › Desktop: baris Updates menampilkan "Works X" Klik **Check for updates**: "Checking…" lalu dialog "Works Y is available" → **Download**.
3. Selama unduhan: teks `Downloading Y · N% · X of Z MB` dan bar bergerak; tombol nonaktif. Bar tugas Windows dan tooltip tray ikut bergerak (sudah ada sebelumnya).
4. Selesai: "Ready to install" dan dialog "Works Y is ready". Pilih **Install when I quit**: baris tetap "Ready to install", tombol berubah "Restart and install". Klik tombol itu: "Installing…", Works tertutup dan terpasang ulang.

## Keamanan (untuk catatan PR)
- Push `desktop:update-status` hanya ke `state.window.webContents` bila URL-nya `isTrustedUrl` (app://works atau UI dev). Payload dibangun proses utama dari `electron-updater` (fase, persen, byte, versi); tidak ada data dari renderer.
- Dua handler `ipcMain.handle` baru memanggil `assertTrusted(event)` dan **tidak menerima argumen**. `desktop:install-update` hanya memicu `requestQuit({install:true})` yang sudah ada (cek tugas berjalan, dialog) dan hanya bila status `ready`; renderer tidak bisa menentukan file, sumber, atau URL. Sumber feed tetap tidak bisa diubah dari renderer.
- `preload.cjs`: `onUpdateStatus` hanya membungkus `ipcRenderer.on` (tanpa mengekspos objek `event`), sama dengan `onCommand`.
- Dampak sampingan terhadap perilaku: pemeriksaan berkala tidak lagi menanyakan unduhan ulang sesudah unduhan selesai (lihat Perubahan).
- Instalasi Works pemilik dan DB nyata tidak disentuh: build uji di folder sementara, `WORKS_DATA_DIR` sementara, cache updater diberi nama khusus (`works-updater-p112j-test`) dan dihapus di akhir uji. Catatan jujur: uji pertama sempat memakai nama cache `works-updater`, membuat `%LOCALAPPDATA%\works-updater\pending` berisi installer tiruan; folder itu hanya berisi artefak uji (dibuat pada uji itu) dan sudah dihapus, lalu nama diganti.

## Catatan
- Pemasangan dependensi lokal (di luar git): `shiki@4.6.0` untuk build UI (belum terpasang di worktree, seperti 11.2i) dan `electron-updater` di folder stage (`stage-app` tidak menyertakan `node_modules` dan `app-update.yml`; uji membuat `app-update.yml` bila tidak ada). `win-unpacked` dari `npm run dist` sudah memuat keduanya.
- Tombol di dialog OS tampil sebagai elemen Pane di UI Automation; `Invoke`/`DoDefaultAction` tidak memilih tombolnya, jadi uji memakai klik mouse sungguhan.
- Selama dialog OS terbuka tombol Settings nonaktif (aksi `checkUpdates` masih menunggu jawaban dialog). Setelah dialog dijawab, tombol aktif lagi.
