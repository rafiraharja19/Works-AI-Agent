# Fase 30.4: berkas (B8, B9)

- Status: **kode + uji selesai; menunggu CI dan persetujuan screenshot pemilik di PR**
- Branch: `fase-30-4-berkas`

## Perubahan
- B8: `ChatFileResult` memakai `FileTypeIcon` (bukan `FileText`).
- B9: `AttachmentSquare` (`chat-attachment-tile.tsx`) jadi tile ramping `h-8 w-fit max-w-52` (revisi pemilik: lebih kecil, tanpa ruang kosong): thumbnail 24 px (foto atau ikon ekstensi; jenis teks juga ikon) + nama berkas `truncate`. Galat/kompresi tampil inline setelah nama; X muncul saat hover/fokus. Klik membuka pratinjau lewat `onOpen` -> `openFilePreview` (sudah ada, dipakai `MessageAttachmentTiles`). Tile di composer belum tersimpan, jadi tanpa `onOpen`.
- Uji: `chat-attachment-tile.test.tsx`, `chat-composer-side.test.tsx`; Electron `apps/desktop/test/30-4-berkas-interaksi.mjs` 31/31, screenshot terang/gelap x 720/1280/1920 di `docs/design/screenshots/fase-30-4-berkas/`.

- Revisi warna: latar tile `bg-surface-2` (= `--bg-elev-2`: gelap #262626, terang #e5e5ea), composer `bg-composer` (= `--bg-elev`: #171717 / #f2f2f7). Teks `text-foreground` (#f0f0f0 / #000) dan batas `border-emphasis` tetap >= 4.5:1 / >= 3:1. Tes penjaga + cek Electron membandingkan warna terhitung tile vs composer (37/37).

## Catatan
- Mockup vault dan `docs/design` tidak menggambar tile lampiran maupun kartu berkas dengan `FileTypeIcon`; sumber desain = `rencana-fase-27-36.md` §3 B8/B9 (tinggi h-8 = skala tombol 32, mohon tinjau di screenshot).
- `docs/PLAN.md` tidak punya baris Fase 30; tidak diubah.
- `ChatFileResult` tidak ada di data seed Electron, jadi hanya diuji Vitest.
- `tsc` lokal gagal pada `@radix-ui/react-context-menu` tak terpasang (di luar irisan).
