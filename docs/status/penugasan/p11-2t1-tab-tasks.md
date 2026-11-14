# p11-2t1-tab-tasks

- **Judul:** 14b 11.2t1 Tab Tasks bergaya Settings
- **Branch:** `fase-14b-p11-2t1-tab-tasks`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** P11 11.2, gelombang 3 (paralel 11.2t1 ∥ 11.2t2)

## Brief
Langkah awal: `git fetch origin && git reset --hard origin/main` selama branch belum punya commit sendiri (main memuat 11.2t0, PR 508).

Petakan tab **Scheduled, Workflows, Activity, Notifications, Audit log** ke gaya halaman yang dibangun 11.2t0. Ikuti **persis** pola di `docs/status/uji-14b/p11-2t0/laporan.md` (tabel pemetaan `Card` → `PaneHeading` + `PaneCard`/`Row`/`FormRow`, tombol `size="page"`, input/select halaman) dan contoh `components/tasks/reminders-tab.tsx`.

Keputusan pemilik (rincian di `docs/design/rencana-p11-2-perbaikan.md`):
- P12 skala teks halaman (14/13/12, tidak ada teks <12 px), P13 komponen (judul kelompok di luar kartu, kartu tanpa latar 0,5 px, lebar 768), P19 tombol 30 px/13 px, P20 input/select 32 px/14 px;
- P21: judul kelompok di luar kartu; aksi form rata kanan di baris bawah kartu, Batal di kiri aksi utama; field pendek satu `Row` kontrol-kanan, teks panjang `FormRow` selebar kartu.
- Inventaris nilai lama per tab: `docs/status/uji-14b/p11-2m/laporan.md` bagian 4.

Berkas: `components/tasks/jobs-tab.tsx`, `job-permissions.tsx`, `workflows-tab.tsx`, `activity-tab.tsx`, `log-tabs.tsx`, tesnya, skrip uji Electron baru. Jangan sentuh `components/knowledge/*` (sesi paralel), dan jangan ubah kit/`styles.css` kecuali bug nyata di fondasi (catat di laporan; bila butuh varian baru → berhenti dan tanya).

Selesai bila:
- vitest UI hijau; `test:ui-sweep` seksi terkait 0 kegagalan baru;
- uji Electron nyata, terang + gelap, 1280 dan 1712, **semua tab di atas** dalam keadaan berisi, kosong, dan form/edit bila ada: tombol 30/13, input 32/14, teks terkecil ≥12, tanpa gulir mendatar, judul kelompok di luar kartu. PNG di `docs/status/uji-14b/p11-2t1/`;
- laporan `laporan.md` di folder itu dengan bagian "Belum/Tidak dicek";
- PR terbuka. **Jangan merge.**

**Titik berhenti (berhenti dan lapor ke main chat):** keputusan visual yang tidak diatur P12/P13/P19–P21 (mis. tampilan tabel log, editor besar); butuh mengubah fondasi 11.2t0; lebih dari 12 berkas.

Aturan:
- DB nyata tidak disentuh; pakai `WORKS_DEMO_DIR`/`WORKS_DATA_DIR` sendiri, jangan tutup demo milik pemilik;
- jangan jalankan suite penuh berulang; commit + push tiap kemajuan;
- commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit.

**Titik berhenti akhir:** PR terbuka.

## Latar (background)
Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b gerbang akhir P11. Gelombang 3 menyamakan Tasks/Knowledge dengan gaya Settings. 11.2t0 (PR 508) sudah merge: `PageShell`, skala halaman, tombol `page`, pola Reminders. 11.2t1 (tab Tasks) dan 11.2t2 (tab Knowledge) berjalan paralel di berkas terpisah. Pemilik memutuskan semua pilihan visual. Main chat (Opus) memeriksa laporan + CI dan merge atas izin pemilik. Balas bahasa Indonesia, ringkas.
