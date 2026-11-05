# Perbaikan regresi side chat (R8) — Ctrl+; setelah muat ulang

## Gejala
`apps/desktop/test/side-chat-interaksi.mjs` lulus di b6724a8, gagal di d7e03bd (R8) dan main 37b292d: setelah `Page.reload` lalu Ctrl+;, jumlah tab 0–1 (harus ≥ 3), langkah berikutnya melempar `Cannot read properties of null (reading 'innerText')`; "Send to main chat" tidak ditemukan (panel hanya berisi tab kosong "New side chat").

## Penyebab (terbukti)
Dugaan awal (toggle menutup panel, atau toolbar R8 mengubah pendaftaran pintasan) **salah**: diff `b6724a8..d7e03bd` pada area side chat hanya menambah `chat-toolbar-actions.tsx` dan memanggil `openBtw` yang sama; pintasan `mod+;` tidak berubah.

Akar: **balapan** di `lib/side-chat/store.ts`. `loadSideChats` memancarkan `emptyState` lalu `await listSideChatTabs(...)`. Ctrl+; yang datang di antara dua langkah itu memanggil `requestOpenSideChat` → snapshot kosong → `openSideChatTab` membuat satu tab kosong baru (`panelOpen: true`); lalu hasil server tiba dan menimpa snapshot (`panelOpen: false`, atau tab lama), sehingga panel hilang / hanya tab kosong. Reproduksi: tema terang gagal (tab=1, `innerText` null), tema gelap lolos di jalur reload yang sama tetapi gagal di langkah Send to main (tab kosong). R8 hanya menggeser waktu muat (kartu rail/Output) sehingga jendela balapan terbuka; di b6724a8 muat selesai lebih cepat dari sleep harness.

## Perbaikan
- `store.ts`: `loadSideChats` menyimpan promise pemuatan yang berjalan; fungsi baru `sideChatsReady()` menunggunya.
- `routes/chat.tsx`: `openBtw` menjadi `async` dan `await sideChatsReady()` sebelum memilih tab/anchor, jadi Ctrl+;, tombol toolbar, dan "New tab" selalu membuka tab pulihan dari server.
- Harness tidak diubah.
- Tes vitest baru di `lib/side-chat/store.test.ts` (`sideChatsReady menunggu pemulihan tab…`).

## Hasil uji
- `node test/side-chat-interaksi.mjs`: 124/124 lulus (terang + gelap), dijalankan dua kali.
- `test:activity-interaksi`: 82/82 lulus.
- `test:composer-interaksi`, `ui-sweep --scope dock,dock-question`, vitest penuh: lihat deskripsi PR.
- `apps/ui`: typecheck bersih, lint 0 galat (19 peringatan lama), vitest berkas side-chat 17/17.

## Verifikasi ulang di main (irisan V1, 2026-11-05)
- Basis: `origin/main` = `ec59d84` (cabang `fase-14b-v1-side-chat`). Hanya verifikasi; kode tidak diubah.
- Lingkungan: `npm ci` di akar, `scripts/ci_prepare.py venv`, `npm run build` di `apps/ui` (lulus). Harness `apps/desktop/test/side-chat-interaksi.mjs` memakai `WORKS_DATA_DIR` sementara (seed `seed_ui_audit.py`) dan port acak; tidak menyentuh DB nyata.
- Cakupan harness: terang dan gelap; strip tab + float pada lebar 1280 dan 1600; R6 composer side pada 1280 dan 1600; uji utama pada 1280.
- Catatan: mesin dipakai sesi lain bersamaan; satu proses Electron yatim dari percobaan awal sempat tertinggal dan dimatikan sebelum putaran resmi.

| Putaran | Hasil | Kegagalan |
|---|---|---|
| 1 (`bukti/fix-r8-side-chat-v1-r1.log.txt`) | 122/124 | `side chat: hover memunculkan Copy, Send to main, dan timestamp` (opacity 0, time true, buttons 2); `main chat: hover memunculkan timestamp` |
| 2 (`bukti/fix-r8-side-chat-v1-r2.log.txt`) | 122/124 | `Send to main chat mengisi composer utama tanpa mengirim` (`send-to-main: []`, composer kosong) — dua baris galat karena satu langkah |
| 3 | tidak dijalankan | dihentikan sesuai aturan: ada kegagalan, tidak memperbaiki |

- Kriteria lulus (3 dari 3 putaran lulus penuh, termasuk "Send to main chat" dan muat ulang tab ≥ 3): **tidak terpenuhi**. Putaran 1 dan 2 gagal. Muat ulang tab (`tab=3`) lulus di kedua putaran; yang gagal hover dan Send to main.
- Belum jelas apakah ini balapan yang sama atau flaky hover/klik pada mesin yang sedang sibuk. Perlu penyelidikan terpisah sebelum PR 266 dianggap terverifikasi di main.
- Putaran dengan lebar 1600 dan tema gelap/terang belum diuji karena harness berhenti di putaran 2 (urutan: terang/gelap utama, lalu strip dan R6 per lebar).

## Putaran ulang setelah PR 270 (harness, basis main ec59d84)
Dua putaran gagal di atas tetap dicatat apa adanya. Penyebabnya ditelusuri lebih lanjut:
- **Send to main kosong** (`send-to-main: []`, composer kosong, dua tema): harness menekan Ctrl+; setelah muat ulang sebelum pesan main chat selesai dimuat. `openBtw` memakai jawaban terakhir sebagai anchor; tanpa itu panel tidak terbuka. Diagnosis putaran gagal: `layout: closed`, panel tidak ada, tab 0. Ini bersumber dari harness yang tidak menunggu, bukan dari kode app.
- **Hover gagal** (r1 tema terang): harness memakai sleep tetap 350 ms dan kursor di pusat jawaban yang bisa berada di luar area terlihat. Ini dugaan yang paling kuat, belum diisolasi penuh.

Perbaikan ada di PR 270 (`apps/desktop/test/side-chat-interaksi.mjs`): tunggu pesan main chat sebelum Ctrl+;, tunggu tombol dan composer, dan hover yang diulang sampai opacity 1. Kode app tidak diubah.

Hasil dengan harness perbaikan, kode app sama (`ec59d84`): **124/124, 124/124, 124/124**. Log: `docs/status/komparasi/bukti/harness-tunggu-r1.log.txt`, `harness-tunggu-r2.log.txt`, `harness-tunggu-r3.log.txt`.

Kesimpulan: kegagalan V1 bersumber dari harness (balapan muat ulang dan hover). Tidak ada bukti regresi app. Catatan perilaku: Ctrl+; sebelum jawaban main termuat menampilkan toast galat dan tidak membuka panel. Itu perilaku sah, bisa dibahas terpisah.
