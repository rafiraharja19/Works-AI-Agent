# Fase 25b.9 Pratinjau berkas kantor
- Status: menunggu pemilik
- Diperbarui: 2026-12-02 (sesi worktree, Sonnet 5.5)
- Branch / worktree: fase-25b-9-pratinjau-kantor di D:/Works-AI-Agent/fase-25b-9-pratinjau-kantor
- Langkah terakhir selesai: `chat-office-preview.tsx` selaras mockup #8 (tab lembar = `SegmentedControl` sehingga panah kiri/kanan bekerja, tabel tanpa kotak dalam, kepala lengket 12/600 abu, sel 13, kolom angka rata kanan, garis rambut 0.5px, hover `surface`, kaki "Showing N of M rows"). Tes baru `chat-office-preview.test.tsx`. Typecheck, lint (0 galat), vitest hijau.
- Langkah berikutnya: PR hijau, merge oleh main chat setelah 25b.0.
- Menunggu: CI `ci-ok`, lalu izin merge pemilik
- Rencana disetujui: docs/design/rencana-fase-25-34.md (baris 25b.9)
- Aturan khusus alur: gaya iframe docx dan hex cadangan tidak diubah (S10).

## Catatan
- Uji Electron nyata (apps/desktop/test/25b-9-pratinjau-kantor-interaksi.mjs) terang+gelap, 1280+720: 11 cek lulus, pratinjau cocok mockup tab 8 (toleransi 0,5 px). Bukti: docs/status/komparasi/bukti/fase-25b-9.
- Tab lembar memakai tablist sendiri (bukan SegmentedControl bersama): komponen bersama berbeda dari .seg mockup (11px/400, padding 8, radius 4 vs 13px/600, padding 12, radius 6). Menyamakan komponen bersama di luar irisan.
- Bayangan 0 1px 2px pada tab aktif mockup tidak dipasang: tidak ada token bayangan (design-tokens.test melarang shadow bawaan Tailwind); butuh token di styles.css, di luar irisan.
- mockup-ukur.mjs disalin dari branch 25b.0 (isi identik).
- Footer tanpa titik akhir sesuai mockup; angka memakai pemisah ribuan en-US.
