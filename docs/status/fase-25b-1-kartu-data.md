# Fase 25b.1 Kartu data sederhana
- Status: berjalan
- Diperbarui: 2026-12-02 (sesi fase-25b-1-kartu-data, Sonnet)
- Branch / worktree: fase-25b-1-kartu-data di D:/Works-AI-Agent/fase-25b-1-kartu-data
- Langkah terakhir selesai: lima kartu (Featured, Comparison, KPI, Progress, Status) mengikuti mockup; vitest 6 berkas / 18 tes lulus, typecheck bersih, lint 0 galat (57 peringatan lama di berkas lain), uji Electron nyata 33 cek lulus (light/dark, 1280/720) termasuk banding piksel dengan mockup
- Langkah berikutnya: CI `ci-ok` hijau, lalu merge oleh main chat
- Menunggu: main chat (merge)
- Rencana disetujui: docs/design/rencana-fase-25-34.md (baris 25b.1)
- Aturan khusus alur: hanya lima komponen kartu data (+ tes), tes Electron, dan berkas status ini; teks UI dan data artefak tidak diubah

## Catatan
- Isi lima kartu menempel tepi kartu lewat margin negatif `--card-pad-x/y`, hanya di dalam bingkai `ChatBlock` (`in-data-chat-block-body:`). Panel pratinjau berkas memakai komponen yang sama tanpa bingkai, jadi margin tidak berlaku di sana (Card size Large kalau tidak akan meluber 2 px). Opsi `flush` milik `frame()` di `chat-artifact-block.tsx` bisa menggantikan margin ini; berkas itu di luar irisan.
- Uji Electron: `npm run build -w @works/ui` lalu `node apps/desktop/test/25b-1-kartu-data-interaksi.mjs docs/status/komparasi/bukti/fase-25b-1`; data terisolasi di `.tmp-works-data`. Bukti: `docs/status/komparasi/bukti/fase-25b-1/` (app, `mockup-*.png`, `hasil-25b-1.json`).
- Perbandingan mockup (toleransi 0,5 px): padding, gap, ukuran/berat/warna teks, latar, radius, garis, ukuran trek/titik/sel, jarak isi ke tepi kartu. Tab Comparison tanpa selisih.
- Satu kali jalan uji Electron gagal karena halaman `app://works` tidak muncul dalam 60 detik; jalan ulang tanpa perubahan lulus.
- Panel pratinjau berkas tidak diuji di Electron.
- Selisih dari komponen/token bersama, diputuskan pemilik 2026-12-02: pertahankan app:
  1. Tombol "Visit" memakai primitif `Button` secondary sm (28 px, 12/600, latar surface-2) vs `.btn` mockup (26,8 px, 13/400, latar putih); tinggi kaki Featured ikut 48,8 vs 47,8 px.
  2. Line-height token skala teks vs 1,45 mockup: bagian Featured 82,8 vs 84,4; sel KPI 88,4 vs 91,8; nilai KPI 26 vs 29; baris Progress 73,8 vs 74,8; baris Status 55,8 vs 56,7 px.
  3. Isi bar Progress `bg-accent` aplikasi = `--accent-link` (#0062cc terang) vs `--accent` mockup (#007aff); sama dengan bar kuis 25b.4.
  4. Titik Status gagal (terang): `--status-danger` #ff3b30 vs `--danger` mockup #d70015.
  5. Ikon tren dan tautan memakai Lucide, mockup memakai glif.
- Terlihat tetapi milik bagian lain: label tipe di kepala kartu ("KPI Summary" vs "KPI") dan ikon kepala (bingkai/`ChatBlock`), font aplikasi Inter vs font cadangan mockup, lebar kolom chat. Data seed memakai "-3%" (tanda hubung), mockup U+2212.
