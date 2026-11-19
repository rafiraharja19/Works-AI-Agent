# 22U U-menu-b (D-02: Help > Keyboard Shortcuts, padanan menu Side chat)
- Status: menunggu keputusan main chat
- Diperbarui: 2026-11-19 (sesi u-menu-b, Sonnet)
- Branch: claude/fase-22u-menu-b-33aecf
- Langkah terakhir selesai: audit mini (berkas desktop-commands.ts, __root.tsx, chat.tsx, app-commands.json, app-menu.mjs masih ada di main)
- Langkah berikutnya: implementasi setelah jawaban tiga pilihan di bawah
- Menunggu: main chat

## Pertanyaan (rekomendasi pertama)
1. Side chat (Ctrl+;) dari menu saat bukan di rute chat: a) buka /chat lalu side chat; b) tak berbuat apa-apa; c) butir dinonaktifkan di luar chat.
2. Knowledge: a) tidak ada butir baru (sudah ada Go to Knowledge Ctrl+3); b) butir lain.
3. Urutan Help: a) Keyboard Shortcuts, separator, About, Check for Updates; b) kebalikannya.

Rencana teknis: entri registri baru ditandai agar GLOBAL_SHORTCUTS melewatinya (shortcut sudah terdaftar di __root.tsx dan chat.tsx), hanya menu yang memakainya.
