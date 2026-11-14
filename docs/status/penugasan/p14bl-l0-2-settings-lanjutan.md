# p14bl-l0-2-settings-lanjutan

- **Judul:** 14b-L L0.2 Mockup Settings lanjutan
- **Branch:** `fase-14b-l0-2-settings-lanjutan`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** 14b-L tahap L0. L0.1 merge (PR 521); L0.2–L0.7 berurutan (berkas mockup sama).

## Brief
Langkah awal: `git fetch origin && git reset --hard origin/main` selama branch belum punya commit sendiri.

Baca:
- `docs/design/rencana-14b-lanjutan.md` bagian "L0" (pola visual, **L0.2**, titik berhenti);
- `docs/design/apple-design.md`;
- seksi `settings` dan `landing` (L0.1) di `docs/design/mockup-14b.html` sebagai pola; laporan L0.1 `docs/status/uji-14b-l/l0-1/laporan.md` (format laporan).
- Keputusan P-terbaru yang memengaruhi Settings: `docs/design/rencana-p11-2-perbaikan.md` P13, P19–P21, P23–P24 (judul kelompok 14/600 teks utama di luar kartu, kartu grouped, tombol/input, aksi form rata kanan).

Kerjakan: tambah seksi `settings-lanjutan` di `docs/design/mockup-14b.html`, satu tombol `.ctl` per permukaan, sesuai daftar L0.2 di rencana:
1. "Search settings" di atas nav + hasil dengan sorotan target;
2. ToolList (grup per sumber terlipat, subgrup Read-only/Write, ellipsis + tooltip, kontrol per grup, hitungan "3 of 113 selected");
3. daftar MCP ringkas + filter chips Connected / Needs sign-in / Error / Pending;
4. dialog Configure (variabel berlabel, input rahasia, pill Set/Missing, Remove, "Add variable…" di Advanced);
5. daftar kunci (nama, "…abcd" mono, menu ⋯ Replace/Remove, "Add key…");
6. daftar urutan model (pegangan seret, keyboard) + Combobox tambah dengan filter Free/Paid/Vision;
7. pembuat aturan (Allow/Ask/Deny, "Command starts with/contains/exactly", pratinjau kecocokan);
8. penanda belum disimpan + dialog "Leave without saving?";
9. pemilih ikon subagen (kisi 10×5 ikon 28 px + 5 tint semantik);
10. Settings › Chat "Tool activity" Collapsed/Expanded.

Bandingkan tiap permukaan dengan Works sekarang (`graphify query "<permukaan> settings"`). Bila Works sudah punya versi lain dan rencana diam/bertentangan, catat sebagai pertanyaan di laporan; jangan memilih sendiri.

Selesai bila:
- PNG terang + gelap tiap permukaan (browser headless, **bukan Electron**) di `docs/status/uji-14b-l/l0-2/`;
- laporan `docs/status/uji-14b-l/l0-2/laporan.md`: daftar permukaan, beda dengan Works sekarang, pertanyaan untuk pemilik (pilihan ganda, rekomendasi pertama), "Belum/Tidak dicek";
- PR dokumen terbuka. **Jangan merge.** Titik berhenti L0: pemilik menyetujui screenshot.

Batas: `docs/design/mockup-14b.html` (seksi baru saja), PNG, laporan. Tanpa kode aplikasi. Jangan jalankan `scripts/mockup-spec.mjs` (L0.8). Bila seksi terlalu besar untuk satu sesi, kerjakan 1–5 dulu, buka PR, dan lapor sisanya ke main chat.

Aturan: commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit; push tiap kemajuan.

## Latar (background)
Repo Works (Electron + React + FastAPI + SQLite lokal). Fase 14b-L (lanjutan 14b sampai rilis 1.10.0) dimulai dengan L0: menggambar permukaan yang belum ada di mockup sebelum UI dibangun. L0.1 (landing) sudah disetujui pemilik dan merge. Mockup adalah sumber kebenaran; pemilik memutuskan setiap pilihan visual. Main chat (Opus) memeriksa laporan; merge atas izin pemilik. Balas bahasa Indonesia, ringkas.
