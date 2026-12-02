# Fase 25b.10 Kalkulator
- Status: menunggu pemilik
- Diperbarui: 2026-12-02 (sesi worktree, Sonnet 5.5)
- Branch / worktree: fase-25b-10-kalkulator di D:/Works-AI-Agent/fase-25b-10-kalkulator
- Langkah terakhir selesai: `chat-calc.tsx` dan `chat-calc-tools.tsx` diselaraskan ke mockup tab 22 dan 23; tes baru `chat-calc.test.tsx` (4 lulus); typecheck dan lint hijau.
- Langkah berikutnya: PR menunggu CI hijau dan merge oleh main chat (setelah 25b.0).
- Menunggu: main chat (merge) dan keputusan pemilik soal selisih piksel vs mockup (lihat Catatan).
- Rencana disetujui: docs/design/rencana-fase-25-34.md (baris 25b.10)
- Aturan khusus alur: hanya dua berkas di baris 25b.10; tanpa ubah backend/data/styles.css.

## Catatan
- Variabel = pil `rounded-full` `border-hairline-strong`; terpilih = `ring-2 ring-ring`; hasil = `bg-accent/12 text-accent-link` tanpa border (token `--bg-accent` = `bg-accent/12`, works-design.md Lampiran A2).
- Penyunting variabel: di bawah garis rambut (bukan kotak `p-2`), input `rounded-control border-emphasis`, `Reset` (secondary sm, tampil bila ada perubahan) + `Apply` (primary sm). Nilai tetap berlaku langsung saat diketik; `Apply` hanya menutup penyunting (perhitungan tidak berubah). Ikon reset lama diganti tombol teks `Reset`.
- Calc tools: `Find a value`/`Compare scenarios` = `Button` secondary sm; skenario = `SegmentedControl` (role radiogroup, bukan tablist) + `IconButton` "Add scenario"; kolom aktif `bg-accent/12`; solver: tombol `Find` jadi `Solve` primary sm (sesuai mockup).
- Tidak ada tes lama untuk kedua berkas; tes baru ditambahkan.
- Uji Electron nyata dijalankan: `apps/desktop/test/25b-10-kalkulator-interaksi.mjs` (4 keadaan x terang/gelap x 720/1280, bukti di `docs/status/komparasi/bukti/fase-25b-10/`). Tanpa galat konsol, tapi cocok-mockup GAGAL di semua keadaan (toleransi 0,5 px).
- Selisih sistematis, bersumber dari komponen bersama dan skala token, bukan kode slice: Button sm 28px/12px/600 vs mockup `.btn.sm` 26,8px/13px/400; Select 28 vs 35px; SegmentedControl 24px/11px vs 26,8px/13px; tabel padding 6/8, 12px, tebal 600 vs 7/14, 13px, 400; pil 32px/12px vs 26,8px/13px; di 720 px app memaksa target 40px. Tidak ada token 13px, dan works-design.md menetapkan target klik minimum 28px (mockup 26,8px). Menyamakan butuh token dan komponen bersama: di luar slice. **Diputuskan pemilik 2026-12-02: merge apa adanya, irisan token menyusul** (setelah 25b.8, sebelum audit 25b.13). Uji piksel kini mencatat selisih itu (`diketahui` di `hasil-25b-10.json`) tanpa memblokir; jarak blok milik slice (margin/padding editor, solver, daftar variabel = 10px) wajib cocok dan sudah cocok di 8 keadaan. Perbaikan CI: semua `<Button>` menulis `variant`, satu `ApplyButton` primary per berkas (guard primary-buttons.test).
