# 28.0 ADR dan mockup side chat

- Status: menunggu pemilik
- Diperbarui: 2026-12-03 WIB (sesi 0e5c263e, Sonnet)
- Branch / worktree: claude/fase-28-0-adr-side-chat-24a09f di D:\VSCode\Works-AI-Agent\.claude\worktrees\fase-28-0-adr-side-chat-24a09f
- Langkah terakhir selesai: keputusan D-1 s.d. D-12, E-1 s.d. E-8, V-1 s.d. V-5 dicatat di ADR (§11, §12, tabel irisan §12.6); mockup antrean dan impor bookmark ditambahkan; V-6 s.d. V-11 diterapkan di mockup dan screenshot diganti.
- Langkah berikutnya: pemilik menyetujui screenshot baru; PR #855 tidak di-merge tanpa izin pemilik.
- Menunggu: persetujuan screenshot dan izin merge
- Rencana disetujui: docs/design/rencana-fase-25-34.md §5 Fase 28, disesuaikan oleh docs/ARCHITECTURE.md §12.6
- Bahan: docs/ARCHITECTURE.md §11 dan §12; docs/design/mockup-fase-22.html tab "Side chat"; docs/design/mockup-fase-25c.html (T12–T14); docs/design/screenshots/fase-28-0/ (14 PNG terang dan gelap)
- Aturan khusus alur: hanya dokumen; implementasi Fase 28 menunggu Fase 27.

## Pilihan visual V-6 s.d. V-11 (diputuskan pemilik 2026-12-03, diteruskan sesi main chat)

- V-6 opsi 2: antrean berupa bubble teks, lebih tipis.
- V-7 opsi 1: Edit dan Remove.
- V-8 opsi 1: catatan satu baris di transkrip side chat.
- V-9 opsi 2: impor bookmark langsung di halaman tab baru.
- V-10 opsi 1: pilih per folder.
- V-11 opsi 1: daftar di halaman tab baru.

## Catatan

- `rencana-fase-25-34.md` belum diubah (dilarang untuk irisan ini). Penyesuaian dan irisan baru 28.2b, 28.7e, 28.7f, 28.7g ada di ARCHITECTURE.md §12.6; sesi main chat perlu menyalinnya ke rencana atau memberi izin.
- Usulan rincian yang belum diputuskan pemilik secara eksplisit: mode hasil persetujuan rencana side hanya berlaku untuk Run itu (§11.3); batas impor bookmark 5 MB dan 5.000 entri (§12.3).
- Belum dimockup: kartu aksi akun dan kartu rencana di tab side (D-2, D-3), tombol manual (D-10), konfirmasi hapus tab (D-8), dialog unduhan (bawaan Windows).
- Rujukan baris rencana yang bergeser (terhadap `main` 850c70ec): lihat tabel di ARCHITECTURE.md §11.1.
- Belum diuji: perilaku node-pty dan Electron (belum ada spike); fuse `EnableCookieEncryption` dan Mark-of-the-Web unduhan diverifikasi di 28.7.
- ADR 27.0 (PR #854) juga menambah §11: konflik dan nomor dirapikan saat merge kedua.
