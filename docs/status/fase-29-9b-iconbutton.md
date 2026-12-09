# Fase 29.9b: patch S1 audit 29 (IconButton)

- Status: **kode + uji selesai; menunggu CI dan persetujuan screenshot pemilik di PR**
- Branch / worktree: `fase-29-9b-iconbutton` di `D:\Works-AI-Agent\fase-29-9b-iconbutton`
- Item papan: 80

## Temuan dan perubahan
- Bawaan `IconButton` sudah 32 di main (`icon-button.tsx:33`, 29.1). Klaim audit "bawaan 28" salah baca `toolbar-button.tsx:20` (28, benar). Tidak ada perubahan bawaan; audit dikoreksi.
- `app-sidebar.tsx:178`: `className="size-9"` menjadi `size={36}` (36 eksplisit).
- `chat-explain-markers.tsx:196,200`: `size={28}` + `size-6` menjadi `size={24}` (24 px sama, tanpa kelas lokal).
- Tes penjaga baru `icon-button.test.tsx`: tidak ada `size-*`/`h-*`/`w-*` pada `<IconButton>`.

## Pengecualian sengaja (keputusan pemilik: opsi C)
- `inspector/subagents-card.tsx:162` Stop subagen tetap 22 px (di luar skala 24/28/32/36): baris padat sejajar avatar 22 px. Dikecualikan dari tes penjaga; komentar di kode. Perbaikan terkait: tombol sebenarnya 28x22 (`min-w-7` skala menang atas `size-[22px]`); kini `size={24}` + `min-w-0` sehingga 22x22 (terukur Electron).
- `chat-archive-dialog.tsx:206,215` tombol Pulihkan/Hapus 40 px sejajar baris `min-h-10` (target sentuh). Ditemukan tes penjaga; dikecualikan sementara, perlu keputusan pemilik (pilihan: 36 atau tetap 40).

## Verifikasi
- Vitest `icon-button.test.tsx` lulus; lint 0 galat. `typecheck` lokal hanya gagal pada `@radix-ui/react-context-menu` (node_modules worktree menaut ke main yang belum memasangnya; tak terkait perubahan, CI memverifikasi).
- Uji Electron `apps/desktop/test/29-9b-iconbutton-interaksi.mjs`: terang/gelap x 720/1280/1920; 116/116 pemeriksaan lulus (panah versi Explain 24x24, Stop 22x22, tombol sidebar/chat dalam skala, tanpa scroll horizontal). Screenshot (`*-explain-versi.png`, `*-subagen.png` memuat sidebar) di `docs/design/screenshots/fase-29-9b-iconbutton/`.
