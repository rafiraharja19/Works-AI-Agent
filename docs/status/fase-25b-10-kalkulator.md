# Fase 25b.10 Kalkulator
- Status: menunggu pemilik
- Diperbarui: 2026-12-02 (sesi worktree, Sonnet 5.5)
- Branch / worktree: fase-25b-10-kalkulator di D:/Works-AI-Agent/fase-25b-10-kalkulator
- Langkah terakhir selesai: `chat-calc.tsx` dan `chat-calc-tools.tsx` diselaraskan ke mockup tab 22 dan 23; tes baru `chat-calc.test.tsx` (4 lulus); typecheck dan lint hijau.
- Langkah berikutnya: PR menunggu CI hijau dan merge oleh main chat (setelah 25b.0).
- Menunggu: main chat (merge) dan uji Electron nyata terang+gelap (belum dijalankan, lihat Catatan).
- Rencana disetujui: docs/design/rencana-fase-25-34.md (baris 25b.10)
- Aturan khusus alur: hanya dua berkas di baris 25b.10; tanpa ubah backend/data/styles.css.

## Catatan
- Variabel = pil `rounded-full` `border-hairline-strong`; terpilih = `ring-2 ring-ring`; hasil = `bg-accent/12 text-accent-link` tanpa border (token `--bg-accent` = `bg-accent/12`, works-design.md Lampiran A2).
- Penyunting variabel: di bawah garis rambut (bukan kotak `p-2`), input `rounded-control border-emphasis`, `Reset` (secondary sm, tampil bila ada perubahan) + `Apply` (primary sm). Nilai tetap berlaku langsung saat diketik; `Apply` hanya menutup penyunting (perhitungan tidak berubah). Ikon reset lama diganti tombol teks `Reset`.
- Calc tools: `Find a value`/`Compare scenarios` = `Button` secondary sm; skenario = `SegmentedControl` (role radiogroup, bukan tablist) + `IconButton` "Add scenario"; kolom aktif `bg-accent/12`; solver: tombol `Find` jadi `Solve` primary sm (sesuai mockup).
- Tidak ada tes lama untuk kedua berkas; tes baru ditambahkan.
- Uji Electron nyata belum dilakukan: butuh pesan chat berblok ```calc di data palsu.
