# Status: fase 25b.7 Diagram

- Diperbarui: 2026-12-02
- Branch: `fase-25b-7-diagram` · Worktree: `D:\Works-AI-Agent\fase-25b-7-diagram`
- Keadaan: menunggu jawaban main chat; belum ada perubahan kode.
- Rencana: baris 25b.7 di [rencana-fase-25-34.md](../design/rencana-fase-25-34.md), mockup tab `diagram`.
- Berkas: `apps/ui/src/components/chat-artifact-diagram.tsx`, tesnya, `apps/desktop/test/25b-7-diagram-interaksi.mjs`, berkas ini.

## Pertanyaan terbuka (mockup diam)

1. "View source" di menu ⋯. Rekomendasi: item bercentang yang membuka/menutup blok `CodeView` di bawah kanvas, di dalam kartu.
2. Blok ```mermaid di teks jawaban (`chat-markdown.tsx`, komponen sama, tanpa Expand ke panel). Rekomendasi: ikut berbingkai kartu dengan kepala yang sama, judul "Diagram".
3. "Fit to screen" (tombol yang hanya muncul untuk diagram tinggi, tidak ada di mockup). Rekomendasi: tetap, sebagai kaki kartu.

## Sudah ditetapkan dari mockup dan pola irisan saudara

- Komponen membingkai diri dengan `ChatBlock` (pola Document 25b.5); `chat-artifact-block.tsx` tidak diubah.
- Panel pratinjau: tanpa bingkai, aksi sebagai baris kecil di atas kanvas.
- Callout gagal: kelas token langsung (belum ada komponen `Callout` bersama), teks "Could not draw this diagram." + pesan galat, tombol "Try to fix".

## Langkah berikutnya

Setelah jawaban: ubah komponen, vitest, uji Electron + banding mockup, PR.
