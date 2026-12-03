# 28.0 ADR dan mockup side chat

- Status: menunggu pemilik
- Diperbarui: 2026-12-03 WIB (sesi 0e5c263e, Sonnet)
- Branch / worktree: claude/fase-28-0-adr-side-chat-24a09f di D:\VSCode\Works-AI-Agent\.claude\worktrees\fase-28-0-adr-side-chat-24a09f
- Langkah terakhir selesai: ADR side chat (ARCHITECTURE.md §11) dan terminal/browser (§12), tab mockup "Side chat", PR docs-only ke `main`.
- Langkah berikutnya: pemilik menjawab D-1 s.d. D-12, E-1 s.d. E-8, V-1 s.d. V-5; keputusan dicatat di ADR. Tidak di-merge tanpa izin pemilik.
- Menunggu: keputusan pemilik
- Rencana disetujui: docs/design/rencana-fase-25-34.md §5 Fase 28
- Bahan: docs/ARCHITECTURE.md §11 dan §12; docs/design/mockup-fase-22.html tab "Side chat"; docs/design/mockup-fase-25c.html (T12–T14)
- Aturan khusus alur: hanya dokumen; implementasi Fase 28 menunggu Fase 27.

## Catatan

- Rujukan baris rencana yang bergeser (terhadap `main` 850c70ec): lihat tabel di ARCHITECTURE.md §11.1.
- Pertanyaan visual V-1 s.d. V-5 ada di bendera tab mockup; pilihan pertama tiap chip = rekomendasi.
- Belum diuji: perilaku node-pty dan Electron (belum ada spike); fuse `EnableCookieEncryption` diverifikasi di awal 28.7.
- Mockup diperiksa di Browser pane tema terang (render semua keadaan dan varian tanpa galat); tema gelap tidak diperiksa visual (hanya memakai token yang sudah ada).
- ADR 27.0 (sesi lain) mungkin juga menambah bagian di ARCHITECTURE.md: konflik dan nomor §11 perlu dirapikan saat merge kedua.
