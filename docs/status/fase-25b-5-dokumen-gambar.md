# Status: fase 25b.5 Dokumen dan gambar

- Diperbarui: 2026-12-02
- Branch: `fase-25b-5-dokumen-gambar` · Worktree: `D:\Works-AI-Agent\fase-25b-5-dokumen-gambar`
- Keadaan: menunggu keputusan main chat (batas berkas). Belum ada perubahan kode.
- Langkah berikutnya: setelah jawaban, ubah komponen, vitest, uji Electron + ukur mockup (tab `doc`, `image`), buka PR.

## Temuan

1. Slot `actions` milik `ChatBlock` diisi dari `chat-artifact-block.tsx` (`frame(content, expandable, { actions })`). Berkas itu di luar daftar irisan (`chat-artifact-document.tsx`, `chat-artifact-image.tsx`).
2. Artefak `image` tidak ber-`frame()` di chat: tampil sebagai thumbnail `ImageThumbnailCard` (`chat-artifact-card.tsx`). `ChatArtifactImage` hanya dirender di panel pratinjau (`chat-file-preview-panel.tsx`).
3. Dokumen juga dirender di panel pratinjau tanpa `ChatBlock`, jadi aksinya tidak boleh hanya hidup di `chat-artifact-block.tsx`.

## Usulan (menunggu persetujuan)

- `ChatArtifactDocument` dan `ChatArtifactImage` merender `ChatBlock` sendiri dengan slot `actions`.
- `chat-artifact-block.tsx`: satu cabang `document` diubah menjadi memanggil `ChatArtifactDocument` dengan `onExpand` (tanpa `frame()`, `FeatureBoundary` tetap).
- Gambar: bingkai hanya muncul di panel; thumbnail di chat tidak diubah.
