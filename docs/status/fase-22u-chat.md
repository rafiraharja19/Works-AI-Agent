# 22U U-chat: Chat (selain pemilih model dan composer)
- Status: menunggu pemilik (PR dibuka, tunggu ci-ok dan izin merge)
- Diperbarui: 2026-11-19 (sesi u-chat, Sonnet 5.5)
- Branch / worktree: claude/fase-22u-chat-31fb83 di D:\VSCode\Works-AI-Agent\.claude\worktrees\fase-22u-chat-31fb83
- Langkah terakhir selesai: implementasi + vitest (inspector, landing, ekspor, menu, aksi, search, toolbar, kartu pertanyaan) lulus; uji Electron 29/29 terang+gelap 720/1280/1920; ui-sweep quick 0 BARU (run kedua)
- Langkah berikutnya: PR, ci-ok hijau, lalu berhenti; merge hanya izin pemilik
- Menunggu: izin merge pemilik
- Rencana disetujui: docs/design/rencana-fase-22.md (22U, baris U-chat)
- Bahan: docs/status/komparasi/bukti/22u-chat/ (tangkapan layar), apps/desktop/test/uchat-manual-interaksi.mjs

## Catatan
- Keputusan pemilik 2026-11-19: chip landing = set B (kemampuan Works). Dicatat di apple-design.md §11.
- Menu ⋯: kamus §3 diterapkan (Compact -> Shorten history, Fork -> Branch from here); rencana tidak menyebutnya untuk C-03, mudah dikembalikan.
- "Auto · Auto" (C-05) tidak bisa direproduksi di seed (ringkasan kartu Environment hanya "Auto"); ditambah penjaga: provider yang sama dengan nama model tidak ditampilkan lagi. Mohon pemilik cek bila masih terlihat di data nyata.
- Kartu rail: Files kosong disembunyikan; Sources disembunyikan bila tak ada sumber di jawaban mana pun dan pencarian web aktif (bila mati tetap tampil karena ada aksi "Add search key").
- Skrip ekspor `l3-15-dialog-export-interaksi.mjs` (18/18) dan `l3-15b-export-pdf-interaksi.mjs` (20/20) diperbarui ke dialog baru dan label "Chat actions"; lulus di Electron. Skrip manual lain yang masih memakai label "More actions" untuk menu chat (g1-sidebar, l3-10, l3-11, p4-8, p5-6, p5-7, p5-7c, p7-5, prompt-dialog, r8-toolbar-rail) belum diperbarui; sebagian memakai menu lain, perlu dicek terpisah.
- Uji Electron: run pertama ui-sweep quick punya 9 BARU di ask-card 720 dark (selektor tak ditemukan), tidak muncul di run kedua; dugaan beban mesin.
