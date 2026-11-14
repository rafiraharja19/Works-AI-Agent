# p11-2t0-fondasi-halaman

- **Judul:** 14b 11.2t0 Fondasi halaman Tasks/Knowledge bergaya Settings
- **Branch:** `fase-14b-p11-2t0-fondasi-halaman`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** P11 11.2, gelombang 3 (pertama; 11.2t1 ∥ 11.2t2 menyusul)

## Brief
Langkah awal: `git fetch origin && git reset --hard origin/main` selama branch belum punya commit sendiri.

Permintaan pemilik (masukan demo ulang butir 4): halaman Tasks (termasuk tab **Scheduled**, yang disebut pemilik "Schedule") dan Knowledge bergaya sama dengan Settings: desain, tipografi, tombol, semua elemen konsisten; teks tidak terlalu kecil.

Baca dulu:
- `docs/status/uji-14b/p11-2m/laporan.md` bagian **4** (tabel inventaris nilai sekarang vs acuan Settings, PNG `b4-*`);
- `docs/design/rencana-p11-2-perbaikan.md`: keputusan **P12, P13** (bagian "Masukan demo ulang") dan **P19, P20** (bagian "Keputusan pemilik tambahan untuk gelombang 3");
- komponen Settings yang dijadikan acuan: `PaneCard`, `Row`, `FormRow`, segmented varian `pane` (cari di `components/settings/` dan `components/ui/`); `docs/design/apple-design.md`.

Keputusan (ringkas, rincian di rencana):
- **P12 skala teks halaman** (lebih besar dari Settings): label/isi baris 14, deskripsi dan metadata 13, tombol baris 13, label tab 13, badge 12, judul kelompok 13/500. Tidak ada teks di bawah 12 px. **Settings tidak berubah**: kit butuh varian/ukuran untuk halaman, bukan mengubah nilai bawaan `Row`/`PaneCard`.
- **P13 komponen**: semua `Card` → `PaneCard` + `Row`/`FormRow`; judul kelompok di luar kartu; kartu tanpa latar (garis 0,5 px); form berat memakai `FormRow` selebar kartu; tab di toolbar memakai segmented varian `pane`; lebar isi tetap 768.
- **P19 tombol halaman**: ukuran tombol baru tinggi 30 px, teks 13 px, untuk semua tombol di Tasks/Knowledge. Settings tetap `sm`.
- **P20 input/select halaman**: tinggi 32 px, teks 14 px.

Kerjakan (fondasi saja):
1. Pembungkus halaman bersama untuk Tasks dan Knowledge (lebar 768, padding) di `routes/tasks.tsx` dan `routes/knowledge.tsx`.
2. Tab toolbar: `app-toolbar.tsx` + `ui/segmented-control.tsx` memakai varian `pane` (13 px).
3. Varian/ukuran halaman di kit (`kit.tsx`, `ui/button.tsx` bila perlu, komponen input/select): skala P12, tombol P19, input P20. Satu sumber nilai (token/kelas), bukan angka tersebar. Tes pengunci: Settings tetap memakai nilai lama.
4. Contoh lengkap satu tab: **Reminders** (`components/tasks/reminders-tab.tsx`) dipetakan penuh ke `PaneCard`/`Row`/`FormRow` dengan skala halaman, sebagai pola untuk 11.2t1/11.2t2.
5. Tab lain **tidak** dipetakan di sini (itu 11.2t1/11.2t2); pastikan tab lain tetap tampil benar dengan pembungkus dan tab baru.

Selesai bila:
- vitest UI hijau (tes baru untuk varian halaman + pengunci Settings);
- `test:ui-sweep` seksi terkait 0 kegagalan baru;
- uji Electron, terang + gelap, 1280 dan 1712: Reminders sebelum/sesudah, satu tab Tasks lain dan satu tab Knowledge (memastikan pembungkus/tab tidak rusak), Settings Appearance (memastikan tidak berubah). PNG di `docs/status/uji-14b/p11-2t0/`;
- laporan `docs/status/uji-14b/p11-2t0/laporan.md`: pola pemetaan `Card` → `PaneCard`/`Row`/`FormRow` yang dipakai (untuk diikuti 11.2t1/11.2t2), daftar kelas/varian baru, bagian "Belum/Tidak dicek";
- PR terbuka. **Jangan merge.**

Batas: `routes/tasks.tsx`, `routes/knowledge.tsx`, `app-toolbar.tsx`, `ui/segmented-control.tsx`, `kit.tsx`, `ui/button.tsx`, komponen input/select bersama, `components/tasks/reminders-tab.tsx`, tesnya, skrip uji Electron. Jangan memetakan tab lain di `components/tasks/*` atau `components/knowledge/*`.

**Titik berhenti (berhenti dan lapor ke main chat):** keputusan visual yang tidak diatur P12/P13/P19/P20 (mis. bentuk header kartu, letak aksi utama form); perubahan yang memaksa Settings berubah; lebih dari 12 berkas.

Aturan:
- DB nyata tidak disentuh; pakai `WORKS_DEMO_DIR` sendiri, jangan tutup demo milik pemilik;
- jangan jalankan suite penuh berulang; commit + push tiap kemajuan;
- commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit.

**Titik berhenti akhir:** PR terbuka.

## Latar (background)
Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b gerbang akhir P11. Gelombang 1–2 masukan demo ulang dan P17/P18 sudah merge (PR 496–506). Gelombang 3 menyamakan Tasks/Knowledge dengan gaya Settings: 11.2t0 membangun fondasi + contoh Reminders, lalu 11.2t1 (tab Tasks) dan 11.2t2 (tab Knowledge) paralel mengikuti polanya. Pemilik memutuskan semua pilihan visual (P12, P13, P19, P20). Main chat (Opus) memeriksa laporan + CI dan merge atas izin pemilik. Balas bahasa Indonesia, ringkas.
