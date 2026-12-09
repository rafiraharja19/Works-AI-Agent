# Fase 29.9c: tombol dialog arsip chat ke 36 px

- Status: **kode + uji selesai; menunggu CI dan persetujuan screenshot pemilik di PR**
- Branch / worktree: `fase-29-9c-arsip-36` di `D:\Works-AI-Agent\fase-29-9c-arsip-36`
- Item papan: 81

## Perubahan (keputusan pemilik 2026-12-10)
- `chat-archive-dialog.tsx`: tombol Restore dan Delete `className="size-10"` menjadi `size={36}`.
- `icon-button.test.tsx`: pengecualian `chat-archive-dialog.tsx` dihapus dari tes penjaga ukuran.

## Catatan
- Di lebar < 768 px, aturan sentuh global `styles.css` (`[data-chat-archive] button { min-height/min-width: 40px }`) tetap membuat tombol 40 px. Tidak diubah (di luar target); perlu keputusan pemilik bila ingin 36 juga di layar sempit.

## Verifikasi
- Vitest `icon-button.test.tsx` 17 lulus; eslint berkas berubah 0 isu; `tsc` hanya galat lama `@radix-ui/react-context-menu` (node_modules menaut ke main).
- Electron `apps/desktop/test/29-9c-arsip-36-interaksi.mjs`: 26/26 lulus; terang/gelap x 720/1280/1920; terukur 36x36 di 1280 dan 1920, 40x40 di 720; tanpa scroll horizontal. Screenshot: `docs/design/screenshots/fase-29-9c-arsip-36/`.
