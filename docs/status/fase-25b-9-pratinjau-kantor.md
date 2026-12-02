# Fase 25b.9 Pratinjau berkas kantor
- Status: menunggu pemilik
- Diperbarui: 2026-12-02 (sesi worktree, Sonnet 5.5)
- Branch / worktree: fase-25b-9-pratinjau-kantor di D:/Works-AI-Agent/fase-25b-9-pratinjau-kantor
- Langkah terakhir selesai: `chat-office-preview.tsx` selaras mockup #8 (tab lembar = `SegmentedControl` sehingga panah kiri/kanan bekerja, tabel tanpa kotak dalam, kepala lengket 12/600 abu, sel 13, kolom angka rata kanan, garis rambut 0.5px, hover `surface`, kaki "Showing N of M rows"). Tes baru `chat-office-preview.test.tsx`. Typecheck, lint (0 galat), vitest 3+7 hijau.
- Langkah berikutnya: PR hijau, merge oleh main chat setelah 25b.0.
- Menunggu: CI `ci-ok`, lalu izin merge pemilik
- Rencana disetujui: docs/design/rencana-fase-25-34.md (baris 25b.9)
- Aturan khusus alur: gaya iframe docx dan hex cadangan tidak diubah (S10).

## Catatan
- Uji Electron nyata terang+gelap belum dijalankan di sesi ini (hanya jsdom).
- Footer tanpa titik akhir sesuai mockup; angka memakai pemisah ribuan en-US.
