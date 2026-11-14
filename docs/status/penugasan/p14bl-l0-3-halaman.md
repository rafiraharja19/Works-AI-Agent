# p14bl-l0-3-halaman

- **Judul:** 14b-L L0.3 Mockup halaman (Skills & tools, Knowledge, Tasks)
- **Branch:** `fase-14b-l0-3-halaman`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** 14b-L tahap L0. L0.1 (PR 521) dan L0.2 (PR 523) merge; L0.3–L0.7 berurutan (berkas mockup sama).

## Brief
Langkah awal: `git fetch origin && git reset --hard origin/main` selama branch belum punya commit sendiri.

Baca:
- `docs/design/rencana-14b-lanjutan.md` bagian "L0" (pola visual, **L0.3**, titik berhenti);
- `docs/design/apple-design.md`;
- seksi `inbox`, `settings`, `settings-lanjutan` (L0.2) di `docs/design/mockup-14b.html` sebagai pola; laporan L0.2 `docs/status/uji-14b-l/l0-2/laporan.md` (format + keputusan pemilik, mis. ToolList, ListToolbar);
- **keputusan halaman yang sudah dibangun di Works** (wajib diikuti, jangan digambar ulang berbeda): `docs/design/rencana-p11-2-perbaikan.md` P12 (skala teks halaman 14/13/12), P13 (`PaneCard`/`Row`/`FormRow`, judul kelompok di luar kartu, segmented varian `pane`, lebar isi 768), P19–P21 (tombol 30/13, input 32/14, aksi form rata kanan), P23–P24 (judul kelompok 15/600 teks utama + `note` muted, kartu grouped). Lihat juga PNG `docs/status/uji-14b/p11-2t1/`, `p11-2t2/`, `p11-2y/` untuk tampilan Tasks/Knowledge sekarang.

Kerjakan: tambah seksi `halaman` di `docs/design/mockup-14b.html`, satu `.ctl` per keadaan:
1. halaman Skills & tools: tab Installed / Catalog / Waiting / Sources memakai ListToolbar (pola L0.2);
2. baris Catalog satu baris (URL/SHA hanya di detail) + filter;
3. Knowledge (Memory + Skills & tools; form "Add…" terlipat);
4. Tasks (segmented Scheduled, Reminders, Workflows, Activity; maks. 5 segmen; Audit log hanya di Developer mode);
5. lanjutkan pola `inbox` untuk Skills & tools, Activity, Workflows.

Works sekarang sudah punya Tasks (6 tab termasuk Notifications dan Audit log) dan Knowledge (Memory, Skills, Catalog, Tools, Search) bergaya P12–P24. Gambar mengikuti keputusan P itu. Bila rencana L0.3 bertentangan dengan Works sekarang (mis. jumlah tab Tasks, letak Notifications, Skills & tools sebagai halaman sendiri vs tab Knowledge), **jangan memilih sendiri**: gambar versi rencana, catat bedanya, dan tulis pertanyaan pilihan ganda di laporan.

Selesai bila:
- PNG terang + gelap tiap keadaan (browser headless, **bukan Electron**) di `docs/status/uji-14b-l/l0-3/`;
- laporan `docs/status/uji-14b-l/l0-3/laporan.md`: daftar keadaan, beda dengan Works sekarang, pertanyaan untuk pemilik (pilihan ganda, rekomendasi pertama), "Belum/Tidak dicek";
- PR dokumen terbuka. **Jangan merge.** Titik berhenti L0: pemilik menyetujui screenshot.

Batas: `docs/design/mockup-14b.html` (seksi baru saja), PNG, laporan. Tanpa kode aplikasi. Jangan jalankan `scripts/mockup-spec.mjs` (L0.8).

Aturan: commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit; push tiap kemajuan.

## Latar (background)
Repo Works (Electron + React + FastAPI + SQLite lokal). Fase 14b-L (lanjutan 14b sampai rilis 1.10.0) dimulai dengan L0: menggambar permukaan yang belum ada di mockup sebelum UI dibangun. L0.1 (landing) dan L0.2 (Settings lanjutan) sudah disetujui pemilik dan merge. Halaman Tasks/Knowledge sudah dirombak di gerbang P11 (11.2t0–11.2y) sesuai keputusan pemilik P12–P24, jadi mockup L0.3 harus selaras dengan itu. Mockup adalah sumber kebenaran; pemilik memutuskan setiap pilihan visual. Main chat (Opus) memeriksa laporan; merge atas izin pemilik. Balas bahasa Indonesia, ringkas.
