# Status: 38.2h penanda pesan pengguna

Acuan: [rencana](../design/rencana-penanda-pesan.md) · [mockup](../design/mockup-penanda-pesan.html). Branch `fase-38-2h-penanda-pesan`. Sesi 1 dari 2.

## 1. Pesan yang dihitung

Pesan dihitung bila semua benar (`isTyped` di `apps/ui/src/lib/message-rail.ts`):

| Syarat | Yang tersingkir |
|---|---|
| `role === "user"` | jawaban, catatan sistem, sapaan bot, laporan latar belakang (semua baris `assistant`) |
| tanpa `sideCard` | kartu "From side chat" (percakapan side chat sendiri ada di tabel lain) |
| `stages` tanpa `"steer"` | baris steer; panel chat juga menyembunyikannya, jadi tidak punya jangkar |
| `origin` kosong atau `"owner"` | `channel_untrusted` (webhook, email, scheduler) dan `tool` |

`origin` sudah ada di tabel `messages` (migrasi 0061) dan dikirim `GET /messages` (`SELECT *`); UI kini meneruskannya lewat `mapRow`. Tanpa perubahan backend. Pesan yang baru dikirim dari desktop belum punya `origin` dan dihitung.

### Batas yang diketahui
- Pesan Telegram/WhatsApp tersimpan `origin = "owner"` dan **ikut dihitung**. Kanal per pesan tidak disimpan; membedakannya butuh perubahan backend.
- Fork percakapan menyalin pesan tanpa `origin`, sehingga salinannya menjadi `owner`.

## 2. Selesai di sesi 1

| Butir | Isi |
|---|---|
| 1 | `origin` diteruskan lewat `MessageRow`, `ChatMessage`, `mapRow` |
| 2 | `apps/ui/src/lib/message-rail.ts` |
| 3 | `apps/ui/src/components/chat-message-rail.tsx` (belum dipasang); `flashMessage` dipisah dari `highlightMessage` |

Verifikasi 2026-12-24, semua di `apps/ui`:
- `npx vitest run` untuk `chat-message-rail`, `message-rail`, `text-sweep`, `design-tokens` (`--maxWorkers=2`): 4 berkas lulus. `design-tokens` sempat gagal satu kali karena `font-bold`; diganti `font-semibold` (mockup menulis 700).
- `npm run typecheck`: lulus. ESLint berkas baru: lulus. `npm run build`: lulus.
- Electron, screenshot, lint seluruh UI, suite penuh: **tidak dijalankan**.

Bukti render: tes "without re-rendering the list" menghitung render daftar di samping penanda saat gulir, arah kursor, dan roda.

## 3. Sesi 2: pemasangan (selesai 2026-12-25)

`ChatMessageRail` terpasang di `chat-pane-content.tsx`, satu per panel.

### Beda dari mockup (keputusan koordinator 2026-12-25, pilihan A)

| Nilai | Mockup | Sekarang |
|---|---|---|
| Kolom garis | `right: insw+14px`, lebar 24 px | `right: insw+8px`, lebar 20 px (garis di posisi yang sama dengan kolom 24 px pada `insw+6px`) |
| Pratinjau | `right: insw+38px` (mockup `40px`) | `right: insw+28px`, menempel pada kolom garis |

Alasan: pada `+14px` garis menimpa isi chat 5-7 px (split tanpa scrollbar, Session rail terbuka). Kolom 20 px pada `+8px` juga menjaga area klik di luar scrollbar.

Perbaikan lain: aturan target 40 px di bawah 768 px (`styles.css`) membuat jarak garis 40 px sehingga menimpa komposer pada 720 px; `[data-tick]` dikecualikan. Akibatnya target garis di layar sempit setinggi 11 px, sama dengan mockup.

### Verifikasi

- `node test/38-2h-penanda-pesan-interaksi.mjs` di `apps/desktop`: 82/82 (ditambah 4 baris `CATAT` untuk ukuran tumpang tindih, bukan lulus/gagal). Screenshot: `docs/design/screenshots/penanda-pesan/`.
- `typecheck` dan `vite build` lulus; ESLint tiga berkas penanda 0 galat (3 peringatan `react-refresh`); Vitest 5 berkas 214 tes lulus, lalu `chat-message-rail` + `design-tokens` 189 tes lulus sesudah perubahan posisi.
- Tidak diperiksa: ukuran kontras garis tema terang, lint seluruh UI, suite penuh. Perbandingan mockup lewat nilai CSS, bukan screenshot berdampingan.

### Tinjauan PR #1144 (2026-12-25)

- Cacat garis aktif (terbukti): sesudah chat panjang dibuka, `scrollTop` 0 tetapi garis menyala "Message 150 of 150", lebih dari 2 detik kemudian dan tanpa klik. Penyebab: posisi hanya dibaca sesudah peristiwa `scroll`. Perbaikan: baca juga saat dipasang dan saat jumlah pesan berubah. Sekarang "Message 1 of 150".
- Lompat saat jawaban mengalir (provider palsu): posisi tetap di pesan tujuan selama aliran dan sesudahnya.
- Gerak dikurangi: garis tanpa transisi, pratinjau tanpa animasi, lompatan langsung sampai, tidak ada animasi berjalan.
- **Masih tumpang tindih, belum diperbaiki:** daftar Chapters kolom tetap (16 bab, 1600x900 dan 1280x800) menimpa penanda 12 px mendatar; `dark-chapters-*.png`.
- **Masih tumpang tindih, belum diperbaiki:** kartu penjelas margin (1600x900) menimpa penanda 10 px mendatar; garis berada di tepi kartu (`dark-kartu-penjelas-1600x900.png`). Di 1280x800 dengan sidebar, kartu margin tidak tampil.

- Menunggu: persetujuan pemilik atas screenshot, lalu merge.
