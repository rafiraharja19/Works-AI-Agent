# p11-2v-settings-big

- **Judul:** 14b 11.2v Settings Big di bawah strip tombol jendela
- **Branch:** `fase-14b-p11-2v-settings-big`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** P11 11.2, masukan demo akun baru

## Brief
Langkah awal: `git fetch origin && git reset --hard origin/main` selama branch belum punya commit sendiri.

Masalah (pemilik, foto: `docs/design/foto-11-2-pemilik-c/foto-1.png`): Settings berukuran Big (1100×760) tingginya menyentuh bagian atas jendela, jadi pojok kanan atasnya (tombol × Settings) tertutup strip minimize/maximize/close (`titleBarOverlay` Windows).

Keputusan pemilik P17 (`docs/design/rencana-p11-2-perbaikan.md`, bagian "Masukan demo akun baru"):
- hanya ukuran **Big**: tepi atas modal mulai **8 px di bawah** strip tombol jendela;
- bila jendela terlalu pendek, tinggi modal menyusut (tidak bergeser keluar);
- Small dan Medium **tidak berubah**.

Kerjakan:
- Ukuran modal ada di `apps/ui/src/styles.css:902-914` (`--settings-w/--settings-h`, `data-settings-size="large"`); penyusutan saat jendela kecil di `routes/settings.tsx`. Tinggi strip: lihat `apps/desktop/src/theme.mjs` (`titleBarOverlay`, `height`). Pakai satu sumber nilai (token CSS atau konstanta yang sudah ada), jangan angka tersebar.
- Hitung posisi agar tepi atas Big = tinggi strip + 8 px, dan tinggi maksimum = tinggi jendela − (tinggi strip + 8 px) − jarak bawah yang setara. Di luar Electron (tanpa strip) perilaku boleh sama.

Selesai bila:
- vitest UI hijau (tes ukuran Settings diperbarui/ditambah, termasuk Small/Medium tidak berubah);
- uji Electron nyata, terang + gelap: Big di jendela 1600×1020 (seperti foto) dan jendela pendek (mis. 1280×800): × Settings terlihat utuh, tidak ada bagian tertutup strip; Small dan Medium sama seperti sebelumnya. PNG di `docs/status/uji-14b/p11-2v/`;
- laporan `docs/status/uji-14b/p11-2v/laporan.md` (bagian "Belum/Tidak dicek" wajib ada);
- PR terbuka. **Jangan merge.**

Batas: `styles.css` (blok ukuran Settings saja), `routes/settings.tsx`, tesnya, skrip uji Electron. Jangan sentuh `sources-card.tsx`, `lib/favicon-cache.ts`, `services/agent/**` (11.2w paralel).

Baca: `CLAUDE.md`, rencana di atas, `docs/design/apple-design.md` (jendela/sheet).

Aturan:
- keputusan visual lain yang tidak diatur P17 → berhenti dan tanya main chat;
- DB nyata tidak disentuh; pakai `WORKS_DEMO_DIR` sendiri, jangan tutup demo milik pemilik;
- commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit; push tiap kemajuan.

**Titik berhenti:** PR terbuka.

## Latar (background)
Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b gerbang akhir P11. Pemilik demo ulang di akun Claude baru (main `d14e33c7`) dan memberi 2 masukan; keputusan P17 (Settings Big) dan P18 (favicon, sesi 11.2w paralel). Gelombang 3 (Tasks/Knowledge) belum dimulai. Main chat (Opus) memeriksa laporan + CI dan merge atas izin pemilik. Balas bahasa Indonesia, ringkas.
