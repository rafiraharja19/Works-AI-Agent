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
