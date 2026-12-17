# Fase 34.9e — Anotasi gambar dengan pin sebelum kirim (O6) — status

Branch: `fase-34-9e-image-pins` (base `main` @ `88d6631a`). Status: **diimplementasi; PR dibuka, menunggu persetujuan pemilik via screenshot (jangan merge).**
Cakupan: semua composer (chat utama + side chat). Di luar cakupan: 34.10.

## A. Yang dibangun

- **Mockup (disetujui pemilik apa adanya):** T13 keadaan `pins` (editor) dan `pinned` (tile composer) di `design/mockup-fase-25c.html`.
- **Satu editor, tanpa duplikasi:** `DrawOnScreenshot` (`side-chat-draw.tsx`) mendapat alat ke-5 Pin dan varian `annotate` (judul "Annotate image", tombol "Done"). Pin = `DrawOp {tool:"pin"}`; nomor = urutan pin, jadi menghapus pin menomori ulang. Pin dapat dipindah (seret), diedit, dihapus; Undo mencakup tambah, pindah, ubah, hapus. Batas 10 pin, catatan 120 karakter. Pin merah seperti Draw.
- **Lampiran:** tile gambar di composer punya tombol pensil (`data-attachment-annotate`) dan hitungan pin. `AttachmentAnnotator` membuka editor dari gambar asli. `Done` mengganti lampiran dengan PNG bernomor. Registri `WeakMap<File, Annotation>` (`lib/image-pins.ts`) menyimpan gambar asli + ops, sehingga membuka ulang tidak menggambar pin dua kali.
- **Kirim:** `withPinNotes` menambahkan `Image notes (<nama>; numbers match the pins drawn on the image):` + daftar bernomor ke teks pesan hanya saat Send. Tidak ada yang terkirim tanpa Send.
- **Draw di tab browser:** hasil Draw dengan pin juga terdaftar, jadi catatan ikut dan tile dapat dibuka ulang.
- **Taint web:** `inheritWebOrigin` mewariskan `web:attachment`/`web_origin` ke PNG beranotasi. Catatan pemilik adalah teks pemilik, tidak dibungkus `untrusted_web_content`; gambar turunan tetap bertanda web.
- **Batas ukuran:** PNG beranotasi di atas batas 10 MB ditolak dengan toast; dialog tetap terbuka.

## B. Uji

- Vitest: `image-pins.test.ts`, `side-chat-draw.test.tsx` (+4 pin), `chat-composer-pins.test.tsx` (3). Gabungan `lib/browser`, `components/browser`, `chat-composer*`, `side-chat*`, `chat-attachment*`: 26 berkas, 144 lulus.
- `tsc --noEmit` dan `rtk lint`: 0 galat (74 peringatan lama).
- Electron `apps/desktop/test/fase-34-9e-image-pins-interaksi.mjs`: 51/51 lulus, terang + gelap, 1280 dan 720 (tanpa scroll horizontal), tanpa cincin fokus, tanpa runtime error. Mencakup Draw → pin → Send ke side chat, buka ulang dari tile, edit, Done, Send (teks bernomor, PNG, `web_origin`), dan chat utama (tanpa `web_origin`).
- Screenshot: `docs/design/screenshots/fase-34-9e-image-pins/` (`a-editor-pin`, `b-lampiran-beranotasi`, `c-editor-chat-utama`, `e-editor-720`, terang + gelap; `mockup-*` untuk acuan).

## C. Belum diverifikasi / catatan

- Tile lampiran chat utama tidak ditangkap sebagai screenshot (layout uji tetap menampilkan composer side chat); hitungan "1 pin" dan pesan terkirim diverifikasi lewat DOM. Tile side chat ada di `b-lampiran-beranotasi`.
- Lampiran masuk ke chat utama lewat peristiwa drop sintetis, bukan dialog berkas OS.
- Tombol pensil dan tombol X tile saat hover belum dicek visual di 720 px.
