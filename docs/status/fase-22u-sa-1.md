# Fase 22.U-sa-1: Subagents ringkas, kerangka dan daftar
- Status: berjalan
- Diperbarui: 2026-11-19 (sesi 22u-sa-1, Sonnet)
- Branch / worktree: claude/fase-22u-sa-1-d91de2 di D:\VSCode\Works-AI-Agent\.claude\worktrees\fase-22u-sa-1-d91de2
- Langkah terakhir selesai: commit 1 (GU2b + 22.U-sa-1/-2 di `docs/design/rencana-fase-22.md`); kode `subagents-section.tsx` + `subagents-settings-card.tsx` ditulis, tes vitest sedang disesuaikan
- Langkah berikutnya: vitest `components/settings` (maxWorkers=2), typecheck + lint, ukur kontras baris mati (`test:ui-sweep --tier kontras`), uji Electron 720/1280/1920 terang+gelap, PR
- Menunggu: tidak ada
- Rencana disetujui: docs/design/rencana-fase-22.md (22U, baris 22.U-sa-1); audit docs/design/audit-subagents-ringkas.md §6-§7; mockup docs/design/mockup-subagents-ringkas.html
- Aturan khusus alur: hanya `subagents-section.tsx`, `subagents-settings-card.tsx`, `settings-index.ts`, tesnya; opasitas profil mati tetap 70% (keputusan pemilik); kontras < 4,5:1 = BERHENTI dan tanya; `checkbox.tsx` milik U-checkbox, jangan disentuh

## Catatan
- Kalimat penjelas tunggal sudah ada di header pane (`blurb`, `routes/settings.tsx`); komponen tidak menambah kalimat kedua. Kalimat izin pindah ke baris sakelar segmen Settings (sesuai mockup).
- Pilihan segmen disimpan di `sessionStorage` (`works.subagents-segment`).
- Tautan Inbox "Suggested profile" (`section=subagents`) mendarat di segmen yang diingat; belum dipaksa ke Profiles (butuh `tab`/param di Inbox, di luar irisan).
