# Fase 22.2-d: sheet Add provider tiga langkah
- Status: berjalan
- Diperbarui: 2026-11-20 (sesi g4-22-2d, Sonnet 5.5)
- Branch / worktree: claude/fase-22-2d-sheet-provider-91ce21 di D:\VSCode\Works-AI-Agent\.claude\worktrees\fase-22-2d-sheet-provider-91ce21
- Langkah terakhir selesai: audit mini (rencana §5 baris 22.2-d, mockup sheet, providers-section.tsx, rute presets/probe/quick-add di main).
- Langkah berikutnya: `provider-quick-add.tsx` + `settings-api.ts` (presets/probe/quickAdd) + hubungkan Add provider/Edit/banner; Vitest; uji Electron; PR.
- Menunggu: tidak ada
- Rencana disetujui: docs/design/rencana-fase-22.md §5 (22.2-d)
- Aturan khusus alur: backend tidak diubah; jangan ubah docs/design/mockup-fase-22.html.

## Catatan audit
- Token Telegram sudah tersaring dari API keys sejak 22.2-r (`HIDDEN` di keys-section.tsx); 22.2-d hanya menambah tes bila belum ada.
- `POST /api/providers/probe` hanya mengembalikan id model (tanpa harga, kapabilitas, atau tanda "dianjurkan"); itu data katalog 22.2-e. Sheet langkah 3 menampilkan "No price" dan kapabilitas kosong, dan mencentang tiga model pertama (tanpa label "suggested").
- Preset memaksa `base_url` kosong di quick-add; alamat lokal yang diubah pengguna dikirim lewat jalur kustom (provider_id = id preset).
