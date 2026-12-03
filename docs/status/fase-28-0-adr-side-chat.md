# 28.0 ADR dan mockup side chat

- Status: menunggu pemilik
- Diperbarui: 2026-12-03 WIB (sesi 0e5c263e, Sonnet)
- Branch / worktree: claude/fase-28-0-adr-side-chat-24a09f di D:\VSCode\Works-AI-Agent\.claude\worktrees\fase-28-0-adr-side-chat-24a09f
- Langkah terakhir selesai: keputusan D-1 s.d. D-12, E-1 s.d. E-8, V-1 s.d. V-5 dicatat di ADR (§11, §12, tabel irisan §12.6); mockup antrean dan impor bookmark ditambahkan.
- Langkah berikutnya: pemilik memilih V-6 s.d. V-11 dan menyetujui screenshot; PR #855 tidak di-merge tanpa izin pemilik.
- Menunggu: pilihan visual V-6 s.d. V-11
- Rencana disetujui: docs/design/rencana-fase-25-34.md §5 Fase 28, disesuaikan oleh docs/ARCHITECTURE.md §12.6
- Bahan: docs/ARCHITECTURE.md §11 dan §12; docs/design/mockup-fase-22.html tab "Side chat"; docs/design/mockup-fase-25c.html (T12–T14); docs/design/screenshots/fase-28-0/ (16 PNG terang dan gelap)
- Aturan khusus alur: hanya dokumen; implementasi Fase 28 menunggu Fase 27.

## Pilihan visual yang menunggu (pilihan pertama = rekomendasi)

- V-6 Bentuk antrean di atas composer main: (1) kartu berjudul berisi isian; (2) bubble teks.
- V-7 Aksi pada item antre: (1) Edit dan Remove; (2) Remove saja.
- V-8 Tab side chat sesudah Send saat main sibuk: (1) catatan satu baris di transkrip; (2) kartu konfirmasi berstatus antre.
- V-9 Alur impor bookmark: (1) sheet di atas tab browser; (2) langsung di halaman tab baru.
- V-10 Pratinjau impor: (1) pilih per folder; (2) jumlah saja, impor semua.
- V-11 Bookmark hasil impor tampil di: (1) daftar di halaman tab baru; (2) saran di bilah alamat saja.

## Catatan

- `rencana-fase-25-34.md` belum diubah (dilarang untuk irisan ini). Penyesuaian dan irisan baru 28.2b, 28.7e, 28.7f, 28.7g ada di ARCHITECTURE.md §12.6; sesi main chat perlu menyalinnya ke rencana atau memberi izin.
- Usulan rincian yang belum diputuskan pemilik secara eksplisit: mode hasil persetujuan rencana side hanya berlaku untuk Run itu (§11.3); batas impor bookmark 5 MB dan 5.000 entri (§12.3).
- Belum dimockup: kartu aksi akun dan kartu rencana di tab side (D-2, D-3), tombol manual (D-10), konfirmasi hapus tab (D-8), dialog unduhan (bawaan Windows).
- Rujukan baris rencana yang bergeser (terhadap `main` 850c70ec): lihat tabel di ARCHITECTURE.md §11.1.
- Belum diuji: perilaku node-pty dan Electron (belum ada spike); fuse `EnableCookieEncryption` dan Mark-of-the-Web unduhan diverifikasi di 28.7.
- ADR 27.0 (PR #854) juga menambah §11: konflik dan nomor dirapikan saat merge kedua.
