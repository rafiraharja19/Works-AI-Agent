# Fase 25b.15: komponen bersama mengikuti mockup

- Status: menunggu pemilik
- Diperbarui: 2026-12-02
- Branch / worktree: `fase-25b-15-komponen-bersama` / `D:\Works-AI-Agent\fase-25b-15-komponen-bersama`
- Langkah terakhir selesai: penerapan, uji vitest per folder, banding piksel Electron, tangkapan Settings dan Tasks.
- Langkah berikutnya: PR ke `main`, tunggu `ci-ok`; merge hanya dengan izin pemilik. Sesudahnya audit 25b.13 dan rilis.
- Menunggu: tinjauan pemilik atas PR dan catatan di bawah.
- Rencana disetujui: keputusan pemilik 2026-12-02 ("ikuti mockup" untuk komponen bersama dan token 13 px).
- Bahan: `docs/design/mockup-komponen-chat.html`, bukti di `docs/status/komparasi/bukti/fase-25b-15/`.
- Aturan khusus alur: berkas kuis tidak disentuh (PR #835).

## Catatan

### Keputusan pemilik (2026-12-02)

Komponen bersama mengikuti mockup komponen chat. Ini mengganti keputusan "pertahankan aplikasi" sebelumnya
(tombol `sm` 28/12/600, tanpa token 13 px) yang tercatat di 25b.1, 25b.2, 25b.3, 25b.5 sampai 25b.9.

### Yang berubah

- Token `--text-control` 13 px (line-height 1.45), ikut pengaturan ukuran antarmuka dan ukuran kartu.
- `Button` `sm`: 13/400, padding 3x10, tinggi mengikuti teks; `secondary` berlatar `bg`, `plain` berwarna tautan, `primary` berbingkai warna primary.
- `Select`: bingkai 0.5 `border-emphasis`, latar `bg`; `sm` 13 px, `md` 14 px.
- `SegmentedControl` bawaan: 13 px, 4x12, terpilih 600. Varian `pane` dan `inbox` tidak berubah.
- `Checkbox`: tinggi baris mengikuti teks (di bawah 768 px tetap minimal 32 px); jarak antar baris ditambah di tempat pemakaian.
- `IconButton` sekunder, `Badge` netral/info, tabel skenario kalkulator, status kartu aksi: mengikuti mockup.

Dampaknya seluruh aplikasi (ratusan pemakaian tombol dan kontrol).

### Yang sengaja tidak mengikuti mockup

- Target sentuh di bawah 768 px tetap (tombol 40 px, centang 32 px); tidak ada cincin fokus yang dilepas.
- Bayangan segmen terpilih tidak dipakai (penjaga token hanya mengizinkan dua bayangan).
- Tombol `destructive` `sm` tetap terisi; mockup `.btn.danger` bergaris. Perlu keputusan pemilik bila ingin disamakan.
- Tombol `plain` berlatar transparan (mockup `bg`; sama saja di atas kartu `bg`).
- `Button` `md`/`page`/`icon`, `IconButton` `md`, daftar popover `Select` (25d.1 D7), dan tabel artefak/perbandingan tidak diubah.
- `Badge` good/warn/bad tetap memakai token warna aplikasi. Tidak ada bobot 700.

### Efek samping yang perlu dilihat pemilik

- Kartu aksi, mode sunting, lebar 1280: tombol "Done editing" turun ke baris sendiri karena segmen 13 px lebih lebar dan
  aplikasi punya isi tambahan ("No category", Reject, Approve) yang tidak ada di mockup (`25b-8-kartu-aksi/light-1280-edit.png`).
- Bingkai `Select` (`border-emphasis`) kini lebih tegas daripada kotak isian di sebelahnya (`halaman/light-1280-tasks-new.png`);
  `Input` di luar cakupan irisan ini.

### Uji

- vitest per folder (`maxWorkers=2`) hijau, termasuk `design-tokens`, `controls-gate`, `primary-buttons`; typecheck hijau. Suite penuh di CI.
- Electron + banding piksel (toleransi 0.5, 720 dan 1280, terang dan gelap): 25b.1, 25b.3, 25b.6, 25b.8, kalkulator 25b.10 lulus.
  Sisa selisih: tinggi karena line-height token, warna token lama, aturan sentuh di 720, dan butir di atas. Rincian di `hasil-*.json`.
  Bukti 25b.1/3/6/10 diambil sebelum perubahan terakhir (bingkai tombol `primary` dan status kartu aksi); 25b.8 sesudahnya.
- `halaman/`: Settings (chat, appearance, models, approvals, subagents) dan Tasks (scheduled, formulir baru, centang, reminders)
  terang dan gelap 1280, sebagian 720; tidak ada gulir mendatar. Tidak ada foto "sebelum".
