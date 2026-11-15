# p14bl-l7-4-pudar-judul

- **Judul:** 14b-L L7.4 Animasi pudar judul saat menunggu input
- **Branch:** `fase-14b-l7-4-pudar-judul`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** 14b-L gelombang 3c-2 (2026-11-15)

## Brief
Langkah awal: `git fetch origin && git reset --hard origin/main` selama branch belum punya commit sendiri.

Baca: `docs/design/rencana-14b-lanjutan.md` §5 L7 (L7.4), §7; keputusan tabel 6 baris 90 di `docs/design/rencana-14b.md`; `apps/ui/src/lib/motion.ts` + `motion.test.ts`; mockup (cari animasi judul/`waiting`).

Kerjakan:
- Judul percakapan (di tempat yang ditetapkan baris 90: baris riwayat sidebar dan/atau toolbar) beranimasi pudar saat giliran menunggu input pengguna (status waiting).
- Konstanta durasi/easing di `lib/motion.ts`, kelas `motion-safe`; reduced motion = penanda statis (tanpa animasi).
- Bentuk animasi mengikuti mockup. Bila mockup diam, berhenti dan kirim usulan ke main chat.

Selesai bila:
- vitest: kelas animasi hanya saat waiting, statis saat reduced motion; `motion.test.ts` hijau; vitest lain hijau; lint bersih;
- uji Electron nyata terang + gelap 1280: keadaan waiting (seed punya percakapan waiting, lihat 11.1l) dan reduced motion (PNG/rekaman di `docs/status/uji-14b-l/l7-4/`);
- laporan `docs/status/uji-14b-l/l7-4/laporan.md`;
- PR terbuka.

Batas: `lib/motion.ts`, komponen judul terkait, tes. Jangan ubah `routes/chat.tsx` (bila judul toolbar ada di sana: berhenti dan lapor), `styles.css` selain keyframe yang diperlukan (catat).

**Titik berhenti:** mockup tidak menggambar animasi ini; perlu keyframe baru di `styles.css` yang bentrok dengan sesi lain.

Aturan:
- DB nyata dan kunci API pemilik tidak disentuh; pakai `WORKS_DATA_DIR`/`WORKS_DEMO_DIR` sendiri, jangan tutup demo milik pemilik;
- maks. 3 sesi uji Electron bersamaan di mesin ini (batch 3c-2 punya 5 sesi): bila uji Electron gagal karena beban/port, tunggu dan ulangi, jangan longgarkan tes;
- aturan lint token UI: tanpa `text-sm`/`text-xs` dsb., radius arbitrer, `shadow-lg`, `bg-secondary`/`bg-muted`/`bg-white`, cincin fokus manual, `duration-<angka>` (pakai token motion); jalankan `design-tokens.test.ts`, `motion.test.ts`, dan `npm run lint` (apps/ui) sebelum push;
- **setiap teks UI baru atau keputusan visual di luar mockup**: berhenti dan lapor ke main chat dengan opsi (rekomendasi pertama) + tangkapan layar; jangan memutuskan sendiri;
- tes supervisor/backend lokal: matikan proses `python -m supervisor.process` yang tertinggal dari sesi Anda sendiri setelah selesai; jangan sentuh proses di `D:\actions-runner\...`;
- commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit; push tiap kemajuan dan selesaikan sampai push dalam satu giliran; tanpa force push. Bila PR bentrok dengan `main`: `git merge origin/main`, bukan rebase.

**Titik berhenti akhir:** PR terbuka. **Jangan merge.**

## Latar (background)
Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b-L (lanjutan 14b sampai rilis 1.10.0). Batch 3c-2 dipilih pemilik 2026-11-15: L3.3, L5.1, L4.2, L6.5, L7.4, lima sesi paralel dengan berkas terpisah. Mockup `docs/design/mockup-14b.html` sumber kebenaran; pemilik memutuskan setiap pilihan visual/teks di luar mockup. Main chat (Opus) memeriksa laporan + CI; merge hanya atas izin pemilik. Balas bahasa Indonesia, ringkas.
