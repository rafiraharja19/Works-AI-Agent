# p14bl-l5-5-jendela-side-chat

- **Judul:** 14b-L L5.5 Jendela OS side chat
- **Branch:** `fase-14b-l5-5-jendela-side-chat`
- **Model / effort:** claude-sonnet-5-5 / high
- **Batch:** 14b-L gelombang 3c-5 (2026-11-15)

## Brief
Langkah awal: `git fetch origin && git merge --ff-only origin/main`.

Baca: `docs/design/rencana-14b-lanjutan.md` §5 L5 (L5.5) dan L1.6 (IPC side chat), L0.6 ("Open in window"); hasil L5.4 (PR 594: menu tata letak 250 px, "Open in window" ditunda ke sini); mockup seksi side chat.

Kerjakan:
- Item "Open in window" sebagai item terakhir menu tata letak side chat (teks dari mockup).
- Membuka side chat di jendela OS terpisah memakai IPC L1.6; composer varian side di jendela itu.
- Menutup jendela mengembalikan side chat ke panel (perilaku sesuai L1.6; bila L1.6 tidak mengatur: titik berhenti).

Selesai bila:
- vitest menu + varian composer; tes unit desktop IPC terkait; lint bersih;
- uji Electron terang + gelap 1280: buka di jendela, kirim pesan, tutup jendela (satu jendela tambahan sekali jalan) (PNG di `docs/status/uji-14b-l/l5-5/`);
- laporan `docs/status/uji-14b-l/l5-5/laporan.md`;
- PR terbuka.

Batas: `components/side-chat-layout-menu.tsx`, `components/chat-side-chat.tsx` (varian composer), `apps/desktop` bagian IPC side chat L1.6, tes. Jangan ubah `routes/chat.tsx` (L6.2), dialog Export, backend.

**Titik berhenti:** IPC L1.6 belum mendukung buka/tutup jendela; teks baru di luar mockup; perlu izin keamanan baru di preload.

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
