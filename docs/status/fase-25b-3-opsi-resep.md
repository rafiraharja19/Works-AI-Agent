# Fase 25b.3 "Opsi dan resep"

- Status: menunggu pemilik
- Diperbarui: 2026-12-02
- Branch / worktree: `fase-25b-3-opsi-resep` / `D:\Works-AI-Agent\fase-25b-3-opsi-resep`
- Langkah terakhir selesai: komponen Options (#19) dan Recipe (#14) disamakan dengan mockup; vitest 3 berkas 23/23, typecheck lulus, lint 0 error (57 warning lama); uji Electron nyata 39/39.
- Langkah berikutnya: PR ke `main`, tunggu `ci-ok`, laporan ke main chat.
- Menunggu: izin merge pemilik.
- Rencana disetujui: `docs/design/rencana-fase-25-34.md`, baris 25b.3.
- Bahan: `docs/design/mockup-komponen-chat.html` tab `options` dan `recipe`; bukti di `docs/status/komparasi/bukti/fase-25b-3/` (`hasil-25b-3.json`).
- Aturan khusus alur: jangan merge; tidak mengubah komponen bersama atau token.

## Catatan

### Yang berubah
- Options: 2 kolom bergaris rambut, 1 kolom bila lebar kartu di bawah 560 px (container query); judul 15/600, deskripsi 12 abu; tiap poin kotak centang 16 kosong, bisa dicentang (teks abu dicoret). Keadaan centang hanya tampilan, tidak dikirim ke model dan tidak disimpan.
- Poin yang terlipat sekarang tidak dirender (dulu dipotong `max-h-64`), supaya kotak centang tersembunyi tidak bisa difokus. Test N14b-64 disesuaikan.
- Recipe: bahan baris bergaris nama dan takaran (mono 12 abu kanan), langkah "1." 13 abu + judul 14/600 + isi 13 abu, catatan gaya info, judul bagian 12/600 abu. Kotak centang palsu dihapus. "Show more" (tidak ada di mockup) diletakkan sebelum catatan.

### Perbaikan CI (PR 828)
`controls-gate.test.tsx` menolak `<Checkbox` di luar daftar pengecualian. Ditambahkan entri `chat-artifact-options-card.tsx` (kotak centang diwajibkan baris 25b.3 dan bukan sakelar). Entri ini perlu persetujuan tinjauan pemilik. `origin/main` (25b.1) sudah digabung.

### Uji Electron
`apps/desktop/test/25b-3-opsi-resep-interaksi.mjs`: terang dan gelap, 1280 dan 720; lebar 520 (kartu 472) satu kolom tanpa gulir horizontal; papan ketik: Spasi mencentang, Tab lalu Spasi, Spasi melepas, Enter pada "Show more". Panel pratinjau (modal) tidak diuji.

### Beda dengan mockup (diputuskan pemilik 2026-12-02: pertahankan app)
Nilai: app / mockup (px).
- "Show more" memakai primitif Button: tinggi 28/26.8, padding-y 0/3, gap 8/0, font 12/600 vs 13/400, warna teks foreground vs link, latar transparan vs `--bg`, tanpa border vs 1px transparan. Di 720 tinggi 40 (target sentuh), bagian 60.8/47.8; di 1280 48.8/47.8.
- Tinggi kolom Options 171.8/138 karena Checkbox rumah (`min-h-8 py-1`). Checkbox rumah menggantikan input native `accent-color`; belum ada cincin fokus (ditangani 25c.2/KC-1). Kotak 16, gap 8, warna centang, dan coretan sama.
- Token line-height: judul opsi 21/21.8, deskripsi 16.8/17.4, label 21/20.3, judul bagian 33.6/34.4, nama bahan 21/20.3, takaran 16.8/17.4, baris langkah 58.7/58.1, judul langkah 21/20.3, catatan 32.8/33.4, bagian catatan 53.6/54.4, bagian deskripsi resep 36.8/38.4.
- Latar catatan gelap: token `--status-info-bg` rgba(10,132,255,.12) vs mockup .18.

Bukan beda: garis rambut atas bagian pertama resep milik badan ChatBlock.
