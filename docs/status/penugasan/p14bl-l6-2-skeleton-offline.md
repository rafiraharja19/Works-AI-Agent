# p14bl-l6-2-skeleton-offline

- **Judul:** 14b-L L6.2 Skeleton, EmptyState, banner offline
- **Branch:** `fase-14b-l6-2-skeleton-offline`
- **Model / effort:** claude-sonnet-5-5 / high
- **Batch:** 14b-L gelombang 3c-5 (2026-11-15)

## Brief
Langkah awal: `git fetch origin && git merge --ff-only origin/main`.

Baca: `docs/design/rencana-14b-lanjutan.md` §5 L6 (L6.2); baris `12e` di `docs/design/rencana-14b.md`; komponen L2.6 (`Skeleton`/`EmptyState`); mockup seksi keadaan; hasil L6.1/L6.1b (PR 586/590) dan L5.2 (PR 596) di `routes/chat.tsx`.

Kerjakan:
- Skeleton saat memuat riwayat sidebar dan saat membuka percakapan; satu `Spinner` (hapus spinner ganda bila ada).
- `EmptyState` di permukaan chat bila percakapan kosong (teks dari rencana/mockup).
- Banner global "backend offline" hanya bila backend tak terjangkau di luar giliran; "Reconnecting…" tetap baris aktivitas giliran yang putus; keduanya tidak tampil bersamaan.

Selesai bila:
- vitest `states.test.tsx` (skeleton, empty, banner vs reconnecting saling eksklusif); `not-found.test.tsx` dan tes L5.2 tetap lulus (per berkas); lint bersih;
- uji Electron terang + gelap 1280: muat riwayat, percakapan kosong, backend dimatikan di luar giliran, putus di tengah giliran; lalu `node apps/desktop/test/activity-interaksi.mjs` sekali (PNG di `docs/status/uji-14b-l/l6-2/`);
- laporan `docs/status/uji-14b-l/l6-2/laporan.md`;
- PR terbuka.

Batas: `routes/chat.tsx` (hanya keadaan muat/kosong/offline), shell/root route untuk banner, `components/chat-dock.tsx`/`chat-notice.tsx` bila perlu, komponen sidebar riwayat, tes. Sesi lain batch ini tidak memegang `routes/chat.tsx`. Jangan ubah komponen side chat (L5.5), backend.

**Titik berhenti:** teks banner/empty tidak ada di rencana/mockup; deteksi offline butuh endpoint baru.

Aturan:
- DB nyata dan kunci API pemilik tidak disentuh; pakai `WORKS_DATA_DIR`/`WORKS_DEMO_DIR` sendiri, jangan tutup demo milik pemilik;
- maks. 3 sesi uji Electron bersamaan di mesin ini (batch 3c-5 punya 5 sesi): bila uji Electron gagal karena beban/port, tunggu dan ulangi, jangan longgarkan tes;
- **uji bertahap (wajib):** jangan jalankan suite penuh lokal; uji per berkas yang diubah, lalu vitest per folder dengan `--maxWorkers=2`, satu per satu; suite penuh = CI. Uji Electron per skenario satu jendela. Catat + commit+push tiap fase uji (laptop pemilik pernah mati VIDEO_TDR_FAILURE karena beban uji);
- aturan lint token UI: tanpa `text-sm`/`text-xs` dsb., radius arbitrer, `shadow-lg`, `bg-secondary`/`bg-muted`/`bg-white`, cincin fokus manual, `duration-<angka>` (pakai token motion); jalankan `design-tokens.test.ts`, `motion.test.ts`, dan `npm run lint` (apps/ui) sebelum push;
- **setiap teks UI baru atau keputusan visual di luar mockup**: berhenti dan lapor ke main chat dengan opsi (rekomendasi pertama) + tangkapan layar; jangan memutuskan sendiri;
- tes supervisor/backend lokal: matikan proses `python -m supervisor.process` yang tertinggal dari sesi Anda sendiri setelah selesai; jangan sentuh proses di `D:\actions-runner\...`;
- commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit; push tiap kemajuan dan selesaikan sampai push dalam satu giliran; tanpa force push. Bila PR bentrok dengan `main`: `git merge origin/main`, bukan rebase.

**Titik berhenti akhir:** PR terbuka. **Jangan merge.**

## Latar (background)
Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b-L (lanjutan 14b sampai rilis 1.10.0). Batch 3c-5 disiapkan 2026-11-15: L4.4a, L3.7b, L6.2, L5.5, L4.7c, berkas terpisah. Mockup `docs/design/mockup-14b.html` sumber kebenaran; pemilik memutuskan setiap pilihan visual/teks di luar mockup. Main chat (Opus) memeriksa laporan + CI; merge hanya atas izin pemilik. Balas bahasa Indonesia, ringkas.
