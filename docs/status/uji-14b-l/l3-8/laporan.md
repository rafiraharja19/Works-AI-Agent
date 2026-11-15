# Laporan 14b-L L3.8 Search settings

- Branch: `fase-14b-l3-8-search-settings`. Mockup `settings-lanjutan` › "1 Search settings" menggambar kolom, hasil ("N results", judul + nama pane, kata cocok `mark`), dan sorotan target; diikuti.
- **Indeks** (`lib/settings-index.ts`): entri pane dari `PANES`; kartu dan opsi dibaca dari sumber pane (`PaneCard title`, `Row`/`PaneRow`/`PaneSwitch label`) lewat `import.meta.glob(?raw)` yang dimuat malas saat kolom dipakai. Tanpa daftar manual; pemetaan berkas→pane = `SOURCE_PANE` (tes menjaga tak ada berkas bersumber label yang tak terpetakan). Label dinamis tidak terindeks.
- **UI** (`routes/settings.tsx`): kolom "Search settings" di atas daftar pane (disembunyikan di layar sempit); hasil menggantikan daftar pane. Panah atas/bawah memilih, Enter melompat, klik juga; Esc mengosongkan kolom dulu (Esc kedua menutup modal). Setelah pindah pane: cari target tiap 100 ms (maks. 3 dtk), gulir ke tengah, sorot 1,5 dtk (WAAPI; reduced motion: gulir langsung + sorot statis).
- Tanpa perubahan pada berkas pane lain (nol anchor): target dicari lewat `h2`/`label`.
- **Di luar mockup, perlu keputusan pemilik**: (1) teks keadaan kosong "No results" (mockup tak menggambarnya); (2) petunjuk "Ctrl K" di kolom tidak dibuat (Ctrl K = Search global).
- Tes: `settings-index.test.ts` (7), `settings-panes.test.tsx` +1 (cari, panah, Enter, Esc). `tsc` bersih, lint 0 galat.
- Electron nyata (`apps/desktop/test/l3-8-search-settings-interaksi.mjs`, data sementara): 18/18 terang + gelap 1280. PNG: `light|dark-hasil.png`, `light|dark-sorot.png`.
