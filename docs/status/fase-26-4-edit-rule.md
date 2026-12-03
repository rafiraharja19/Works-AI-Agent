# Fase 26.4 UI Always allow / Edit rule
- Status: menunggu pemilik
- Diperbarui: 2026-12-03 (sesi b7404e82, Sonnet 5.5)
- Branch / worktree: claude/festive-blackwell-c4f167 di D:\VSCode\Works-AI-Agent\.claude\worktrees\festive-blackwell-c4f167
- Langkah terakhir selesai: origin/main (#859) di-merge tanpa konflik; PR #860 ke main dibuka dan di-bind
- Langkah berikutnya: ci-ok hijau, persetujuan screenshot, lalu merge oleh main chat
- Menunggu: ci-ok PR #860 dan persetujuan screenshot oleh pemilik
- Rencana disetujui: docs/design/rencana-fase-25-34.md baris 26.4
- Bahan: docs/design/mockup-fase-25-34.html tab A1; docs/design/screenshots/fase-26-4/
- Aturan khusus alur: jangan merge tanpa izin pemilik; ubah components/question-card seminimal mungkin (26.5 paralel)

## Catatan
- Verifikasi terakhir (sebelum merge #859, yang tidak menyentuh berkas 26.4): Electron `cd apps/desktop && node test/26-4-edit-rule-interaksi.mjs` 97/97 (butuh `npm run build -w @works/ui`); Vitest components/question-card + lib + chat-diff-card 509/509, routes 57/57; typecheck bersih; lint 0 galat. Suite penuh diserahkan ke CI.
- Batas uji: jalur sukses simpan di Electron memakai SSE palsu; POST aturan nyata dari UI tidak diuji ujung ke ujung (backend dicakup tes 26.2). Pratinjau dan galat pola memakai backend nyata.
- Untuk ditinjau pemilik: kartu yang boleh dibuatkan aturan menyembunyikan "Allow for this chat"; baris "Rule saved" hilang saat muat ulang.
- Temuan lama, tidak diperbaiki: `apps/ui/src/lib/approval-rule.ts`, `*` meloloskan `( ){ }`.
- docs/PLAN.md tidak diubah di alur ini.
