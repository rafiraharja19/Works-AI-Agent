# Laporan uji revisi 3c C (R1): Send to main chat isi composer

Cabang `fase-14b-revisi-3c-c`. Keputusan: `docs/status/keputusan-3c/revisi-c.md`.

## Uji bertahap
- Desktop (node:test): `apps/desktop/test/side-chat-forward.test.mjs`, 2 tes (validasi teks, event membawa teks), masuk skrip `npm test` desktop.
- UI (vitest): `apps/ui/src/lib/side-chat/window-bridge-forward.test.tsx`, 2 tes (teruskan teks setelah tab kembali; tutup jendela tidak meneruskan).
- typecheck + lint UI bersih.

## Electron nyata (CDP), 1280×800, terang dan gelap: 36/36 lulus
Skrip: `apps/desktop/test/revisi-3c-c-send-to-main-interaksi.mjs`. Jawaban bot disimulasikan di jendela OS (backend tanpa penyedia AI; hanya `POST /api/chat/stream` diganti).

1. Composer utama kosong: klik Send to main chat di jendela OS, composer utama terisi persis teks jawaban, jumlah pesan utama tidak bertambah (tidak terkirim), jendela OS tertutup, tab kembali ke panel (3 tab), rute `/chat`.
2. Composer berisi "draf lama saya": draf dipertahankan, teks baru ditambahkan setelah baris kosong.
3. Composer dikosongkan, jendela ditutup lewat `window.close()`: tab kembali ke panel, composer tetap kosong.

Tangkapan layar: `r1-{light,dark}-1-jendela-jawaban.png`, `r1-{light,dark}-2-utama-terisi.png`, `r1-{light,dark}-3-utama-ditambah.png`.

## Tidak dicakup
- Uji manual dengan penyedia AI sungguhan; jendela OS di layar kedua / macOS.
